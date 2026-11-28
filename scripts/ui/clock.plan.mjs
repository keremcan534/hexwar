// Döner sayaç saat: görünüş ve davranış. Kriz küresi (başka oturumun) ana klasördeki gibi
// saatin soluna sınama için takılır; aralar ölçülür (kaynak tepsisi | küre | saat).
//   node scripts/ui/hx.mjs --plan scripts/ui/clock.plan.mjs --gpu --w 1920 --h 1080 --seed VITRIN7 --out .shots/saat2
import { join } from 'node:path';

export default async function plan(hx) {
  const out = { steps: {} };
  await hx.sleep(4500);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  await hx.ev(`(() => {
    document.querySelector('.event-card [data-later]')?.click();
    game.living?.setTimeOfDay?.('day');
    // Ana klasörle aynı koşul: ≤1920'de kaynak tepsisi 0.93, sağda kriz küresi.
    const st = document.createElement('style');
    st.textContent = '@media (max-width: 1920px) { .top-stats { zoom: 0.93; } } @media (max-width: 1699px) { .top-stats { zoom: 0.96; } } @media (max-width: 1439px) { .top-stats { zoom: 0.92; } }'
      + '.crisis-globe{position:relative;flex:none;width:40px;height:var(--topbar-height,64px);margin:0;padding:0;border:0;background:none}'
      + '.crisis-globe img{position:absolute;left:50%;bottom:2px;width:40px;height:auto;max-height:calc(100% - 2px);object-fit:contain;transform:translateX(-50%);filter:drop-shadow(0 2px 2px rgba(0,0,0,.55))}';
    document.head.appendChild(st);
    if (!document.getElementById('btn-crises')) {
      const b = document.createElement('button');
      b.className = 'crisis-globe'; b.id = 'btn-crises';
      b.innerHTML = '<img src="assets/ui/crisis/globe-0.webp" alt="">';
      const right = document.querySelector('.topbar-right');
      right.insertBefore(b, right.firstChild);
    }
    return 1;
  })()`);
  await hx.sleep(800);
  const gaps = async () => hx.ev(`(() => {
    const r = (el) => el.getBoundingClientRect();
    let tray = 0;
    for (const e of document.querySelectorAll('.top-stats *')) { const b = r(e); if (b.width && b.right > tray) tray = b.right; }
    const g = r(document.getElementById('btn-crises'));
    const c = r(document.getElementById('turn-control'));
    const s = r(document.getElementById('btn-settings'));
    return { tray: Math.round(tray), globeL: Math.round(g.left), globeR: Math.round(g.right), clockL: Math.round(c.left), clockR: Math.round(c.right), clockW: Math.round(c.width), settingsR: Math.round(s.right), vw: innerWidth,
      gapTrayGlobe: Math.round(g.left - tray), gapGlobeClock: Math.round(c.left - g.right) };
  })()`);
  out.gaps = await gaps();
  const clip = async (name) => {
    const c = await hx.ev(`(() => { const g = document.getElementById('btn-crises').getBoundingClientRect(); return { x: Math.max(0, g.left - 120), w: innerWidth - Math.max(0, g.left - 120) }; })()`);
    await hx.shot(name, { x: c.x, y: 0, width: c.w, height: 80 }, 2);
  };
  const state = () => hx.ev(`({ speed: game.clock?.speed, paused: document.getElementById('turn-control').classList.contains('is-paused'), active: [...document.querySelectorAll('.clk-lever')].findIndex((b) => b.classList.contains('active')) + 1, date: document.getElementById('turn-cal').getAttribute('aria-label'), status: document.getElementById('turn-status').textContent })`);
  await clip('0-duraklatildi');
  out.steps.start = await state();
  const center = (sel) => hx.ev(`(() => { const b = document.querySelector('${sel}').getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; })()`);
  let p = await center('.clk-lever:nth-child(3)');
  await hx.click(p.x, p.y); await hx.sleep(600);
  out.steps.lever3 = await state();
  await clip('1-kol3-akiyor');
  p = await center('.clk-switch');
  await hx.click(p.x, p.y); await hx.sleep(400);
  out.steps.switch = await state();
  p = await center('.clk-step.plus');
  await hx.click(p.x, p.y); await hx.sleep(400);
  out.steps.plus = await state();
  await hx.key('Space'); await hx.sleep(400);
  out.steps.space = await state();
  await hx.key('Space'); await hx.sleep(300);
  await hx.weeks(5);
  await hx.sleep(500);
  out.steps.weeks5 = await state();
  await clip('2-bes-hafta');
  out.layout = await hx.ev('(() => { const r = __layoutProbe(); return { unreachable: r.unreachable.length, offscreen: r.offscreen.length }; })()');
  await hx.shot('3-ust', { x: 0, y: 0, width: hx.W, height: 90 }, 1);
  out.console = hx.consoleLog.slice(0, 8);
  return out;
}
