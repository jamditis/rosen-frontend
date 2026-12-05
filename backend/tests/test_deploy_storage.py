# -*- coding: utf-8 -*-
"""Stored gzip assets, full-disk write order and remote cleanup for deploys."""
from __future__ import annotations

import errno
import ftplib
import gzip
import hashlib
import importlib.util
import io
import json
import os
import stat
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

_BACKEND = Path(__file__).resolve().parents[1]
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

pytest.importorskip("paramiko")

from submission_runtime import compressed_assets  # noqa: E402

_spec = importlib.util.spec_from_file_location(
    "deploy_full_site_storage_test", _BACKEND / "scripts" / "deploy_full_site.py"
)
deploy = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(deploy)

ROOT = "/srv/j/rosen-archive"


class TreeRemote:
    """A remote filesystem with a write log; listing is the only read used."""

    def __init__(
        self, files=None, dirs=(), links=(), fail_put=None, capacity=None, watch=()
    ):
        self.files = dict(files or {})
        self.dirs = {ROOT, *dirs}
        self.links = set(links)
        self.fail_put = fail_put
        # Bytes the disk holds; a put past it fails like the host's FTPS server.
        self.capacity = capacity
        # Paths that must stay served (raw or .gz) after every write.
        self.watch = tuple(watch)
        self.unserved = []
        self.log = []

    def _check_served(self):
        for path in self.watch:
            if path not in self.files and f"{path}.gz" not in self.files:
                self.unserved.append((len(self.log), path))

    def _parent_dirs(self, path):
        parent = path.rsplit("/", 1)[0]
        while parent.startswith(ROOT) and parent not in self.dirs:
            self.dirs.add(parent)
            parent = parent.rsplit("/", 1)[0]

    def listdir_attr(self, path):
        if path not in self.dirs:
            raise FileNotFoundError(errno.ENOENT, path)
        entries = []
        for child in sorted({*self.files, *self.dirs, *self.links}):
            parent, _, name = child.rpartition("/")
            if parent != path or child == path:
                continue
            if child in self.dirs:
                mode = stat.S_IFDIR
            elif child in self.links:
                mode = stat.S_IFLNK
            else:
                mode = stat.S_IFREG
            entries.append(
                SimpleNamespace(
                    filename=name,
                    st_mode=mode,
                    st_size=len(self.files.get(child, b"")),
                )
            )
        return entries

    def stat(self, path):
        if path in self.files or path in self.dirs:
            return SimpleNamespace(st_mode=stat.S_IFREG)
        raise FileNotFoundError(errno.ENOENT, path)

    def mkdir(self, path):
        self.dirs.add(path)
        self.log.append(("mkdir", path))

    def put(self, local, remote):
        if self.fail_put and remote.startswith(self.fail_put):
            raise IOError(errno.ENOSPC, "No space left on device")
        data = Path(local).read_bytes()
        used = sum(len(v) for k, v in self.files.items() if k != remote)
        if self.capacity is not None and used + len(data) > self.capacity:
            self.log.append(("put-refused", remote))
            raise ftplib.error_temp("452 Transfer aborted. No space left on device")
        self._parent_dirs(remote)
        self.files[remote] = data
        self.log.append(("put", remote))

    def posix_rename(self, source, target):
        self.files[target] = self.files.pop(source)
        self.log.append(("rename", target))
        self._check_served()

    rename = posix_rename

    def remove(self, path):
        if path not in self.files:
            raise FileNotFoundError(errno.ENOENT, path)
        del self.files[path]
        self.log.append(("remove", path))
        self._check_served()

    def rmdir(self, path):
        assert not any(
            p.startswith(f"{path}/") for p in (*self.files, *self.dirs, *self.links)
        ), f"{path} is not empty"
        self.dirs.remove(path)
        self.log.append(("rmdir", path))

    def open(self, path, mode="rb"):
        return io.BytesIO(self.files[path])

    def close(self):
        pass


def _cfg():
    return {
        "protocol": "sftp",
        "host": "sftp.example.com",
        "port": 22,
        "user": "rosen",
        "site_path": ROOT,
        "password": "secret",
        "key_path": None,
        "key_passphrase": None,
        "known_hosts": "/tmp/known_hosts",
    }


