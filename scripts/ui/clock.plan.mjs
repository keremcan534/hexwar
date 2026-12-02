// Kanatlı küre saat: görünüş, simetri, tıklama alanı ve davranış.
//   node scripts/ui/hx.mjs --plan scripts/ui/clock.plan.mjs --gpu --w 1920 --h 1080 --seed VITRIN7 --out .shots/saat4
export default async function plan(hx) {
  const out = { steps: {} };
  await hx.sleep(4000);
  await hx.ev(`(() => { document.querySelector('.event-card [data-later]')?.click(); return 1; })()`);
  await hx.sleep(700);
  out.geometry = await hx.ev(`(() => {
    const r = (el) => { const b = el.getBoundingClientRect(); return { l: +b.left.toFixed(1), r: +b.right.toFixed(1), t: +b.top.toFixed(1), b: +b.bottom.toFixed(1), w: +b.width.toFixed(1), h: +b.height.toFixed(1) }; };
    let tray = 0;
    for (const e of document.querySelectorAll('.top-stats *')) { const b = e.getBoundingClientRect(); if (b.width && b.right > tray) tray = b.right; }
    const clk = r(document.getElementById('turn-control'));
    const globe = r(document.getElementById('btn-crises'));
    const card = r(document.querySelector('.clk-card'));
    const keys = [...document.querySelectorAll('.clk-key')].map(r);
    const name = document.getElementById('top-nation').getBoundingClientRect();
    const first = document.querySelector('.top-stats').getBoundingClientRect();
    return { clk, globe, card, key: keys[0], keyGaps: keys.slice(1).map((k, i) => +(k.l - keys[i].r).toFixed(2)),
      symmetry: { left: +((globe.l + globe.r) / 2 - clk.l).toFixed(1), right: +(clk.r - (globe.l + globe.r) / 2).toFixed(1), leftMargin: +(card.l - clk.l).toFixed(1), rightMargin: +(clk.r - keys[5].r).toFixed(1) },
      gapTrayClock: Math.round(clk.l - tray), gapNameStats: Math.round(first.left - name.right), overBar: Math.round(clk.b - document.querySelector('.topbar').getBoundingClientRect().bottom),
      settingsRight: Math.round(innerWidth - document.getElementById('btn-settings').getBoundingClientRect().right) };
  })()`);
  const clip = async (name) => {
    const x = Math.max(0, out.geometry.clk.l - 60);
    await hx.shot(name, { x, y: 0, width: hx.W - x, height: 84 }, 2);
  };
  const state = () => hx.ev(`({ speed: game.clock?.speed, paused: document.getElementById('turn-control').classList.contains('is-paused'), active: [...document.querySelectorAll('.clk-key[data-speed]')].findIndex((b) => b.classList.contains('active')) + 1, date: document.getElementById('turn-cal').getAttribute('aria-label'), status: document.getElementById('turn-status').textContent })`);
  const center = (sel) => hx.ev(`(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, t: b.top, l: b.left }; })()`);
  await clip('0-duraklatildi');
  out.steps.start = await state();
  let p = await center('.clk-key:nth-child(4)');
  await hx.click(p.x, p.y); await hx.sleep(600);
  out.steps.key3 = await state();
  await clip('1-hiz3');
  // Tuşun en üst-sol köşesi de basar (tıklama alanı kanadın bütün boyu).
  p = await center('.clk-key:nth-child(6)');
  await hx.click(p.l + 2, p.t + 3); await hx.sleep(400);
  out.steps.key5corner = await state();
  p = await center('#btn-pause');
  await hx.click(p.x, p.y); await hx.sleep(400);
  out.steps.pause = await state();
  await clip('2-durak-ustunde');
  await hx.key('Space'); await hx.sleep(400);
  out.steps.space = await state();
  await hx.key('Space'); await hx.sleep(300);
  p = await center('#btn-crises');
  await hx.click(p.x, p.y); await hx.sleep(900);
  out.steps.globe = await hx.ev(`document.querySelector('#screen')?.dataset.screen ?? null`);
  await hx.key('Escape'); await hx.sleep(300);
  await hx.weeks(5);
  await hx.sleep(500);
  out.steps.weeks5 = await state();
  for (let i = 0; i < 4; i++) {
    await hx.ev(`document.getElementById('crisis-globe-img').setAttribute('src', 'assets/ui/clock4/globe-${i}.webp'); document.getElementById('crisis-count').hidden = ${i === 0}; document.getElementById('crisis-count').textContent = '${i}'; 1`);
    await hx.sleep(250);
    await clip(`3-kure-${i}`);
  }
  await hx.shot('4-ust', { x: 0, y: 0, width: hx.W, height: 90 }, 1);
  out.console = hx.consoleLog.slice(0, 8);
  return out;
}
