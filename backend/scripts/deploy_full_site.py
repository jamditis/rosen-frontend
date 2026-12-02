#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Pillar 3c full-site deploy over verified SFTP or explicit FTPS.

Invoked from `.github/workflows/deploy.yml` on workflow_dispatch. Walks the
hardcoded manifest below and uploads every file through the shared remote
adapter with an atomic temporary-file rename. Files whose remote copy already
matches are skipped (see _unchanged_targets); a full deploy records what it
published in .deploy-manifest.json under the site path. Large compressible assets are
stored as .gz (see submission_runtime/compressed_assets.py); each raw copy is
deleted after its .gz lands, or before it when the host has no space. After
every upload succeeds, remote files under the site path that the build does
not upload are deleted.
It aborts on the first transfer failure (a partial deploy is worse than no
deploy — half the page would resolve to v3.4.0 imports while the other half
stayed on v3.3.0, pinning visitors into a broken half-updated state).

Two distinct env vars on purpose:
  - ROSEN_SFTP_REMOTE_PATH → the per-record `submit-record.yml` data dir
    (.../j/rosen-archive/data)
  - ROSEN_SFTP_SITE_PATH → THIS workflow's site root
    (.../j/rosen-archive)
Separate names so a misconfigured per-record workflow can't accidentally
overwrite anything outside data/.

ROSEN_SFTP_TRANSACTION_PATH names the approved private remote directory for
recoverable recall-pair rollback state. It must sit outside the public site
root and end in `.rosen-archive-transactions`.

SFTP key auth shares sftp_push.py's precedence (key over password). In GitHub
Actions ROSEN_SFTP_KEY_PATH is not a secret: deploy.yml's "Materialize SFTP
private key" step writes the ROSEN_SFTP_KEY_CONTENT secret to a 0600 runner-temp
file and exports ROSEN_SFTP_KEY_PATH, so there is no ROSEN_SFTP_KEY_PATH secret
to look for.

Manifest mirrors DEPLOYMENT.md "Files to deploy". A pytest checks both
directions: every entry must exist on disk, and DEPLOYMENT.md's top-level
list must all appear here.

Usage::

    python backend/scripts/deploy_full_site.py [--dry-run [--remote]]

``--dry-run`` prints the upload plan offline. ``--dry-run --remote`` also lists
the remote site path and reads the deploy manifest (read-only), and prints how
many files and bytes changed and will upload, the files it will delete, the
space it frees, and the free space the upload needs at its peak.

Exit codes:
    0 — success, or --dry-run completed
    1 — transfer failed (partial deploy aborted)
    2 — required env vars missing
