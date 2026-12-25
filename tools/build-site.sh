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

# Браузер помнит каждый файл по отдельности (на GitHub Pages — 10 минут), поэтому после
# обновления новая страница могла получить старый скрипт, и кнопки не работали.
# Кладём скрипты и стили по адресу с номером версии: новая страница берёт только свои файлы.
# Копии без номера (js/, style.css) остаются для страниц, запомненных до этого правила.
VERSION="$( (cat style.css; find js -name "*.js" | LC_ALL=C sort | xargs cat) | shasum | cut -c1-10)"
cp -R js "$OUT/js-$VERSION"
cp style.css "$OUT/style-$VERSION.css"
sed -e "s|__SITE_URL__|$URL|g" \
    -e "s|src=\"js/main.js\"|src=\"js-$VERSION/main.js\"|" \
    -e "s|href=\"style.css\"|href=\"style-$VERSION.css\"|" index.html > "$OUT/index.html"
for link in "src=\"js-$VERSION/main.js\"" "href=\"style-$VERSION.css\""; do
  grep -q "$link" "$OUT/index.html" || { echo "В index.html не подставилась версия: $link" >&2; exit 1; }
done

if grep -q "__SITE_URL__" "$OUT/index.html"; then echo "Адрес сайта не подставился" >&2; exit 1; fi
grep -q "content=\"$URL/assets/og-image.png\"" "$OUT/index.html" || { echo "В index.html нет og:image" >&2; exit 1; }
[ -f "$OUT/assets/og-image.png" ] || { echo "Нет картинки assets/og-image.png" >&2; exit 1; }
for icon in $(grep -o 'assets/[^"]*' manifest.webmanifest); do
  [ -f "$OUT/$icon" ] || { echo "Нет иконки из манифеста: $icon" >&2; exit 1; }
done
echo "Готово: $OUT для $URL"
