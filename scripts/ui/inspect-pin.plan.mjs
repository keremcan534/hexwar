// SEÇİM SABİT KALIR (2026-11-29, Kerem: "soldan bir şey seçerken mouseyi sağa götürüp onaylamaya
// tıklayana kadar başka ikonlardan geçtiği için mouse sıkıntı oluyor"). Parti programı (F1) ve
// teknoloji (F9) ekranında GERÇEK fareyle: soldaki düğüme tıkla, sağdaki Adopt / Research now
// düğmesine başka düğümlerin üstünden en az 12 ara noktayla git, her noktada incelemenin
// kımıldamadığını ölç, düğmeye tıkla; uygulananın tıklanan düğüm olduğunu oyun durumundan oku.
// İnceleme bulguları (aynı gün): başka bir düğümün bilgi kartı Adopt'u örtmemeli (her düğümde
// kart açılana dek dur, düğmeye yürü, kartın düğmeyi ne kadar örttüğünü ölç); teknoloji
// incelemesinde düğmeler ve Effects bloğu her teknolojide kaydırmadan görünmeli.
//   PORT=41961 node scripts/dev-server.mjs
//   node scripts/ui/hx.mjs --plan scripts/ui/inspect-pin.plan.mjs --gpu --w 1920 --h 1080 \
//     --server http://127.0.0.1:41961 --port 9801 --out .shots/program
import { join } from 'node:path';

const STEPS = 3;

/** Seçicideki öğenin ortası (ekran pikseli). */
const centerOf = (hx, sel) => hx.ev(`(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
})()`);

/** Açık bilgi kartlarının seçicideki öğeyi örttüğü en büyük pay (0-1) ve o kartın başlığı. */
const coverOf = (hx, sel) => hx.ev(`(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  if (!el) return null;
  const r = el.getBoundingClientRect();
  let frac = 0;
  let card = null;
  for (const c of document.querySelectorAll('.tip-card')) {
    if (getComputedStyle(c).visibility === 'hidden') continue;
    const q = c.getBoundingClientRect();
    const w = Math.max(0, Math.min(q.right, r.right) - Math.max(q.left, r.left));
    const h = Math.max(0, Math.min(q.bottom, r.bottom) - Math.max(q.top, r.top));
    if (w * h / (r.width * r.height) > frac) {
      frac = w * h / (r.width * r.height);
      card = c.querySelector('.tip-head b')?.textContent ?? null;
    }
  }
  return { frac: Math.round(frac * 100) / 100, card };
})()`);

/**
 * Hedefle düğme arasındaki doğrunun yakınındaki düğümler ara durak olur (imleç onlara
 * GİRER), duraklar arası STEPS noktayla doldurulur.
 */
async function pathOver(hx, nodeSel, from, to, skip) {
  const nodes = await hx.ev(`[...document.querySelectorAll(${JSON.stringify(nodeSel)})].map((el) => {
    const r = el.getBoundingClientRect();
    return { id: el.dataset.prgNode ?? el.dataset.tech, x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
  })`);
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const len = Math.hypot(dx, dy);
  const via = nodes
    .filter((n) => n.id !== skip && n.w > 0)
    .map((n) => ({ ...n, t: ((n.x - from.x) * dx + (n.y - from.y) * dy) / (len * len), off: Math.abs((n.x - from.x) * dy - (n.y - from.y) * dx) / len }))
    .filter((n) => n.t > 0.04 && n.t < 0.96 && n.off < Math.max(n.w, n.h) * 0.9)
    .sort((a, b) => a.t - b.t)
    .slice(0, 8);
  const stops = [from, ...via, to];
  const points = [];
  for (let i = 1; i < stops.length; i++) {
    const a = stops[i - 1];
    const b = stops[i];
    for (let k = 1; k <= STEPS; k++) {
      const f = k / (STEPS + 1);
      points.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
    }
    if (i < stops.length - 1) points.push({ x: b.x, y: b.y });
  }
  return { points, via: via.map((n) => n.id) };
}

