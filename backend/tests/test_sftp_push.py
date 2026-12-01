# -*- coding: utf-8 -*-
"""Tests for submission_runtime.sftp_push — atomic JSON deploy to live site.

Covers the load-bearing behaviors:
  - Missing env vars: no-op success so dev / CI runs don't break.
  - Missing staged files: explicit failure (would otherwise upload a partial set).
  - Successful push: posix_rename used (atomic from the reader's perspective).
  - A server without posix_rename: falls back to remove + rename.
"""

import sys
import json
import errno
import pathlib
from unittest.mock import MagicMock, patch

import pytest

_BACKEND = pathlib.Path(__file__).resolve().parents[1]
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

pytest.importorskip("paramiko")
import paramiko  # noqa: E402

from submission_runtime import sftp_push  # noqa: E402
from submission_runtime.artifacts import REQUIRED_FEED_FILES  # noqa: E402


_REQUIRED_ENV = {
    "ROSEN_SFTP_HOST": "sftp.example.com",
    "ROSEN_SFTP_USER": "rosen",
    "ROSEN_SFTP_REMOTE_PATH": "/home/rosen/public_html/j/rosen-archive/data",
    "ROSEN_SFTP_PASSWORD": "secret",
}


def _set_env(monkeypatch, **overrides):
    for key in (
        "ROSEN_SFTP_HOST",
        "ROSEN_SFTP_USER",
        "ROSEN_SFTP_REMOTE_PATH",
        "ROSEN_SFTP_PASSWORD",
        "ROSEN_SFTP_KEY_PATH",
        "ROSEN_SFTP_PORT",
        "ROSEN_SFTP_KNOWN_HOSTS",
        "ROSEN_SFTP_KEY_PASSPHRASE",
        "ROSEN_TRANSFER_PROTOCOL",
    ):
        monkeypatch.delenv(key, raising=False)
    env = dict(_REQUIRED_ENV)
    env.update(overrides)
    for k, v in env.items():
        if v is None:
            monkeypatch.delenv(k, raising=False)
        else:
            monkeypatch.setenv(k, str(v))


@pytest.fixture
def staging_dir(tmp_path, monkeypatch):
    """A staging dir with all canonical JSON artifacts."""
    for filename in (*sftp_push._PUSH_FILES, *REQUIRED_FEED_FILES):
        (tmp_path / filename).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / filename).write_text("{}")
    monkeypatch.setattr(sftp_push, "_verify_live", MagicMock())
    return tmp_path


_LIVE_INDEX = (
    "<!doctype html><html><head>"
    "<title>Live archive</title>"
    '<meta name="description" content="Live description" />'
    '<link rel="canonical" href="https://pressthink.org/j/rosen-archive/" />'
    '<meta property="og:title" content="Live archive" />'
    '<meta property="og:description" content="Live description" />'
    '<meta property="og:url" content="https://pressthink.org/j/rosen-archive/" />'
    '<meta property="og:type" content="website" />'
    '<meta name="twitter:title" content="Live archive" />'
    '<meta name="twitter:description" content="Live description" />'
    '</head><body><script src="./frontend/index.js?v=live"></script></body></html>'
)


