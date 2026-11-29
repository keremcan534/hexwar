// Ana menünün kod efekti envanteri ve sahne turu (2026-11-29, Kerem: "menüde hala kodla yapılmış
// menü efektleri ve arka planlar var istemiyorum"). Sayfa geneli codefx-probe toplamının yanında
// yalnız #menu altını sayar ve sondanın görmediklerini de ekler: ::before/::after, filtre,
// backdrop-filter, yazıya boyanmış gradyan. Giriş animasyonunun oynadığı, Blender videosunun
// ilerlediği ve her sahnenin görüntüsü de buradan alınır.
//   node scripts/ui/hx.mjs --plan scripts/ui/menu-fx.plan.mjs --gpu --no-boot --w 1920 --h 1080 \
//     --server http://127.0.0.1:41963 --out .shots/menu
// Ortam: MENU_TAG (görüntü adı öneki), MENU_SCENES=all|first (sahne turu), MENU_PANELS=1
// (kurulum ve künye levhaları da çekilir), MENU_TONE_CHECK=1 (pişmiş tonların tarayıcının
// kendi süzgeciyle farkı: kaynak eski CSS süzgeciyle tuvale çizilir, pişmiş dosya süzgeçsiz),
// MENU_ENTRANCE_SHOTS=1 (giriş animasyonunun durdurulmuş kareleri), MENU_CAMPAIGN=1 (süren
// kampanyayla dönülen menü), MENU_QUERY=theme=light (ek adres parametresi).
import { join } from 'node:path';

// Menünün 2026-11-29'a dek CSS'te uyguladığı süzgeçler (scripts/art/menu-scene-tones.py pişirir).
const OLD_TONES = [
  ['assets/menu/main-menu.jpg', 'assets/menu/scene/bombardment.jpg', 'saturate(0.88) contrast(1.04) brightness(0.94)'],
  ['assets/menu/palace-hall.jpg', 'assets/menu/scene/imperial-hall.jpg', 'saturate(0.78) contrast(1.06) brightness(1.02)'],
  ['assets/menu/harbour-dawn.jpg', 'assets/menu/scene/harbour.jpg', 'saturate(0.72) contrast(1.14) brightness(0.98)'],
  ['assets/menu/palace-square.jpg', 'assets/menu/scene/rainy-capital.jpg', 'saturate(0.76) contrast(1.08) brightness(1.0)'],
  ['assets/menu/rail-yard.jpg', 'assets/menu/scene/rail-yard.jpg', 'saturate(0.8) contrast(1.1) brightness(0.95)'],
  ['assets/menu/coast-fort.jpg', 'assets/menu/scene/coast-fort.jpg', 'saturate(0.74) contrast(1.1) brightness(0.97)'],
  ['assets/menu/tulip-night.jpg', 'assets/menu/scene/crescent-night.jpg', 'saturate(0.9) contrast(1.05) brightness(1.06)'],
  ['assets/menu/valley-town.jpg', 'assets/menu/scene/valley.jpg', 'saturate(0.85) contrast(1.08) brightness(0.96)'],
  ['assets/menu/burning-street.jpg', 'assets/menu/scene/burning-street.jpg', 'saturate(0.86) contrast(1.06) brightness(0.92)'],
  ['assets/menu/field-road.jpg', 'assets/menu/scene/field-road.jpg', 'saturate(0.9) contrast(1.12) brightness(0.92)'],
  ['assets/menu/eye-mark.png', 'assets/menu/eye-mark-brass.webp', 'saturate(0.5) hue-rotate(168deg) brightness(1.08)'],
];

const TONE_CHECK = (pairs) => `(async () => {
  const load = async (src) => { const img = new Image(); img.src = src; await img.decode(); return img; };
  const out = [];
  for (const [orig, baked, filter] of ${JSON.stringify(pairs)}) {
    const a = await load(orig);
    const b = await load(baked);
    const w = a.naturalWidth, h = a.naturalHeight;
    const ca = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    ca.filter = filter;
    ca.drawImage(a, 0, 0);
    const cb = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    cb.drawImage(b, 0, 0, w, h);
    const da = ca.getImageData(0, 0, w, h).data;
    const db = cb.getImageData(0, 0, w, h).data;
    let sum = 0, n = 0, big = 0;
    for (let i = 0; i < da.length; i += 4) {
      const wgt = Math.min(da[i + 3], db[i + 3]) / 255;
      if (wgt < 0.5) continue;
      for (let k = 0; k < 3; k++) { const d = Math.abs(da[i + k] - db[i + k]); sum += d; n++; if (d > 12) big++; }
    }
    out.push({ baked, mean: +(sum / Math.max(1, n)).toFixed(2), over12: +(100 * big / Math.max(1, n)).toFixed(3) });
  }
  return out;
})()`;

