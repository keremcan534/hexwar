// Kriz ekranının düğmelerine gerçek fare tıkı (TASARIM §19.6): söz, arabuluculuk, ev sahibi
// ve davacı düğmeleri dünyayı değiştiriyor mu. Ekranın çizilmesi bunu göstermez.
//   node scripts/ui/hx.mjs --plan scripts/ui/crisis-clicks.plan.mjs --server http://localhost:41937 --w 1536 --h 864 --out .shots/krizler
export default async function plan(hx) {
  await hx.sleep(2000);
  for (let i = 0; i < 40; i++) {
    const open = await hx.ev(`(() => { for (let k = 0; k < 13; k++) game.endTurn(); return game.world.crises?.open?.length ?? 0; })()`);
    if (open > 0) break;
  }
  const c = await hx.ev(`(() => { const c = game.world.crises.open[0]; return c ? { id: c.id, host: c.host, backer: c.backer } : null; })()`);
  if (!c) throw new Error('kriz açılmadı');
  const seat = async (id) => {
    await hx.ev(`(() => { game.turns.playerNation = ${id}; game.world.nations[${id}].power = 200; game.world.nations[${id}].delegation = {}; })()`);
    if (await hx.ev(`document.querySelector('#screen').dataset.screen !== 'crises' || document.querySelector('#screen').classList.contains('hidden')`)) await hx.clickSel('#btn-crises');
    else await hx.ev(`game.emit('diplomacy')`);
    await hx.sleep(700);
    await hx.clickSel(`[data-cr-pick="${c.id}"]`);
    await hx.sleep(500);
  };
  const state = () => hx.ev(`(() => { const st = game.world.crises; const k = [...st.open, ...st.history].find((x) => x.id === ${c.id}); const me = game.turns.playerNation; return { pp: Math.round(game.world.nations[me].power), pro: k.pro.includes(me), con: k.con.includes(me), med: k.mediator === me, stood: !!k.hostStand, demand: k.demand, closed: !!k.closed, outcome: k.outcome?.kind ?? null }; })()`);
  const first = (sel) => hx.ev(`(() => { const b = [...document.querySelectorAll('${sel}')].find((x) => !x.disabled); return b ? (b.dataset.crJoin ?? b.dataset.crMediate ?? b.dataset.crHost ?? b.dataset.crBacker) : null; })()`);
  const out = {};
  const outsider = await hx.ev(`(() => { const c = game.world.crises.open[0]; const t = new Set([c.host, c.backer, ...c.pro, ...c.con, c.mediator]); const n = game.world.nations.filter((n) => n.alive && n.economy && !t.has(n.id)); return n[0]?.id ?? null; })()`);

  await seat(outsider);
  out.mediate = { before: await state() };
  const option = await first('[data-cr-mediate]');
  if (option) { await hx.clickSel(`[data-cr-mediate="${option}"]`); await hx.sleep(500); out.mediate.option = option; out.mediate.after = await state(); }

  const second = await hx.ev(`(() => { const c = game.world.crises.open.find((x) => x.id === ${c.id}); if (!c) return null; const t = new Set([c.host, c.backer, ...c.pro, ...c.con, c.mediator]); const n = game.world.nations.filter((n) => n.alive && n.economy && !t.has(n.id)); return n[3]?.id ?? null; })()`);
  if (second != null) {
    await seat(second);
    const side = await first('[data-cr-join]');
    out.pledge = { side, before: await state() };
    if (side) {
      await hx.clickSel(`[data-cr-join="${side}"]`); await hx.sleep(400);
      out.pledge.afterOneClick = await state();
      await hx.clickSel(`[data-cr-join="${side}"]`); await hx.sleep(500);
      out.pledge.afterTwoClicks = await state();
    }
    await seat(c.host);
    out.host = { before: await state() };
    await hx.clickSel('[data-cr-host="standFirm"]'); await hx.sleep(500);
    out.host.afterStandFirm = await state();
    await seat(c.backer);
    const demand = await hx.ev(`(() => { const b = [...document.querySelectorAll('[data-cr-backer^="demand:"]')].find((x) => !x.disabled && !x.classList.contains('on')); return b?.dataset.crBacker ?? null; })()`);
    out.backer = { demand, before: await state() };
    if (demand) { await hx.clickSel(`[data-cr-backer="${demand}"]`); await hx.sleep(500); out.backer.afterDemand = await state(); }
    if (!(await state()).closed) {
      await hx.clickSel('[data-cr-backer="backDown"]'); await hx.sleep(400);
      out.backer.afterOneClick = await state();
      await hx.clickSel('[data-cr-backer="backDown"]'); await hx.sleep(500);
      out.backer.afterTwoClicks = await state();
    }
  }
  return out;
}
