// Haritada yüzen kutular (bilgi paneli #sheet, katman menüsü, harita lejantı, cephe araçları):
// çerçeve, yatay taşma ve kırpılma ölçüsü. Kerem 2026-11-29: "bu köşeler ne abi"; dar pencerede
// (Browser pane) panelin solunda yazılar kesik ("ally point", "UTPUT"), sağda "cap 5", altta son
// satır çerçevenin altında.
//   node scripts/ui/hx.mjs --plan scripts/ui/sheet-frame.plan.mjs --gpu --w 1536 --h 864 --out .shots/panel
//   dar pencere: --w 566 --h 700 ile DPR=1.25 (561-639 px'te panel 372 px'ten dardır)
// Ortam: SHEET_TAG (dosya öneki), DPR (aygıt piksel oranı), SHEET_REV (karşılaştırma sürümü: index.html
// ve src/ altında o sürümden bu yana değişen dosyalar git'ten verilir; --no-boot ile koşulur, açılışı
// plan yapar). Dönen JSON her hâlde kutunun iç kutusunu, yatay taşmayı (sw-cw), iç kutunun dışına
// taşan ve kırpılan metin öğelerini verir; boş liste = temiz.
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const TAG = process.env.SHEET_TAG ?? 'panel';
const DPR = Number(process.env.DPR ?? 1);
const REV = process.env.SHEET_REV ?? '';
// hx'in --query bayrağı (ör. theme=light): açılışı plan yapınca adrese o da eklenir.
const QUERY = process.argv.includes('--query') ? `&${process.argv[process.argv.indexOf('--query') + 1]}` : '';