/** İmleci yol boyunca yürüt; her noktada incelemenin başlığını ve seçili düğümü oku. */
async function walk(hx, points, { inspector, selected, nodeSel }) {
  const seen = [];
  const over = new Set();
  for (const p of points) {
    await hx.mouse('mouseMoved', Math.round(p.x), Math.round(p.y));
    await hx.sleep(45);
    const at = await hx.ev(`(() => {
      const hit = document.elementFromPoint(${Math.round(p.x)}, ${Math.round(p.y)})?.closest(${JSON.stringify(nodeSel)});
      return {
        h3: document.querySelector(${JSON.stringify(inspector)} + ' h3')?.textContent ?? null,
        sel: document.querySelector(${JSON.stringify(selected)})?.dataset.${nodeSel.includes('prg') ? 'prgNode' : 'tech'} ?? null,
        over: hit ? (hit.dataset.prgNode ?? hit.dataset.tech) : null,
      };
    })()`);
    if (at.over) over.add(at.over);
    seen.push(at);
  }
  return { seen, over: [...over] };
}

async function dblclick(hx, p) {
  await hx.mouse('mouseMoved', p.x, p.y);
  await hx.mouse('mousePressed', p.x, p.y, { clickCount: 1 });
  await hx.mouse('mouseReleased', p.x, p.y, { clickCount: 1 });
  await hx.mouse('mousePressed', p.x, p.y, { clickCount: 2 });
  await hx.mouse('mouseReleased', p.x, p.y, { clickCount: 2 });
  await hx.sleep(250);
}

