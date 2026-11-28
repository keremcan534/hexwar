// HARİTA İKON GALERİSİ (2026-11-28, Kerem: "yapay zeka olduğu belli olan map ikonlarını
// revize edelim"). İşaretleri oyunun KENDİ çizim yolundan (drawMark, drawMarchGoal,
// drawBattleBalloon, drawPockets) gerçek ekran boylarında üç zemine basar; sonra haritada
// başkent çevresini ve bir muharebeyi çeker. Önce/sonra aynı tohumda aynı kadrajdır.
//
//   node scripts/ui/hx.mjs --plan scripts/ui/map-icons.plan.mjs --gpu --w 1920 --h 1080 \
//     --server http://127.0.0.1:41940 --seed IKON1 --out .shots/ikon --query tag=once
export default async function plan(hx) {
  const tag = /tag=([\w-]+)/.exec(process.argv.join(' '))?.[1] ?? 'x';
  const out = { tag, shots: [] };
  await hx.sleep(2500);
  // Bütün işaret resimleri yüklensin: ilk istek yüklemeyi başlatır.
  await hx.ev(`(() => {
    const r = game.renderer;
    for (const n of ['province', 'capital', 'city', 'port', 'encircled', 'rally', 'reorg', 'retreat']) r.markArt(n);
    r.arrowArt('fill_orange'); r.arrowArt('arrow_head');
    const z = r.camera.zoom;
    const c = document.createElement('canvas');
    const g = c.getContext('2d');
    r.drawMarchGoal(g, 0, 0, z);
    r.drawBattleBalloon(g, 0, 0, z, { p: 0.5, mine: true }, { id: -1 });
    return 1;
  })()`);
  await hx.sleep(1500);
  out.gallery = await hx.ev(`(() => {
    const r = game.renderer;
    const c = document.createElement('canvas');
    c.id = 'hx-gallery';
    c.width = innerWidth; c.height = innerHeight;
    c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;z-index:99999';
    document.body.append(c);
    const g = c.getContext('2d');
    // Üç zemin: kara yeşili, parşömen kara, koyu deniz.
    const bands = ['#7c8a5c', '#b8a47c', '#24384a'];
    bands.forEach((col, i) => { g.fillStyle = col; g.fillRect(0, i * 180, c.width, 180); });
    const marks = [['province', 11], ['province', 14], ['city', 14], ['city', 17], ['city', 21],
      ['capital', 18], ['capital', 22], ['capital', 27], ['port', 12], ['port', 20], ['encircled', 16], ['rally', 26]];
    for (let band = 0; band < 3; band++) {
      const y = band * 180 + 60;
      let x = 40;
      for (const [name, px] of marks) {
        const img = r.markArt(name);
        if (img) r.drawMark(g, img, x, y, px, 1);
        x += 46;
      }
      r.drawMarchGoal(g, x + 10, y + 30, 1);
      x += 70;
      ['green', 'amber', 'red'].forEach((col, k) => {
        const p = col === 'green' ? 0.7 : col === 'amber' ? 0.5 : 0.3;
        r.drawBattleBalloon(g, x + 30, y, 1, { p, mine: true }, { id: -100 - k }, k === 2, [1, 0.3]);
        x += 90;
      });
      r.drawBattleBalloon(g, x + 30, y, 1, { p: 0.5, mine: null }, { id: -110 }, false, [1, 0.3]);
      x += 90;
      // Uzak zoomdaki iğne (0.3) ve yakın zoomdaki (1.6): boy zoomla büyür.
      g.save(); g.translate(x + 30, y); g.scale(0.3, 0.3);
      r.drawBattleBalloon(g, 0, 0, 0.3, { p: 0.6, mine: true }, { id: -120 }, false, [1, 0]);
      g.restore();
      x += 70;
      const pocketWorld = { pockets: [{ q: 0, r: 0, nationId: game.turns.playerNation, units: [1, 2, 3] }], get: () => ({ x: x + 120, y: y + 20 }) };
      r.drawPockets(g, pocketWorld, game.turns.playerNation, null);
      // Sayaç durum rozetleri (yeniden düzenleniyor / geri çekiliyor): sayacın sol kenarında.
      const sx = x + 260;
      for (const [k, unit] of [[0, { attackReadyAt: 1e9 }], [1, { retreatUntil: 1e9 }]]) {
        g.fillStyle = 'rgba(30, 34, 30, 0.9)';
        g.fillRect(sx + k * 70, y - 12, 40, 24);
        r.drawCounterState(g, { turn: 0 }, [unit], sx + k * 70, y - 12, 40, 24, 1);
      }
    }
    return { w: c.width, h: c.height };
  })()`);
  await hx.sleep(300);
  out.shots.push(await hx.shot(`${tag}-galeri`, { x: 0, y: 0, width: 1500, height: 540 }, 1));
  out.shots.push(await hx.shot(`${tag}-galeri-2x-a`, { x: 0, y: 0, width: 760, height: 540 }, 2));
  out.shots.push(await hx.shot(`${tag}-galeri-2x-b`, { x: 700, y: 0, width: 800, height: 540 }, 2));
  await hx.ev(`document.getElementById('hx-gallery')?.remove()`);

  // Haritada: oyuncunun başkenti iki zoomda (şehir, başkent, state işareti, liman).
  for (const zoom of [0.6, 1.0, 1.5]) {
    await hx.ev(`(() => { const cap = game.world.nations[game.turns.playerNation].capital; game.camera.zoom = ${zoom}; game.camera.centerOn(cap.x, cap.y); game.renderer.invalidateCache(); game.requestRender(); })()`);
    await hx.sleep(2200);
    out.shots.push(await hx.shot(`${tag}-baskent-z${zoom}`, { x: hx.W / 2 - 360, y: hx.H / 2 - 220, width: 720, height: 440 }, 1));
    out.shots.push(await hx.shot(`${tag}-baskent-z${zoom}-2x`, { x: hx.W / 2 - 180, y: hx.H / 2 - 110, width: 360, height: 220 }, 2));
  }
  // Muharebe: dünya kendi savaşlarını açana dek akar; ilk muharebeye gidilir.
  const battle = await hx.ev(`(async () => {
    for (let i = 0; i < 60; i++) {
      const b = game.world.battleSystem?.battles?.[0];
      const t = b && game.world.get(b.q, b.r);
      if (t) return { x: t.x, y: t.y };
      for (let k = 0; k < 4; k++) game.endTurn();
    }
    return null;
  })()`, { await: true });
  out.battle = battle;
  if (battle) {
    await hx.ev(`(() => { game.camera.zoom = 1.0; game.camera.centerOn(${battle.x}, ${battle.y}); game.renderer.invalidateCache(); game.requestRender(); })()`);
    await hx.sleep(2500);
    out.shots.push(await hx.shot(`${tag}-muharebe`, { x: hx.W / 2 - 360, y: hx.H / 2 - 220, width: 720, height: 440 }, 1));
    out.shots.push(await hx.shot(`${tag}-muharebe-2x`, { x: hx.W / 2 - 180, y: hx.H / 2 - 110, width: 360, height: 220 }, 2));
  }
  out.broken = await hx.ev(`[...document.images].filter((i) => i.complete && i.src && !i.naturalWidth).map((i) => i.src).slice(0, 10)`);
  return out;
}
