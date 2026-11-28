// Harita kabartması önce/sonra (2026-11-29): VITRIN7, Draanesh, üç zoom (0.35, 0.9, 2.2); her
// kadrajda kaydırma sırasında rAF aralığı ve yüzeyin GPU süresi (gpuTimer EMA).
//
//   PORT=41960 node scripts/dev-server.mjs &
//   node scripts/ui/hx.mjs --plan scripts/ui/map-relief.plan.mjs --gpu --w 1920 --h 1080 --port 9720 \
//     --server http://127.0.0.1:41960 --seed VITRIN7 --out .shots/harita --query tag=sonra
//
// Yaşayan dünyanın havası sabit (debug.time): iki koşu aynı bulutu görür, fark yalnız arazinin.
// Yalnız arazi: --query "livingOff=clouds,fronts,seasons" tag=temiz. Ortam: HX_DAY (yılın günü),
// HX_RES (yüzey çözünürlük ölçeği). GPU süresi başka sekme/ajan aynı GPU'dayken oynar: maliyeti
// aynı oturumda A/B ile oku (game.renderer.gfxTune.ridge = 0 ayrıntıyı kapatır).
export default async function plan(hx) {
  const argv = process.argv.join(' ');
  const tag = /tag=([\w-]+)/.exec(argv)?.[1] ?? 'x';
  const zooms = (/zooms=([\d.,]+)/.exec(argv)?.[1] ?? '0.35,0.9,2.2').split(',').map(Number);
  const out = { tag };
  await hx.sleep(800);
  // Arazi pişmeden stil klasik çizer: ilk kare yanlış olmasın.
  await hx.waitFor('game.renderer.waterGL?.gfxReady?.()', 60000).catch(() => {});
  await hx.sleep(500);
  out.style = await hx.ev('game.renderer.gfxStyle');
  out.center = await hx.ev(`(() => {
    const w = game.world;
    const n = w.nations.find((x) => x.name === 'Draanesh');
    if (!n) return null;
    const id = w.nations.indexOf(n);
    let sx = 0, sy = 0, c = 0;
    const ref = n.capital?.x ?? 0;
    const W = w.wrapWidth ?? w.width;
    for (const t of w.tiles) {
      if (t.owner !== id) continue;
      let x = t.x; if (W) { while (x - ref > W / 2) x -= W; while (ref - x > W / 2) x += W; }
      sx += x; sy += t.y; c++;
    }
    return { x: sx / c, y: sy / c, tiles: c };
  })()`);
  const day = JSON.stringify(process.env.HX_DAY ?? '');
  const close = `(() => { for (let i = 0; i < 6; i++) document.querySelector('.event-card [data-later]')?.click(); game.living?.setTimeOfDay?.('day'); if (game.living) game.living.debug.time = 5e6; if (${day}) { game.living.debug.day = Number(${day}); game.living.lastDraw = 0; } return true; })()`;
  await hx.ev(close);
  await hx.sleep(400);
  await hx.ev(close);
  if (process.env.HX_RES) out.res = await hx.ev(`(() => { const s = game.renderer.waterGL; s.resScale = ${Number(process.env.HX_RES)}; s.resize(s.cssW, s.cssH, devicePixelRatio); game.requestRender(); return [s.canvas.width, s.canvas.height]; })()`);
  const shots = [];
  for (const z of zooms) {
    // Yakın kadraj dağın yeşil yamaca indiği yer (kalıcı kar çekirdeği değil).
    const pos = z >= 2 ? `{ x: ${out.center.x} + 110, y: ${out.center.y} - 150 }` : `{ x: ${out.center.x}, y: ${out.center.y} }`;
    await hx.ev(`(() => { const p = ${pos}; game.camera.zoom = ${z}; game.camera.centerOn(p.x, p.y); game.camera.clamp?.(); game.requestRender(); return true; })()`);
    await hx.sleep(2500);
    await hx.ev(close);
    await hx.sleep(600);
    const file = await hx.shot(`${tag}-z${z}`);
    await hx.ev(`(() => { const t = game.renderer.waterGL?.timer; if (t) { t.ema = null; t.samples = 0; } return !!t; })()`);
    const pan = await hx.ev(`new Promise((res) => {
      const gaps = []; let last = 0; let n = 0;
      const cam = game.camera; const x0 = cam.x;
      const tick = (ts) => {
        if (last) gaps.push(ts - last); last = ts;
        cam.x = x0 + Math.sin(n / 20) * 60 / cam.zoom; game.requestRender(); n++;
        if (n < 150) requestAnimationFrame(tick);
        else {
          cam.x = x0; game.requestRender();
          const v = gaps.slice().sort((a, b) => a - b);
          const t = game.renderer.waterGL?.timer;
          res({ rafAvg: +(v.reduce((s, x) => s + x, 0) / v.length).toFixed(2), rafP95: +v[Math.floor(v.length * 0.95)].toFixed(2), gpuSurfaceMs: t?.ema == null ? null : +t.ema.toFixed(3), samples: t?.samples ?? 0 });
        }
      };
      requestAnimationFrame(tick);
    })`);
    shots.push({ zoom: z, file, pan });
  }
  out.shots = shots;
  out.err = await hx.ev('game.renderer.waterGL?.gfxError ? String(game.renderer.waterGL.gfxError).slice(0, 2000) : null');
  return out;
}
