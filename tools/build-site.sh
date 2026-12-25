#!/bin/bash
# Собирает папку для публикации: ./tools/build-site.sh https://имя.github.io/ugadai-pesnyu _site
# Копирует только файлы игры и подставляет адрес сайта вместо __SITE_URL__ в index.html:
# Telegram и соцсети понимают картинку карточки только по полному адресу.
set -euo pipefail
URL="${1:?укажите адрес сайта}"
OUT="${2:?укажите папку}"
URL="${URL%/}"
[[ "$URL" == https://* ]] || { echo "Адрес должен начинаться с https://: $URL" >&2; exit 1; }
cd "$(dirname "$0")/.."

mkdir -p "$OUT"
cp -R style.css js assets manifest.webmanifest "$OUT/"
sed "s|__SITE_URL__|$URL|g" index.html > "$OUT/index.html"

if grep -q "__SITE_URL__" "$OUT/index.html"; then echo "Адрес сайта не подставился" >&2; exit 1; fi
grep -q "content=\"$URL/assets/og-image.png\"" "$OUT/index.html" || { echo "В index.html нет og:image" >&2; exit 1; }
[ -f "$OUT/assets/og-image.png" ] || { echo "Нет картинки assets/og-image.png" >&2; exit 1; }
for icon in $(grep -o 'assets/[^"]*' manifest.webmanifest); do
  [ -f "$OUT/$icon" ] || { echo "Нет иконки из манифеста: $icon" >&2; exit 1; }
done
echo "Готово: $OUT для $URL"
