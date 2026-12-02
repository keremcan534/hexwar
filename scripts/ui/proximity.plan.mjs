// Yakınlık taraması: bütün ekranlarda ad ile sayısının arasındaki boşluk (proximity-probe.js).
//   node scripts/ui/hx.mjs --plan scripts/ui/proximity.plan.mjs --gpu --w 1536 --h 864 --out .shots/yakinlik
// Ortam: PROX_MIN (px, varsayılan 72). Her ekran bir temiz, bir işaretli kare bırakır.
import { join } from 'node:path';

const MIN = Number(process.env.PROX_MIN ?? 72);

export default async function plan(hx) {
  const states = {};
  await hx.sleep(3500);
  await hx.inject(join(hx.probes, 'proximity-probe.js'));
  await hx.weeks(26);
  await hx.ev(`(() => { for (let i = 0; i < 12; i++) document.querySelector('.event-card [data-later]')?.click(); return 1; })()`);
  await hx.sleep(400);

  const capture = async (name, root = null) => {
    await hx.sleep(800);
    const sel = root ? `document.querySelector(${JSON.stringify(root)}) ?? document.body` : 'document.body';
    const report = await hx.ev(`__proximityProbe({ min: ${MIN}, root: ${sel} })`);
    states[name] = report;
    await hx.shot(name);
    await hx.ev(`__proximityMark(${JSON.stringify(report)}); 1`);
    await hx.sleep(80);
    await hx.shot(`${name}-isaret`);
    await hx.ev('__proximityUnmark(); 1');
  };
  const closeAll = async () => { for (let i = 0; i < 3; i++) await hx.key('Escape'); await hx.sleep(300); };

  await capture('harita');
  // Başkent state'i ve bir ordu: sol panel.
  await hx.ev(`(() => { const w = game.world; game.focusTile(w.nations[game.turns.playerNation].capital); return 1; })()`);
  await capture('harita-il');
  await closeAll();
  for (const key of ['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'p']) {
    await hx.key(key);
    await hx.sleep(900);
    const name = await hx.ev(`document.querySelector('#screen:not(.hidden)')?.dataset.screen ?? document.querySelector('.screen:not(.hidden)')?.dataset.screen ?? '${key}'`);
    await capture(`ekran-${name}`);
    await closeAll();
  }
  await hx.ev(`game.emit('nation', game.world.nations.find((n) => n.alive && n.id !== game.turns.playerNation).id); 1`);
  await capture('ekran-dossier');
  await closeAll();
  await hx.ev(`document.querySelector('#btn-crises')?.click(); 1`);
  await capture('ekran-crises');
  await closeAll();
  await hx.ev(`document.querySelector('#nation-badge')?.click(); 1`);
  await capture('ekran-overview');
  await closeAll();
  const totals = Object.fromEntries(Object.entries(states).map(([k, v]) => [k, { n: v.count, worst: v.worst }]));
  return { totals, states, console: hx.consoleLog.slice(0, 10) };
}