async function programme(hx) {
  // Yetki: en az iki kademe alınabilsin (bir Adopt, bir çift tık).
  await hx.ev(`(() => {
    const me = game.world.nations[game.turns.playerNation];
    const prog = me.politics.programme ??= { bank: {}, ranks: {} };
    const ruling = me.politics.ruling;
    prog.bank[ruling] = Math.max(prog.bank[ruling] ?? 0, 3);
  })()`);
  await hx.key('F1');
  await hx.sleep(900);
  const state = () => hx.ev(`(() => {
    const me = game.world.nations[game.turns.playerNation];
    const prog = me.politics.programme;
    return { ranks: { ...(prog?.ranks ?? {}) }, bank: prog?.bank?.[me.politics.ruling] ?? 0 };
  })()`);
  const before = await state();
  const pick = await hx.ev(`(() => {
    const open = [...document.querySelectorAll('.prg-sec.is-governing .prg-node.is-open')];
    const def = document.querySelector('.prg-node.is-inspected')?.dataset.prgNode;
    const target = open.filter((b) => b.dataset.prgNode !== def).pop() ?? open[0];
    const second = open.find((b) => b !== target && b.dataset.prgNode !== def) ?? null;
    return { def, target: target?.dataset.prgNode ?? null, name: target?.querySelector('b')?.textContent ?? null, second: second?.dataset.prgNode ?? null };
  })()`);
  if (!pick.target) return { error: 'no open reform in the governing section', pick };
  const nodeSel = '.prg-node';
  const target = await centerOf(hx, `.prg-node[data-prg-node="${pick.target}"] .prg-ico`);
  await hx.click(target.x, target.y);
  await hx.sleep(300);
  const afterClick = await state();
  const clicked = await hx.ev(`({ h3: document.querySelector('[data-prg-inspector] h3')?.textContent, sel: document.querySelector('.prg-node.is-inspected')?.dataset.prgNode })`);
  const button = await centerOf(hx, `[data-prg-adopt="${pick.target}"]`);
  const { points, via } = await pathOver(hx, nodeSel, target, button, pick.target);
  // Yolda bir düğümün üstünde dur: bilgi kartı o düğümü söyler, inceleme yine kımıldamaz.
  const pause = via[Math.floor(via.length / 2)];
  const walked = await walk(hx, points, { inspector: '[data-prg-inspector]', selected: '.prg-node.is-inspected', nodeSel });
  let tip = null;
  if (pause) {
    const p = await centerOf(hx, `.prg-node[data-prg-node="${pause}"] .prg-ico`);
    await hx.mouse('mouseMoved', Math.round(p.x), Math.round(p.y));
    await hx.sleep(1100);
    tip = await hx.ev(`({ card: document.querySelector('.tip-card .tip-head b')?.textContent ?? null, h3: document.querySelector('[data-prg-inspector] h3')?.textContent })`);
    await hx.shot(`pin-prg-tip-${hx.W}`);
    // Düğmeye geri dön (yine düğümlerin üstünden).
    const back = await pathOver(hx, nodeSel, p, button, pause);
    const again = await walk(hx, back.points, { inspector: '[data-prg-inspector]', selected: '.prg-node.is-inspected', nodeSel });
    walked.seen.push(...again.seen);
    for (const id of again.over) if (!walked.over.includes(id)) walked.over.push(id);
  }
  const atButton = await hx.ev(`({ h3: document.querySelector('[data-prg-inspector] h3')?.textContent, hit: document.elementFromPoint(${Math.round(button.x)}, ${Math.round(button.y)})?.closest('[data-prg-adopt]')?.dataset.prgAdopt ?? null })`);
  // Yoldaki düğümde açılan kart düğmenin üstünde kalmamalı (kart ağacın içinde açılır).
  atButton.cover = await coverOf(hx, `[data-prg-adopt="${pick.target}"]`);
  await hx.shot(`pin-prg-button-${hx.W}`);
  await hx.click(button.x, button.y);
  await hx.sleep(500);
  const after = await state();
  const changed = Object.keys({ ...before.ranks, ...after.ranks }).filter((id) => (after.ranks[id] ?? 0) !== (before.ranks[id] ?? 0));
  const settled = await hx.ev(`({ h3: document.querySelector('[data-prg-inspector] h3')?.textContent, sel: document.querySelector('.prg-node.is-inspected')?.dataset.prgNode })`);
  await hx.shot(`pin-prg-adopted-${hx.W}`);
  // Çift tık: düğmeye gitmeden bir kademe.
  let dbl = null;
  if (pick.second) {
    const p = await centerOf(hx, `.prg-node[data-prg-node="${pick.second}"] .prg-ico`);
    const r0 = (await state()).ranks[pick.second] ?? 0;
    await dblclick(hx, p);
    dbl = { id: pick.second, before: r0, after: (await state()).ranks[pick.second] ?? 0 };
  }
  const layout = await hx.ev('typeof __layoutProbe === "function" ? __layoutProbe() : null');
  await hx.key('Escape');
  await hx.sleep(400);
  const drift = walked.seen.filter((s) => s.h3 !== pick.name || s.sel !== pick.target);
  return {
    pick,
    clickAdopted: (afterClick.ranks[pick.target] ?? 0) !== (before.ranks[pick.target] ?? 0),
    clicked,
    via,
    points: walked.seen.length,
    otherNodesCrossed: walked.over.filter((id) => id !== pick.target),
    drift: drift.slice(0, 5),
    tip,
    atButton,
    changed,
    rank: [before.ranks[pick.target] ?? 0, after.ranks[pick.target] ?? 0],
    bank: [Number(before.bank.toFixed(2)), Number(after.bank.toFixed(2))],
    settled,
    dbl,
    layout: layout && { unreachable: layout.unreachable, offscreen: layout.offscreen, columns: layout.columns, scroll: layout.scroll },
    ok: walked.seen.length >= 12 && drift.length === 0 && changed.length === 1 && changed[0] === pick.target
      && (afterClick.ranks[pick.target] ?? 0) === (before.ranks[pick.target] ?? 0)
      && (after.ranks[pick.target] ?? 0) === (before.ranks[pick.target] ?? 0) + 1 && settled.sel === pick.target
      && (!dbl || dbl.after === dbl.before + 1) && atButton.cover.frac <= 0.05,
  };
}