def _write(root: Path, rel: str, data: bytes) -> Path:
    path = root / rel
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return path


def _big_json(seed: str) -> bytes:
    return (
        b'{"records":['
        + b",".join(
            f'{{"id":"{seed}-{i:05d}","title":"post {i}"}}'.encode()
            for i in range(4000)
        )
        + b"]}"
    )


def _push(monkeypatch, remote, files, repo, prune=True):
    monkeypatch.setattr(deploy.remote_transfer, "connect_remote", lambda cfg: remote)
    return deploy.push_files(files, repo, _cfg(), prune_remote=prune)


class TestCompressedCopy:
    def test_large_json_is_stored_as_gzip_of_the_same_bytes(self, tmp_path):
        raw = _big_json("a")
        local = _write(tmp_path / "repo", "data/core.json", raw)

        packed = compressed_assets.compressed_copy(
            local, "data/core.json", tmp_path / "out"
        )

        assert packed == tmp_path / "out" / "data/core.json.gz"
        assert gzip.decompress(packed.read_bytes()) == raw
        assert packed.stat().st_size < len(raw) * compressed_assets.MAX_RATIO

    def test_output_is_deterministic(self, tmp_path):
        local = _write(tmp_path, "data/core.json", _big_json("a"))
        first = compressed_assets.compressed_copy(
            local, "data/core.json", tmp_path / "1"
        )
        second = compressed_assets.compressed_copy(
            local, "data/core.json", tmp_path / "2"
        )
        assert first.read_bytes() == second.read_bytes()

    @pytest.mark.parametrize(
        "rel,data",
        [
            ("data/small.json", b"{}" * 100),  # under the size floor
            ("data/vectors.bin", b"\x00" * 200_000),  # suffix not served as gzip
            ("data/noise.json", os.urandom(200_000)),  # saves under 10 percent
        ],
    )
    def test_ineligible_files_stay_raw(self, tmp_path, rel, data):
        local = _write(tmp_path, rel, data)
        assert compressed_assets.compressed_copy(local, rel, tmp_path / "out") is None

    def test_entry_points_and_recall_pairs_stay_raw(self, tmp_path):
        repo = tmp_path / "repo"
        big = _big_json("x")
        files = [
            _write(repo, "data/archive-social-embeddings.json", big),
            _write(repo, "version.json", big),
            _write(repo, "data/archive-core.json", big),
        ]
        targets = [t for t, _ in deploy.plan_uploads(files, repo, tmp_path / "s")]
        assert targets == [
            "data/archive-social-embeddings.json",
            "version.json",
            "data/archive-core.json.gz",
        ]


