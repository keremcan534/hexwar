// Dünya krizleri (TASARIM §19): üst çubuktaki küre ve kriz ekranı, gerçek arayüzde.
//   node scripts/ui/hx.mjs --plan scripts/ui/crises.plan.mjs --server http://localhost:41937 --gpu --w 1536 --h 864 --out .shots/krizler
// Dünya kriz açılana dek ilerletilir (betik yolu), sonra ekran üç rolde açılır:
// üçüncü taraf, ev sahibi, davacı. Her rolde düzen sondası (layout-probe) koşar.
import { join } from 'node:path';

export default async function plan(hx) {
  await hx.sleep(2500);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  // Kriz açılana dek haftaları kapat (en çok ~14 yıl).
  let state = null;
  for (let i = 0; i < 28; i++) {
    state = await hx.ev(`(() => { for (let k = 0; k < 26; k++) game.endTurn(); const st = game.world.crises; return { turn: game.world.turn, open: st?.open?.length ?? 0, tension: st?.tension ?? 0, hist: st?.history?.length ?? 0 }; })()`);
    if (state.open > 0 && state.hist > 0) break;
  }
  await hx.ev('game.emit("turn", game.world.turn)');
  await hx.sleep(400);
  const out = { state, roles: {} };
  const bar = await hx.ev(`(() => { const r = document.querySelector('#btn-crises').getBoundingClientRect(); const b = document.querySelector('.topbar').getBoundingClientRect(); const i = document.querySelector('#crisis-globe-img').getBoundingClientRect(); return { btn: [r.x, r.y, r.width, r.height].map(Math.round), img: [i.x, i.y, i.width, i.height].map(Math.round), bar: [b.x, b.y, b.width, b.height].map(Math.round), src: document.querySelector('#crisis-globe-img').getAttribute('src'), hidden: document.querySelector('#btn-crises').hidden }; })()`);
  out.bar = bar;
  await hx.shot(`globe-${hx.W}`, { x: Math.max(0, bar.btn[0] - 360), y: 0, width: 560, height: bar.bar[3] + 30 }, 2);
  await hx.clickSel('#btn-crises');
  await hx.sleep(700);
  const probe = () => hx.ev(`(() => { const r = window.__layoutProbe?.(); return r ? { unreachable: r.unreachable?.length ?? r.unreachable, overflow: r.overflow?.length ?? r.overflow, detail: JSON.stringify(r).slice(0, 600) } : null; })()`);
  const snap = async (role) => {
    await hx.sleep(500);
    const info = await hx.ev(`(() => ({ open: document.querySelector('#screen')?.dataset.screen, title: document.querySelector('.cr-head-t b')?.innerText, acts: [...document.querySelectorAll('.cr-acts button')].map((b) => b.innerText.replace(/\\s+/g, ' ').trim()).slice(0, 16), items: document.querySelectorAll('.cr-item').length, fps: document.querySelectorAll('.cr-fp').length, scroll: (() => { const b = document.querySelector('#screen-body') ?? document.querySelector('.screen-body'); return b ? [b.scrollHeight, b.clientHeight] : null; })() }))()`);
    out.roles[role] = { ...info, probe: await probe() };
    await hx.shot(`crises-${role}-${hx.W}`);
  };
  await snap('third');
  // Ev sahibi: oyuncu krizin ev sahibi olur (yalnız görünüm için).
  const pick = await hx.ev(`(() => { const c = game.world.crises.open[0]; return c ? { host: c.host, backer: c.backer, id: c.id } : null; })()`);
  if (pick) {
    await hx.ev(`(() => { game.turns.playerNation = ${pick.host}; game.ui?.screens?.refresh?.(); game.emit('diplomacy'); })()`);
    await hx.ev(`document.querySelector('#btn-crises').click(); document.querySelector('#btn-crises').click();`);
    await snap('host');
    await hx.ev(`(() => { game.turns.playerNation = ${pick.backer}; game.emit('diplomacy'); })()`);
    await hx.ev(`document.querySelector('#btn-crises').click(); document.querySelector('#btn-crises').click();`);
    await snap('backer');
  }
  return out;
}
