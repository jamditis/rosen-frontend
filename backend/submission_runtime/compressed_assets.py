# -*- coding: utf-8 -*-
"""Store large compressible public assets gzip-compressed on the host.

The pressthink.org account has a small disk. Both publishers (the full-site
deploy and the per-record data push) store a qualifying file as
``<name>.gz`` and no ``<name>``. The archive's ``.htaccess`` answers a request
for a missing ``<name>`` with ``<name>.gz``, ``Content-Encoding: gzip`` and the
original content type, so a browser receives the same bytes at the same URL.
A raw ``<name>`` on the host always wins over its ``.gz``.
"""

from __future__ import annotations

import gzip
from pathlib import Path
from typing import Optional

# Types the .htaccess rule serves with the correct Content-Type.
COMPRESSIBLE_SUFFIXES = (".json", ".wasm", ".onnx")
# Below this size the saving does not matter on disk.
MIN_BYTES = 64 * 1024
# Store compressed only when it saves at least 10 percent. Float vectors in
# .bin files save about 13 percent and stay raw by suffix; this keeps an
# incompressible future asset raw as well.
MAX_RATIO = 0.9
# The .htaccess line that proves the host serves stored gzip assets.
HTACCESS_MARKER = "rosen-archive: serve stored gzip assets"


def gzip_bytes(data: bytes) -> bytes:
    """Return deterministic gzip bytes (no name, zero mtime)."""
    return gzip.compress(data, compresslevel=9, mtime=0)


def compressed_copy(local: Path, relpath: str, out_dir: Path) -> Optional[Path]:
    """Write ``out_dir/<relpath>.gz`` when ``local`` qualifies, else None."""
    if not relpath.endswith(COMPRESSIBLE_SUFFIXES):
        return None
    size = local.stat().st_size
    if size < MIN_BYTES:
        return None
    packed = gzip_bytes(local.read_bytes())
    if len(packed) > size * MAX_RATIO:
        return None
    destination = out_dir / f"{relpath}.gz"
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_bytes(packed)
    return destination
