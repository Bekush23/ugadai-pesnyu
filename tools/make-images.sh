#!/bin/bash
# Пересоздаёт PNG из исходников (macOS + Google Chrome): ./tools/make-images.sh
#   tools/og-image.html → assets/og-image.png (1200×630, карточка ссылки)
#   assets/favicon.svg  → assets/favicon-48.png и assets/apple-touch-icon.png (180×180)
set -euo pipefail
cd "$(dirname "$0")/.."
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

shot() { # файл.html ширина высота результат
  "$CHROME" --headless --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --user-data-dir="$TMP/profile" \
    --default-background-color=00000000 --window-size="$2,$3" --screenshot="$4" "file://$1" 2>/dev/null
}

shot "$PWD/tools/og-image.html" 1200 630 "$PWD/assets/og-image.png"

page() { printf '<style>*{margin:0}svg{display:block;width:720px;height:720px}</style>%s' "$1" > "$TMP/icon.html"; }
page "$(cat assets/favicon.svg)"
shot "$TMP/icon.html" 720 720 "$TMP/icon.png"
sips -z 48 48 "$TMP/icon.png" --out assets/favicon-48.png >/dev/null
# iPhone сам скругляет углы, поэтому иконка для него — без скругления
page "$(sed 's/ rx="15"//' assets/favicon.svg)"
shot "$TMP/icon.html" 720 720 "$TMP/touch.png"
sips -z 180 180 "$TMP/touch.png" --out assets/apple-touch-icon.png >/dev/null
sips -g pixelWidth -g pixelHeight assets/*.png
