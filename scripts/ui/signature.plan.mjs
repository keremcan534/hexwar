// İmza ve mühür (ui/signature.js): tören, imza çizimi, olay kartında ÇAT / imza, antlaşma.
//   node scripts/ui/hx.mjs --plan scripts/ui/signature.plan.mjs --gpu --w 1920 --h 1080 --out .shots/imza
// Kipler (--query mode=…): sign (varsayılan) fareyle imza; seal balmumu mühür; ink mürekkep damgası.
export default async function plan(hx) {
  const out = { frames: {} };
  const mode = await hx.ev("new URLSearchParams(location.search).get('mode') ?? 'sign'");
  await hx.sleep(3500);
  await hx.ev("localStorage.removeItem('hexwar:mark'); document.documentElement.dataset.motion = 'on'; 1");
  // Kartlar ve masa sınansın: kartlar saati durdurmasın diye oyun duraklatılmış kalır.
  await hx.ev("window.__cer = import('/src/ui/signature.js').then((m) => m.signatureCeremony(game)).then((mark) => { window.__mark = mark; return true; }); 1");
  await hx.sleep(900);
  await hx.shot(`tore-${mode}-0`);
  const pad = await hx.ev(`(() => { const r = document.querySelector('.sig-pad').getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`);
  if (mode === 'sign') {
    // Elle atılmış bir imza: üç vuruş (ad, soyad, alt çizgi), hız değişken.
    const strokes = [
      Array.from({ length: 34 }, (_, i) => {
        const t = i / 33;
        return [0.08 + t * 0.34, 0.55 - 0.22 * Math.sin(t * Math.PI * 3.1) * (1 - t * 0.4) - 0.08 * Math.sin(t * 17)];
      }),
      Array.from({ length: 30 }, (_, i) => {
        const t = i / 29;
        return [0.46 + t * 0.4, 0.5 - 0.18 * Math.sin(t * Math.PI * 2.6 + 0.6) - 0.06 * Math.cos(t * 13)];
      }),
      Array.from({ length: 14 }, (_, i) => {
        const t = i / 13;
        return [0.12 + t * 0.78, 0.74 + 0.04 * Math.sin(t * 4)];
      }),
    ];
    for (const s of strokes) {
      const [x0, y0] = s[0];
      await hx.mouse('mouseMoved', pad.x + x0 * pad.w, pad.y + y0 * pad.h);
      await hx.mouse('mousePressed', pad.x + x0 * pad.w, pad.y + y0 * pad.h);
      for (const [x, y] of s.slice(1)) {
        await hx.mouse('mouseMoved', pad.x + x * pad.w, pad.y + y * pad.h);
        await hx.sleep(8 + Math.round(Math.random() * 10));
      }
      await hx.mouse('mouseReleased', pad.x + s[s.length - 1][0] * pad.w, pad.y + s[s.length - 1][1] * pad.h);
      await hx.sleep(120);
    }
  } else {
    await hx.clickSel('[data-sig-mode="seal"]');
    await hx.sleep(300);
    if (mode === 'ink') await hx.clickSel('[data-sig-shape="ink"]');
    else await hx.clickSel('[data-sig-shape="scallop"]');
    await hx.sleep(200);
    await hx.clickSel('[data-sig-color="green"]');
    await hx.ev(`(() => { const i = document.querySelector('.sig-letters'); i.value = 'KR'; i.dispatchEvent(new Event('input')); return 1; })()`);
    await hx.sleep(600);
  }
  await hx.shot(`tore-${mode}-1`);
  // Onay: tören belgesine basma anı kare kare.
  const okBox = await hx.ev(`(() => { const r = document.querySelector('.sig-ok').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  out.frames.ceremony = await film(hx, `tore-${mode}-bas`, 1600, () => hx.click(okBox.x, okBox.y));
  await hx.ev('window.__cer');
  out.mark = await hx.ev("(() => { const m = window.__mark; return m ? { kind: m.kind, shape: m.shape, color: m.color, letters: m.letters, strokes: m.strokes?.length, points: m.strokes?.reduce((s, x) => s + x.length / 3, 0) } : null; })()");
  out.profile = await hx.ev("(localStorage.getItem('hexwar:mark') ?? '').length");
  out.world = await hx.ev('Boolean(game.world.playerMark)');

  // Olay kartı: oyuncuya grev kartı düşer, A seçilir.
  await hx.ev(`(() => { const me = game.world.nations[game.turns.playerNation]; me.cards ??= { pending: [], last: {} }; me.cards.pending.push({ key: 'strike-t', id: 'strike', turn: game.turns.turn }); game.emit('card', { nationId: me.id, key: 'strike-t' }); return 1; })()`);
  await hx.sleep(1200);
  await hx.shot(`olay-${mode}-0`);
  const opt = await hx.ev(`(() => { const r = document.querySelector('.ev-opt[data-option]').getBoundingClientRect(); return { x: r.x + r.width * 0.4, y: r.y + r.height / 2 }; })()`);
  out.cardBox = await hx.ev(`(() => { const r = document.querySelector('.event-card').getBoundingClientRect(); return { x: r.x - 20, y: r.y - 20, width: r.width + 40, height: r.height + 40 }; })()`);
  out.frames.event = await film(hx, `olay-${mode}-bas`, 1900, () => hx.click(opt.x, opt.y));
  await hx.sleep(900);
  out.cardGone = await hx.ev("!document.querySelector('.event-card-layer')");

  // Antlaşma: komşuya savaş, 18 hafta (masanın kilidi açılsın), beyaz barış imzası.
  const war = await hx.ev(`(async () => {
    const m = await import('/src/game/diplomacy.js');
    const dv = await import('/src/game/diplomacyView.js');
    const me = game.turns.playerNation; const w = game.world;
    w.nations[me].power = 999;
    const row = dv.diplomacyView(w, w.nations[me]).rows.find((r) => r.neighbour);
    const ok = m.declareWarNow(game, me, row.id, { manual: true });
    return { target: row.id, ok };
  })()`);
  out.war = war;
  for (let i = 0; i < 18; i++) {
    await hx.ev(`(() => { for (const b of document.querySelectorAll('.event-card [data-later]')) b.click(); game.endTurn(); return 1; })()`);
  }
  await hx.sleep(400);
  // Masa diplomasi defterindeki savaş satırının "Peace talks" düğmesinden açılır.
  await hx.key('p');
  await hx.sleep(900);
  out.peaceOpened = await hx.clickSel(`[data-peace="${war.target}"]`).then((r) => r.hit).catch((e) => String(e));
  await hx.sleep(900);
  await hx.shot(`baris-${mode}-0`);
  const signBtn = await hx.ev(`(() => { const b = document.querySelector('[data-sign-peace]'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, disabled: b.disabled }; })()`);
  out.signBtn = signBtn;
  if (signBtn && !signBtn.disabled) {
    const head = await hx.ev(`(() => { const r = document.querySelector('.pz-treaty').getBoundingClientRect(); return { x: r.x - 20, y: r.y - 80, width: r.width + 40, height: r.height + 140 }; })()`);
    out.frames.treaty = await film(hx, `baris-${mode}-bas`, 1900, () => hx.click(signBtn.x, signBtn.y));
    out.headBox = head;
    await hx.sleep(900);
    out.atWarAfter = await hx.ev(`(async () => { const m = await import('/src/game/diplomacy.js'); return m.atWar(game.world, game.turns.playerNation, ${war.target}); })()`);
  }
  out.console = hx.consoleLog.slice(0, 10);
  return out;
}

/**
 * Ekran filmi (CDP screencast): ekran görüntüsü kare başına 200+ ms sürüyor, 190 ms'lik
 * mühür inişini kaçırıyordu. Film eylemden ÖNCE başlar; kareler JPEG olarak çıkış
 * klasörüne yazılır, eylemden sonra `ms` boyunca.
 */
async function film(hx, name, ms, act) {
  const { writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  let i = 0;
  const onFrame = (msg) => {
    if (msg.method !== 'Page.screencastFrame') return;
    writeFileSync(join(hx.OUT, `${name}-${String(i++).padStart(3, '0')}.jpg`), Buffer.from(msg.params.data, 'base64'));
    hx.send('Page.screencastFrameAck', { sessionId: msg.params.sessionId }).catch(() => {});
  };
  hx.listeners.push(onFrame);
  await hx.send('Page.startScreencast', { format: 'jpeg', quality: 80, maxWidth: hx.W, maxHeight: hx.H, everyNthFrame: 1 });
  await hx.sleep(250);
  await act();
  await hx.sleep(ms);
  await hx.send('Page.stopScreencast');
  hx.listeners.splice(hx.listeners.indexOf(onFrame), 1);
  return i;
}