"""
from __future__ import annotations

import argparse
import errno
import ftplib
import hashlib
import json
import logging
import os
import shutil
import stat
import sys
import tempfile
from pathlib import Path
from typing import (
    Any,
    Callable,
    Dict,
    Iterable,
    List,
    NamedTuple,
    Optional,
    Sequence,
    Set,
    Tuple,
)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(message)s",
)
logger = logging.getLogger("deploy_full_site")

_BACKEND = Path(__file__).resolve().parents[1]
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

from submission_runtime.record_pages import (  # noqa: E402
    RECORD_SHELL_RE,
    generate_record_pages,
)
from submission_runtime import compressed_assets, remote_transfer  # noqa: E402


# ---------- Manifest --------------------------------------------------------

# Mirrors DEPLOYMENT.md "Files to deploy". Drift-checked by
# backend/tests/test_deploy_full_site.py::TestDeploymentMdAlignment.

_DEPLOY_FILES: Tuple[str, ...] = (
    "index.html",
    "sw.js",  # root-scope bridge; imports frontend/sw.js
    "favicon.ico",
    "favicon.svg",  # SVG favicon referenced by index.html, the FAQ, and dataviz
    "og-image.png",  # social card referenced by the OG/Twitter meta tags
    "shared-styles.css",
    "version.json",
    "metadata.json",
    ".htaccess",
    "ADDING-RECORDS.md",
    # Shared Tailwind build for the standalone data visualization tool. It sits
    # at tools/active/, one level above the deployed tool dir, so the dir walk
    # below never reaches it; dataviz loads it as ../tailwind.css.
    "tools/active/tailwind.css",
)

_DEPLOY_DIRS: Tuple[str, ...] = (
    "r",  # generated metadata shells for ?record= deep links
    'frontend',  # fmt: skip
    "dissertation",
    "faq",
    "dissertation-launch",
    "features/shared",
    # fmt: off
    'features/winer-method',
    'features/participate',
    # fmt: on
    "tools/active/dataviz",
    "data/feeds",
)

# Retired routes and files (dissertation/comparison, concepts, context,
# excerpts, glossary, timeline; features/status-report; the internal
# tools/active/dataexplorer prototype; frontend/components/RiverOfNews.js) are
# absent from this manifest. A full deploy removes every remote file under the
# site path that the build does not upload, so no separate prune list exists.

# features/making-of is intentionally omitted. That page is a draft pending
# curator sign-off, and its handoff chapter carries approval-gated disclosures,
# so it is held out of the manifest to keep a routine full-site deploy from
# publishing it early. On sign-off: add 'features/making-of' here and to
# DEPLOYMENT.md, and exclude its og-image.html render template (a build-time
# social card, not a browsable page) via _EXCLUDE_NAMES.

_DEPLOY_DATA_FILES: Tuple[str, ...] = (
    "data/archive-core.json",
    "data/archive-data.json",
    "data/archive-details.json",
    "data/archive-entities.json",
    "data/archive-analytics.json",
    "data/search-index.json",  # prebuilt MiniSearch full-text index, loaded lazily on first search, issue 276
    "data/social-search-index.json",  # social-body MiniSearch index, loaded lazily on first search, issue 669
    # Similar-in-theme artifact pair. Upload the binary first and its hash-bound
    # sidecar second so the live index never advertises bytes that are not present.
    "data/archive-embeddings.bin",
    "data/archive-embeddings.json",
    # Meaning-search vectors for social posts. Keep each binary immediately
    # before its hash-bound sidecar.
    "data/archive-social-embeddings.bin",
    "data/archive-social-embeddings.json",
    # Fixed public-safe relationship shards. Upload the manifest last so it
    # never points a reader at a shard that has not uploaded yet. Issue 807.
    "data/relationship-adjacency-0.json",
    "data/relationship-adjacency-1.json",
    "data/relationship-adjacency-2.json",
    "data/relationship-adjacency-3.json",
    "data/relationship-adjacency-4.json",
    "data/relationship-adjacency-5.json",
    "data/relationship-adjacency-6.json",
    "data/relationship-adjacency-7.json",
    "data/relationship-adjacency-8.json",
    "data/relationship-adjacency-9.json",
    "data/relationship-adjacency-a.json",
    "data/relationship-adjacency-b.json",
    "data/relationship-adjacency-c.json",
    "data/relationship-adjacency-d.json",
    "data/relationship-adjacency-e.json",
    "data/relationship-adjacency-f.json",
    "data/relationship-adjacency-manifest.json",
    "data/wiki-seed.json",
    "data/schema.json",  # data dictionary; linked from the open-data download UI
    "data/SCHEMA.md",  # human-readable data guide; linked from participation/open-data UI
    "data/eras.js",  # canonical era taxonomy imported by the frontend
)

_RECALL_ARTIFACT_PAIR: Tuple[str, str] = (
    "data/archive-embeddings.bin",
    "data/archive-embeddings.json",
)
_SOCIAL_RECALL_ARTIFACT_PAIR: Tuple[str, str] = (
    "data/archive-social-embeddings.bin",
    "data/archive-social-embeddings.json",
)
_RECALL_ARTIFACT_PAIRS: Tuple[Tuple[str, str], ...] = (
    _RECALL_ARTIFACT_PAIR,
    _SOCIAL_RECALL_ARTIFACT_PAIR,
)
# Public-path transaction files of an older pair publisher. The pair publish
# reads them to restore an interrupted pair, so the deploy never removes them
# before it.
_PAIR_TRANSACTION_FILES: frozenset = frozenset(
    f"{member}{suffix}"
    for pair in _RECALL_ARTIFACT_PAIRS
    for member in pair
    for suffix in (".pair-tmp", ".pair-backup", ".pair-backup-tmp", ".pair-restore-tmp")
)

# Walking _DEPLOY_DIRS, prune these.
_EXCLUDE_NAMES: frozenset = frozenset({"__pycache__", ".DS_Store", ".gitkeep"})
_EXCLUDE_SUFFIXES: Tuple[str, ...] = (".pyc", ".test.js", ".spec.js", ".csv")

# Entry-point files that must upload AFTER everything else they reference.
# Atomic per-file rename protects each file individually, but cross-file
# consistency needs ordering: a visitor mid-deploy must never load a new
# index.html pointing at ?v=3.4.0/App.js while App.js is still serving v3.3.0
# content. CDNs will cache the stale-under-new-URL pair until TTL expiry.
#
# Order within the tuple is earliest-flips-first:
#   index.html      — the page itself. It flips first in this group; the JS/CSS
#     bundle it references already uploaded in the dir walk above, so index.html
#     plus that bundle are all live before sw.js flips.
#   frontend/sw.js  — flips AFTER index.html. On install the worker PRECACHES
#     index.html and the JS/CSS bundle (cache.add) and then serves .html/.js/.css
#     cache-first, so it snapshots whatever is live at install time. If sw.js
#     flipped first, a client that registered the new worker before index.html
#     renamed would precache the OLD index.html and pin it under the new
#     CACHE_VERSION until the next deploy. Flipping sw.js last among precached
#     files makes the new worker snapshot an all-new tree — that is what its
#     CACHE_VERSION bump fixes (the #430 stale-deploy class) without trading it
#     for a stale-HTML pin.
#   sw.js           — the stable root-scope bridge that imports frontend/sw.js.
#     It flips after both files it connects so an update can never install from
#     a half-updated pair.
#   version.json    — the refresh signal; not precached (served network-first),
#     so it flips LAST as the least-harmful stale state: a client racing the
#     final rename pins the old version.json (a missed update nudge) rather than
#     any asset the worker would cache.
# Written under the site path at the end of a full deploy: for each target,
# its remote size and modify time as listed and its sha256. The next deploy
# skips a file when all three still match and the modify time is known
# (_unchanged_targets), so a write by anything else (a failed deploy, the
# per-record data push) changes the size or modify time and is caught.
_DEPLOY_MANIFEST = ".deploy-manifest.json"

_ENTRY_POINTS: Tuple[str, ...] = (
    "index.html",
    "frontend/sw.js",
    "sw.js",
    "version.json",
)


# ---------- Config ----------------------------------------------------------


def _read_env() -> Optional[Dict[str, Any]]:
    """Return transfer config from env, or None when required vars are missing.

    Mirrors backend/submission_runtime/sftp_push.py:_read_env but reads
    ROSEN_SFTP_SITE_PATH (the full-site root) instead of the data-only
    ROSEN_SFTP_REMOTE_PATH.
    """
    host = os.environ.get("ROSEN_SFTP_HOST", "").strip()
    user = os.environ.get("ROSEN_SFTP_USER", "").strip()
    site_path = os.environ.get("ROSEN_SFTP_SITE_PATH", "").strip()
    transaction_path = os.environ.get("ROSEN_SFTP_TRANSACTION_PATH", "").strip()
    password = os.environ.get("ROSEN_SFTP_PASSWORD", "")
    key_path = os.environ.get("ROSEN_SFTP_KEY_PATH", "").strip()
    protocol = remote_transfer.normalize_protocol(
        os.environ.get("ROSEN_TRANSFER_PROTOCOL", "sftp")
    )

    has_auth = bool(password) if protocol == "ftps" else bool(password or key_path)
    if not (host and user and site_path and has_auth):
        return None

    try:
        default_port = "21" if protocol == "ftps" else "22"
        port = int(os.environ.get("ROSEN_SFTP_PORT") or default_port)
    except (TypeError, ValueError) as exc:
        raise ValueError("ROSEN_SFTP_PORT must be an integer") from exc

    return {
        "protocol": protocol,
        "host": host,
        "port": port,
        "user": user,
        "site_path": site_path.rstrip("/"),
        "transaction_path": transaction_path.rstrip("/") or None,
        "password": password or None,
        "key_path": key_path or None,
        "key_passphrase": os.environ.get("ROSEN_SFTP_KEY_PASSPHRASE") or None,
        "known_hosts": os.environ.get(
            "ROSEN_SFTP_KNOWN_HOSTS", str(Path.home() / ".ssh" / "known_hosts")
        ),
    }


# ---------- File collection -------------------------------------------------


def _is_excluded(path: Path) -> bool:
    if path.name in _EXCLUDE_NAMES:
        return True
    for suffix in _EXCLUDE_SUFFIXES:
        if path.name.endswith(suffix):
            return True
    return False


def collect_local_files(
    repo_root: Path,
    top_files: Iterable[str] = _DEPLOY_FILES,
    dirs: Iterable[str] = _DEPLOY_DIRS,
    data_files: Iterable[str] = _DEPLOY_DATA_FILES,
    entry_points: Iterable[str] = _ENTRY_POINTS,
) -> List[Path]:
    """Walk the manifest and return every file to upload, ordered so that
    each HTML entry point follows its dependencies. Generated record shells
    come after assets/data, followed by the global app entry points LAST.

    Skips entries that don't exist on disk (the existence tests catch
    those at PR time — at deploy time we keep going so a missing optional
    file doesn't block the rest of the push).

    The entry-points-last ordering is the cross-file consistency hinge for
    version-bump deploys: see the _ENTRY_POINTS comment for why.
    """
    # Normalize iterables because dirs and data_files are each consumed in two
    # passes. This preserves support for callers that provide generators rather
    # than tuples.
    dirs = tuple(dirs)
    data_files = tuple(data_files)
    files: List[Path] = []
    seen: Set[Path] = set()
    declared_entry_points = tuple(entry_points)
    resolved_repo_root = repo_root.resolve()

    def _deployable_file(path: Path) -> bool:
        if path.is_symlink() or not path.is_file():
            return False
        try:
            path.resolve().relative_to(resolved_repo_root)
        except ValueError:
            return False
        return True

    # Every deployed standalone page gets dependency-first semantics without a
    # second hand-maintained manifest. Directories are walked normally, but
    # nested index.html files are held until all deployed dirs/data have landed.
    # This covers dissertation/, faq/, tools/, and features/ uniformly as their
    # versioned surfaces evolve. Generated r/*.html shells keep their dedicated
    # ordering below because they depend on the global frontend and archive data.
    standalone_entry_points = tuple(
        sorted(
            path.relative_to(repo_root).as_posix()
            for relpath in dirs
            if relpath.rstrip("/") != "r" and not (repo_root / relpath).is_symlink()
            for path in (repo_root / relpath).rglob("index.html")
            if _deployable_file(path)
        )
    )
    record_entry_points = tuple(
        sorted(
            path.relative_to(repo_root).as_posix()
            for relpath in dirs
            if relpath.rstrip("/") == "r" and not (repo_root / relpath).is_symlink()
            for path in (repo_root / relpath).glob("*.html")
            if _deployable_file(path) and RECORD_SHELL_RE.fullmatch(path.name)
        )
    )
    entry_set = (
        set(declared_entry_points)
        | set(standalone_entry_points)
        | set(record_entry_points)
    )

    def _add(p: Path) -> None:
        if not _deployable_file(p):
            return
        rp = p.resolve()
        if rp not in seen:
            seen.add(rp)
            files.append(p)

    # First: every top-level deploy file EXCEPT entry points.
    for relpath in top_files:
        if relpath in entry_set:
            continue
        p = repo_root / relpath
        if _deployable_file(p):
            _add(p)

    # Shared JavaScript modules under data/ must exist before the frontend files
    # that import them flip live. Other data files stay after the directory walk
    # so this only changes ordering for runtime module dependencies.
    for relpath in data_files:
        if not relpath.endswith(".js"):
            continue
        p = repo_root / relpath
        if _deployable_file(p):
            _add(p)

    for relpath in dirs:
        d = repo_root / relpath
        if d.is_symlink() or not d.is_dir():
            continue
        for sub in sorted(d.rglob("*")):
            if _deployable_file(sub) and not _is_excluded(sub):
                # Also prune anything under an excluded-dir name anywhere
                # in the path (e.g. frontend/foo/__pycache__/bar.pyc).
                if any(part in _EXCLUDE_NAMES for part in sub.parts):
                    continue
                # Entry points living inside a walked dir (e.g. frontend/sw.js)
                # are appended LAST for cross-file consistency; skip them here so
                # _add()'s dedup doesn't pin them to this early walk position.
                if sub.relative_to(repo_root).as_posix() in entry_set:
                    continue
                _add(sub)

    for relpath in data_files:
        p = repo_root / relpath
        if _deployable_file(p):
            _add(p)

    # Standalone entry points flip only after every walked dependency and data
    # file is live. The global app/SW/version entry points retain their declared
    # absolute-last ordering after the standalone pages.
    for relpath in standalone_entry_points:
        p = repo_root / relpath
        if _deployable_file(p):
            _add(p)

    # Record shells reference the global frontend and archive data. Flip them
    # only after those dependencies, but before the root app/SW/version group.
    for relpath in record_entry_points:
        p = repo_root / relpath
        if _deployable_file(p):
            _add(p)

    # LAST: global entry points, in the order declared.
    for relpath in declared_entry_points:
        p = repo_root / relpath
        if _deployable_file(p):
            _add(p)

    return files


# ---------- Remote upload ---------------------------------------------------


def _ensure_remote_dir(sftp, remote_dir: str, cache: Set[str]) -> None:
    """Remote `mkdir -p`. Walks remote_dir segment by segment, creating
    missing dirs. Caches successful dirs so the next 50 files in the
    same dir don't re-stat it 50 times."""
    if remote_dir in cache or remote_dir in ("", "/"):
        return
    parent = remote_dir.rsplit("/", 1)[0]
    if parent and parent != remote_dir:
        _ensure_remote_dir(sftp, parent, cache)
    try:
        sftp.stat(remote_dir)
    except IOError:
        try:
            sftp.mkdir(remote_dir)
        except IOError as exc:
            # Race or already-exists: re-stat to confirm and move on.
            try:
                sftp.stat(remote_dir)
            except IOError:
                raise exc
    cache.add(remote_dir)


