#!/usr/bin/env bash
# Harita masası karelerini menü videosuna çevirir (scripts/art/menu_scene.py çıktısı).
# İleri + geri (ping-pong): kamera kaymasının hızı iki uçta sıfır, dönüş fark edilmez;
# yarı uzunluk render edilir. 1280×720 kare 1920×1080'e lanczos ile büyür (sahne alan
# derinliğiyle zaten yumuşak), hafif keskinleştirme ve ince film greni eklenir.
#
#   bash scripts/art/menu-scene-encode.sh [kare klasörü] [çıkış klasörü]
set -euo pipefail
IN="${1:-.shots/menu-render/anim}"
OUT="${2:-assets/menu/scene}"
SEQ="$(mktemp -d)"
mkdir -p "$OUT"
files=("$IN"/f_*.png)
n=${#files[@]}
i=0
for ((k = 0; k < n; k++)); do cp "${files[$k]}" "$SEQ/s_$(printf %04d $i).png"; i=$((i + 1)); done
for ((k = n - 2; k >= 1; k--)); do cp "${files[$k]}" "$SEQ/s_$(printf %04d $i).png"; i=$((i + 1)); done
VF="scale=1920:1080:flags=lanczos,unsharp=5:5:0.45:5:5:0.0,noise=alls=4:allf=t,format=yuv420p"
ffmpeg -y -v error -framerate 24 -i "$SEQ/s_%04d.png" -vf "$VF" -c:v libvpx-vp9 -b:v 0 -crf 27 \
  -row-mt 1 -deadline good -cpu-used 2 -pass 1 -an -f null NUL
ffmpeg -y -v error -framerate 24 -i "$SEQ/s_%04d.png" -vf "$VF" -c:v libvpx-vp9 -b:v 0 -crf 27 \
  -row-mt 1 -deadline good -cpu-used 2 -pass 2 -an "$OUT/war-table.webm"
rm -rf "$SEQ" ffmpeg2pass-0.log
ls -la "$OUT/war-table.webm"