class TestReplacementWriteOrder:
    def _setup(self, tmp_path, capacity=None):
        repo = tmp_path / "repo"
        files = [
            _write(repo, ".htaccess", b"# rosen-archive: serve stored gzip assets\n"),
            _write(repo, "data/archive-details.json", _big_json("details")),
            _write(repo, "data/archive-data.json", _big_json("data") * 2),
            _write(repo, "index.html", b"<html>new</html>"),
        ]
        remote_files = {
            f"{ROOT}/.htaccess": b"# old\n",
            f"{ROOT}/data/archive-details.json": b"d" * 500_000,
            f"{ROOT}/data/archive-data.json": b"a" * 900_000,
            f"{ROOT}/index.html": b"<html>old</html>",
        }
        if capacity == "full":
            capacity = sum(len(v) for v in remote_files.values())
        remote = TreeRemote(
            files=remote_files,
            dirs={f"{ROOT}/data"},
            capacity=capacity,
            watch=(
                f"{ROOT}/data/archive-details.json",
                f"{ROOT}/data/archive-data.json",
            ),
        )
        return repo, files, remote

    def _assert_final_state(self, repo, remote):
        assert f"{ROOT}/data/archive-data.json" not in remote.files
        assert f"{ROOT}/data/archive-details.json" not in remote.files
        for name in ("archive-data.json", "archive-details.json"):
            assert (
                gzip.decompress(remote.files[f"{ROOT}/data/{name}.gz"])
                == (repo / "data" / name).read_bytes()
            )
        assert remote.files[f"{ROOT}/index.html"] == b"<html>new</html>"
        assert remote.files[f"{ROOT}/.htaccess"].startswith(b"# rosen-archive")

    def test_with_room_each_gz_lands_before_its_raw_copy_goes(
        self, tmp_path, monkeypatch
    ):
        repo, files, remote = self._setup(tmp_path)

        result = _push(monkeypatch, remote, files, repo)

        assert result == {"ok": True, "files_pushed": 4, "error": None}
        writes = [e for e in remote.log if e[0] in ("put", "remove")]
        assert writes[:6] == [
            ("put", f"{ROOT}/.htaccess.tmp"),
            ("put", f"{ROOT}/data/archive-data.json.gz.tmp"),
            ("remove", f"{ROOT}/data/archive-data.json"),
            ("put", f"{ROOT}/data/archive-details.json.gz.tmp"),
            ("remove", f"{ROOT}/data/archive-details.json"),
            ("put", f"{ROOT}/index.html.tmp"),
        ]
        assert remote.unserved == []
        self._assert_final_state(repo, remote)

    def test_a_write_its_own_old_copy_cannot_make_room_for_stops_the_deploy(
        self, tmp_path, monkeypatch
    ):
        repo, files, remote = self._setup(tmp_path, capacity="full")
        before = dict(remote.files)

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is False
        assert "452" in result["error"]
        # .htaccess's old copy is smaller than the new one, so nothing that
        # is served goes; the live archive stays whole.
        assert [e for e in remote.log if e[0] in ("put", "put-refused", "remove")] == [
            ("put-refused", f"{ROOT}/.htaccess.tmp")
        ]
        assert remote.files == before

    def test_a_gz_upload_frees_its_own_raw_copy_first(self, tmp_path, monkeypatch):
        repo, files, remote = self._setup(tmp_path)
        files = files[1:]  # no .htaccess change; the first .gz meets the full disk
        remote.capacity = sum(len(v) for v in remote.files.values())

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is True
        writes = [e for e in remote.log if e[0] in ("put", "put-refused", "remove")]
        assert writes[:4] == [
            # Not in this build, so it goes first.
            ("remove", f"{ROOT}/.htaccess"),
            ("put-refused", f"{ROOT}/data/archive-data.json.gz.tmp"),
            ("remove", f"{ROOT}/data/archive-data.json"),
            ("put", f"{ROOT}/data/archive-data.json.gz.tmp"),
        ]

    @pytest.mark.parametrize("old_padding", [0, 50], ids=["same-size", "larger-old"])
    @pytest.mark.parametrize(
        "no_space",
        [
            ftplib.error_temp("452 Transfer aborted. No space left on device"),
            OSError(errno.ENOSPC, "No space left on device"),
        ],
        ids=["ftps", "sftp"],
    )
    def test_htaccess_is_preserved_when_its_upload_runs_out_of_space(
        self, tmp_path, monkeypatch, old_padding, no_space
    ):
        repo, files, remote = self._setup(tmp_path)
        htaccess = f"{ROOT}/.htaccess"
        remote.files[htaccess] = b"# old rules\n".ljust(
            (repo / ".htaccess").stat().st_size + old_padding, b" "
        )
        before = dict(remote.files)
        attempts = []
        put = remote.put

        def no_room_then_disconnect(local, path):
            if path == f"{htaccess}.tmp":
                attempts.append(path)
                if len(attempts) == 1:
                    remote.files[path] = b"# partial config"
                    raise no_space
                raise ConnectionError("connection lost on retry")
            put(local, path)

        monkeypatch.setattr(remote, "put", no_room_then_disconnect)

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is False
        assert remote.files.get(htaccess) == before[htaccess]
        assert remote.files == before
        assert str(no_space) in result["error"]
        assert attempts == [f"{htaccess}.tmp"]
        assert ("remove", htaccess) not in remote.log

    def test_a_changed_file_on_a_full_disk_frees_its_own_old_copy(
        self, tmp_path, monkeypatch
    ):
        # Dec. 2, 2026: a version bump changed every page, nothing was stale
        # or stored as .gz for the first time, and the first upload met 452.
        repo = tmp_path / "repo"
        files = [
            _write(repo, "frontend/app.js", b"a" * 2_000),
            _write(repo, "index.html", b"<html>new</html>"),
        ]
        remote = TreeRemote(
            files={
                f"{ROOT}/frontend/app.js": b"b" * 2_000,
                f"{ROOT}/index.html": b"<html>old</html>",
            },
            dirs={f"{ROOT}/frontend"},
        )
        remote.capacity = sum(len(v) for v in remote.files.values())

        result = _push(monkeypatch, remote, files, repo)

        assert result == {"ok": True, "files_pushed": 2, "error": None}
        writes = [e for e in remote.log if e[0] in ("put", "put-refused", "remove")]
        assert writes[:3] == [
            ("put-refused", f"{ROOT}/frontend/app.js.tmp"),
            ("remove", f"{ROOT}/frontend/app.js"),
            ("put", f"{ROOT}/frontend/app.js.tmp"),
        ]
        assert remote.files[f"{ROOT}/frontend/app.js"] == b"a" * 2_000
        assert remote.files[f"{ROOT}/index.html"] == b"<html>new</html>"

    def test_a_changed_file_larger_than_its_old_copy_stops_the_deploy(
        self, tmp_path, monkeypatch
    ):
        repo = tmp_path / "repo"
        files = [
            _write(repo, "frontend/app.js", b"a" * 2_500),
            _write(repo, "index.html", b"<html>new</html>"),
        ]
        remote = TreeRemote(
            files={
                f"{ROOT}/frontend/app.js": b"b" * 2_000,
                f"{ROOT}/index.html": b"<html>old</html>",
            },
            dirs={f"{ROOT}/frontend"},
        )
        remote.capacity = sum(len(v) for v in remote.files.values())
        before = dict(remote.files)

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is False
        assert not [e for e in remote.log if e[0] == "remove"]
        assert remote.files == before

    def test_a_recall_pair_on_a_full_disk_frees_nothing(self, tmp_path, monkeypatch):
        repo = tmp_path / "repo"
        files = [
            _write(repo, "data/archive-embeddings.bin", b"n" * 3_000),
            _write(repo, "data/archive-embeddings.json", b'{"binarySha256":"new"}'),
        ]
        remote = TreeRemote(
            files={
                f"{ROOT}/data/archive-embeddings.bin": b"o" * 3_000,
                f"{ROOT}/data/archive-embeddings.json": b'{"binarySha256":"old"}',
            },
            dirs={f"{ROOT}/data"},
        )
        remote.capacity = sum(len(v) for v in remote.files.values())
        before = dict(remote.files)
        cfg = {**_cfg(), "transaction_path": "/srv/.rosen-archive-transactions"}
        monkeypatch.setattr(deploy.remote_transfer, "connect_remote", lambda c: remote)

        result = deploy.push_files(files, repo, cfg, prune_remote=True)

        assert result["ok"] is False
        assert {k: v for k, v in remote.files.items() if k in before} == before

    def test_a_retry_that_still_meets_a_full_disk_stops_the_deploy(
        self, tmp_path, monkeypatch
    ):
        repo, files, remote = self._setup(tmp_path)
        files = files[1:]  # the first write is archive-data.json.gz
        remote.capacity = 1_000

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is False
        assert "452" in result["error"]
        # Only the raw copy that the .gz replaces was freed.
        removed = [e[1] for e in remote.log if e[0] == "remove"]
        assert removed == [f"{ROOT}/.htaccess", f"{ROOT}/data/archive-data.json"]

    def test_other_upload_errors_do_not_free_space(self, tmp_path, monkeypatch):
        repo, files, remote = self._setup(tmp_path)

        def refuse(local, path):
            raise ftplib.error_perm("550 Permission denied")

        remote.put = refuse

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is False
        assert not [e for e in remote.log if e[0] == "remove"]

    def test_plan_reports_space_freed_and_peak_need(self, tmp_path):
        repo = tmp_path / "repo"
        files = [
            _write(repo, "data/core.json", _big_json("c")),
            _write(repo, "index.html", b"x" * 1000),
        ]
        uploads = deploy.plan_uploads(files, repo, tmp_path / "s")
        gz_size = uploads[0][1].stat().st_size
        remote_files = {
            "data/core.json": 700_000,
            "index.html": 800,
            "features/old/index.html": 5_000,
        }

        plan = deploy.plan_remote(
            uploads, remote_files, {"data", "features", "features/old"}, set(), True
        )

        assert plan.replaced == ["data/core.json"]
        assert plan.delete_first == ["features/old/index.html"]
        assert plan.remove_dirs == ["features/old", "features"]
        assert plan.current_bytes == 705_800
        assert plan.final_bytes == gz_size + 1000
        # The stale page goes first; then the .gz lands beside the raw copy
        # before the raw copy goes, the largest moment.
        assert plan.peak_extra_bytes == gz_size - 5_000

    def test_peak_counts_a_tmp_copy_beside_its_old_file(self, tmp_path):
        repo = tmp_path / "repo"
        files = [_write(repo, "index.html", b"x" * 1000)]
        uploads = deploy.plan_uploads(files, repo, tmp_path / "s")

        plan = deploy.plan_remote(uploads, {"index.html": 800}, set(), set(), True)

        assert plan.peak_extra_bytes == 1000
        assert plan.final_bytes == 1000