const MENU_SCAN = `(() => {
  const effOpacity = (el) => { let o = 1; for (let e = el; e && e.nodeType === 1; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
  const sig = (el, pseudo) => {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\\s+/).filter((c) => c && !/^(on|active|is-|hidden)/.test(c)).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (cls ? '.' + cls : '') + (pseudo ?? '');
  };
  const rows = [];
  const look = (el, pseudo) => {
    const cs = getComputedStyle(el, pseudo);
    if (pseudo && (cs.content === 'none' || cs.content === 'normal')) return;
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    if (!pseudo && (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > innerHeight || r.left > innerWidth)) return;
    if (effOpacity(el) < 0.05) return;
    const kinds = [];
    const bg = cs.backgroundImage;
    if (bg && bg.includes('gradient(')) kinds.push(bg.includes('url(') ? 'gradyan+resim' : 'gradyan');
    if (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') kinds.push('yazı-gradyanı');
    if (cs.boxShadow && cs.boxShadow !== 'none') kinds.push('gölge');
    if (cs.textShadow && cs.textShadow !== 'none') kinds.push('yazı-gölgesi');
    if (cs.filter && cs.filter !== 'none') kinds.push('filtre:' + cs.filter.slice(0, 60));
    if (cs.backdropFilter && cs.backdropFilter !== 'none') kinds.push('backdrop');
    const imgBorder = cs.borderImageSource && cs.borderImageSource !== 'none';
    const line = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs['border' + s + 'Width']) > 0 && cs['border' + s + 'Style'] !== 'none'
      && !/rgba\\(\\d+, \\d+, \\d+, 0\\)|transparent/.test(cs['border' + s + 'Color']));
    if (line && !imgBorder) kinds.push('çizgi');
    if (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) kinds.push('dış-çizgi');
    const plainFill = !pseudo && el.tagName !== 'IMG' && el.tagName !== 'VIDEO' && el.tagName !== 'CANVAS'
      && cs.backgroundImage === 'none' && !/rgba\\(\\d+, \\d+, \\d+, 0\\)|transparent/.test(cs.backgroundColor) && r.width * r.height > 400;
    if (plainFill) kinds.push('düz-dolgu');
    if (pseudo && !kinds.length && !/url\\(/.test(cs.backgroundImage) && !/rgba\\(\\d+, \\d+, \\d+, 0\\)|transparent/.test(cs.backgroundColor)) kinds.push('süs-dolgu');
    if (kinds.length) rows.push({ sig: sig(el, pseudo), kinds });
  };
  const menu = document.querySelector('#menu');
  for (const el of [menu, ...menu.querySelectorAll('*')]) {
    if (el.closest('svg')) continue;
    look(el);
    look(el, '::before');
    look(el, '::after');
  }
  const anims = [...new Set(document.getAnimations().filter((a) => a.effect?.target?.closest?.('#menu')).map((a) => a.animationName ?? a.constructor.name))];
  return { n: rows.length, rows, anims };
})()`;