class TestMissingConfig:
    """When required env vars are absent the push is a no-op success."""

    def test_no_env_returns_skipped_ok(self, tmp_path, monkeypatch):
        for key in (
            "ROSEN_SFTP_HOST",
            "ROSEN_SFTP_USER",
            "ROSEN_SFTP_REMOTE_PATH",
            "ROSEN_SFTP_PASSWORD",
            "ROSEN_SFTP_KEY_PATH",
        ):
            monkeypatch.delenv(key, raising=False)
        result = sftp_push.push_to_production(tmp_path)
        assert result["ok"] is True
        assert result["skipped"] is True
        assert result["files_pushed"] == 0
        assert result["error"] is None

    def test_partial_env_returns_skipped(self, tmp_path, monkeypatch):
        """Host set but no user → still treated as unconfigured."""
        _set_env(
            monkeypatch,
            ROSEN_SFTP_USER=None,
            ROSEN_SFTP_PASSWORD=None,
            ROSEN_SFTP_KEY_PATH=None,
        )
        monkeypatch.setenv("ROSEN_SFTP_HOST", "sftp.example.com")
        result = sftp_push.push_to_production(tmp_path)
        assert result["skipped"] is True
        assert result["ok"] is True

    def test_non_integer_port_fails_loudly(self, tmp_path, monkeypatch):
        _set_env(monkeypatch, ROSEN_SFTP_PORT="not-an-int")
        result = sftp_push.push_to_production(tmp_path)
        assert result["skipped"] is False
        assert result["ok"] is False
        assert "port" in result["error"].lower()

    def test_invalid_protocol_fails_loudly(self, tmp_path, monkeypatch):
        _set_env(monkeypatch, ROSEN_TRANSFER_PROTOCOL="ftp")
        result = sftp_push.push_to_production(tmp_path)
        assert result["skipped"] is False
        assert result["ok"] is False
        assert "protocol" in result["error"].lower()

    def test_ftps_key_only_auth_fails_loudly(self, tmp_path, monkeypatch):
        _set_env(
            monkeypatch,
            ROSEN_TRANSFER_PROTOCOL="ftps",
            ROSEN_SFTP_REMOTE_PATH="j/rosen-archive/data",
            ROSEN_SFTP_PASSWORD=None,
            ROSEN_SFTP_KEY_PATH="/tmp/sftp-only-key",
        )

        result = sftp_push.push_to_production(tmp_path)

        assert result["skipped"] is False
        assert result["ok"] is False
        assert "password" in result["error"].lower()


class TestRequiredTransfer:
    """A job that declares the transfer required must not report it skipped.

    ``skipped`` makes the submission terminal (``committed``), so a renamed or
    missing secret would otherwise park every row without a retry.
    """

    def _clear(self, monkeypatch):
        for key in (
            "ROSEN_SFTP_HOST",
            "ROSEN_SFTP_USER",
            "ROSEN_SFTP_SITE_PATH",
            "ROSEN_SFTP_REMOTE_PATH",
            "ROSEN_SFTP_PASSWORD",
            "ROSEN_SFTP_KEY_PATH",
            "ROSEN_TRANSFER_PROTOCOL",
        ):
            monkeypatch.delenv(key, raising=False)

    def test_missing_config_fails_when_required(self, monkeypatch):
        self._clear(monkeypatch)
        monkeypatch.setenv("ROSEN_SFTP_HOST", "ftp.example.com")
        monkeypatch.setenv("ROSEN_REQUIRE_TRANSFER", "1")

        result = sftp_push.push_full_release()

        assert result["ok"] is False
        assert result["skipped"] is False
        assert "ROSEN_SFTP_USER" in result["error"]
        assert "ROSEN_SFTP_SITE_PATH" in result["error"]
        assert "ROSEN_SFTP_HOST" not in result["error"]

    def test_missing_config_still_skips_when_not_required(self, monkeypatch):
        self._clear(monkeypatch)
        monkeypatch.delenv("ROSEN_REQUIRE_TRANSFER", raising=False)

        result = sftp_push.push_full_release()

        assert result["ok"] is True
        assert result["skipped"] is True

    def test_submit_workflow_requires_the_transfer(self):
        workflow = (
            _BACKEND.parent / ".github" / "workflows" / "submit-record.yml"
        ).read_text(encoding="utf-8")
        assert "ROSEN_REQUIRE_TRANSFER: '1'" in workflow


class TestStagingPreflight:
    """Staging dir state is validated before we open any SSH connection."""

    def test_missing_feed_fails_before_transfer(self, staging_dir, monkeypatch):
        _set_env(monkeypatch)
        (staging_dir / "feeds/rss.xml").unlink()
        with patch.object(sftp_push.remote_transfer, "connect_remote") as connect:
            result = sftp_push.push_to_production(staging_dir)
        assert result["ok"] is False
        assert "feeds/rss.xml" in result["error"]
        connect.assert_not_called()

    def test_missing_staging_dir_fails(self, tmp_path, monkeypatch):
        _set_env(monkeypatch)
        missing = tmp_path / "nope"
        result = sftp_push.push_to_production(missing)
        assert result["ok"] is False
        assert result["skipped"] is False
        assert "does not exist" in result["error"]

    def test_missing_staged_files_fails(self, tmp_path, monkeypatch):
        """Empty staging dir is rejected — a partial deploy is worse than no deploy."""
        _set_env(monkeypatch)
        result = sftp_push.push_to_production(tmp_path)
        assert result["ok"] is False
        assert "missing" in result["error"].lower()