class TestRemoteCleanup:
    def _remote(self):
        return TreeRemote(
            files={
                f"{ROOT}/index.html": b"old",
                f"{ROOT}/r/RECORD-00001.html": b"old",
                f"{ROOT}/r/STALE-00002.html": b"old",
                f"{ROOT}/frontend/components/RiverOfNews.js": b"old",
                f"{ROOT}/frontend/components/App.js": b"old",
                f"{ROOT}/dissertation/context/index.html": b"old",
                f"{ROOT}/dissertation/context/assets/app.js": b"old",
                f"{ROOT}/data/archive-core.json.tmp": b"partial",
                f"{ROOT}/keep/notes.txt": b"old",
            },
            dirs={
                f"{ROOT}/r",
                f"{ROOT}/frontend",
                f"{ROOT}/frontend/components",
                f"{ROOT}/dissertation",
                f"{ROOT}/dissertation/context",
                f"{ROOT}/dissertation/context/assets",
                f"{ROOT}/data",
                f"{ROOT}/keep",
            },
            links={f"{ROOT}/keep/outside"},
        )

    def _build(self, tmp_path):
        repo = tmp_path / "repo"
        return repo, [
            _write(repo, "frontend/components/App.js", b"new"),
            _write(repo, "r/RECORD-00001.html", b"new"),
            _write(repo, "index.html", b"new"),
        ]

    def test_files_not_in_the_build_go_before_the_first_upload(
        self, tmp_path, monkeypatch
    ):
        repo, files = self._build(tmp_path)
        remote = self._remote()

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is True
        assert sorted(p for p in remote.files) == [
            f"{ROOT}/.deploy-manifest.json",
            f"{ROOT}/frontend/components/App.js",
            f"{ROOT}/index.html",
            f"{ROOT}/r/RECORD-00001.html",
        ]
        # Stale files go before the first upload; empty directories and the
        # deploy manifest come after the last.
        first_put = min(i for i, e in enumerate(remote.log) if e[0] == "put")
        last_remove = max(i for i, e in enumerate(remote.log) if e[0] == "remove")
        assert last_remove < first_put
        last_rename = max(
            i
            for i, e in enumerate(remote.log)
            if e[0] == "rename" and not e[1].endswith(".deploy-manifest.json")
        )
        first_rmdir = min(i for i, e in enumerate(remote.log) if e[0] == "rmdir")
        assert first_rmdir > last_rename
        # Nested files go before their directories; the symlink and its
        # directory stay.
        assert [e[1] for e in remote.log if e[0] == "rmdir"] == [
            f"{ROOT}/dissertation/context/assets",
            f"{ROOT}/dissertation/context",
            f"{ROOT}/data",
            f"{ROOT}/dissertation",
        ]
        assert f"{ROOT}/keep" in remote.dirs
        assert f"{ROOT}/keep/outside" in remote.links

    def test_a_failed_upload_deletes_only_files_not_in_the_build(
        self, tmp_path, monkeypatch
    ):
        repo, files = self._build(tmp_path)
        remote = self._remote()

        def refuse(local, path):
            raise ftplib.error_perm("550 Permission denied")

        remote.put = refuse

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is False
        assert not [e for e in remote.log if e[0] == "rmdir"]
        # Every file the build ships is still there.
        for rel in ("index.html", "r/RECORD-00001.html", "frontend/components/App.js"):
            assert f"{ROOT}/{rel}" in remote.files

    def test_an_old_gz_serves_until_its_raw_replacement_lands(
        self, tmp_path, monkeypatch
    ):
        repo = tmp_path / "repo"
        files = [_write(repo, "data/small.json", b'{"now":"below the threshold"}')]
        remote = TreeRemote(
            files={f"{ROOT}/data/small.json.gz": b"old gzip bytes"},
            dirs={f"{ROOT}/data"},
            watch=(f"{ROOT}/data/small.json",),
        )

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is True
        assert f"{ROOT}/data/small.json.gz" not in remote.files
        assert remote.unserved == []

    def test_pair_transaction_files_wait_for_the_pair_publish(self, tmp_path):
        remote_files = {
            "data/archive-embeddings.bin.pair-backup": 10,
            "data/archive-embeddings.json.pair-backup": 10,
            "r/STALE-00002.html": 10,
        }

        plan = deploy.plan_remote([], remote_files, {"data", "r"}, set(), True)

        assert plan.delete_first == ["r/STALE-00002.html"]
        assert plan.delete_after == [
            "data/archive-embeddings.bin.pair-backup",
            "data/archive-embeddings.json.pair-backup",
        ]
        assert plan.remove_dirs == ["data", "r"]

    def test_on_a_full_disk_stale_files_make_the_room(self, tmp_path, monkeypatch):
        repo, files = self._build(tmp_path)
        remote = self._remote()
        remote.files[f"{ROOT}/r/STALE-00002.html"] = b"x" * 5_000
        remote.capacity = sum(len(v) for v in remote.files.values())

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is True
        assert not [e for e in remote.log if e[0] == "put-refused"]
        assert remote.files[f"{ROOT}/index.html"] == b"new"

    def test_partial_manifest_callers_prune_nothing(self, tmp_path, monkeypatch):
        repo, files = self._build(tmp_path)
        remote = self._remote()

        result = _push(monkeypatch, remote, files, repo, prune=False)

        assert result["ok"] is True
        assert not [e for e in remote.log if e[0] in ("remove", "rmdir")]

    def test_listing_error_aborts_before_any_write(self, tmp_path, monkeypatch):
        repo, files = self._build(tmp_path)
        remote = self._remote()

        def denied(path):
            raise PermissionError(errno.EACCES, "permission denied")

        remote.listdir_attr = denied

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is False
        assert "permission denied" in result["error"]
        assert remote.log == []


