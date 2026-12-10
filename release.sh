#!/usr/bin/env bash
# انتشار یک نسخه روی گیت‌هاب
#
#   bash release.sh 1.1.0
#
# کارهایی که می‌کند:
#   ۱. نسخه را در saiteban.php و readme.txt بررسی می‌کند
#   ۲. بسته را محلی می‌سازد تا مطمئن شویم سالم است
#   ۳. تگ v<نسخه> می‌زند و push می‌کند
#   ۴. GitHub Actions بسته را می‌سازد و Release را می‌گذارد
set -euo pipefail

VERSION="${1:-}"
REMOTE="${2:-origin}"

if [ -z "$VERSION" ]; then
	echo "روش استفاده: bash release.sh 1.1.0 [نام-ریموت]"
	exit 1
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

CODE_VERSION="$(grep -m1 "Version:" plugin/saiteban/saiteban.php | sed 's/.*Version:[[:space:]]*//' | tr -d ' \r')"
TAG="v$VERSION"

if [ "$CODE_VERSION" != "$VERSION" ]; then
	echo "خطا: نسخه در saiteban.php برابر $CODE_VERSION است ولی شما $VERSION دادید."
	echo "اول نسخه را در plugin/saiteban/saiteban.php و plugin/saiteban/readme.txt عوض کنید."
	exit 1
fi

if grep -q "Stable tag: $VERSION" plugin/saiteban/readme.txt; then
	echo "نسخه readme هماهنگ است."
else
	echo "هشدار: Stable tag در readme.txt با $VERSION هماهنگ نیست."
fi

if [ -n "$(git status --porcelain)" ]; then
	echo "خطا: تغییرات ذخیره‌نشده دارید. اول commit کنید."
	git status --short
	exit 1
fi

echo "ساخت بسته آزمایشی…"
bash build.sh

if ! python3 -c "
import zipfile,sys
z=zipfile.ZipFile('dist/saiteban.zip')
names=set(z.namelist())
for need in ['saiteban/saiteban.php','saiteban/app/index.html','saiteban/readme.txt']:
    if need not in names:
        print('کمبود:', need); sys.exit(1)
print('بسته سالم است.')
"; then
	exit 1
fi

if git rev-parse "$TAG" >/dev/null 2>&1; then
	echo "خطا: تگ $TAG از قبل وجود دارد."
	exit 1
fi

git tag -a "$TAG" -m "سایت‌بان $VERSION"
echo "تگ $TAG ساخته شد. در حال push…"
git push "$REMOTE" HEAD
git push "$REMOTE" "$TAG"

echo
echo "انجام شد. چند دقیقه بعد لینک دانلود این خواهد بود:"
echo "  https://github.com/<user>/<repo>/releases/latest/download/saiteban.zip"
echo "وضعیت ساخت را در تب Actions ببینید."
