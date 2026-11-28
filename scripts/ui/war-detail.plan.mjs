// Savaş ayrıntısı ve olay kartı: gerçek arayüzde, başsız.
//   node scripts/ui/hx.mjs --plan scripts/ui/war-detail.plan.mjs --gpu --w 1920 --h 1080 --out .shots/savas
// Oyuncu bir komşusuna, iki YZ komşusu birbirine savaş açar; birkaç hafta akar
// (muharebe, işgal). Sonra: sağ üst paneldeki dünya savaşının ayrıntısı, Diplomasi
// masasındaki savaş paneli (bizim savaşımız ve dünyanın), olay kartı (giriş ve seçim).
// Her sahnede layout-probe bulguları ve konsol hataları döner. TAG ortam değişkeni
// görüntü adlarının önekidir (önce/sonra).
import { join } from 'node:path';

export default async function plan(hx) {
  const tag = process.env.TAG ?? 'x';
  const size = `${hx.W}`;
  await hx.sleep(2500);
  // Başsız Chrome "hareketi azalt" der: giriş ve onay canlandırmaları görünsün diye kapatılır.
  await hx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  const probe = () => hx.ev(`(() => { const r = __layoutProbe(); return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Array.isArray(v) ? v.slice(0, 6) : v])); })()`);

  const setup = await hx.ev(`(async () => {
    const d = await import('/src/game/diplomacy.js');
    const w = game.world; const me = game.turns.playerNation;
    const contacts = w.contacts ?? d.computeContacts(w);
    const touch = (a, b) => (contacts[a]?.[b] ?? 0) > 0;
    const big = (n) => w.provinces.filter((p) => p.owner === n.id && p.econ).length;
    const foes = w.nations.filter((n) => n.alive && n.id !== me && touch(me, n.id) && !d.atWar(w, me, n.id))
      .sort((a, b) => big(b) - big(a) || a.id - b.id);
    const foe = foes[0];
    w.nations[me].power = 999;
    if (w.relations[me][foe.id].truceUntil) w.relations[me][foe.id].truceUntil = 0;
    d.declareWarNow(game, me, foe.id, { manual: true });
    // İki YZ komşusu: oyuncuya da hedefe de dokunmayan, birbirine dokunan en büyük çift.
    const ai = w.nations.filter((n) => n.alive && n.id !== me && n.id !== foe.id && !d.atWar(w, me, n.id));
    let pair = null;
    for (const a of ai) for (const b of ai) {
      if (a.id >= b.id || !touch(a.id, b.id) || d.atWar(w, a.id, b.id)) continue;
      const s = big(a) + big(b);
      if (!pair || s > pair.s) pair = { a: a.id, b: b.id, s };
    }
    if (pair) {
      if (w.relations[pair.a][pair.b].truceUntil) w.relations[pair.a][pair.b].truceUntil = 0;
      w.nations[pair.a].power = 999;
      d.declareWarNow(game, pair.a, pair.b, { manual: true });
    }
    return { me, foe: foe.id, foeName: foe.name, pair };
  })()`);
  // Haftalar senkron kapanır: muharebe ve işgal birikir, panel her hafta örnek alır.
  for (let i = 0; i < 14; i++) {
    await hx.weeks(1);
    await hx.sleep(40);
  }
  await hx.sleep(600);
  const out = { setup, scenes: {} };

  // 1. Sağ üst panel: dünyanın savaşları → ilk çatışmanın ayrıntısı.
  await hx.ev(`(() => { const h = document.querySelector('[data-wd-world]'); if (h && h.getAttribute('aria-expanded') !== 'true') h.click(); })()`);
  await hx.sleep(300);
  const rowSel = '[data-wd-conflict]';
  const hasRow = await hx.ev(`!!document.querySelector('${rowSel}')`);
  if (hasRow) {
    await hx.clickSel(rowSel);
    await hx.sleep(1200);
    out.scenes.dock = await probe();
    await hx.shot(`${tag}-${size}-dock`);
    await hx.clickSel('[data-cd-close]').catch(() => {});
    await hx.sleep(200);
  }

  // 2. Diplomasi masası: dünyanın savaşı, sonra bizim savaşımız.
  await hx.key('p');
  await hx.sleep(900);
  if (await hx.ev(`!!document.querySelector('#screen [data-dip-conflict]')`)) {
    await hx.clickSel('#screen .dip-cards [data-dip-conflict], #screen [data-dip-conflict]');
    await hx.sleep(1200);
    out.scenes.dipWorld = await probe();
    await hx.shot(`${tag}-${size}-dip-world`);
  }
  if (await hx.ev(`!!document.querySelector('#screen [data-dip-ourwar]')`)) {
    await hx.clickSel('#screen [data-dip-ourwar]');
    await hx.sleep(1200);
    out.scenes.dipOurs = await probe();
    await hx.shot(`${tag}-${size}-dip-ours`);
  }
  for (let i = 0; i < 3; i++) await hx.key('Escape');
  await hx.sleep(300);

  // 3. Olay kartı: grev (iki seçenek, etkiler noktalı virgülle ayrılı).
  for (const [id, name] of [['strike', 'event-strike'], ['revolution', 'event-revolution']]) {
    await hx.ev(`(() => { const me = game.world.nations[game.turns.playerNation]; me.cards ??= { pending: [], last: {} };
      me.cards.pending.length = 0; me.cards.pending.push({ key: 'shot-${id}', id: '${id}', turn: game.turns.turn });
      game.emit('card', { nationId: me.id }); })()`);
    await hx.sleep(250);
    await hx.shot(`${tag}-${size}-${name}-enter`);
    await hx.sleep(1400);
    out.scenes[name] = await probe();
    await hx.shot(`${tag}-${size}-${name}`);
    if (id === 'strike') {
      // Seçim animasyonu: ilk seçeneğin üstünde durup tıkla, mühür anında çek.
      const opt = await hx.ev(`(() => { const b = document.querySelector('.event-card [data-option]:not([disabled])'); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      if (opt) {
        await hx.hover(opt.x, opt.y);
        await hx.sleep(200);
        await hx.shot(`${tag}-${size}-${name}-hover`);
        await hx.click(opt.x, opt.y);
        await hx.sleep(180);
        await hx.shot(`${tag}-${size}-${name}-stamp`);
        await hx.sleep(1200);
      }
    }
    await hx.ev(`(() => { const me = game.world.nations[game.turns.playerNation]; me.cards.pending.length = 0; game.emit('card', { nationId: me.id, sync: true }); document.querySelector('.event-card-layer')?.remove(); })()`);
    await hx.sleep(200);
  }
  out.cardClosed = await hx.ev(`!document.querySelector('.event-card-layer')`);
  return out;
}