class TestTransferConfig:
    def test_ftps_defaults_to_port_21(self, monkeypatch):
        _set_env(
            monkeypatch,
            ROSEN_TRANSFER_PROTOCOL="ftps",
            ROSEN_SFTP_REMOTE_PATH="j/rosen-archive/data",
            ROSEN_SFTP_PORT=None,
        )

        config = sftp_push._read_env()

        assert config["protocol"] == "ftps"
        assert config["port"] == 21

    def test_empty_ftps_port_secret_defaults_to_port_21(self, monkeypatch):
        _set_env(
            monkeypatch,
            ROSEN_TRANSFER_PROTOCOL="ftps",
            ROSEN_SFTP_REMOTE_PATH="j/rosen-archive/data",
            ROSEN_SFTP_PORT="",
        )

        config = sftp_push._read_env()

        assert config["port"] == 21

    def test_connect_configuration_error_is_a_transfer_error(
        self, monkeypatch, staging_dir
    ):
        _set_env(monkeypatch)

        with patch.object(
            sftp_push.remote_transfer,
            "connect_remote",
            side_effect=ValueError("FTPS requires password authentication"),
        ):
            result = sftp_push.push_to_production(staging_dir)

        assert result["ok"] is False
        assert result["error"] == (
            "Transfer error: FTPS requires password authentication"
        )

    def test_data_path_guard_runs_before_network(self, staging_dir, monkeypatch):
        _set_env(
            monkeypatch,
            ROSEN_TRANSFER_PROTOCOL="ftps",
            ROSEN_SFTP_REMOTE_PATH="j",
        )

        with patch.object(sftp_push.remote_transfer, "connect_remote") as connect:
            result = sftp_push.push_to_production(staging_dir)

        assert result["ok"] is False
        assert "archive data" in result["error"]
        connect.assert_not_called()