class TestDryRunRemote:
    def test_remote_dry_run_only_lists(self, tmp_path, monkeypatch, capsys):
        repo = tmp_path / "repo"
        files = [
            _write(repo, "data/archive-core.json", _big_json("c")),
            _write(repo, "index.html", b"<html>"),
        ]
        remote = TreeRemote(
            files={
                f"{ROOT}/data/archive-core.json": b"c" * 600_000,
                f"{ROOT}/index.html": b"<html>",
                f"{ROOT}/features/status-report/index.html": b"old",
            },
            dirs={f"{ROOT}/data", f"{ROOT}/features", f"{ROOT}/features/status-report"},
        )
        # The dry run lists and reads (to compare bytes); it never writes.
        for method in ("put", "remove", "rmdir", "mkdir", "posix_rename"):
            monkeypatch.setattr(remote, method, None)
        monkeypatch.setattr(
            deploy.remote_transfer, "connect_remote", lambda cfg: remote
        )
        monkeypatch.setattr(deploy, "_read_env", _cfg)

        assert deploy._dry_run(files, repo, remote_plan=True) == 0

        out = capsys.readouterr().out
        assert "  .json: 1 files, " in out
        assert "replaced by .gz (each deleted after its .gz lands" in out
        assert "if a write runs out of space): 1 files, 0.6 MB" in out
        assert "  data/archive-core.json (0.6 MB)" in out
        assert "delete before upload (not in the build): 1 files" in out
        assert "  features/status-report/index.html" in out
        assert "remote after deploy:" in out and "(frees " in out
        assert "free space needed at the peak: 0.0 MB (upper bound" in out
        assert remote.log == []