export default async function plan(hx) {
  // Başsız Chrome "hareketi azalt" diye açılabiliyor; menü hareket ayarını oradan okur.
  await hx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }).catch(() => {});
  const tag = process.env.MENU_TAG ?? 'menu';
  const scenesMode = process.env.MENU_SCENES ?? 'first';
  // MENU_QUERY: ek adres parametresi (theme=light, accent=steel): menü her temada aynı kalmalı.
  await hx.send('Page.navigate', { url: `${hx.SERVER}/?boot=fast${process.env.MENU_QUERY ? `&${process.env.MENU_QUERY}` : ''}` });
  await hx.waitFor('window.menu && document.querySelector("#menu") && !document.querySelector("#menu").classList.contains("hidden")', 90000);
  await hx.waitFor('document.querySelector("#menu-art")?.complete', 15000).catch(() => {});

  // Giriş animasyonu: baştan oynatılır, sonra animasyonlar durdurulup belirli anlara
  // sarılır. Duvar saatiyle örneklemek güvenilmezdi: başsız sayfa dünya ısıtırken kare
  // vermiyor, ekran görüntüsü bir saniye sürüyordu. Saydamlık her anda okunur.
  await hx.ev('menu.replayEntrance(); clearTimeout(menu.enterTimer); 1');
  const entrance = [];
  const entranceShots = process.env.MENU_ENTRANCE_SHOTS === '1';
  const enteringShots = [];
  for (const t of [0, 300, 700, 1000, 1500, 2300]) {
    entrance.push(await hx.ev(`(() => {
      const anims = document.getAnimations().filter((a) => a.effect?.target?.closest?.('#menu .mm-column, #menu .mm-caption'));
      for (const a of anims) { a.pause(); a.currentTime = ${t}; }
      const o = (s) => { const el = document.querySelector(s); return el ? Number(getComputedStyle(el).opacity).toFixed(2) : null; };
      return { t: ${t}, anims: anims.length, plate: o('#menu .mm-column'), brand: o('#menu .mm-brand'), rule: o('#menu .mm-rule'), cta: o('#menu .mm-cta'), item: o('#menu #menu-settings'), foot: o('#menu .mm-foot') };
    })()`));
    if (entranceShots) enteringShots.push(await hx.shot(`${tag}-${hx.W}-giris-${String(t).padStart(4, '0')}`));
  }
  await hx.ev(`(() => { for (const a of document.getAnimations()) if (a.effect?.target?.closest?.('#menu')) a.finish(); menu.el.root.classList.remove('is-entering'); return 1; })()`);
  await hx.sleep(600);

  await hx.inject(join(hx.probes, 'codefx-probe.js'));
  const probe = await hx.ev('(() => { const r = __codeFxProbe(); return { total: r.total, menuRows: r.rows.filter((x) => /menu|mm-/.test(x.sig)) }; })()');
  const scan = await hx.ev(MENU_SCAN);

  // Blender videosu: oynuyor mu, kare ilerliyor mu.
  const v1 = await hx.ev(`(() => { const v = document.querySelector('#menu .menu-video'); return v ? { src: v.getAttribute('src'), ready: v.classList.contains('is-ready'), paused: v.paused, t: v.currentTime } : null; })()`);
  await hx.sleep(1200);
  const v2 = await hx.ev(`document.querySelector('#menu .menu-video')?.currentTime ?? null`);
  const video = v1 ? { ...v1, advanced: v2 > v1.t, t2: v2 } : null;

  const shots = [];
  const sceneCount = await hx.ev(`document.querySelectorAll('#menu-theme-list .menu-chip').length || 1`);
  const scenes = scenesMode === 'all' ? sceneCount : 1;
  for (let i = 0; i < scenes; i++) {
    if (i > 0) {
      await hx.ev(`document.querySelector('#menu-scene').click(); 1`);
      await hx.waitFor('document.querySelector("#menu-art").complete', 15000).catch(() => {});
      await hx.sleep(900);
    }
    const theme = await hx.ev(`document.querySelector('#menu').dataset.theme`);
    shots.push(await hx.shot(`${tag}-${hx.W}-${String(i).padStart(2, '0')}-${theme}`));
  }

  const panels = {};
  if (process.env.MENU_PANELS === '1') {
    await hx.ev(`document.querySelector('#menu-create').click(); 1`);
    await hx.sleep(2600);
    panels.setup = await hx.ev(MENU_SCAN);
    shots.push(await hx.shot(`${tag}-${hx.W}-setup`));
    await hx.key('Escape');
    await hx.ev(`document.querySelector('#menu-credits').click(); 1`);
    await hx.sleep(700);
    panels.credits = await hx.ev(MENU_SCAN);
    shots.push(await hx.shot(`${tag}-${hx.W}-credits`));
    await hx.key('Escape');
    // Satırın üstüne gelinmiş hâli (seçim işareti ve alt çizgi).
    const r = await hx.ev(`(() => { const b = document.querySelector('#menu-random').getBoundingClientRect(); return { x: b.x + 60, y: b.y + b.height / 2 }; })()`);
    await hx.hover(r.x, r.y);
    await hx.sleep(500);
    panels.hover = await hx.ev(MENU_SCAN);
    shots.push(await hx.shot(`${tag}-${hx.W}-hover`));
  }
  // Süren kampanyayla dönülen menü: birincil kartta bayrak, ulus ve Continue/Load satırları.
  if (process.env.MENU_CAMPAIGN === '1') {
    await hx.ev(`(() => { game.newWorld('MENUFX1'); menu.reopen(); return 1; })()`);
    await hx.waitFor('document.querySelector("#menu-cta.is-campaign")', 60000);
    await hx.sleep(2800);
    panels.campaign = await hx.ev(MENU_SCAN);
    panels.campaignFit = await hx.ev(`(() => { const r = document.querySelector('#menu .mm-column').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), h: innerHeight }; })()`);
    shots.push(await hx.shot(`${tag}-${hx.W}-campaign`));
  }
  const tones = process.env.MENU_TONE_CHECK === '1' ? await hx.ev(TONE_CHECK(OLD_TONES)) : null;
  return { probeTotal: probe.total, probeMenu: probe.menuRows, scan, panels, entrance, video, tones, shots: [...enteringShots, ...shots] };
}