class TestSuccessfulPush:
    """Happy-path push uses atomic rename and reports the count."""

    @pytest.mark.parametrize("protocol", ["sftp", "ftps"])
    def test_creates_new_feed_directories_within_archive_boundary(
        self, staging_dir, monkeypatch, protocol
    ):
        import errno

        remote_path = (
            "j/rosen-archive/data"
            if protocol == "ftps"
            else "/home/rosen/public_html/j/rosen-archive/data"
        )
        _set_env(
            monkeypatch,
            ROSEN_TRANSFER_PROTOCOL=protocol,
            ROSEN_SFTP_REMOTE_PATH=remote_path,
        )
        category = staging_dir / "feeds/categories/new.xml"
        category.parent.mkdir()
        category.write_text("<rss/>")
        existing = {remote_path}
        remote = MagicMock()

        def stat(path):
            if path not in existing:
                raise FileNotFoundError(errno.ENOENT, "missing")

        def mkdir(path):
            assert pathlib.PurePosixPath(path).parent.as_posix() in existing
            existing.add(path)

        remote.stat.side_effect = stat
        remote.mkdir.side_effect = mkdir
        monkeypatch.setattr(
            sftp_push.remote_transfer, "connect_remote", MagicMock(return_value=remote)
        )

        assert sftp_push.push_to_production(staging_dir)["ok"] is True
        assert [call.args[0] for call in remote.mkdir.call_args_list] == [
            remote_path + "/feeds",
            remote_path + "/feeds/categories",
        ]

    def test_uploads_and_verifies_generated_category_feeds(
        self, staging_dir, monkeypatch
    ):
        _set_env(monkeypatch)
        category = staging_dir / "feeds/categories/press.xml"
        category.parent.mkdir()
        category.write_bytes(b"<rss>new record</rss>")
        with patch.object(sftp_push.remote_transfer, "connect_remote") as connect:
            result = sftp_push.push_to_production(staging_dir)
        assert result["ok"] is True
        destinations = [
            call.args[1] for call in connect.return_value.put.call_args_list
        ]
        assert any(
            path.endswith("/feeds/categories/press.xml.tmp") for path in destinations
        )
        artifacts = sftp_push._verify_live.call_args.args[0]
        assert artifacts["data/feeds/categories/press.xml"] == category.read_bytes()
        assert "data/archive-data.json" in artifacts

    def test_unverified_public_bytes_fail_after_successful_transfer(
        self, staging_dir, monkeypatch
    ):
        _set_env(monkeypatch)
        sftp_push._verify_live.side_effect = RuntimeError("public bytes differ")
        with patch.object(sftp_push.remote_transfer, "connect_remote"):
            result = sftp_push.push_to_production(staging_dir)
        assert result["files_pushed"] > 0
        assert result["ok"] is False
        assert "Live verification failed" in result["error"]

    def test_uses_posix_rename_per_file(self, staging_dir, monkeypatch):
        _set_env(monkeypatch)
        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_sftp = MagicMock()
            mock_client.open_sftp.return_value = mock_sftp
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(staging_dir)

        assert result["ok"] is True
        assert result["files_pushed"] == (
            len(sftp_push._PUSH_FILES) + len(REQUIRED_FEED_FILES)
        )
        assert result["error"] is None
        # Every file uploaded under .tmp and atomically renamed.
        assert mock_sftp.put.call_count == (
            len(sftp_push._PUSH_FILES) + len(REQUIRED_FEED_FILES)
        )
        assert mock_sftp.posix_rename.call_count == (
            len(sftp_push._PUSH_FILES) + len(REQUIRED_FEED_FILES)
        )
        # The destination of every upload ends in .tmp — atomic write hinge.
        for call in mock_sftp.put.call_args_list:
            args = call.args
            assert args[1].endswith(
                ".tmp"
            ), f"upload must land in .tmp first; got {args[1]!r}"

    def test_falls_back_to_plain_rename_without_posix(self, staging_dir, monkeypatch):
        """An SFTP server without posix_rename should not break the push."""
        _set_env(monkeypatch)
        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_sftp = MagicMock()
            mock_sftp.posix_rename.side_effect = IOError("not supported")
            mock_client.open_sftp.return_value = mock_sftp
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(staging_dir)

        assert result["ok"] is True
        assert mock_sftp.rename.call_count == (
            len(sftp_push._PUSH_FILES) + len(REQUIRED_FEED_FILES)
        )