class TestChangedFilesOnly:
    def _build(self, tmp_path):
        repo = tmp_path / "repo"
        return repo, [
            _write(repo, "frontend/app.js", b"app v1"),
            _write(repo, "data/archive-core.json", _big_json("c")),
            _write(repo, "index.html", b"<html>v1</html>"),
        ]

    def _puts(self, remote):
        return sorted(e[1] for e in remote.log if e[0] == "put")

    def test_second_deploy_uploads_only_the_changed_file(self, tmp_path, monkeypatch):
        repo, files = self._build(tmp_path)
        remote = TreeRemote()

        first = _push(monkeypatch, remote, files, repo)

        assert first["ok"] is True
        assert self._puts(remote) == [
            f"{ROOT}/.deploy-manifest.json.tmp",
            f"{ROOT}/data/archive-core.json.gz.tmp",
            f"{ROOT}/frontend/app.js.tmp",
            f"{ROOT}/index.html.tmp",
        ]
        manifest = json.loads(remote.files[f"{ROOT}/.deploy-manifest.json"])
        assert sorted(manifest["files"]) == [
            "data/archive-core.json.gz",
            "frontend/app.js",
            "index.html",
        ]
        assert manifest["files"]["frontend/app.js"]["sha256"] == (
            hashlib.sha256(b"app v1").hexdigest()
        )

        _write(repo, "frontend/app.js", b"app v2")  # same size, new bytes
        remote.log.clear()
        second = _push(monkeypatch, remote, files, repo)

        assert second == {"ok": True, "files_pushed": 1, "error": None}
        assert self._puts(remote) == [
            f"{ROOT}/.deploy-manifest.json.tmp",
            f"{ROOT}/frontend/app.js.tmp",
        ]
        assert remote.files[f"{ROOT}/frontend/app.js"] == b"app v2"
        assert not [e for e in remote.log if e[0] == "remove"]
        manifest = json.loads(remote.files[f"{ROOT}/.deploy-manifest.json"])
        assert manifest["files"]["frontend/app.js"]["sha256"] == (
            hashlib.sha256(b"app v2").hexdigest()
        )

    def test_a_write_outside_the_deploy_is_uploaded_again(self, tmp_path, monkeypatch):
        repo, files = self._build(tmp_path)
        remote = TreeRemote()
        _push(monkeypatch, remote, files, repo)
        # Another writer (the per-record push, a failed deploy) changed the file.
        remote.files[f"{ROOT}/index.html"] = b"<html>edited, longer</html>"
        remote.log.clear()

        result = _push(monkeypatch, remote, files, repo)

        assert result["files_pushed"] == 1
        assert self._puts(remote) == [
            f"{ROOT}/.deploy-manifest.json.tmp",
            f"{ROOT}/index.html.tmp",
        ]

    def test_without_a_manifest_entry_the_remote_bytes_decide(
        self, tmp_path, monkeypatch
    ):
        repo, files = self._build(tmp_path)
        remote = TreeRemote(
            files={
                f"{ROOT}/frontend/app.js": b"app v1",  # same bytes: keep
                f"{ROOT}/index.html": b"<html>v0</html>",  # same size: upload
            },
            dirs={f"{ROOT}/frontend"},
        )

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is True
        assert self._puts(remote) == [
            f"{ROOT}/.deploy-manifest.json.tmp",
            f"{ROOT}/data/archive-core.json.gz.tmp",
            f"{ROOT}/index.html.tmp",
        ]

    def test_a_manifest_match_without_a_modify_time_is_checked(
        self, tmp_path, monkeypatch
    ):
        repo, files = self._build(tmp_path)
        remote = TreeRemote()
        _push(monkeypatch, remote, files, repo)
        # A failed deploy left other bytes of the same size; the listing has
        # no modify time, so the manifest alone cannot prove the file.
        remote.files[f"{ROOT}/index.html"] = b"<html>v9</html>"
        remote.log.clear()

        result = _push(monkeypatch, remote, files, repo)

        assert result["files_pushed"] == 1
        assert remote.files[f"{ROOT}/index.html"] == b"<html>v1</html>"

    def test_a_temporary_read_error_uploads_the_file(self, tmp_path, monkeypatch):
        repo, files = self._build(tmp_path)
        remote = TreeRemote(files={f"{ROOT}/index.html": b"<html>v1</html>"})

        def busy(path, mode="rb"):
            raise ftplib.error_temp("450 Requested file action not taken")

        remote.open = busy

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is True
        assert f"{ROOT}/index.html.tmp" in self._puts(remote)

    def test_a_leftover_manifest_tmp_goes_before_any_upload(
        self, tmp_path, monkeypatch
    ):
        repo, files = self._build(tmp_path)
        manifest_tmp = f"{ROOT}/.deploy-manifest.json.tmp"
        remote = TreeRemote(files={manifest_tmp: b'{"files":'})

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is True
        first_put = min(i for i, e in enumerate(remote.log) if e[0] == "put")
        assert remote.log.index(("remove", manifest_tmp)) < first_put

    def test_a_manifest_that_does_not_fit_does_not_fail_the_deploy(
        self, tmp_path, monkeypatch
    ):
        repo, files = self._build(tmp_path)
        remote = TreeRemote(
            files={f"{ROOT}/old/stale.html": b"x" * 5000}, dirs={f"{ROOT}/old"}
        )
        remote.fail_put = f"{ROOT}/.deploy-manifest.json"

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is True
        assert f"{ROOT}/old/stale.html" not in remote.files
        assert f"{ROOT}/.deploy-manifest.json" not in remote.files

    def test_a_partial_manifest_is_removed(self, tmp_path, monkeypatch):
        repo, files = self._build(tmp_path)
        remote = TreeRemote()
        manifest_tmp = f"{ROOT}/.deploy-manifest.json.tmp"
        put = remote.put

        def partial_then_full(local, path):
            if path == manifest_tmp:
                remote.files[path] = b'{"files":'  # bytes written before 452
                raise ftplib.error_temp("452 No space left on device")
            put(local, path)

        remote.put = partial_then_full

        result = _push(monkeypatch, remote, files, repo)

        assert result["ok"] is True
        assert manifest_tmp not in remote.files

    @pytest.mark.parametrize(
        "rename_error",
        [
            ftplib.error_perm("550 Cannot rename manifest"),
            PermissionError(errno.EACCES, "Cannot rename manifest"),
        ],
        ids=["direct-rename-failure", "fallback-rename-failure"],
    )
    def test_a_manifest_tmp_is_removed_when_rename_fails(
        self, tmp_path, monkeypatch, rename_error
    ):
        repo, files = self._build(tmp_path)
        remote = TreeRemote()
        manifest = f"{ROOT}/.deploy-manifest.json"
        rename = remote.posix_rename

        def reject_manifest_rename(source, target):
            if target == manifest:
                raise rename_error
            rename(source, target)

        monkeypatch.setattr(remote, "posix_rename", reject_manifest_rename)
        monkeypatch.setattr(remote, "rename", reject_manifest_rename)

        result = _push(monkeypatch, remote, files, repo)

        assert result == {"ok": True, "files_pushed": len(files), "error": None}
        assert ("put", f"{manifest}.tmp") in remote.log
        assert f"{manifest}.tmp" not in remote.files.keys()

    def test_dry_run_reports_changed_count_and_bytes(
        self, tmp_path, monkeypatch, capsys
    ):
        repo, files = self._build(tmp_path)
        remote = TreeRemote()
        _push(monkeypatch, remote, files, repo)
        _write(repo, "frontend/app.js", b"app v2")
        remote.log.clear()
        for method in ("put", "remove", "rmdir", "mkdir", "posix_rename"):
            monkeypatch.setattr(remote, method, None)
        monkeypatch.setattr(deploy, "_read_env", _cfg)

        assert deploy._dry_run(files, repo, remote_plan=True) == 0

        out = capsys.readouterr().out
        assert (
            "changed: would upload 1 files, 0.0 MB; unchanged, skipped: 2 files" in out
        )
        assert "delete before upload (not in the build): 0 files" in out
        assert remote.log == []
