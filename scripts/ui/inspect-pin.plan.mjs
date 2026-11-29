// SEÇİM SABİT KALIR (2026-11-29, Kerem: "soldan bir şey seçerken mouseyi sağa götürüp onaylamaya
// tıklayana kadar başka ikonlardan geçtiği için mouse sıkıntı oluyor"). Parti programı (F1) ve
// teknoloji (F9) ekranında GERÇEK fareyle: soldaki düğüme tıkla, sağdaki Adopt / Research now
// düğmesine başka düğümlerin üstünden en az 12 ara noktayla git, her noktada incelemenin
// kımıldamadığını ölç, düğmeye tıkla; uygulananın tıklanan düğüm olduğunu oyun durumundan oku.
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
      && (!dbl || dbl.after === dbl.before + 1),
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

export default async function plan(hx) {
  await hx.sleep(2000);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  await hx.weeks(2);
  const prg = await programme(hx);
  const tech = await technology(hx);
  return { prg, tech };
}