class TestRecordShellPush:
    """Data-only deploys keep the affected record shell in the same transaction."""

    def test_uploads_record_shell_after_json_using_live_template(
        self, staging_dir, monkeypatch
    ):
        _set_env(monkeypatch)
        (staging_dir / "archive-data.json").write_text(
            json.dumps(
                {
                    "records": [
                        {
                            "id": "RECORD-00001",
                            "title": "Fresh title",
                            "summary": "Fresh summary",
                            "type": "article",
                        }
                    ],
                }
            )
        )
        captured = {}

        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_sftp = MagicMock()
            remote_file = MagicMock()
            remote_file.read.return_value = _LIVE_INDEX.encode()
            mock_sftp.open.return_value.__enter__.return_value = remote_file

            def _capture(local, remote):
                if remote.endswith("/r/RECORD-00001.html.tmp"):
                    captured["shell"] = pathlib.Path(local).read_text()

            mock_sftp.put.side_effect = _capture
            mock_client.open_sftp.return_value = mock_sftp
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(
                staging_dir, record_ids=("RECORD-00001",)
            )

        assert result["ok"] is True
        destinations = [call.args[1] for call in mock_sftp.put.call_args_list]
        assert destinations[-1].endswith("/rosen-archive/r/RECORD-00001.html.tmp")
        assert all("/data/" in path for path in destinations[:-1])
        assert "Fresh title" in captured["shell"]
        assert "./frontend/index.js?v=live" in captured["shell"]
        assert mock_sftp.open.call_args.args[0].endswith("/rosen-archive/index.html")

    def test_social_record_removes_obsolete_shell(self, staging_dir, monkeypatch):
        _set_env(monkeypatch)
        (staging_dir / "archive-data.json").write_text(
            json.dumps(
                {
                    "records": [
                        {
                            "id": "BSKY-00001",
                            "title": "Social post",
                            "type": "social",
                        }
                    ],
                }
            )
        )

        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_sftp = MagicMock()
            remote_file = MagicMock()
            remote_file.read.return_value = _LIVE_INDEX
            mock_sftp.open.return_value.__enter__.return_value = remote_file
            mock_client.open_sftp.return_value = mock_sftp
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(
                staging_dir, record_ids=("BSKY-00001",)
            )

        assert result["ok"] is True
        mock_sftp.remove.assert_called_once_with(
            "/home/rosen/public_html/j/rosen-archive/r/BSKY-00001.html"
        )

    def test_missing_requested_record_fails_without_deleting_shell(
        self, staging_dir, monkeypatch
    ):
        _set_env(monkeypatch)
        (staging_dir / "archive-data.json").write_text(
            json.dumps(
                {
                    "records": [
                        {
                            "id": "RECORD-00002",
                            "title": "Different record",
                            "type": "article",
                        }
                    ],
                }
            )
        )

        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_sftp = MagicMock()
            remote_file = MagicMock()
            remote_file.read.return_value = _LIVE_INDEX
            mock_sftp.open.return_value.__enter__.return_value = remote_file
            mock_client.open_sftp.return_value = mock_sftp
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(
                staging_dir, record_ids=("RECORD-00001",)
            )

        assert result["ok"] is False
        assert "RECORD-00001" in result["error"]
        mock_sftp.put.assert_not_called()
        mock_sftp.remove.assert_not_called()

    def test_rejects_record_shell_push_outside_data_directory(
        self, staging_dir, monkeypatch
    ):
        _set_env(monkeypatch, ROSEN_SFTP_REMOTE_PATH="/srv/archive-json")

        result = sftp_push.push_to_production(staging_dir, record_ids=("RECORD-00001",))

        assert result["ok"] is False
        assert "data directory" in result["error"]

    def test_template_failure_returns_error_before_any_upload(
        self, staging_dir, monkeypatch
    ):
        _set_env(monkeypatch)
        (staging_dir / "archive-data.json").write_text(
            json.dumps(
                {
                    "records": [
                        {
                            "id": "RECORD-00001",
                            "title": "Fresh title",
                            "type": "article",
                        }
                    ],
                }
            )
        )

        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_sftp = MagicMock()
            remote_file = MagicMock()
            remote_file.read.return_value = "<html>template drifted</html>"
            mock_sftp.open.return_value.__enter__.return_value = remote_file
            mock_client.open_sftp.return_value = mock_sftp
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(
                staging_dir, record_ids=("RECORD-00001",)
            )

        assert result["ok"] is False
        assert "record shell" in result["error"].lower()
        mock_sftp.put.assert_not_called()

    def test_obsolete_shell_permission_error_fails_the_push(
        self, staging_dir, monkeypatch
    ):
        _set_env(monkeypatch)
        (staging_dir / "archive-data.json").write_text(
            json.dumps(
                {
                    "records": [
                        {
                            "id": "BSKY-00001",
                            "title": "Social post",
                            "type": "social",
                        }
                    ],
                }
            )
        )

        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_sftp = MagicMock()
            remote_file = MagicMock()
            remote_file.read.return_value = _LIVE_INDEX
            mock_sftp.open.return_value.__enter__.return_value = remote_file
            mock_sftp.remove.side_effect = PermissionError(13, "permission denied")
            mock_client.open_sftp.return_value = mock_sftp
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(
                staging_dir, record_ids=("BSKY-00001",)
            )

        assert result["ok"] is False
        assert "permission denied" in result["error"]


