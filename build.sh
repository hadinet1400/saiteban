#!/usr/bin/env bash
# ساخت بسته نصب افزونه برای وردپرس و ژاکت
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SLUG="saiteban"
VERSION="$(grep -m1 "Version:" "$ROOT/plugin/$SLUG/saiteban.php" | sed 's/.*Version:[[:space:]]*//' | tr -d ' \r')"
OUT="$ROOT/dist"
ZIP="$OUT/$SLUG.zip"

mkdir -p "$OUT"
rm -f "$ZIP"

cd "$ROOT/plugin"
if command -v zip >/dev/null 2>&1; then
	# -9 بهترین فشرده‌سازی؛ نصب و به‌روزرسانی روی هاست کند سریع‌تر تمام می‌شود.
	zip -qr9 "$ZIP" "$SLUG" -x "*.DS_Store" "*/node_modules/*" "*.git*" "*.map"
else
	python3 - "$ZIP" "$SLUG" <<'PY'
import sys, zipfile, os
zip_path, slug = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
    for root, dirs, files in os.walk(slug):
        dirs[:] = [d for d in dirs if d not in ('.git', 'node_modules')]
        for f in files:
            if f == '.DS_Store':
                continue
            full = os.path.join(root, f)
            z.write(full, os.path.relpath(full, '.'))
PY
fi

echo "ساخته شد: dist/$(basename "$ZIP")   (نسخه $VERSION)"
echo "حجم: $(du -h "$ZIP" | cut -f1)"