/**
 * Bütün düğümlerin kartı: seçili düğüm sabitken her düğümde kart açılana dek dur (0.9 sn),
 * imleci 8 adımda Adopt'a götür, 0.4 sn sonra kartın düğmeyi örttüğü payı ölç. Önce sağ
 * bölümün düğüm kartı incelemeye taşıyordu, imleç kartın içinde kaldığından da kapanmıyordu.
 */
async function programmeCards(hx) {
  await hx.key('F1');
  await hx.sleep(900);
  const pick = await hx.ev(`(() => {
    const b = document.querySelector('.prg-sec.is-governing .prg-node:not(.is-maxed)');
    return b ? { id: b.dataset.prgNode, name: b.querySelector('b')?.textContent ?? null } : null;
  })()`);
  if (!pick) return { error: 'no unfinished reform in the governing section' };
  const p = await centerOf(hx, `.prg-node[data-prg-node="${pick.id}"] .prg-ico`);
  await hx.click(Math.round(p.x), Math.round(p.y));
  await hx.sleep(300);
  const sel = `[data-prg-adopt="${pick.id}"]`;
  const button = await centerOf(hx, sel);
  if (!button) return { error: 'no Adopt button', pick };
  const neutral = await centerOf(hx, '.prg-screen .k-kpi');
  const ids = await hx.ev(`[...document.querySelectorAll('.prg-node')].map((b) => b.dataset.prgNode)`);
  const rows = [];
  let worst = null;
  for (const id of ids) {
    if (id === pick.id) continue;
    await hx.mouse('mouseMoved', Math.round(neutral.x), Math.round(neutral.y));
    await hx.sleep(350);
    const n = await centerOf(hx, `.prg-node[data-prg-node="${id}"] .prg-ico`);
    await hx.mouse('mouseMoved', Math.round(n.x), Math.round(n.y));
    await hx.sleep(900);
    const opened = await hx.ev(`document.querySelector('.tip-card .tip-head b')?.textContent ?? null`);
    for (let k = 1; k <= 8; k++) {
      await hx.mouse('mouseMoved', Math.round(n.x + (button.x - n.x) * k / 8), Math.round(n.y + (button.y - n.y) * k / 8));
      await hx.sleep(30);
    }
    await hx.sleep(400);
    const cover = await coverOf(hx, sel);
    const h3 = await hx.ev(`document.querySelector('[data-prg-inspector] h3')?.textContent ?? null`);
    rows.push({ id, opened, cover: cover.frac, h3 });
    if (cover.frac > 0.05 && (!worst || cover.frac > worst.cover)) {
      worst = { id, ...cover };
      await hx.shot(`pin-prg-cover-${hx.W}`);
    }
  }
  const covered = rows.filter((r) => r.cover > 0.05);
  const drift = rows.filter((r) => r.h3 !== pick.name);
  await hx.key('Escape');
  await hx.sleep(300);
  return {
    pick: pick.id,
    nodes: rows.length,
    cardsOpened: rows.filter((r) => r.opened).length,
    covered: covered.map((r) => [r.id, r.cover]),
    worst,
    drift: drift.length,
    ok: rows.length > 40 && covered.length === 0 && drift.length === 0 && rows.filter((r) => r.opened).length === rows.length,
  };
}