// Sayfada koşan ölçü: kutunun kenarlık, dolgu, kaydırma çubuğu ve çerçeve resminin içe giren payı;
// içindeki her metin düğümünün sahibinin sol/sağ kenarı (getBoundingClientRect) iç kutuda mı.
const PROBE = `(() => {
  const px = (v) => parseFloat(v) || 0;
  const label = (el) => {
    const cls = typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '';
    return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls;
  };
  window.__boxProbe = (sel) => {
    const el = document.querySelector(sel);
    if (!el || !el.getClientRects().length) return null;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    const r = el.getBoundingClientRect();
    const bl = px(cs.borderLeftWidth), br = px(cs.borderRightWidth), bt = px(cs.borderTopWidth), bb = px(cs.borderBottomWidth);
    const vbar = el.offsetWidth - el.clientWidth - bl - br;
    const hbar = el.offsetHeight - el.clientHeight - bt - bb;
    // Kırpma kutusu (dolgu kutusu, çubuk payı düşülmüş) ve iç kutu (içerik kutusu).
    const clip = { l: r.left + bl, r: r.right - br - vbar, t: r.top + bt, b: r.bottom - bb - hbar };
    const inner = { l: clip.l + px(cs.paddingLeft), r: clip.r - px(cs.paddingRight), t: clip.t + px(cs.paddingTop), b: clip.b - px(cs.paddingBottom) };
    // Çerçeve resmi kenarlıktan geniş çizilirse (border-image-width > border-width) içe girer.
    const hasImage = cs.borderImageSource && cs.borderImageSource !== 'none';
    const imgW = px(cs.borderImageWidth) || Math.max(bl, br);
    const band = hasImage ? Math.max(Math.max(bl, br), imgW - px(cs.borderImageOutset)) : Math.max(bl, br);
    const frame = { l: r.left + band, r: r.right - band, t: r.top + band, b: r.bottom - band };
    const texts = [];
    const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const seen = new Set();
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      if (!n.nodeValue.trim()) continue;
      const host = n.parentElement;
      if (seen.has(host) || !host.getClientRects().length) continue;
      seen.add(host);
      const hcs = getComputedStyle(host);
      if (hcs.visibility === 'hidden' || hcs.display === 'none') continue;
      const hr = host.getBoundingClientRect();
      if (hr.width < 1 || hr.height < 1) continue;
      texts.push({ host, hr });
    }
    const out = [];
    const clipped = [];
    const underFrame = [];
    for (const { host, hr } of texts) {
      const name = label(host) + ' "' + host.textContent.trim().replace(/\\s+/g, ' ').slice(0, 26) + '"';
      const dl = inner.l - hr.left;
      const dr = hr.right - inner.r;
      if (dl > 0.5 || dr > 0.5) out.push(name + ' L' + dl.toFixed(1) + ' R' + dr.toFixed(1));
      // Kaydırılan kutuda dikeyde dışarıda kalan satır kaydırmayla okunur; yatayda kalan okunmaz.
      const inView = hr.bottom > clip.t && hr.top < clip.b;
      if (inView && (hr.left < clip.l - 0.5 || hr.right > clip.r + 0.5)) clipped.push(name + ' ' + Math.round(hr.left - clip.l) + '/' + Math.round(clip.r - hr.right));
      // Çerçeve şeridinin üstünde ÇİZİLEN yazı: görünen parça (kırpma kutusuyla kesişim)
      // çerçevenin iç kenarını aşıyor mu. Kırpma çerçevenin iç kenarındaysa hiç olmaz.
      const vis = { l: Math.max(hr.left, clip.l), r: Math.min(hr.right, clip.r), t: Math.max(hr.top, clip.t), b: Math.min(hr.bottom, clip.b) };
      if (vis.r > vis.l && vis.b > vis.t && (vis.l < frame.l - 0.5 || vis.r > frame.r + 0.5 || vis.t < frame.t - 0.5 || vis.b > frame.b + 0.5)) underFrame.push(name);
    }
    // Son satır: kutu en alta kaydırılmışken son metnin alt kenarı görünen iç kutuda mı.
    const last = texts.length ? texts.reduce((a, b) => (b.hr.bottom > a.hr.bottom ? b : a)) : null;
    const lastLine = last ? { text: last.host.textContent.trim().slice(0, 30), bottom: Math.round(last.hr.bottom), clipBottom: Math.round(clip.b), frameBottom: Math.round(frame.b), below: Math.round(last.hr.bottom - Math.min(clip.b, frame.b)) } : null;
    // Yatay taşmanın kaynağı: iç kutunun sağından taşan en geniş öğeler.
    const wide = [...el.querySelectorAll('*')].filter((c) => c.getClientRects().length)
      .map((c) => ({ c, d: c.getBoundingClientRect().right - inner.r }))
      .filter((x) => x.d > 0.5).sort((a, b) => b.d - a.d).slice(0, 5)
      .map((x) => label(x.c) + ' +' + x.d.toFixed(1));
    return {
      rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
      overflow: cs.overflowX + '/' + cs.overflowY,
      border: [bl, bt].join('/'), borderImage: hasImage ? cs.borderImageSource.slice(-30, -2) + ' w' + cs.borderImageWidth + ' o' + cs.borderImageOutset : 'none',
      padding: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].map(px).join(' '),
      vbar, hbar, band: +band.toFixed(1),
      scroll: { w: el.scrollWidth, cw: el.clientWidth, left: el.scrollLeft, h: el.scrollHeight, ch: el.clientHeight, top: el.scrollTop },
      inner: [inner.l, inner.r].map((v) => +v.toFixed(1)),
      texts: texts.length, outside: out, clipped, underFrame: underFrame.length, underFrameSamples: underFrame.slice(0, 6), lastLine, wide,
    };
  };
  return 'box probe ready';
})()`;

