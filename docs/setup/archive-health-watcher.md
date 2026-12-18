# Archive health watcher

`backend/scripts/check_archive_health.py` pages Joe only when:

- https://pressthink.org/j/rosen-archive/ does not answer 200, or
- `bluesky-stewardship.yml` has had no successful run on main for seven days.

A problem must appear on two consecutive checks before it pages. It pages once
and sends one recovery message when it clears. If the GitHub API answer cannot
be read, the check exits nonzero without paging, so the failure shows in the
systemd journal. An alert counts as sent only after delivery, so a run
without `--notify` or a failed send leaves it pending for the next run. The
state file is replaced atomically. The script uses only the Python standard library and runs with
`python3 -S`. Messages go through `jawn-ops telegram notify`.

The script runs hourly on officejawn from a systemd user timer. The unit
templates are `automation/systemd/rosen-archive-health.service` and
`automation/systemd/rosen-archive-health.timer`. The service runs the installed
copy at `~/.local/lib/rosen-archive/check_archive_health.py` and keeps its state
at `~/.local/state/rosen-archive/archive-health.json`.

## Dry check

Run the script twice against a temporary state file, without `--notify`. When
the archive and Bluesky capture are healthy, neither run prints anything:

```sh
state="$(mktemp -d)/archive-health.json"
python3 -S backend/scripts/check_archive_health.py --state "$state"
python3 -S backend/scripts/check_archive_health.py --state "$state"
```

## Install or replace on officejawn

From the repository checkout on officejawn:

```sh
mkdir -p ~/.local/lib/rosen-archive ~/.local/state/rosen-archive ~/.config/systemd/user
cp backend/scripts/check_archive_health.py ~/.local/lib/rosen-archive/
cp automation/systemd/rosen-archive-health.service \
   automation/systemd/rosen-archive-health.timer ~/.config/systemd/user/
systemctl --user daemon-reload
systemctl --user enable --now rosen-archive-health.timer
```

If the earlier `rosen-source-discovery-health` units are still installed,
disable and remove them, along with their state file:

```sh
systemctl --user disable --now rosen-source-discovery-health.timer
rm -f ~/.config/systemd/user/rosen-source-discovery-health.timer \
      ~/.config/systemd/user/rosen-source-discovery-health.service
rm -f ~/.local/state/rosen-archive/source-discovery-health.json
systemctl --user daemon-reload
```

Inspect the timer and recent runs:

```sh
systemctl --user list-timers rosen-archive-health.timer
journalctl --user -u rosen-archive-health.service
```

Copy the script again after any change to it in the repository.
