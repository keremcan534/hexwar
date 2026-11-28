// Kriz küresi üst çubukta neyle komşu (TASARIM §19): küre, kaynak tepsisi ve saat kutuları.
//   node scripts/ui/hx.mjs --plan scripts/ui/crisis-globe-fit.plan.mjs --server http://localhost:41937 --w 1536 --h 864 --out .shots/krizler
// Ölçülen: kürenin sol kenarı ile tepsinin (göstergeler) sağ kenarı arasındaki boşluk; eksiyse biniyor.
export default async function plan(hx) {
  await hx.sleep(2000);
  await hx.ev('game.emit("turn", game.world.turn)');
  await hx.sleep(300);
  const rects = await hx.ev(`(() => {
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), b: Math.round(r.bottom) }; };
    const stats = document.querySelector('.top-stats');
    const kids = stats ? [...stats.querySelectorAll('*')].filter((n) => n.getBoundingClientRect().width > 0) : [];
    const right = kids.reduce((m, n) => Math.max(m, n.getBoundingClientRect().right), 0);
    const globe = box(document.querySelector('#btn-crises'));
    const img = box(document.querySelector('#crisis-globe-img'));
    const clock = box(document.querySelector('.clk') ?? document.querySelector('#turn-control'));
    return { stats: box(stats), statsInkRight: Math.round(right), globe, img, clock, gap: globe ? Math.round(globe.l - right) : null };
  })()`);
  await hx.shot(`globe-fit-${hx.W}`, { x: Math.max(0, (rects.globe?.l ?? 1200) - 420), y: 0, width: 640, height: 110 }, 2);
  return rects;
}