// Karşılaştırma sürümü: index.html ve src/ altında o sürümden bu yana değişen dosyalar ağdan değil
// git'ten verilir (CDP Fetch). Aynı sunucu ve aynı port önceki hâli de ölçer.
function revFiles(rev) {
  const root = join(import.meta.dirname, '../..');
  const names = execFileSync('git', ['diff', '--name-only', rev, '--', 'index.html', 'src'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter(Boolean);
  const files = new Map();
  for (const name of names) {
    let body = null;
    try { body = execFileSync('git', ['show', `${rev}:${name}`], { cwd: root, maxBuffer: 64 << 20 }); } catch { body = null; }
    files.set(`/${name}`, body);
  }
  return files;
}

async function boot(hx, files) {
  if (DPR !== 1) await hx.send('Emulation.setDeviceMetricsOverride', { width: hx.W, height: hx.H, deviceScaleFactor: DPR, mobile: false });
  if (files?.size) {
    const patterns = [...files.keys()].map((p) => ({ urlPattern: `${hx.SERVER}${p}*` }));
    if (files.has('/index.html')) patterns.push({ urlPattern: `${hx.SERVER}/?*` });
    await hx.send('Fetch.enable', { patterns });
    hx.listeners.push((msg) => {
      if (msg.method !== 'Fetch.requestPaused') return;
      const { requestId, request } = msg.params;
      const path = new URL(request.url).pathname;
      const body = files.get(path === '/' ? '/index.html' : path);
      if (body === undefined) { hx.send('Fetch.continueRequest', { requestId }).catch(() => {}); return; }
      if (body === null) { hx.send('Fetch.fulfillRequest', { requestId, responseCode: 404, body: '' }).catch(() => {}); return; }
      const type = /\.css$/.test(path) ? 'text/css' : /\.m?js$/.test(path) ? 'text/javascript' : 'text/html';
      hx.send('Fetch.fulfillRequest', {
        requestId, responseCode: 200, body: body.toString('base64'),
        responseHeaders: [{ name: 'Content-Type', value: `${type}; charset=utf-8` }, { name: 'Cache-Control', value: 'no-store' }],
      }).catch(() => {});
    });
  }
  await hx.send('Page.navigate', { url: `${hx.SERVER}/?seed=${encodeURIComponent(hx.SEED)}&boot=fast${QUERY}` });
  await hx.waitFor('window.game && game.world && document.querySelector("#nation-picker")', 60000);
  await hx.sleep(300);
  await hx.ev(`(() => { const b = document.querySelector('#nation-picker [data-play]'); if (b) b.click(); })()`);
  await hx.waitFor('!document.body.classList.contains("picker-open")', 10000).catch(() => {});
  await hx.sleep(500);
}

export default async function plan(hx) {
  const booted = await hx.ev('!!(window.game && game.world)').catch(() => false);
  if (!booted) await boot(hx, REV ? revFiles(REV) : null);
  else if (DPR !== 1) await hx.send('Emulation.setDeviceMetricsOverride', { width: hx.W, height: hx.H, deviceScaleFactor: DPR, mobile: false });
  await hx.sleep(2500);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  await hx.ev(PROBE);
  const layout = () => hx.ev(`(() => { const r = __layoutProbe(document.body); return { unreachable: r.unreachable.slice(0, 6), offscreen: r.offscreen.slice(0, 6) }; })()`);
  const box = (sel) => hx.ev(`__boxProbe(${JSON.stringify(sel)})`);
  const out = { tag: TAG, rev: REV || 'worktree', dpr: DPR, steps: {} };
  const clipOf = async (sel, pad = 14) => {
    const r = await hx.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    if (!r || !r.w) return null;
    const x = Math.max(0, r.x - pad); const y = Math.max(0, r.y - pad);
    return { x, y, width: Math.min(hx.W - x, r.w + pad * 2), height: Math.min(hx.H - y, r.h + pad * 2) };
  };
  const snap = async (name, sel) => hx.shot(`${TAG}-${hx.W}-${name}`, await clipOf(sel));
  const away = async () => { await hx.hover(hx.W - 40, Math.round(hx.H / 2)); await hx.sleep(200); };

  // 1. Oyuncunun kendi province'i: başkent DEĞİL (Recruit katı yok), çok province'li bir state'te.
  const pick = await hx.ev(`(() => {
    const w = game.world; const me = game.turns.playerNation; const cap = w.nations[me].capital;
    const own = w.tiles.filter((t) => t.owner === me && t.terrain.passable && !t.terrain.water && t !== cap && !t.city);
    const big = own.map((t) => ({ t, n: w.provinces?.[t.provinceId]?.tileIdx.length ?? 0 })).sort((a, b) => b.n - a.n)[0];
    const t = big?.t ?? cap;
    game.focusTile(t);
    return { nation: w.nations[me].name, tile: [t.q, t.r], hexes: big?.n ?? 0 };
  })()`);
  await hx.sleep(700);
  await away();
  out.steps.province = { pick, idle: await box('#sheet') };
  await snap('1-province', '#sheet');

  // 2. Fare panelin üstünde (eski .sheet:hover kaydırma kuralı burada devreye giriyordu).
  const sheetMid = await hx.ev(`(() => { const r = document.querySelector('#sheet').getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) }; })()`);
  await hx.hover(sheetMid.x, sheetMid.y);
  await hx.sleep(250);
  out.steps.provinceHover = await box('#sheet');
  // Yatay tekerlek (Shift + tekerlek ya da dokunmatik yüzey): kutu yana kayabiliyor mu?
  await hx.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: sheetMid.x, y: sheetMid.y, deltaX: 120, deltaY: 0 });
  await hx.sleep(300);
  out.steps.provinceWheelX = await box('#sheet');
  await snap('2-province-hover-wheelx', '#sheet');
  await hx.ev(`document.querySelector('#sheet').scrollLeft = 0`);
  // Sağ kenardaki Develop düğmesi odak alınca tarayıcı onu görünüre kaydırır: taşma varsa
  // gizli taşmalı kutu yana kayar ve geri dönmez.
  const develop = await hx.ev(`(() => { const b = document.querySelector('#sheet [data-develop]'); if (!b) return null; b.focus(); return document.querySelector('#sheet').scrollLeft; })()`);
  out.steps.provinceFocusDevelop = { scrollLeftAfterFocus: develop, box: await box('#sheet') };
  await snap('2b-province-focus-develop', '#sheet');
  await hx.ev(`document.activeElement?.blur?.(); document.querySelector('#sheet').scrollLeft = 0`);

  // 3. En üst ve en alt (yalnız kutu taşıyorsa anlamlı; taşmıyorsa ikisi aynı kare).
  await hx.ev(`document.querySelector('#sheet').scrollTop = 0`);
  await hx.sleep(150);
  out.steps.provinceTop = await box('#sheet');
  await snap('3-province-top', '#sheet');
  await hx.ev(`(() => { const s = document.querySelector('#sheet'); s.scrollTop = s.scrollHeight; })()`);
  await hx.sleep(150);
  out.steps.provinceBottom = await box('#sheet');
  await snap('4-province-bottom', '#sheet');
  await away();
  out.steps.provinceLayout = await layout();

  // 3b. Develop odağı açık (ad sayacın yanına yazılır) ve odak listesi açık: kart genişlemesin.
  await hx.ev(`document.querySelector('#sheet').scrollTop = 0`);
  const devBefore = await hx.ev(`document.querySelector('#sheet [data-develop]')?.getAttribute('aria-pressed') ?? null`);
  if (devBefore !== null) {
    await hx.clickSel('#sheet [data-develop]');
    await hx.sleep(500);
    await away();
    out.steps.developOn = { pressed: await hx.ev(`document.querySelector('#sheet [data-develop]')?.getAttribute('aria-pressed') ?? null`), box: await box('#sheet') };
    await snap('3b-develop-on', '#sheet');
    if (out.steps.developOn.pressed !== devBefore) { await hx.clickSel('#sheet [data-develop]'); await hx.sleep(400); }
  }
  if (await hx.ev(`!!document.querySelector('#sheet [data-focus-list]')`)) {
    await hx.clickSel('#sheet [data-focus-list]');
    await hx.sleep(400);
    await away();
    out.steps.focusList = await box('#sheet');
    await snap('3c-focus-list', '#sheet');
    await hx.ev(`document.querySelector('#sheet [data-focus-list]')?.click()`);
    await hx.sleep(300);
  }

  // 4. Başkent: künye + Recruit katı + Rally point (en kalabalık kart).
  await hx.ev(`(() => { const w = game.world; game.focusTile(w.nations[game.turns.playerNation].capital); document.querySelector('#sheet').scrollTop = 0; })()`);
  await hx.sleep(600);
  out.steps.capital = await box('#sheet');
  await snap('5-capital', '#sheet');
  await hx.ev(`(() => { const d = document.querySelector('#sheet .sheet-fold'); if (d) d.open = true; })()`);
  await hx.sleep(200);
  await hx.ev(`(() => { const s = document.querySelector('#sheet'); s.scrollTop = s.scrollHeight; })()`);
  await hx.sleep(150);
  out.steps.capitalRecruitBottom = await box('#sheet');
  await snap('6-capital-recruit-bottom', '#sheet');

  // 4b. Tarama: oyuncunun bütün state'leri (en çok 30) ve 25 yabancı state. Her kartta yatay
  //     taşma (sw-cw), iç kutunun dışına taşan ve kırpılan metin sayısı.
  out.steps.sweep = await hx.ev(`(async () => {
    const w = game.world; const me = game.turns.playerNation;
    const seen = new Set(); const own = []; const foreign = [];
    for (const t of w.tiles) {
      if (t.owner < 0 || !t.terrain.passable || t.terrain.water || seen.has(t.provinceId)) continue;
      seen.add(t.provinceId);
      if (t.owner === me) { if (own.length < 30) own.push(t); } else if (foreign.length < 25) foreign.push(t);
    }
    const run = async (tiles) => {
      const sum = { states: tiles.length, overflowX: 0, withOutside: 0, withClipped: 0, samples: [] };
      for (const t of tiles) {
        game.focusTile(t);
        await new Promise((r) => setTimeout(r, 220));
        const b = __boxProbe('#sheet');
        if (!b) continue;
        sum.overflowX = Math.max(sum.overflowX, b.scroll.w - b.scroll.cw);
        if (b.outside.length) sum.withOutside++;
        if (b.clipped.length) sum.withClipped++;
        if ((b.outside.length || b.clipped.length) && sum.samples.length < 3) sum.samples.push({ tile: [t.q, t.r], outside: b.outside.slice(0, 3), clipped: b.clipped.slice(0, 3) });
      }
      return sum;
    };
    return { own: await run(own), foreign: await run(foreign) };
  })()`);
  out.steps.sweepLayout = await layout();

  // 5. Ordu seçili: bir generalin tümenleri (ordu paneli + cephe araçları birlikte açılır).
  const army = await hx.ev(`(async () => {
    const c = await import('/src/game/command.js');
    const w = game.world; const me = game.turns.playerNation; const nation = w.nations[me];
    if (!c.officersOf(nation, c.BRANCH.ARMY).length) c.createGeneral(w, nation, game.turns.rng);
    const gen = c.officersOf(nation, c.BRANCH.ARMY)[0];
    const land = w.units.filter((u) => u.nationId === me && u.type.domain === 'land' && u.hp > 0);
    if (!gen.divisions?.length) c.assignDivisions(nation, gen.id, land.slice(0, Math.max(1, Math.ceil(land.length / 2))));
    const units = land.filter((u) => c.generalOfArmy(nation, u) === gen);
    game.selected = units[0]?.tile ?? null;
    game.selectUnits(units);
    game.emit('select', game.selected);
    game.requestRender();
    return { general: gen.name, units: units.length };
  })()`);
  await hx.sleep(700);
  await away();
  out.steps.army = { army, sheet: await box('#sheet'), tools: await box('#command-tools') };
  await snap('7-army-sheet', '#sheet');
  await snap('8-command-tools', '#command-tools');
  out.steps.armyLayout = await layout();
  // Komutan seçici de aynı kutuda açılır (Change).
  const picker = await hx.ev(`(() => { const b = document.querySelector('#sheet [data-ap-assign]'); if (!b) return false; b.click(); return true; })()`);
  await hx.sleep(400);
  out.steps.picker = picker ? await box('#sheet') : null;
  if (picker) await snap('7b-general-picker', '#sheet');
  await hx.ev(`document.querySelector('#sheet [data-close-generals]')?.click()`);
  await hx.sleep(200);

  // 6. Katman menüsü.
  await hx.ev(`(() => { game.selectUnits([]); game.selected = null; game.emit('select', null); })()`);
  await hx.sleep(300);
  await hx.clickSel('#btn-layers');
  await hx.sleep(300);
  out.steps.layers = await box('#layer-menu');
  await snap('9-layer-menu', '#layer-menu');
  await hx.clickSel('#btn-layers');
  await hx.sleep(200);

  // 7. Lejantlar: veri kipi (huzursuzluk), kaynak, nüfus, kültür listesi.
  await hx.clickSel('.mode-btn[data-mode="unrest"]');
  await hx.sleep(500);
  out.steps.modeLegend = await box('#mode-legend');
  await snap('10-mode-legend', '#mode-legend');
  await hx.clickSel('.mode-btn[data-mode="resources"]');
  await hx.sleep(500);
  out.steps.rgoLegend = await box('#rgo-map-legend');
  await snap('11-rgo-legend', '#rgo-map-legend');
  await hx.clickSel('.mode-btn[data-mode="population"]');
  await hx.sleep(500);
  out.steps.popLegend = await box('#population-map-legend');
  await snap('12-population-legend', '#population-map-legend');
  await hx.clickSel('.mode-btn[data-mode="cultures"]');
  await hx.sleep(500);
  out.steps.cultureLegend = await box('#mode-legend');
  await snap('13-culture-legend', '#mode-legend');
  out.steps.legendLayout = await layout();

  // 8. Hepsi birden (ordu + cephe araçları + kaynak lejantı, sonra katman menüsü): yüzer
  //    kutular birbirine biniyor mu. Kullanılabilirlik sondası rıhtım içindeki kutuyu
  //    (cephe araçları) saymaz; kesişim burada dikdörtgenlerden ayrıca ölçülür.
  await hx.ev(`(async () => {
    const c = await import('/src/game/command.js');
    const w = game.world; const nation = w.nations[game.turns.playerNation];
    const gen = c.officersOf(nation, c.BRANCH.ARMY)[0];
    const units = w.units.filter((u) => u.nationId === nation.id && u.hp > 0 && c.generalOfArmy(nation, u) === gen);
    game.selected = units[0]?.tile ?? null;
    game.selectUnits(units);
    game.emit('select', game.selected);
    return units.length;
  })()`);
  await hx.sleep(500);
  await hx.clickSel('.mode-btn[data-mode="resources"]');
  await hx.sleep(500);
  await hx.inject(join(hx.probes, 'usability-probe.js'));
  const overlaps = () => hx.ev(`(() => {
    const r = __usabilityProbe();
    const sels = ['#sheet', '#command-tools', '#command-bar', '#layer-menu', '#rgo-map-legend', '#mode-legend', '#population-map-legend', '#minimap', '#map-modes', '.movement-dock', '.war-dock'];
    const boxes = sels.map((s) => [s, document.querySelector(s)]).filter(([, e]) => e && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden')
      .map(([s, e]) => [s, e.getBoundingClientRect()]);
    const pairs = [];
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
      const [sa, a] = boxes[i]; const [sb, b] = boxes[j];
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (w > 0 && h > 0) pairs.push(sa + ' x ' + sb + ' ' + Math.round(w) + 'x' + Math.round(h));
    }
    const rect = (s) => { const e = document.querySelector(s); if (!e || !e.getClientRects().length) return null; const q = e.getBoundingClientRect(); return [q.left, q.top, q.width, q.height].map(Math.round); };
    return { rects: pairs, tools: rect('#command-tools'), layers: rect('#layer-menu'), legend: rect('#rgo-map-legend'), overlaps: r.overlaps.map((o) => o.top + ' / ' + o.under + ' ' + o.share + '%'), covered: r.covered.slice(0, 8).map((c) => c.el + ' "' + c.text + '" by ' + c.by) };
  })()`);
  out.steps.together = { usability: await overlaps(), layout: await layout() };
  await hx.shot(`${TAG}-${hx.W}-14-together`);
  await hx.clickSel('#btn-layers');
  await hx.sleep(300);
  out.steps.togetherLayers = { usability: await overlaps(), layout: await layout() };
  await hx.shot(`${TAG}-${hx.W}-15-together-layers`);
  await hx.clickSel('#btn-layers');
  await hx.clickSel('.mode-btn[data-mode="political"]');
  await hx.sleep(300);
  return out;
}
