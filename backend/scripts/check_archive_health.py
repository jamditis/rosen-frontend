#!/usr/bin/env python3
"""Page Joe when the Rosen archive is down or Bluesky capture has stopped.

The one alert rule (Joe, Dec. 17, 2026): page only when the public archive
URL does not answer 200, or bluesky-stewardship.yml has had no successful run
on main for seven days. A problem must be seen on two checks in a row before
it pages, pages once, and sends one more message when it clears.

Standard library only: the systemd unit runs it with ``python3 -S``.
"""

from __future__ import annotations

import argparse
import datetime
import http.client
import json
import os
import subprocess
import tempfile
import urllib.error
import urllib.request
from pathlib import Path
from typing import Callable

ARCHIVE_URL = "https://pressthink.org/j/rosen-archive/"
BLUESKY_RUNS_URL = (
    "https://api.github.com/repos/jamditis/rosen-frontend/actions/workflows/"
    "bluesky-stewardship.yml/runs?branch=main&status=success&per_page=1"
)
BLUESKY_ACTIONS_URL = (
    "https://github.com/jamditis/rosen-frontend/actions/workflows/"
    "bluesky-stewardship.yml"
)
BLUESKY_STALE_AFTER = datetime.timedelta(days=7)
CHECKS_BEFORE_PAGE = 2
REQUEST_TIMEOUT_SECONDS = 20
DEFAULT_STATE_PATH = Path.home() / ".local/state/rosen-archive/archive-health.json"
USER_AGENT = "RosenArchive-HealthWatcher/2.0"


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


_OPENER = urllib.request.build_opener(_NoRedirect())


def _get(url: str) -> tuple[int, bytes]:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with _OPENER.open(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            return response.status, response.read(256 * 1024)
    except urllib.error.HTTPError as error:
        return error.code, b""


def archive_problem(get: Callable[[str], tuple[int, bytes]] = _get) -> str | None:
    """Return a message when the public archive does not answer 200."""
    try:
        status, _body = get(ARCHIVE_URL)
    except (OSError, ValueError, http.client.HTTPException) as error:
        return f"{ARCHIVE_URL} did not answer ({type(error).__name__})."
    if status != 200:
        return f"{ARCHIVE_URL} answered HTTP {status}."
    return None


def bluesky_problem(
    now: datetime.datetime,
    get: Callable[[str], tuple[int, bytes]] = _get,
) -> str | None:
    """Return a message when no Bluesky run on main succeeded in seven days.

    An unreadable GitHub answer is not one of the two alert conditions, so it
    raises instead of paging.
    """
    status, body = get(BLUESKY_RUNS_URL)
    if status != 200:
        raise RuntimeError(f"GitHub runs API answered HTTP {status}")
    runs = json.loads(body).get("workflow_runs") or []
    if not runs:
        return (
            f"Bluesky stewardship has no successful run on main. {BLUESKY_ACTIONS_URL}"
        )
    finished = datetime.datetime.fromisoformat(
        runs[0]["updated_at"].replace("Z", "+00:00")
    )
    if now - finished > BLUESKY_STALE_AFTER:
        return (
            f"Bluesky stewardship last succeeded {finished:%Y-%m-%d %H:%M} UTC, "
            f"more than seven days ago. {BLUESKY_ACTIONS_URL}"
        )
    return None


def update(entry: dict, problem: str | None, label: str) -> str | None:
    """Advance one condition's state and return a message to send, if any."""
    if problem is None:
        was_paged = entry.get("paged", False)
        entry.clear()
        return (
            f"Rosen archive recovered: {label} is healthy again." if was_paged else None
        )
    entry["seen"] = entry.get("seen", 0) + 1
    entry["problem"] = problem
    if entry["seen"] >= CHECKS_BEFORE_PAGE and not entry.get("paged"):
        entry["paged"] = True
        return f"Rosen archive alert: {problem}"
    return None


def send_telegram(message: str) -> None:
    subprocess.run(
        ["jawn-ops", "telegram", "notify", "--message", message],
        check=True,
        timeout=60,
    )


def run_check(
    state_path: Path,
    notify: bool,
    now: datetime.datetime | None = None,
    get: Callable[[str], tuple[int, bytes]] = _get,
    send: Callable[[str], None] = send_telegram,
) -> list[str]:
    """Run both checks, persist state and return the messages for this run.

    A condition's state advances to a sent page or recovery only after the
    message is delivered, so a dry run or a failed send leaves it pending. A
    check that cannot be read, or a send that fails, leaves that condition's
    state unchanged and makes the run exit nonzero after the rest is saved.
    """
    now = now or datetime.datetime.now(datetime.timezone.utc)
    try:
        state = json.loads(state_path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        state = {}
    messages = []
    errors = []
    for label, check in (
        ("the public archive URL", lambda: archive_problem(get)),
        ("Bluesky stewardship", lambda: bluesky_problem(now, get)),
    ):
        try:
            problem = check()
        except (
            Exception
        ) as error:  # noqa: BLE001 - any read failure is reported the same way
            errors.append(f"{label}: {type(error).__name__}: {error}")
            continue
        entry = dict(state.get(label, {}))
        message = update(entry, problem, label)
        if message:
            print(message)
            messages.append(message)
            if not notify:
                continue
            try:
                send(message)
            except Exception as error:  # noqa: BLE001 - keep the message pending
                errors.append(f"{label}: send failed: {type(error).__name__}")
                continue
        state[label] = entry
    _write_state(state_path, state)
    if errors:
        raise SystemExit("check incomplete: " + "; ".join(errors))
    return messages


def _write_state(state_path: Path, state: dict) -> None:
    """Replace the state file atomically so a failed write keeps the old state."""
    state_path.parent.mkdir(parents=True, exist_ok=True)
    descriptor, temporary = tempfile.mkstemp(dir=state_path.parent, prefix=".state-")
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8") as handle:
            handle.write(json.dumps(state, indent=2) + "\n")
        os.replace(temporary, state_path)
    except BaseException:
        os.unlink(temporary)
        raise


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--notify", action="store_true", help="Send messages to Telegram"
    )
    parser.add_argument("--state", type=Path, default=DEFAULT_STATE_PATH)
    args = parser.parse_args()
    run_check(args.state, args.notify)


if __name__ == "__main__":
    main()
