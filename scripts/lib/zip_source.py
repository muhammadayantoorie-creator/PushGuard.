"""Emit bounded UTF-8 file records from a ZIP without extracting any paths."""
import base64
import json
import re
import stat
import sys
from pathlib import Path, PurePosixPath
from zipfile import ZipFile


def emit(path, limit):
    if Path(path).stat().st_size > 64 * 1024 * 1024:
        raise ValueError("ZIP container too large")
    total = 0
    seen = set()
    with ZipFile(path) as archive:
        if len(archive.infolist()) > 10000:
            raise ValueError("ZIP entry count exceeded")
        for item in archive.infolist():
            raw = item.orig_filename
            parts = raw.rstrip("/").split("/")
            if not raw or any(part in {"", ".", ".."} for part in parts) or re.search(r"[\\:\x00-\x1f\x7f]", raw):
                raise ValueError("ZIP contains an unsafe path")
            name = PurePosixPath(raw).as_posix()
            mode = (item.external_attr >> 16) & 0xFFFF
            kind = stat.S_IFMT(mode)
            if kind not in {0, stat.S_IFREG, stat.S_IFDIR} or item.flag_bits & 1:
                raise ValueError("ZIP contains a link, special file or encrypted entry")
            if name.casefold() in seen:
                raise ValueError("ZIP contains duplicate paths")
            seen.add(name.casefold())
            if item.is_dir():
                continue
            if item.file_size + total > limit:
                raise ValueError("ZIP expanded input exceeds limits")
            total += item.file_size
            if item.file_size > 1048576:
                print(json.dumps({"name": name, "oversized": True}, ensure_ascii=True))
                continue
            with archive.open(item) as entry:
                data = entry.read(1048577)
            if len(data) != item.file_size:
                raise ValueError("ZIP entry size mismatch")
            print(json.dumps({"name": name, "encoded": base64.b64encode(data).decode("ascii")}, ensure_ascii=True))


if __name__ == "__main__":
    try:
        emit(sys.argv[1], int(sys.argv[2]))
    except Exception:
        print("PushGuard rejected the ZIP. Check its paths, entries, integrity and size limits.", file=sys.stderr)
        sys.exit(2)
