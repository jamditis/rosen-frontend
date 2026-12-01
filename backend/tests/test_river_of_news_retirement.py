# -*- coding: utf-8 -*-
from __future__ import annotations

import importlib.util
import pathlib
import sys

import pytest

_BACKEND = pathlib.Path(__file__).resolve().parents[1]
if str(_BACKEND) not in sys.path:
    sys.path.insert(0, str(_BACKEND))

pytest.importorskip("paramiko")

_spec = importlib.util.spec_from_file_location(
    "deploy_full_site_river_test",
    _BACKEND / "scripts" / "deploy_full_site.py",
)
deploy_full_site = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(deploy_full_site)


def test_river_module_is_not_uploaded_so_a_full_deploy_removes_it():
    root = _BACKEND.parent
    uploaded = {
        path.relative_to(root).as_posix()
        for path in deploy_full_site.collect_local_files(root)
    }
    assert "frontend/components/RiverOfNews.js" not in uploaded
    assert "frontend/App.js" in uploaded
