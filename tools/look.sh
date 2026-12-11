#!/bin/sh
# Swap in the current style sheet, capture it, and make a small copy to look at.
#   tools/look.sh <page title> <name> [crop WxH+X+Y]
# Captures go to captures/ (not committed: they can show your Steam name and library).
cd "$(dirname "$0")/.." || exit 1
page=${1:-Steam}; name=${2:-look}
css=${CSS:-theme/css/main.css}
[ "$NOSTYLE" ] || { node tools/steamdev.mjs restyle "$page" "$css" && perl -e 'select(undef,undef,undef,1.5)'; }
node tools/steamdev.mjs shot "$page" "captures/$name.png" || exit 1
if [ "$3" ]; then magick "captures/$name.png" -crop "$3" +repage "captures/_v.jpg"
else magick "captures/$name.png" -resize 1500x "captures/_v.jpg"; fi
