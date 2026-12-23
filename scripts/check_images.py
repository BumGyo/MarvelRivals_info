#!/usr/bin/env python3
"""Check image URLs referenced by the published hero data."""
import argparse
import concurrent.futures
import subprocess
import time
import urllib.error
import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IMAGE_KEYS = {"avatar", "full_img", "icon", "partner_avatar"}


def collect(value, urls):
    if isinstance(value, dict):
        for key, item in value.items():
            if key in IMAGE_KEYS and isinstance(item, str) and item:
                urls.add(item)
            else:
                collect(item, urls)
    elif isinstance(value, list):
        for item in value:
            collect(item, urls)


def check(url):
    for attempt in range(3):
        try:
            request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(request, timeout=15) as response:
                if not response.headers.get_content_type().startswith("image/") or not response.read(16):
                    return "error", url, "Invalid image response"
            return None
        except urllib.error.HTTPError as exc:
            if exc.code not in {408, 429} and exc.code < 500:
                return "error", url, str(exc)
            error = str(exc)
        except OSError as exc:
            error = str(exc)
        if attempt < 2:
            time.sleep(2 ** attempt)
    return "warning", url, error


def main():
    with (ROOT / "data/heroes.json").open(encoding="utf-8") as file:
        heroes = json.load(file)
    urls = set()
    collect(heroes, urls)
    parser = argparse.ArgumentParser()
    parser.add_argument("--changed", action="store_true", help="Check only URLs absent from HEAD")
    if parser.parse_args().changed:
        previous = subprocess.check_output(["git", "show", "HEAD:data/heroes.json"], cwd=ROOT)
        old = set()
        collect(json.loads(previous), old)
        urls -= old
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
        failures = [result for result in executor.map(check, sorted(urls)) if result]
    print(f"Checked {len(urls)} image URLs: {len(failures)} issues")
    for severity, url, error in failures:
        print(f"::{severity}::{url}: {error}")
    failures = [failure for failure in failures if failure[0] == "error"]
    return bool(failures)


if __name__ == "__main__":
    raise SystemExit(main())
