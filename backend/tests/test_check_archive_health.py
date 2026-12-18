"""Tests for the one Rosen archive alert rule."""

from __future__ import annotations

import datetime
import importlib.util
import json
import sys
from pathlib import Path

import pytest

_SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "check_archive_health.py"
_SPEC = importlib.util.spec_from_file_location("check_archive_health", _SCRIPT)
health = importlib.util.module_from_spec(_SPEC)
sys.modules[_SPEC.name] = health
_SPEC.loader.exec_module(health)

NOW = datetime.datetime(2026, 12, 17, 23, 0, tzinfo=datetime.timezone.utc)


def responder(archive_status=200, last_success="2026-12-17T22:55:10Z", runs_status=200):
    def get(url):
        if url == health.ARCHIVE_URL:
            if isinstance(archive_status, Exception):
                raise archive_status
            return archive_status, b"<html></html>"
        assert url == health.BLUESKY_RUNS_URL
        runs = [{"updated_at": last_success}] if last_success else []
        return runs_status, json.dumps({"workflow_runs": runs}).encode()

    return get


def run(tmp_path, get, now=NOW):
    sent = []
    messages = health.run_check(
        tmp_path / "state.json", notify=True, now=now, get=get, send=sent.append
    )
    assert messages == sent
    return sent


def test_healthy_archive_and_recent_bluesky_send_nothing(tmp_path):
    assert run(tmp_path, responder()) == []
    assert run(tmp_path, responder()) == []


@pytest.mark.parametrize(
    "archive_status", [503, 404, 301, OSError("connection refused")]
)
def test_archive_not_200_pages_once_after_two_checks_then_recovers(
    tmp_path, archive_status
):
    get = responder(archive_status=archive_status)
    assert run(tmp_path, get) == []
    [alert] = run(tmp_path, get)
    assert alert.startswith("Rosen archive alert:")
    assert health.ARCHIVE_URL in alert
    assert run(tmp_path, get) == []
    [recovered] = run(tmp_path, responder())
    assert "recovered" in recovered


def test_one_failed_archive_check_does_not_page(tmp_path):
    assert run(tmp_path, responder(archive_status=503)) == []
    assert run(tmp_path, responder()) == []
    assert run(tmp_path, responder(archive_status=503)) == []


def test_bluesky_pages_only_after_seven_days_without_success(tmp_path):
    six_days = responder(last_success="2026-12-11T00:00:00Z")
    assert run(tmp_path, six_days) == []
    assert run(tmp_path, six_days) == []
    eight_days = responder(last_success="2026-12-09T22:00:00Z")
    assert run(tmp_path, eight_days) == []
    [alert] = run(tmp_path, eight_days)
    assert "Bluesky stewardship last succeeded 2026-12-09 22:00 UTC" in alert
    assert run(tmp_path, responder(last_success=None)) == []


def test_unreadable_github_answer_never_pages_and_keeps_archive_state(tmp_path):
    get = responder(archive_status=503, runs_status=403)
    with pytest.raises(SystemExit, match="Bluesky stewardship: RuntimeError"):
        run(tmp_path, get)
    with pytest.raises(SystemExit):
        run(tmp_path, get)
    state = json.loads((tmp_path / "state.json").read_text())
    assert state["the public archive URL"]["paged"] is True
    assert "Bluesky stewardship" not in state


def test_without_notify_only_prints(tmp_path, capsys):
    get = responder(archive_status=500)
    for _ in range(2):
        health.run_check(
            tmp_path / "state.json",
            notify=False,
            now=NOW,
            get=get,
            send=lambda _message: pytest.fail("must not send"),
        )
    assert "Rosen archive alert" in capsys.readouterr().out


def test_dry_run_does_not_mark_an_alert_as_sent(tmp_path):
    get = responder(archive_status=500)
    for _ in range(3):
        health.run_check(tmp_path / "state.json", notify=False, now=NOW, get=get)
    [alert] = run(tmp_path, get)
    assert alert.startswith("Rosen archive alert:")


def test_failed_send_stays_pending_without_resending_delivered_alerts(tmp_path):
    get = responder(archive_status=500, last_success="2026-12-01T00:00:00Z")
    assert run(tmp_path, get) == []
    sent = []

    def flaky(message):
        if "Bluesky" in message:
            raise RuntimeError("telegram down")
        sent.append(message)

    with pytest.raises(SystemExit, match="Bluesky stewardship: send failed"):
        health.run_check(
            tmp_path / "state.json", notify=True, now=NOW, get=get, send=flaky
        )
    assert len(sent) == 1 and health.ARCHIVE_URL in sent[0]
    [retried] = run(tmp_path, get)
    assert "Bluesky stewardship last succeeded" in retried


def test_failed_state_write_keeps_the_previous_state(tmp_path, monkeypatch):
    get = responder(archive_status=500)
    run(tmp_path, get)
    before = (tmp_path / "state.json").read_text()

    def broken_replace(*_args):
        raise OSError("no space left on device")

    monkeypatch.setattr(health.os, "replace", broken_replace)
    with pytest.raises(OSError):
        run(tmp_path, get)
    assert (tmp_path / "state.json").read_text() == before
    assert [p.name for p in tmp_path.iterdir()] == ["state.json"]
