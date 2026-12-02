#!/usr/bin/env bash
# Dört ideoloji sahnesinin son render'ı ve videoya çevrilmesi, sırayla (tek GPU: paralel
# koşu toplam süreyi kısaltmıyor, yalnız her birini geciktiriyor).
#
#   bash scripts/art/ideology/render_all.sh [sahne ...]     # varsayılan: dördü
#
# Kareler .shots/ideology/<sahne>/anim (yarıda kalırsa kaldığı yerden sürer), çıktı
# assets/menu/ideology/<ideoloji>.webm + .webp. Sahne başına ~1.5-3 saat (RTX 5060).
set -u
cd "$(dirname "$0")/../../.."
BLENDER="/c/Program Files/Blender Foundation/Blender 5.3/blender.exe"
SCENES=("$@")
[ ${#SCENES[@]} -eq 0 ] && SCENES=(throne parliament fortress steelworks)
declare -A SCRIPT=([throne]=throne_hall [parliament]=parliament [fortress]=fortress [steelworks]=steelworks)
declare -A NAME=([throne]=conservative [parliament]=liberal [fortress]=nationalist [steelworks]=socialist)
declare -A SAMPLES=([throne]=80 [parliament]=64 [fortress]=64 [steelworks]=64)
PERIOD=240
FADE=24
for s in "${SCENES[@]}"; do
  out=".shots/ideology/$s/anim"
  mkdir -p "$out"
  have=$(ls "$out" 2>/dev/null | grep -c '^f_.*\.png$')
  if [ "$have" -lt $((PERIOD + FADE)) ]; then
    echo "[$(date +%H:%M)] $s render ($have / $((PERIOD + FADE)) hazır)"
    "$BLENDER" -b -P "scripts/art/ideology/${SCRIPT[$s]}.py" -- --out "$out" --res 1920 1080 \
      --samples "${SAMPLES[$s]}" > ".shots/ideology/$s/anim.log" 2>&1
  fi
  echo "[$(date +%H:%M)] $s encode"
  python scripts/art/ideology/encode.py --in "$out" --period $PERIOD --fade $FADE --name "${NAME[$s]}"
done
echo "[$(date +%H:%M)] bitti"