class TestAuthMode:
    """Key auth must be preferred when ROSEN_SFTP_KEY_PATH is set."""

    def test_key_path_overrides_password(self, staging_dir, monkeypatch, tmp_path):
        key_file = tmp_path / "id_rsa"
        key_file.write_text("-----BEGIN OPENSSH PRIVATE KEY-----\n")
        _set_env(monkeypatch, ROSEN_SFTP_KEY_PATH=str(key_file))
        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_client.open_sftp.return_value = MagicMock()
            mock_client_cls.return_value = mock_client

            sftp_push.push_to_production(staging_dir)

        connect_kwargs = mock_client.connect.call_args.kwargs
        assert connect_kwargs.get("key_filename") == str(key_file)
        # Even with a password set, key auth must win to keep prod predictable.
        assert "password" not in connect_kwargs


class TestSshErrorReporting:
    """SSH failures are surfaced as ok=False with the error string captured."""

    def test_ssh_exception_returns_error(self, staging_dir, monkeypatch):
        _set_env(monkeypatch)
        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_client.connect.side_effect = paramiko.SSHException("auth failed")
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(staging_dir)

        assert result["ok"] is False
        assert "auth failed" in result["error"]
        assert result["files_pushed"] == 0


class TestKnownHostsInputShape:
    """ROSEN_SFTP_KNOWN_HOSTS may hold a path OR raw host-key content (#298/#304).

    A GitHub Actions secret can only hold the inline ssh-keyscan content, not a
    runner path, so the path-only handling silently skipped load_host_keys and
    RejectPolicy then blocked every push. The value is now disambiguated: an
    existing file is loaded as a path; otherwise the content is materialized to
    a tempfile, loaded, and cleaned up.
    """

    def test_path_value_loaded_directly(self, staging_dir, monkeypatch, tmp_path):
        kh = tmp_path / "known_hosts"
        kh.write_text("sftp.example.com ssh-ed25519 AAAAC3Nza\n")
        _set_env(monkeypatch, ROSEN_SFTP_KNOWN_HOSTS=str(kh))
        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_client.open_sftp.return_value = MagicMock()
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(staging_dir)

        assert result["ok"] is True
        mock_client.load_host_keys.assert_called_once_with(str(kh))

    def test_inline_content_materialized_to_tempfile(self, staging_dir, monkeypatch):
        inline = "sftp.example.com ssh-ed25519 AAAAC3NzaInlineKeyContent"
        _set_env(monkeypatch, ROSEN_SFTP_KNOWN_HOSTS=inline)

        captured = {}

        def _capture(path):
            captured["path"] = path
            captured["content"] = pathlib.Path(path).read_text()

        with patch("paramiko.SSHClient") as mock_client_cls:
            mock_client = MagicMock()
            mock_client.load_host_keys.side_effect = _capture
            mock_client.open_sftp.return_value = MagicMock()
            mock_client_cls.return_value = mock_client

            result = sftp_push.push_to_production(staging_dir)

        assert result["ok"] is True
        # load_host_keys got a tempfile path, not the raw content string.
        assert captured["path"] != inline
        assert inline in captured["content"]
        # The tempfile is cleaned up after the push.
        assert not pathlib.Path(captured["path"]).exists()
        # Strict checking is still in force — keys are loaded, not trusted blind.
        policy = mock_client.set_missing_host_key_policy.call_args.args[0]
        assert isinstance(policy, paramiko.RejectPolicy)