async function technology(hx) {
  await hx.key('F9');
  await hx.sleep(1200);
  const research = () => hx.ev(`(() => { const r = game.world.nations[game.turns.playerNation].research; return { current: r.current, queue: [...(r.queue ?? [])] }; })()`);
  const before = await research();
  // Hedef: ağacın solunda, görünen, araştırılmayan açık bir teknoloji; incelemeden en uzağı.
  const pick = await hx.ev(`(() => {
    const tree = document.querySelector('.tech-tree').getBoundingClientRect();
    const open = [...document.querySelectorAll('.tech-node.is-open')].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.left >= tree.left && r.right <= tree.right && r.top >= tree.top && r.bottom <= tree.bottom;
    }).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left
      || a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    const target = open[0];
    const second = open.find((b) => b !== target && Math.abs(b.getBoundingClientRect().top - target.getBoundingClientRect().top) > 40) ?? open[1];
    return { target: target?.dataset.tech ?? null, name: target?.querySelector('b')?.textContent ?? null, second: second?.dataset.tech ?? null };
  })()`);
  if (!pick.target) return { error: 'no visible open technology', pick };
  const nodeSel = '.tech-node';
  const target = await centerOf(hx, `.tech-node[data-tech="${pick.target}"]`);
  await hx.click(target.x, target.y);
  await hx.sleep(300);
  const afterClick = await research();
  const clicked = await hx.ev(`({ h3: document.querySelector('[data-tech-inspector] h3')?.textContent, sel: document.querySelector('.tech-node.is-inspected')?.dataset.tech })`);
  const button = await centerOf(hx, `[data-tech-now="${pick.target}"]`);
  if (!button) return { error: 'no Research now button', pick, clicked };
  const { points, via } = await pathOver(hx, nodeSel, target, button, pick.target);
  const walked = await walk(hx, points, { inspector: '[data-tech-inspector]', selected: '.tech-node.is-inspected', nodeSel });
  // Yoldaki bir düğümün üstünde dur (fare vurgusu ile seçim yan yana görünsün), düğmeye geri dön.
  const pause = via[Math.floor(via.length / 2)];
  if (pause) {
    const p = await centerOf(hx, `.tech-node[data-tech="${pause}"]`);
    await hx.mouse('mouseMoved', Math.round(p.x), Math.round(p.y));
    await hx.sleep(900);
    await hx.shot(`pin-tech-hover-${hx.W}`);
    const back = await pathOver(hx, nodeSel, p, button, pause);
    const again = await walk(hx, back.points, { inspector: '[data-tech-inspector]', selected: '.tech-node.is-inspected', nodeSel });
    walked.seen.push(...again.seen);
    for (const id of again.over) if (!walked.over.includes(id)) walked.over.push(id);
  }
  const atButton = await hx.ev(`({ h3: document.querySelector('[data-tech-inspector] h3')?.textContent, hit: document.elementFromPoint(${Math.round(button.x)}, ${Math.round(button.y)})?.closest('[data-tech-now]')?.dataset.techNow ?? null })`);
  await hx.shot(`pin-tech-button-${hx.W}`);
  await hx.click(button.x, button.y);
  await hx.sleep(500);
  const after = await research();
  const settled = await hx.ev(`({ h3: document.querySelector('[data-tech-inspector] h3')?.textContent, sel: document.querySelector('.tech-node.is-inspected')?.dataset.tech })`);
  await hx.shot(`pin-tech-researching-${hx.W}`);
  // Klavye: tık seçer, Enter araştırır (odak düğmedeyken de).
  let enter = null;
  if (pick.second) {
    const p = await centerOf(hx, `.tech-node[data-tech="${pick.second}"]`);
    await hx.click(p.x, p.y);
    await hx.sleep(200);
    const mid = (await research()).current;
    await hx.key('Enter');
    await hx.sleep(400);
    enter = { id: pick.second, afterClick: mid, afterEnter: (await research()).current };
    // Oklar: odak seçimle birlikte yürür, Enter okla seçileni araştırır (kilitliyse yolunu kurar).
    await hx.key('ArrowRight');
    await hx.sleep(200);
    enter.arrow = await hx.ev(`({ sel: document.querySelector('.tech-node.is-inspected')?.dataset.tech ?? null, focus: document.activeElement?.dataset?.tech ?? null })`);
    await hx.key('Enter');
    await hx.sleep(400);
    const r = await research();
    enter.arrow.researched = r.current === enter.arrow.sel || r.queue.includes(enter.arrow.sel);
  }
  const layout = await hx.ev('typeof __layoutProbe === "function" ? __layoutProbe() : null');
  await hx.key('Escape');
  await hx.sleep(300);
  const drift = walked.seen.filter((s) => s.h3 !== pick.name || s.sel !== pick.target);
  return {
    pick,
    before: before.current,
    clickResearched: afterClick.current !== before.current,
    clicked,
    via,
    points: walked.seen.length,
    otherNodesCrossed: walked.over.filter((id) => id !== pick.target),
    drift: drift.slice(0, 5),
    atButton,
    after: after.current,
    settled,
    enter,
    layout: layout && { unreachable: layout.unreachable, offscreen: layout.offscreen, columns: layout.columns, scroll: layout.scroll },
    ok: walked.seen.length >= 12 && drift.length === 0 && after.current === pick.target && afterClick.current === before.current && settled.sel === pick.target
      && (!enter || (enter.afterClick === pick.target && enter.afterEnter === pick.second
        && enter.arrow.sel === enter.arrow.focus && enter.arrow.researched)),
  };
}

