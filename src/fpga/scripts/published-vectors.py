"""Copy a validated immutable test catalog entry into the operator's private run directory."""

import json
import os
import re
import stat
import sys
from pathlib import Path
from uuid import UUID


def copy_vectors(test_set, kind, target):
    key = test_set.removeprefix("lab-")
    if test_set != f"lab-{UUID(key)}":
        raise ValueError("Invalid published version")
    root = os.environ.get("PUBLISHED_TESTS_DIR")
    if not root or not os.path.isabs(root):
        return 4
    base_fd = os.open(root, os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fd = os.open(
            test_set + ".json", os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=base_fd
        )
    finally:
        os.close(base_fd)
    with os.fdopen(fd, "rb") as stream:
        if not stat.S_ISREG(os.fstat(fd).st_mode):
            raise ValueError("Invalid catalog entry")
        payload = stream.read(65537)
    if len(payload) > 65536:
        raise ValueError("Oversized test set")
    vectors = json.loads(payload)
    if type(vectors) is not list or not 3 <= len(vectors) <= 128:
        raise ValueError("Invalid vector count")
    for i, v in enumerate(vectors):
        if not isinstance(v, dict) or set(v) != {
            "vector_index",
            "reset_before",
            "din",
            "steps",
            "expected_dout",
            "mask",
        }:
            raise ValueError("Invalid vector fields")
        if type(v["vector_index"]) is not int or v["vector_index"] != i:
            raise ValueError("Invalid index")
        if (
            type(v["reset_before"]) is not bool
            or type(v["steps"]) is not int
            or not 0 <= v["steps"] <= 65535
        ):
            raise ValueError("Invalid timing")
        if kind == "combinational" and (v["reset_before"] or v["steps"]):
            raise ValueError("Unexpected clock")
        for name, width in (("din", 2), ("expected_dout", 4), ("mask", 4)):
            if not isinstance(v[name], str) or not re.fullmatch(
                r"0x[0-3][0-9a-f]{%d}" % width, v[name]
            ):
                raise ValueError("Invalid word")
        if v["mask"] == "0x00000":
            raise ValueError("Empty mask")
    target.write_bytes(payload)
    return 0


if __name__ == "__main__":
    try:
        sys.exit(copy_vectors(sys.argv[1], sys.argv[2], Path(sys.argv[3])))
    except (FileNotFoundError, PermissionError):
        sys.exit(4)
    except (ValueError, OSError, RecursionError):
        sys.exit(5)
