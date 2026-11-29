// Haritada yüzen kutular (bilgi paneli #sheet, katman menüsü, harita lejantı, cephe araçları):
// çerçeve, yatay kayma ve kırpılma ölçüsü. Kerem 2026-11-29: "bu köşeler ne abi"; panelin
// sol kenarında yazılar kesik ("ally point", "UTPUT"), sağda "cap 5", altta son satır çerçevenin altında.
//   node scripts/ui/hx.mjs --plan scripts/ui/sheet-frame.plan.mjs --gpu --w 1536 --h 864 --out .shots/panel
// Ortam: SHEET_TAG (dosya öneki, ör. once/sonra). Dönen JSON her hâlde kutunun iç kutusunu,
// yatay kaymayı ve iç kutunun dışına taşan metin öğelerini verir; boş liste = temiz.
import { join } from 'node:path';

const TAG = process.env.SHEET_TAG ?? 'panel';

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
    const band = hasImage ? Math.max(0, px(cs.borderImageWidth) - px(cs.borderImageOutset)) : Math.max(bl, br);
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

export default async function plan(hx) {
  await hx.sleep(2500);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  await hx.ev(PROBE);
  const layout = () => hx.ev(`(() => { const r = __layoutProbe(document.body); return { unreachable: r.unreachable.slice(0, 6), offscreen: r.offscreen.slice(0, 6) }; })()`);
  const box = (sel) => hx.ev(`__boxProbe(${JSON.stringify(sel)})`);
  const out = { tag: TAG, steps: {} };
  const clipOf = async (sel, pad = 14) => {
    const r = await hx.ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`);
    if (!r || !r.w) return null;
    const x = Math.max(0, r.x - pad); const y = Math.max(0, r.y - pad);
    return { x, y, width: Math.min(hx.W - x, r.w + pad * 2), height: Math.min(hx.H - y, r.h + pad * 2) };
  };
  const snap = async (name, sel) => hx.shot(`${TAG}-${hx.W}-${name}`, await clipOf(sel));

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
  await hx.hover(hx.W - 40, Math.round(hx.H / 2));
  await hx.sleep(250);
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
  // Sağ kenardaki Develop düğmesi odak alınca tarayıcı onu görünüre kaydırır.
  const develop = await hx.ev(`(() => { const b = document.querySelector('#sheet [data-develop]'); if (!b) return null; b.focus(); return document.querySelector('#sheet').scrollLeft; })()`);
  out.steps.provinceFocusDevelop = { scrollLeftAfterFocus: develop, box: await box('#sheet') };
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
  await hx.hover(hx.W - 40, Math.round(hx.H / 2));
  out.steps.provinceLayout = await layout();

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
    return { rects: pairs, overlaps: r.overlaps.map((o) => o.top + ' / ' + o.under + ' ' + o.share + '%'), covered: r.covered.slice(0, 6).map((c) => c.el + ' "' + c.text + '" by ' + c.by) };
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
