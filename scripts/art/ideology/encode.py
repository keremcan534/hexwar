"""İdeoloji sahnesinin karelerini menü videosuna çevirir (kit.py çıktısı, 16 bit PNG).

Gerçek döngü: N + F kare render edilir; çıkışın ilk F karesi, render'ın son F karesinden
(N..N+F-1) baştaki F kareye yumuşak geçişle erir. Kamera ve bezler N'de kendine döndüğü için
iki uçta sabit sahne aynıdır; erime yalnız duman, kıvılcım ve alevde olur.

    python scripts/art/ideology/encode.py --in .shots/ideology/throne/anim --period 240 --fade 24 \
        --name conservative [--crf 31] [--grain 3] [--size 1920x1080] [--sharpen 0.35]

Çıktı: assets/menu/ideology/<ad>.webm (VP9, ses yok) ve <ad>.webp (ilk kare, poster).
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile

import cv2
import numpy as np

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..'))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--in', dest='src', required=True)
    ap.add_argument('--period', type=int, required=True)
    ap.add_argument('--fade', type=int, default=24)
    ap.add_argument('--name', required=True)
    ap.add_argument('--out', default=os.path.join(ROOT, 'assets', 'menu', 'ideology'))
    ap.add_argument('--crf', type=int, default=31)
    ap.add_argument('--grain', type=float, default=3.0)
    ap.add_argument('--size', default='1920x1080')
    ap.add_argument('--sharpen', type=float, default=0.3)
    ap.add_argument('--fps', type=int, default=24)
    ap.add_argument('--keep', action='store_true')
    a = ap.parse_args()
    src = a.src if os.path.isabs(a.src) else os.path.join(ROOT, a.src)
    N, F = a.period, a.fade
    need = N + F
    frames = [os.path.join(src, f'f_{i:04d}.png') for i in range(need)]
    missing = [p for p in frames if not os.path.exists(p)]
    if missing:
        sys.exit(f'eksik kare: {len(missing)} (ilk: {missing[0]})')
    tmp = tempfile.mkdtemp(prefix='ideoloji-')
    try:
        for i in range(N):
            dst = os.path.join(tmp, f's_{i:04d}.png')
            if i < F:
                t = (i + 0.5) / F
                s = t * t * (3 - 2 * t)
                head = cv2.imread(frames[i], cv2.IMREAD_UNCHANGED).astype(np.float32)
                tail = cv2.imread(frames[N + i], cv2.IMREAD_UNCHANGED).astype(np.float32)
                mix = tail * (1 - s) + head * s
                cv2.imwrite(dst, np.clip(mix + 0.5, 0, 65535).astype(np.uint16))
            else:
                shutil.copyfile(frames[i], dst)
        w, h = a.size.split('x')
        vf = [f'scale={w}:{h}:flags=lanczos']
        if a.sharpen > 0:
            vf.append(f'unsharp=5:5:{a.sharpen}:5:5:0.0')
        vf.append('format=yuv420p')
        if a.grain > 0:
            vf.append(f'noise=alls={a.grain:g}:allf=t')
        vf = ','.join(vf)
        os.makedirs(a.out, exist_ok=True)
        webm = os.path.join(a.out, f'{a.name}.webm')
        common = ['ffmpeg', '-y', '-v', 'error', '-framerate', str(a.fps), '-i', os.path.join(tmp, 's_%04d.png'),
                  '-vf', vf, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', str(a.crf), '-row-mt', '1',
                  '-tile-columns', '2', '-deadline', 'good', '-cpu-used', '2', '-g', str(N), '-an']
        log = os.path.join(tmp, 'pass')
        subprocess.run(common + ['-pass', '1', '-passlogfile', log, '-f', 'null', os.devnull], check=True)
        subprocess.run(common + ['-pass', '2', '-passlogfile', log, webm], check=True)
        poster = os.path.join(a.out, f'{a.name}.webp')
        # Poster videonun İLK karesidir (erimiş kare): video oynayınca kayma olmasın.
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', os.path.join(tmp, 's_0000.png'),
                        '-vf', f'scale={w}:{h}:flags=lanczos,format=rgb24', '-c:v', 'libwebp',
                        '-quality', '84', '-compression_level', '6', poster], check=True)
        mb = os.path.getsize(webm) / 1e6
        kb = os.path.getsize(poster) / 1e3
        print(f'{webm}: {mb:.2f} MB, {N} kare ({N / a.fps:.1f} sn); poster {kb:.0f} KB')
    finally:
        if a.keep:
            print('geçici:', tmp)
        else:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    main()
