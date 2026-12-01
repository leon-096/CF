"""Bump the service worker cache version for a deploy.

Run before committing a release: `python tools/bump-cache.py`. It rewrites
CACHE_VERSION in sw.js, which renames both caches, forces a fresh install with
`cache: "reload"` fetches and deletes the previous caches on activation.
"""

import datetime
import pathlib
import re
import sys

SW = pathlib.Path(__file__).resolve().parent.parent / "sw.js"
PATTERN = re.compile(r'const CACHE_VERSION = "([^"]*)";')


def main():
    source = SW.read_text(encoding="utf-8")
    match = PATTERN.search(source)
    if not match:
        print("could not find CACHE_VERSION in sw.js", file=sys.stderr)
        return 1

    stamp = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H-%M-%SZ")
    if match.group(1) == stamp:
        print(f"already at {stamp}")
        return 0

    SW.write_text(PATTERN.sub(f'const CACHE_VERSION = "{stamp}";', source, count=1), encoding="utf-8")
    print(f"CACHE_VERSION {match.group(1)} -> {stamp}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