class TestPublicVerification:
    @pytest.mark.parametrize(
        "status,body,accepted",
        [
            (200, b"expected", True),
            (200, b"stale", False),
            (200, b"expected plus extra", False),
            (302, b"", False),
            (404, b"", False),
        ],
    )
    def test_public_response_must_match_exact_artifact(
        self, monkeypatch, status, body, accepted
    ):
        response = MagicMock()
        response.status_code = status
        response.iter_content.return_value = [body]
        response.__enter__.return_value = response
        get = MagicMock(return_value=response)
        monkeypatch.setattr(sftp_push.requests, "get", get)
        monkeypatch.setattr(sftp_push.time, "sleep", MagicMock())
        if accepted:
            sftp_push._verify_live({"data/feeds/rss.xml": b"expected"})
        else:
            with pytest.raises(RuntimeError):
                sftp_push._verify_live({"data/feeds/rss.xml": b"expected"})
        assert (
            get.call_args.args[0]
            == "https://pressthink.org/j/rosen-archive/data/feeds/rss.xml"
        )
        assert get.call_args.kwargs["allow_redirects"] is False
        assert get.call_args.kwargs["params"]["deploy_verify"]

    def test_transient_stale_response_is_retried(self, monkeypatch):
        responses = []
        for body in (b"stale", b"expected"):
            response = MagicMock()
            response.status_code = 200
            response.__enter__.return_value = response
            response.iter_content.return_value = [body]
            responses.append(response)
        get = MagicMock(side_effect=responses)
        sleep = MagicMock()
        monkeypatch.setattr(sftp_push.requests, "get", get)
        monkeypatch.setattr(sftp_push.time, "sleep", sleep)
        sftp_push._verify_live({"data/feeds/rss.xml": b"expected"})
        assert get.call_count == 2
        sleep.assert_called_once_with(15)


class TestStoredGzipData:
    """Data pushes use the full deploy's stored form once the host serves it."""

    def _remote(self, monkeypatch, htaccess):
        site = "/home/rosen/public_html/j/rosen-archive"
        files = {f"{site}/data/archive-core.json": b"old raw"}
        if htaccess is not None:
            files[f"{site}/.htaccess"] = htaccess
        remote = MagicMock()

        def stat(path):
            if path not in files and not path.endswith(("/data", "/feeds")):
                raise FileNotFoundError(errno.ENOENT, "missing")

        def open_(path, mode="r"):
            if path not in files:
                raise FileNotFoundError(errno.ENOENT, "missing")
            handle = MagicMock()
            handle.__enter__.return_value.read.return_value = files[path]
            return handle

        def put(local, path):
            files[path] = pathlib.Path(local).read_bytes()

        def rename(source, target):
            files[target] = files.pop(source)

        def remove(path):
            del files[path]

        remote.stat.side_effect = stat
        remote.open.side_effect = open_
        remote.put.side_effect = put
        remote.posix_rename.side_effect = rename
        remote.remove.side_effect = remove
        monkeypatch.setattr(
            sftp_push.remote_transfer, "connect_remote", MagicMock(return_value=remote)
        )
        return site, files

    def test_stores_large_json_as_gzip_and_removes_the_raw_copy(
        self, staging_dir, monkeypatch
    ):
        import gzip

        _set_env(monkeypatch)
        core = staging_dir / "archive-core.json"
        core.write_text('{"records":[' + ",".join(['{"id":"R"}'] * 20000) + "]}")
        site, files = self._remote(
            monkeypatch, b"# rosen-archive: serve stored gzip assets\n"
        )

        assert sftp_push.push_to_production(staging_dir)["ok"] is True

        assert f"{site}/data/archive-core.json" not in files
        assert gzip.decompress(files[f"{site}/data/archive-core.json.gz"]) == (
            core.read_bytes()
        )
        # Small files stay raw.
        assert files[f"{site}/data/archive-analytics.json"] == b"{}"
        artifacts = sftp_push._verify_live.call_args.args[0]
        assert artifacts["data/archive-core.json"] == core.read_bytes()

    @pytest.mark.parametrize("htaccess", [None, b"# older rules\n"])
    def test_keeps_raw_json_until_the_host_serves_stored_gzip(
        self, staging_dir, monkeypatch, htaccess
    ):
        _set_env(monkeypatch)
        core = staging_dir / "archive-core.json"
        core.write_text('{"records":[' + ",".join(['{"id":"R"}'] * 20000) + "]}")
        site, files = self._remote(monkeypatch, htaccess)

        assert sftp_push.push_to_production(staging_dir)["ok"] is True

        assert files[f"{site}/data/archive-core.json"] == core.read_bytes()
        assert not any(path.endswith(".gz") for path in files)