def _remote_exists(remote, path: str) -> bool:
    try:
        remote.stat(path)
        return True
    except IOError as exc:
        if getattr(exc, "errno", None) == errno.ENOENT:
            return False
        raise


def _remove_remote_if_exists(remote, path: str) -> None:
    if not _remote_exists(remote, path):
        return
    try:
        remote.remove(path)
    except IOError as exc:
        if getattr(exc, "errno", None) != errno.ENOENT:
            raise


def _copy_remote_file(remote, source: str, target: str) -> None:
    """Copy one remote file without moving its live source path."""
    with tempfile.NamedTemporaryFile() as local_copy:
        with remote.open(source, "rb") as remote_source:
            shutil.copyfileobj(remote_source, local_copy)
        local_copy.flush()
        remote.put(local_copy.name, target)


def _local_file_digest(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for chunk in iter(lambda: source.read(64 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _remote_file_digest(remote, path: str) -> str:
    digest = hashlib.sha256()
    with remote.open(path, "rb") as source:
        for chunk in iter(lambda: source.read(64 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _remote_sidecar_binds_digest(
    remote,
    sidecar_path: str,
    binary_digest: str,
) -> bool:
    try:
        with remote.open(sidecar_path, "rb") as source:
            sidecar = json.load(source)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return False
    expected_digest = sidecar.get("binarySha256") if isinstance(sidecar, dict) else None
    return isinstance(expected_digest, str) and expected_digest.lower() == binary_digest


def _replace_remote_file(remote, source: str, target: str) -> None:
    """Replace target atomically, with a safe absent-target fallback.

    An ordinary rename is safe only when no destination exists. A live target
    is never removed if the server rejects atomic rename-over-existing.
    """
    target_exists = _remote_exists(remote, target)
    try:
        remote.posix_rename(source, target)
    except (IOError, AttributeError):
        if target_exists:
            raise
        remote.rename(source, target)


def _publish_recall_artifact_pair(
    remote,
    local_by_relpath: Dict[str, Path],
    cfg: Dict[str, Any],
    dir_cache: Set[str],
    artifact_pair: Tuple[str, str] = _RECALL_ARTIFACT_PAIR,
) -> None:
    """Publish the hash-bound binary and sidecar as one rollback-safe unit."""
    transaction_root = cfg.get("transaction_path")
    entries = []
    for relpath in artifact_pair:
        local = local_by_relpath[relpath]
        final = remote_transfer.scoped_archive_child(cfg["site_path"], relpath)
        name = Path(relpath).name
        entries.append(
            {
                "relpath": relpath,
                "local": local,
                "final": final,
                "tmp": f"{final}.pair-tmp",
                # Read and remove these public paths only for compatibility with
                # transactions created by older deploy code.
                "legacy_backup": f"{final}.pair-backup",
                "legacy_backup_tmp": f"{final}.pair-backup-tmp",
                "legacy_restore_tmp": f"{final}.pair-restore-tmp",
                "private_backup": (
                    remote_transfer.scoped_archive_child(
                        transaction_root, f"{name}.pair-backup"
                    )
                    if transaction_root
                    else None
                ),
                "private_backup_tmp": (
                    remote_transfer.scoped_archive_child(
                        transaction_root, f"{name}.pair-backup-tmp"
                    )
                    if transaction_root
                    else None
                ),
                "private_restore_tmp": (
                    remote_transfer.scoped_archive_child(
                        transaction_root, f"{name}.pair-restore-tmp"
                    )
                    if transaction_root
                    else None
                ),
            }
        )

    local_digests = tuple(_local_file_digest(entry["local"]) for entry in entries)

    # A byte-identical pair needs no rollback storage. Check the public pair
    # before the first access to the configured private transaction root.
    for entry in entries:
        _ensure_remote_dir(remote, entry["final"].rsplit("/", 1)[0], dir_cache)
        entry["final_exists"] = _remote_exists(remote, entry["final"])
        entry["legacy_backup_exists"] = _remote_exists(remote, entry["legacy_backup"])
    has_legacy_backups = any(entry["legacy_backup_exists"] for entry in entries)
    if all(entry["final_exists"] for entry in entries):
        final_digests = tuple(
            _remote_file_digest(remote, entry["final"]) for entry in entries
        )
        if final_digests == local_digests:
            for entry in entries:
                for legacy_path in (
                    entry["tmp"],
                    entry["legacy_backup"],
                    entry["legacy_backup_tmp"],
                    entry["legacy_restore_tmp"],
                ):
                    _remove_remote_if_exists(remote, legacy_path)
            return

    # With no public member and no legacy backup, this is a first publication.
    # Private rollback state cannot be needed because no live pair was changed.
    probe_private_root = bool(
        any(entry["final_exists"] for entry in entries) or has_legacy_backups
    )
    private_root_exists = bool(
        transaction_root
        and probe_private_root
        and _remote_exists(remote, transaction_root)
    )

    def ensure_private_root() -> None:
        nonlocal private_root_exists
        if not transaction_root:
            raise RuntimeError(
                "ROSEN_SFTP_TRANSACTION_PATH is required to replace the "
                "existing recall artifact pair"
            )
        if not private_root_exists:
            remote.mkdir(transaction_root)
            private_root_exists = True

    def scratch_paths(entry) -> List[str]:
        paths = [
            entry["tmp"],
            entry["legacy_backup_tmp"],
            entry["legacy_restore_tmp"],
        ]
        if private_root_exists:
            paths.extend(
                [
                    entry["private_backup_tmp"],
                    entry["private_restore_tmp"],
                ]
            )
        return paths

    # Inspect both members before changing either one. Recover an interrupted
    # transaction from the configured private root, while still accepting and
    # removing backup files left by the older public-path implementation.
    for entry in entries:
        entry["private_backup_exists"] = bool(
            private_root_exists and _remote_exists(remote, entry["private_backup"])
        )

    has_private_backups = any(entry["private_backup_exists"] for entry in entries)
    if has_legacy_backups and has_private_backups:
        raise RuntimeError("multiple recall artifact backup locations found")

    if has_private_backups:
        backup_key = "private_backup"
        backup_exists_key = "private_backup_exists"
        restore_key = "private_restore_tmp"
    else:
        backup_key = "legacy_backup"
        backup_exists_key = "legacy_backup_exists"
        # Legacy public backups are read in place, but all newly created
        # recovery files still belong in the private transaction directory.
        restore_key = "private_restore_tmp"

    backup_entries = [entry for entry in entries if entry[backup_exists_key]]
    if backup_entries:
        missing_finals = [entry for entry in entries if not entry["final_exists"]]
        if len(backup_entries) == len(entries):
            if not missing_finals:
                final_digests = tuple(
                    _remote_file_digest(remote, entry["final"]) for entry in entries
                )
                backup_digests = tuple(
                    _remote_file_digest(remote, entry[backup_key]) for entry in entries
                )
                # The hash-bound live pair is the durable commit record. If it
                # is valid, retained backups are cleanup state from a publish
                # that completed before the process stopped.
                live_pair_is_committed = _remote_sidecar_binds_digest(
                    remote,
                    entries[1]["final"],
                    final_digests[0],
                )
                if live_pair_is_committed or final_digests in (
                    backup_digests,
                    local_digests,
                ):
                    restore_entries = []
                else:
                    restore_entries = backup_entries
            else:
                restore_entries = backup_entries
        elif not missing_finals:
            # The process stopped while preparing backups or cleaning them
            # after a complete publish. The public pair is already complete.
            restore_entries = []
        elif (
            has_legacy_backups
            and len(missing_finals) == 1
            and missing_finals[0][backup_exists_key]
        ):
            # Compatibility with the previous move-based backup transaction.
            restore_entries = missing_finals
        else:
            raise RuntimeError("cannot restore incomplete recall artifact backup pair")

        if restore_entries:
            ensure_private_root()
        for entry in restore_entries:
            _remove_remote_if_exists(remote, entry[restore_key])
            _copy_remote_file(remote, entry[backup_key], entry[restore_key])
        for entry in restore_entries:
            _replace_remote_file(remote, entry[restore_key], entry["final"])
        for entry in backup_entries:
            _remove_remote_if_exists(remote, entry[backup_key])
        for entry in entries:
            entry["final_exists"] = _remote_exists(remote, entry["final"])

    for entry in entries:
        for transaction_path in scratch_paths(entry):
            _remove_remote_if_exists(remote, transaction_path)

    existing_entries = [entry for entry in entries if entry["final_exists"]]
    if len(existing_entries) == len(entries):
        final_digests = tuple(
            _remote_file_digest(remote, entry["final"]) for entry in entries
        )
        if final_digests == local_digests:
            return
        ensure_private_root()
    elif existing_entries:
        # An interrupted first publication has no previous complete pair to
        # preserve. Remove its orphan so the absent-target path can retry.
        for entry in existing_entries:
            _remove_remote_if_exists(remote, entry["final"])
            entry["final_exists"] = False

    if private_root_exists:
        for entry in entries:
            for transaction_path in (
                entry["private_backup"],
                entry["private_backup_tmp"],
                entry["private_restore_tmp"],
            ):
                _remove_remote_if_exists(remote, transaction_path)

    for entry in entries:
        remote.put(str(entry["local"]), entry["tmp"])

    backed_up = []
    published = []
    try:
        for entry in entries:
            if entry["final_exists"]:
                _copy_remote_file(remote, entry["final"], entry["private_backup_tmp"])
                _replace_remote_file(
                    remote, entry["private_backup_tmp"], entry["private_backup"]
                )
                backed_up.append(entry)

        for entry in entries:
            _replace_remote_file(remote, entry["tmp"], entry["final"])
            published.append(entry)
    except Exception as publish_error:
        rollback_errors = []
        restorable = []
        for entry in backed_up:
            try:
                final_matches_backup = _remote_exists(
                    remote, entry["final"]
                ) and _remote_file_digest(
                    remote, entry["final"]
                ) == _remote_file_digest(
                    remote, entry["private_backup"]
                )
                if final_matches_backup:
                    continue
                _remove_remote_if_exists(remote, entry["private_restore_tmp"])
                _copy_remote_file(
                    remote, entry["private_backup"], entry["private_restore_tmp"]
                )
                restorable.append(entry)
            except Exception as exc:  # best-effort rollback, reported below
                rollback_errors.append(exc)
        for entry in restorable:
            try:
                _replace_remote_file(
                    remote, entry["private_restore_tmp"], entry["final"]
                )
            except Exception as exc:  # best-effort rollback, reported below
                rollback_errors.append(exc)
        for entry in published:
            if entry not in backed_up:
                try:
                    _remove_remote_if_exists(remote, entry["final"])
                except Exception as exc:
                    rollback_errors.append(exc)
        for entry in entries:
            for transaction_path in scratch_paths(entry):
                try:
                    _remove_remote_if_exists(remote, transaction_path)
                except Exception as exc:
                    rollback_errors.append(exc)
        if not rollback_errors:
            for entry in entries:
                try:
                    _remove_remote_if_exists(remote, entry["private_backup"])
                except Exception as exc:
                    rollback_errors.append(exc)
                    break
        if rollback_errors:
            raise RuntimeError(
                f"{publish_error}; recall artifact rollback also failed: "
                f"{rollback_errors[0]}"
            ) from publish_error
        raise

    for entry in backed_up:
        _remove_remote_if_exists(remote, entry["private_backup"])


# ---------- Stored form and remote plan --------------------------------------

# Entry points are small and flip in a fixed order. The recall pairs stay raw
# because the pair publisher reads the live sidecar by its own name.
_KEEP_RAW: frozenset = frozenset(
    {*_ENTRY_POINTS, *(member for pair in _RECALL_ARTIFACT_PAIRS for member in pair)}
)


def plan_uploads(
    files: List[Path], repo_root: Path, staging_dir: Path
) -> List[Tuple[str, Path]]:
    """Return (remote relpath, local source) for each file, in upload order.

    A qualifying asset is stored as ``<relpath>.gz`` from ``staging_dir``; the
    archive .htaccess serves it at the original URL.
    """
    uploads: List[Tuple[str, Path]] = []
    for local in files:
        rel = local.relative_to(repo_root).as_posix()
        packed = None
        if rel not in _KEEP_RAW:
            packed = compressed_assets.compressed_copy(local, rel, staging_dir)
        uploads.append((f"{rel}.gz", packed) if packed else (rel, local))
    return uploads


def list_remote_tree(
    remote, site_path: str, mtimes: Optional[Dict[str, Optional[int]]] = None
) -> Tuple[Dict[str, int], Set[str], Set[str]]:
    """List the site path: files (relpath -> bytes), directories, other entries.

    Only ``listdir_attr`` is called, so the dry run can pass a list-only remote.
    Symlinks and other special entries are reported and never followed. When
    ``mtimes`` is given it receives each file's modify time (None if unknown).
    """
    files: Dict[str, int] = {}
    dirs: Set[str] = set()
    others: Set[str] = set()
    pending = [""]
    while pending:
        rel = pending.pop()
        path = (
            remote_transfer.scoped_archive_child(site_path, rel) if rel else site_path
        )
        for entry in remote.listdir_attr(path):
            if entry.filename in (".", ".."):
                continue
            child = f"{rel}/{entry.filename}" if rel else entry.filename
            if stat.S_ISDIR(entry.st_mode):
                dirs.add(child)
                pending.append(child)
            elif stat.S_ISREG(entry.st_mode):
                files[child] = int(getattr(entry, "st_size", 0) or 0)
                if mtimes is not None:
                    mtime = getattr(entry, "st_mtime", None)
                    mtimes[child] = int(mtime) if mtime is not None else None
            else:
                others.add(child)
    return files, dirs, others


def _read_deploy_manifest(
    remote, site: str, remote_files: Dict[str, int]
) -> Dict[str, Any]:
    """Return the last full deploy's file entries, or {} when none is usable."""
    if _DEPLOY_MANIFEST not in remote_files:
        return {}
    path = remote_transfer.scoped_archive_child(site, _DEPLOY_MANIFEST)
    try:
        with remote.open(path, "rb") as source:
            data = json.load(source)
    except (OSError, ftplib.Error, ValueError) as exc:
        logger.warning(f"Ignoring unreadable deploy manifest: {exc}")
        return {}
    entries = data.get("files") if isinstance(data, dict) else None
    return entries if isinstance(entries, dict) else {}


def _unchanged_targets(
    remote,
    site: str,
    uploads: List[Tuple[str, Path]],
    remote_files: Dict[str, int],
    remote_mtimes: Dict[str, Optional[int]],
    manifest: Dict[str, Any],
    digests: Dict[str, str],
) -> Set[str]:
    """Return the targets whose remote copy already holds the local bytes.

    The sizes must match. Then a manifest entry whose size, known modify time
    and sha256 all still match proves it. Otherwise the remote file is read
    and hashed; reading never uses host disk. A recall pair is skipped only
    as a whole.
    """
    same: Set[str] = set()
    for target, local in uploads:
        size = local.stat().st_size
        if remote_files.get(target) != size:
            continue
        mtime = remote_mtimes.get(target)
        entry = manifest.get(target)
        if (
            mtime is not None
            and isinstance(entry, dict)
            and entry.get("size") == size
            and entry.get("mtime") == mtime
            and entry.get("sha256") == digests[target]
        ):
            same.add(target)
            continue
        try:
            path = remote_transfer.scoped_archive_child(site, target)
            if _remote_file_digest(remote, path) == digests[target]:
                same.add(target)
        except (OSError, ftplib.Error) as exc:  # FTPS 4xx is ftplib.error_temp
            logger.warning(f"Cannot read remote {target}, uploading it: {exc}")
    for pair in _RECALL_ARTIFACT_PAIRS:
        if not all(member in same for member in pair):
            same.difference_update(pair)
    return same


def _write_deploy_manifest(
    remote,
    site: str,
    uploads: List[Tuple[str, Path]],
    digests: Dict[str, str],
    staging: Path,
    dir_cache: Set[str],
) -> None:
    """Record each target as the host now lists it, for the next deploy."""
    mtimes: Dict[str, Optional[int]] = {}
    remote_files, _, _ = list_remote_tree(remote, site, mtimes)
    entries = {
        target: {
            "size": remote_files[target],
            "mtime": mtimes.get(target),
            "sha256": digests[target],
        }
        for target, local in uploads
        if remote_files.get(target) == local.stat().st_size
    }
    local = staging / _DEPLOY_MANIFEST
    local.write_text(json.dumps({"files": entries}, sort_keys=True))
    _upload_one(
        remote,
        local,
        remote_transfer.scoped_archive_child(site, _DEPLOY_MANIFEST),
        dir_cache,
    )


class RemotePlan(NamedTuple):
    """What a deploy deletes and how much space it uses, in push order."""

    replaced: List[str]
    delete_first: List[str]
    delete_after: List[str]
    remove_dirs: List[str]
    current_bytes: int
    upload_bytes: int
    final_bytes: int
    peak_extra_bytes: int


def _operations(
    uploads: List[Tuple[str, Path]], replaced: List[str]
) -> List[Tuple[str, str]]:
    """Order uploads and deletes so no URL goes unserved on the normal path.

    When raw files are replaced by stored .gz files, the new .htaccess uploads
    first, then each .gz (largest raw first) followed by the delete of its raw
    copy. If any upload runs out of space, push_files frees remote bytes the
    deploy replaces anyway before retrying (_write_or_free_space).
    """
    targets = [target for target, _ in uploads]
    done: Set[str] = set()
    ops: List[Tuple[str, str]] = []
    if replaced and ".htaccess" in targets:
        ops.append(("upload", ".htaccess"))
        done.add(".htaccess")
    for raw in replaced:
        if f"{raw}.gz" in targets:  # else its .gz is already on the host
            ops.append(("upload", f"{raw}.gz"))
            done.add(f"{raw}.gz")
        ops.append(("delete", raw))
    ops.extend(("upload", target) for target in targets if target not in done)
    return ops


def _is_no_space(exc: BaseException) -> bool:
    """FTPS reports a full disk as 452; SFTP and local errors use ENOSPC."""
    message = str(exc).lower()
    return (
        getattr(exc, "errno", None) == errno.ENOSPC
        or message.startswith("452")
        or "no space left" in message
    )


def _write_or_free_space(
    remote,
    site: str,
    write: Callable[[], None],
    targets: Sequence[str],
    need: int,
    reclaim: List[str],
    sizes: Dict[str, int],
) -> None:
    """Run one write; on a full disk free remote bytes and retry.

    ``reclaim`` lists the remote files whose current copies this deploy
    overwrites or deletes anyway, largest first, and ``sizes`` their sizes.
    Before each retry the write's own old copies (its targets, or the other
    stored form of the same asset) go first, then the largest others, until the freed bytes
    cover ``need``. A freed URL is unserved until its new copy lands
    (accepted, Joe, Dec. 1, 2026: a static archive whose every file we hold).
    """
    own = {
        *targets,
        *(t[: -len(".gz")] if t.endswith(".gz") else f"{t}.gz" for t in targets),
    }
    while True:
        try:
            write()
            break
        except Exception as exc:
            if not _is_no_space(exc):
                raise
            victims = [rel for rel in reclaim if rel in own]
            others = [rel for rel in reclaim if rel not in own]
            while others and sum(sizes[rel] for rel in victims) < need:
                victims.append(others.pop(0))
            if not victims:
                raise
            for rel in victims:
                logger.warning(
                    f"No space for {targets[0]}; removing {rel} first and retrying"
                )
                _remove_remote_if_exists(
                    remote, remote_transfer.scoped_archive_child(site, rel)
                )
                reclaim.remove(rel)
    for rel in targets:  # now the new copy, never to be freed
        if rel in reclaim:
            reclaim.remove(rel)


def plan_remote(
    uploads: List[Tuple[str, Path]],
    remote_files: Dict[str, int],
    remote_dirs: Set[str],
    remote_others: Set[str],
    prune: bool,
    keep: Iterable[str] = (),
) -> RemotePlan:
    """Plan deletes and simulate disk use for one deploy.

    ``uploads`` holds only the files that will be written. ``keep`` names the
    remote files the build still owns without writing them (unchanged targets
    and the deploy manifest), so they are never deleted.
    """
    sizes = {target: local.stat().st_size for target, local in uploads}
    targets = set(sizes) | set(keep)
    replaced = sorted(
        (
            target[: -len(".gz")]
            for target in targets
            if target.endswith(".gz")
            and target[: -len(".gz")] in remote_files
            and target[: -len(".gz")] not in targets
        ),
        key=lambda rel: (-remote_files[rel], rel),
    )
    first = set(replaced)
    delete_first: List[str] = []
    delete_after: List[str] = []
    remove_dirs: List[str] = []
    if prune:
        # A .gz whose asset now ships raw serves its URL until the raw copy
        # lands, and pair transaction files serve the pair publish.
        held = _PAIR_TRANSACTION_FILES | {f"{target}.gz" for target in targets}
        gone = sorted(
            rel for rel in remote_files if rel not in targets and rel not in first
        )
        delete_first = [rel for rel in gone if rel not in held]
        delete_after = [rel for rel in gone if rel in held]
        remaining = (set(remote_files) - first - set(gone)) | targets | remote_others
        remove_dirs = sorted(
            (
                directory
                for directory in remote_dirs
                if not any(path.startswith(f"{directory}/") for path in remaining)
            ),
            key=lambda directory: (-directory.count("/"), directory),
        )

    state = dict(remote_files)
    current = sum(state.values())
    # Files the build does not ship go before the first upload.
    for rel in delete_first:
        state.pop(rel)
    used = peak = sum(state.values())
    pair_of = {member: pair for pair in _RECALL_ARTIFACT_PAIRS for member in pair}
    for op, rel in _operations(uploads, replaced):
        if op == "delete":
            used -= state.pop(rel, 0)
            continue
        members = pair_of.get(rel, (rel,))
        if any(member not in sizes for member in members):
            members = (rel,)
        if rel in pair_of and members[0] != rel:
            continue  # the pair moved as one unit at its first member
        # New copies land beside the old ones; a pair also backs up its old
        # members before the swap.
        extra = sum(sizes[m] for m in members)
        if len(members) > 1:
            extra += sum(state.get(m, 0) for m in members)
        peak = max(peak, used + extra)
        for member in members:
            used += sizes[member] - state.get(member, 0)
            state[member] = sizes[member]
    return RemotePlan(
        replaced=replaced,
        delete_first=delete_first,
        delete_after=delete_after,
        remove_dirs=remove_dirs,
        current_bytes=current,
        upload_bytes=sum(sizes.values()),
        final_bytes=used - sum(remote_files[rel] for rel in delete_after),
        peak_extra_bytes=max(0, peak - current),
    )


def _upload_one(remote, local: Path, remote_final: str, dir_cache: Set[str]) -> None:
    remote_tmp = f"{remote_final}.tmp"
    _ensure_remote_dir(remote, remote_final.rsplit("/", 1)[0], dir_cache)
    try:
        remote.put(str(local), remote_tmp)
    except Exception:
        # A partial .tmp holds disk space the retry or the next deploy needs.
        try:
            _remove_remote_if_exists(remote, remote_tmp)
        except Exception as cleanup_exc:
            logger.warning(f"Partial upload not removed: {cleanup_exc}")
        raise
    try:
        remote.posix_rename(remote_tmp, remote_final)
    except (IOError, AttributeError):
        try:
            remote.remove(remote_final)
        except IOError:
            pass
        remote.rename(remote_tmp, remote_final)


def push_files(
    files: List[Path],
    repo_root: Path,
    cfg: Dict[str, Any],
    prune_remote: bool = False,
) -> Dict[str, Any]:
    """Upload files atomically and reconcile the remote site path.

    Returns {ok, files_pushed, error}. Unchanged files are skipped
    (_unchanged_targets); with ``prune_remote`` the deploy manifest is written
    after the uploads. With ``prune_remote`` (a full manifest only), every
    remote file under the site path that the build does not ship is deleted
    before the first upload, except an old .gz whose asset now ships raw and
    pair transaction files, which go after the last upload with directories
    left empty. A raw file that the build now stores as .gz is deleted after its .gz
    lands. When any write meets a full disk, remote bytes the deploy replaces
    anyway are freed and the write retried (_write_or_free_space).
    """
    try:
        cfg["site_path"] = remote_transfer.validate_archive_root(
            cfg["site_path"], cfg.get("protocol", "sftp")
        )
        if cfg.get("transaction_path"):
            cfg["transaction_path"] = remote_transfer.validate_recall_transaction_root(
                cfg["transaction_path"],
                cfg["site_path"],
                cfg.get("protocol", "sftp"),
            )
    except ValueError as exc:
        return {"ok": False, "files_pushed": 0, "error": str(exc)}

    local_by_relpath = {
        local.relative_to(repo_root).as_posix(): local for local in files
    }
    pair_by_member: Dict[str, Tuple[str, str]] = {}
    pair_by_trigger: Dict[str, Tuple[str, str]] = {}
    for artifact_pair in _RECALL_ARTIFACT_PAIRS:
        pair_members = [
            relpath for relpath in artifact_pair if relpath in local_by_relpath
        ]
        if pair_members and len(pair_members) != len(artifact_pair):
            return {
                "ok": False,
                "files_pushed": 0,
                "error": "recall binary and sidecar must be deployed together",
            }
        if pair_members:
            pair_trigger = min(
                pair_members,
                key=lambda relpath: list(local_by_relpath).index(relpath),
            )
            pair_by_trigger[pair_trigger] = artifact_pair
            for relpath in pair_members:
                pair_by_member[relpath] = artifact_pair

    pushed = 0
    uploads: List[Tuple[str, Path]] = []
    error: Optional[str] = None
    site = cfg["site_path"]
    remote = None

    with tempfile.TemporaryDirectory(prefix="rosen-deploy-") as staging:
        try:
            all_uploads = plan_uploads(files, repo_root, Path(staging))
            digests = {
                target: _local_file_digest(local) for target, local in all_uploads
            }
            remote = remote_transfer.connect_remote(cfg)
            mtimes: Dict[str, Optional[int]] = {}
            remote_files, remote_dirs, remote_others = list_remote_tree(
                remote, site, mtimes
            )
            manifest = _read_deploy_manifest(remote, site, remote_files)
            unchanged = _unchanged_targets(
                remote, site, all_uploads, remote_files, mtimes, manifest, digests
            )
            uploads = [item for item in all_uploads if item[0] not in unchanged]
            local_by_target = dict(uploads)
            logger.info(
                f"{len(uploads)} files changed, {len(unchanged)} unchanged (skipped)"
            )
            plan = plan_remote(
                uploads,
                remote_files,
                remote_dirs,
                remote_others,
                prune_remote,
                keep=unchanged | {_DEPLOY_MANIFEST},
            )
            # The archive root already exists. Treat it and every listed
            # directory as known so the publisher never stats or creates the
            # broader parent (the account can see more of PressThink than this
            # automation is authorized to touch).
            dir_cache: Set[str] = {site} | {
                remote_transfer.scoped_archive_child(site, d) for d in remote_dirs
            }
            # Files the build does not ship (stale pages, leftover .tmp files)
            # go first: on a full disk their space is the only free space.
            for rel in plan.delete_first:
                _remove_remote_if_exists(
                    remote, remote_transfer.scoped_archive_child(site, rel)
                )
            if plan.delete_first:
                logger.info(f"Removed {len(plan.delete_first)} files not in the build")
            # Remote bytes this deploy replaces anyway; a write that meets a
            # full disk frees them, largest first (_write_or_free_space).
            reclaim = sorted(
                {
                    *plan.replaced,
                    *(t for t in local_by_target if t in remote_files),
                    *(rel for rel in plan.delete_after if rel.endswith(".gz")),
                },
                key=lambda rel: (-remote_files[rel], rel),
            )
            for op, rel in _operations(uploads, plan.replaced):
                if op == "delete":
                    if rel in reclaim:
                        _remove_remote_if_exists(
                            remote, remote_transfer.scoped_archive_child(site, rel)
                        )
                        reclaim.remove(rel)
                    logger.info(f"Removed {rel} (stored as .gz from now on)")
                    continue
                if rel in pair_by_trigger:
                    artifact_pair = pair_by_trigger[rel]
                    _write_or_free_space(
                        remote,
                        site,
                        lambda: _publish_recall_artifact_pair(
                            remote, local_by_relpath, cfg, dir_cache, artifact_pair
                        ),
                        artifact_pair,
                        sum(local_by_target[m].stat().st_size for m in artifact_pair),
                        reclaim,
                        remote_files,
                    )
                    pushed += len(artifact_pair)
                elif rel in pair_by_member:
                    continue
                else:
                    _write_or_free_space(
                        remote,
                        site,
                        lambda: _upload_one(
                            remote,
                            local_by_target[rel],
                            remote_transfer.scoped_archive_child(site, rel),
                            dir_cache,
                        ),
                        (rel,),
                        local_by_target[rel].stat().st_size,
                        reclaim,
                        remote_files,
                    )
                    pushed += 1
                if pushed % 25 == 0 or pushed == len(uploads):
                    logger.info(f"Pushed {pushed}/{len(uploads)} files")

            for rel in plan.delete_after:
                _remove_remote_if_exists(
                    remote, remote_transfer.scoped_archive_child(site, rel)
                )
            for directory in plan.remove_dirs:
                remote.rmdir(remote_transfer.scoped_archive_child(site, directory))
                logger.info(f"Removed empty directory: {directory}")
            if prune_remote:
                # Last. The site is complete
                # without it; a stale or missing manifest only costs reads.
                try:
                    _write_deploy_manifest(
                        remote, site, all_uploads, digests, Path(staging), dir_cache
                    )
                except Exception as exc:
                    logger.warning(f"Deploy manifest not written: {exc}")
        except Exception as exc:
            error = f"Transfer error: {exc}"
            logger.error(error)
        finally:
            if remote is not None:
                remote.close()

    return {
        "ok": error is None and pushed == len(uploads),
        "files_pushed": pushed,
        "error": error,
    }


# ---------- CLI -------------------------------------------------------------


def _mb(size: int) -> str:
    return f"{size / 1_000_000:.1f} MB"


class _ListOnlyRemote:
    """Expose only listing and reading, so the dry run cannot write."""

    def __init__(self, remote):
        self._remote = remote

    def listdir_attr(self, path: str):
        return self._remote.listdir_attr(path)

    def open(self, path: str, mode: str = "rb"):
        if mode != "rb":
            raise ValueError("the dry run only reads")
        return self._remote.open(path, mode)


def _print_local_plan(
    files: List[Path], uploads: List[Tuple[str, Path]], repo_root: Path
) -> None:
    print(f"dry-run: would upload {len(uploads)} files from {repo_root}")
    for target, _ in uploads:
        print(f"  {target}")
    by_suffix: Dict[str, List[int]] = {}
    for local, (target, stored) in zip(files, uploads):
        if target.endswith(".gz"):
            totals = by_suffix.setdefault(Path(target[: -len(".gz")]).suffix, [0, 0, 0])
            totals[0] += 1
            totals[1] += local.stat().st_size
            totals[2] += stored.stat().st_size
    print("stored as .gz:")
    for suffix, (count, raw, packed) in sorted(by_suffix.items()):
        print(f"  {suffix}: {count} files, {_mb(raw)} -> {_mb(packed)}")
    raw_total = sum(local.stat().st_size for local in files)
    stored_total = sum(stored.stat().st_size for _, stored in uploads)
    print(f"upload size: {_mb(raw_total)} raw, {_mb(stored_total)} as stored")


def _print_remote_plan(plan: RemotePlan, remote_files: Dict[str, int], others) -> None:
    def listing(title: str, paths: List[str]) -> None:
        size = sum(remote_files.get(path, 0) for path in paths)
        print(f"{title}: {len(paths)} files, {_mb(size)}")
        for path in paths:
            print(f"  {path} ({_mb(remote_files.get(path, 0))})")

    print(f"remote now: {len(remote_files)} files, {_mb(plan.current_bytes)}")
    listing(
        "replaced by .gz (each deleted after its .gz lands, or sooner if a "
        "write runs out of space)",
        plan.replaced,
    )
    print(f"upload: {_mb(plan.upload_bytes)}")
    listing("delete before upload (not in the build)", plan.delete_first)
    listing(
        "delete after upload (old .gz of an asset now raw, pair transaction files)",
        plan.delete_after,
    )
    print(f"remove empty directories: {len(plan.remove_dirs)}")
    for directory in plan.remove_dirs:
        print(f"  {directory}")
    if others:
        print(f"left alone (not regular files): {', '.join(sorted(others))}")
    print(
        f"remote after deploy: {_mb(plan.final_bytes)} "
        f"(frees {_mb(plan.current_bytes - plan.final_bytes)})"
    )
    # A listing cannot see digests, so an unchanged recall pair (which writes
    # nothing) is still charged for its new copies and backups.
    print(
        f"free space needed at the peak: {_mb(plan.peak_extra_bytes)} "
        "(upper bound; an unchanged recall pair writes nothing)"
    )


def _config_or_exit() -> Tuple[Optional[Dict[str, Any]], int]:
    try:
        cfg = _read_env()
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return None, 2
    if cfg is None:
        print(
            "error: required transfer env vars missing — set ROSEN_SFTP_HOST, "
            "ROSEN_SFTP_USER, ROSEN_SFTP_SITE_PATH, and valid authentication "
            "for the selected protocol",
            file=sys.stderr,
        )
        return None, 2
    return cfg, 0


def _dry_run(files: List[Path], repo_root: Path, remote_plan: bool) -> int:
    with tempfile.TemporaryDirectory(prefix="rosen-deploy-plan-") as staging:
        uploads = plan_uploads(files, repo_root, Path(staging))
        _print_local_plan(files, uploads, repo_root)
        if not remote_plan:
            print("changed files, deletes and space: run with --dry-run --remote")
            return 0
        cfg, code = _config_or_exit()
        if cfg is None:
            return code
        try:
            site = remote_transfer.validate_archive_root(
                cfg["site_path"], cfg.get("protocol", "sftp")
            )
        except ValueError as exc:
            print(f"error: {exc}", file=sys.stderr)
            return 2
        remote = remote_transfer.connect_remote(cfg)
        mtimes: Dict[str, Optional[int]] = {}
        try:
            read_only = _ListOnlyRemote(remote)
            remote_files, remote_dirs, others = list_remote_tree(
                read_only, site, mtimes
            )
            manifest = _read_deploy_manifest(read_only, site, remote_files)
            digests = {target: _local_file_digest(local) for target, local in uploads}
            unchanged = _unchanged_targets(
                read_only, site, uploads, remote_files, mtimes, manifest, digests
            )
        finally:
            remote.close()
        changed = [item for item in uploads if item[0] not in unchanged]
        plan = plan_remote(
            changed,
            remote_files,
            remote_dirs,
            others,
            prune=True,
            keep=unchanged | {_DEPLOY_MANIFEST},
        )
        print(
            f"changed: would upload {len(changed)} files, {_mb(plan.upload_bytes)}; "
            f"unchanged, skipped: {len(unchanged)} files"
            + ("" if manifest else " (no deploy manifest; compared remote bytes)")
        )
        _print_remote_plan(plan, remote_files, others)
    return 0


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="Push the full Jay Rosen archive site to pressthink.org.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        default=False,
        help="Print the upload plan and exit without connecting",
    )
    parser.add_argument(
        "--remote",
        action="store_true",
        default=False,
        help=(
            "With --dry-run: list the remote site path (read-only) and print "
            "the files to delete and the space freed and used"
        ),
    )
    parser.add_argument(
        "--repo-root",
        default=None,
        help="Override repo root (defaults to the path two parents up from this script)",
    )
    args = parser.parse_args(argv)
    if args.remote and not args.dry_run:
        parser.error("--remote needs --dry-run")

    if args.repo_root:
        repo_root = Path(args.repo_root).resolve()
    else:
        repo_root = Path(__file__).resolve().parents[2]

    record_pages = generate_record_pages(repo_root)
    logger.info(f"Generated {len(record_pages)} record-specific metadata pages")
    files = collect_local_files(repo_root)

    if args.dry_run:
        return _dry_run(files, repo_root, args.remote)

    cfg, code = _config_or_exit()
    if cfg is None:
        return code

    logger.info(f'Deploying {len(files)} files to {cfg["host"]}:{cfg["site_path"]}')
    result = push_files(files, repo_root, cfg, prune_remote=True)
    if result["ok"]:
        logger.info(f'Deploy complete: {result["files_pushed"]} files pushed')
        return 0
    logger.error(
        f'Deploy failed after {result["files_pushed"]} files: {result["error"]}'
    )
    return 1


if __name__ == "__main__":
    sys.exit(main())
