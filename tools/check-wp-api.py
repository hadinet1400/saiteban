#!/usr/bin/env python3
"""بررسی سازگاری کد افزونه با API خود وردپرس.

چرا این ابزار؟
در نسخه‌های قبلی از `WP_REST_Request::set_attribute()` استفاده شده بود که
در وردپرس وجود ندارد و هر درخواست احراز‌شده را با خطای کشنده ۵۰۰ می‌خواباند.
همچنین `parse_json_params()` صدا زده می‌شد که در وردپرس protected است.
چون این خطاها فقط در زمان اجرا دیده می‌شوند، این ابزار در بیلد آن‌ها را
پیدا می‌کند و جلوی انتشار نسخهٔ خراب را می‌گیرد.

روش کار:
  ۱. فایل‌های کلاس‌های REST هستهٔ وردپرس از GitHub خوانده می‌شوند.
  ۲. متدهای public هر کلاس استخراج می‌شود.
  ۳. هر فراخوانی `$request->x(`، `$response->x(`، `$server->x(` در افزونه
     با این فهرست تطبیق داده می‌شود.

اجرا:  python3 tools/check-wp-api.py [--version 6.7]
"""

from __future__ import annotations

import argparse
import glob
import os
import re
import sys
import urllib.request

BASE = "https://raw.githubusercontent.com/WordPress/WordPress/{version}/{path}"

CORE_FILES = {
    "request": "wp-includes/rest-api/class-wp-rest-request.php",
    "response": "wp-includes/rest-api/class-wp-rest-response.php",
    "server": "wp-includes/rest-api/class-wp-rest-server.php",
    "http_response": "wp-includes/class-wp-http-response.php",
}

# فراخوانی‌هایی که روی آبجکت‌های دیگر انجام می‌شوند و بیرون از این بررسی‌اند.
IGNORED = {
    "get_error_code",     # WP_Error
    "get_error_message",  # WP_Error
    "get_error_data",     # WP_Error
}


def fetch(version: str) -> dict[str, str]:
    out = {}
    for key, path in CORE_FILES.items():
        url = BASE.format(version=version, path=path)
        with urllib.request.urlopen(url, timeout=30) as response:  # noqa: S310
            out[key] = response.read().decode("utf-8", "replace")
    return out


def public_methods(source: str) -> set[str]:
    return set(re.findall(r"public\s+(?:static\s+)?function\s+(\w+)", source))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--version", default="6.7")
    parser.add_argument("--root", default="plugin/saiteban")
    args = parser.parse_args()

    try:
        core = fetch(args.version)
    except Exception as error:  # noqa: BLE001
        print("دریافت سورس وردپرس ممکن نشد:", error)
        return 2

    known: set[str] = set()
    for source in core.values():
        known |= public_methods(source)

    problems = []

    files = glob.glob(os.path.join(args.root, "**", "*.php"), recursive=True)

    for path in files:
        source = open(path, encoding="utf-8").read()

        for match in re.finditer(r"\$(request|response|server)->(\w+)\s*\(", source):
            name = match.group(2)

            if name in known or name in IGNORED:
                continue

            line = source.count("\n", 0, match.start()) + 1
            problems.append(f"{path}:{line}  ${match.group(1)}->{name}()")

    if problems:
        print("متدهایی صدا زده شده‌اند که در وردپرس وجود ندارند یا public نیستند:")
        for item in problems:
            print("  -", item)
        return 1

    print(f"بررسی API وردپرس {args.version}: {len(files)} فایل سالم است.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
