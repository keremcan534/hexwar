// Ana menünün ideoloji seçicisi: dört bayrak, seçili bayrak dalgalanır, seçim arka plandaki
// Blender sahnesini değiştirir ve sayfa yenilenince hatırlanır; seçici menü sütununa binmez.
//   MENU_URL=http://127.0.0.1:41987 node scripts/ui/hx.mjs --plan scripts/ui/menu-ideology.plan.mjs \
//     --gpu --no-boot --w 1920 --h 1080 --server http://127.0.0.1:41987 --out .shots/menu-ideology
export default async function plan(hx) {
  await hx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }).catch(() => {});
  const url = process.env.MENU_URL ?? 'http://127.0.0.1:41987';
  const open = async () => {
    await hx.send('Page.navigate', { url: `${url}/` });
    await hx.waitFor('document.querySelector("#menu") && !document.querySelector("#menu").classList.contains("hidden")', 120000);
    await hx.sleep(3500);
  };
  const state = () => hx.ev(`(() => {
    const sel = document.querySelector('#menu .mm-flag.is-selected');
    const vids = [...document.querySelectorAll('#menu > video.menu-video')];
    const front = vids.find((v) => v.classList.contains('is-ready') && !v.paused) ?? null;
    const wave = sel?.querySelector('video');
    const r = (el) => { if (!el) return null; const b = el.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
    const nav = document.querySelector('#menu .mm-ideology');
    const col = document.querySelector('#menu .mm-column');
    const brand = document.querySelector('#menu .mm-brand');
    const a = nav?.getBoundingClientRect(), c = brand?.getBoundingClientRect();
    return {
      flags: document.querySelectorAll('#menu .mm-flag').length,
      selected: sel?.dataset.ideology ?? null,
      pressed: [...document.querySelectorAll('#menu .mm-flag')].filter((b) => b.getAttribute('aria-pressed') === 'true').length,
      name: document.querySelector('#menu .mm-ideology-name b')?.textContent,
      stored: localStorage.getItem('hexwar:menu-ideology'),
      art: document.querySelector('#menu-art')?.getAttribute('src'),
      artLoaded: (document.querySelector('#menu-art')?.naturalWidth ?? 0) > 0,
      video: front ? { src: front.getAttribute('src'), t: +front.currentTime.toFixed(2), w: front.videoWidth } : null,
      videos: vids.map((v) => ({ src: v.getAttribute('src'), ready: v.classList.contains('is-ready'), paused: v.paused, err: v.error?.code ?? null })),
      wave: wave ? { src: wave.getAttribute('src'), ready: wave.classList.contains('is-ready'), paused: wave.paused, t: +wave.currentTime.toFixed(2) } : null,
      navRect: r(nav), columnRect: r(col),
      // Seçici kimlik (logo + başlık) ile kesişmemeli; ekranın içinde kalmalı.
      overlapBrand: a && c ? !(a.right <= c.left || a.left >= c.right || a.bottom <= c.top || a.top >= c.bottom) : null,
      inside: a ? a.left >= 0 && a.top >= 0 && a.right <= innerWidth && a.bottom <= innerHeight : null,
    };
  })()`);
  await open();
  const first = await state();
  const shots = [await hx.shot(`ideology-${first.selected}-${hx.W}`)];
  const order = ['conservative', 'liberal', 'nationalist', 'socialist'];
  const visits = [];
  for (const id of order.filter((x) => x !== first.selected)) {
    await hx.clickSel(`#menu .mm-flag[data-ideology="${id}"]`);
    await hx.sleep(2600);
    const s = await state();
    await hx.sleep(1000);
    const t2 = await hx.ev(`(() => { const v = [...document.querySelectorAll('#menu > video.menu-video')].find((x) => x.classList.contains('is-ready') && !x.paused); return v ? +v.currentTime.toFixed(2) : null; })()`);
    const w2 = await hx.ev(`document.querySelector('#menu .mm-flag.is-selected video')?.currentTime ?? null`);
    visits.push({ id, ...s, videoAdvanced: s.video && t2 != null ? t2 > s.video.t || t2 < s.video.t - 5 : null,
      waveAdvanced: s.wave && w2 != null ? w2 !== s.wave.t : null });
    shots.push(await hx.shot(`ideology-${id}-${hx.W}`));
  }
  // Yenileyince son seçim gelir.
  const last = visits.at(-1)?.id ?? first.selected;
  await open();
  const after = await state();
  return { first, visits, remembered: after.selected === last, after, shots };
}