/**
 * Teknoloji incelemesi kaydırmadan okunur: her teknolojiyi seç (odak), incelemenin görünen
 * alanında düğmeler ve Effects bloğunun tamamı. Düğmeler plakanın altına taşınınca 1366×768'de
 * Effects 56 teknolojinin 56'sında kutunun dibinde kalıyordu.
 */
async function techFit(hx) {
  await hx.key('F9');
  await hx.sleep(1200);
  const fit = await hx.ev(`(async () => {
    const panel = document.querySelector('[data-tech-inspector]');
    const out = { techs: 0, withButtons: 0, buttonsHidden: [], effectsHidden: [], buttonOverflow: [] };
    for (const node of document.querySelectorAll('.tech-node')) {
      node.focus({ preventScroll: true });
      await new Promise((r) => setTimeout(r, 0));
      panel.scrollTop = 0;
      out.techs++;
      const pr = panel.getBoundingClientRect();
      const bottom = Math.min(pr.top + panel.clientTop + panel.clientHeight, innerHeight);
      const seen = (el) => { const r = el.getBoundingClientRect(); return r.top >= pr.top - 1 && r.bottom <= bottom + 1; };
      const buttons = [...panel.querySelectorAll('.tq-actions .k-btn')];
      if (buttons.length) out.withButtons++;
      if (buttons.some((b) => !seen(b))) out.buttonsHidden.push(node.dataset.tech);
      for (const b of buttons) if (b.scrollWidth > b.clientWidth + 1) out.buttonOverflow.push(node.dataset.tech);
      const eff = [...panel.querySelectorAll('.tq-sec')].find((s) => /effects/i.test(s.querySelector('small')?.textContent ?? ''));
      if (eff && !seen(eff)) out.effectsHidden.push(node.dataset.tech);
    }
    return out;
  })()`);
  await hx.key('Escape');
  await hx.sleep(300);
  return {
    ...fit,
    buttonsHidden: fit.buttonsHidden.length, effectsHidden: fit.effectsHidden.length, buttonOverflow: fit.buttonOverflow.length,
    samples: [...fit.effectsHidden, ...fit.buttonsHidden].slice(0, 5),
    ok: fit.techs > 40 && fit.withButtons > 0 && !fit.buttonsHidden.length && !fit.effectsHidden.length && !fit.buttonOverflow.length,
  };
}

export default async function plan(hx) {
  await hx.sleep(2000);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  await hx.weeks(2);
  const prg = await programme(hx);
  const prgCards = await programmeCards(hx);
  const tech = await technology(hx);
  const fit = await techFit(hx);
  return { ok: prg.ok && prgCards.ok && tech.ok && fit.ok, prg, prgCards, tech, fit };
}
