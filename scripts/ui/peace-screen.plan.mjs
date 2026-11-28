// Barış ekranı: savaş skoru dökümü, masa, kilit, teklif kartı — gerçek arayüzde.
//   node scripts/ui/hx.mjs --plan scripts/ui/peace-screen.plan.mjs --gpu --w 1920 --h 1080 --out .shots/baris
// Sahneler: (1) savaşın ilk haftası, masa kilitli (ülke özetinin bayrağı da masayı
// açabiliyordu); (2) yarı işgal, "Best deal", şartlar sekmesi; (3) imza, sahiplik
// ve yabancı toprakta tümen; (4) YZ teslim teklifi oyuncu önde iken kabul edilir.
import { join } from 'node:path';

export default async function plan(hx) {
  await hx.sleep(2500);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  const tag = `${hx.W}x${hx.H}`;
  const probe = () => hx.ev(`(() => { const r = __layoutProbe(); return { unreachable: r.unreachable.length, offscreen: r.offscreen.length, overflow: (r.overflow ?? []).length, detail: JSON.stringify(r).slice(0, 600) }; })()`);

  const setup = (share, age) => hx.ev(`(async () => {
    const d = await import('/src/game/diplomacy.js');
    const u = await import('/src/game/units.js');
    const w = game.world; const me = game.turns.playerNation;
    const contacts = w.contacts ?? d.computeContacts(w);
    const foes = w.nations.filter((n) => n.alive && n.id !== me && (contacts[me]?.[n.id] ?? 0) > 0 && !d.atWar(w, me, n.id))
      .sort((a, b) => w.provinces.filter((p) => p.owner === b.id).length - w.provinces.filter((p) => p.owner === a.id).length || a.id - b.id);
    const foe = foes.find((n) => w.provinces.filter((p) => p.owner === n.id && p.econ).length >= 6) ?? foes[0];
    w.nations[me].power = 999;
    if (w.relations[me][foe.id].truceUntil) w.relations[me][foe.id].truceUntil = 0;
    d.declareWarNow(game, me, foe.id, { manual: true });
    d.relation(w, me, foe.id).since = game.turns.turn - ${age};
    const cap = foe.capital?.provinceId;
    const theirs = w.provinces.filter((p) => p.owner === foe.id && p.econ && p.id !== cap).sort((a, b) => a.id - b.id);
    const wanted = Math.max(1, Math.round(theirs.length * ${share}));
    let taken = 0;
    for (const p of theirs) { if (taken >= wanted) break; for (const i of p.tileIdx) w.tiles[i].controller = me; taken++; }
    const deep = theirs.slice(wanted).flatMap((p) => p.tileIdx.map((i) => w.tiles[i]))
      .filter((t) => t.terrain.passable && !t.terrain.water && !u.unitsOn(t).length);
    const mine = w.units.filter((x) => x.nationId === me && x.type.domain === 'land' && !x.battleId).slice(0, 3);
    mine.forEach((x, i) => { if (deep[i * 3]) { u.placeUnit(x, deep[i * 3]); deep[i * 3].controller = me; } });
    game.renderer.invalidateCache(); game.requestRender();
    return { foe: foe.id, name: foe.name, provinces: theirs.length + 1, occupied: taken };
  })()`);

  // Diplomasi ekranındaki savaş satırının düğmesi; kilitliyken kapalıdır, ama ülke özetinin
  // savaş bayrağı aynı işleyiciyle masayı açıyordu: kapalı düğme açılıp tıklanır (o yol).
  const openTalks = async (id) => {
    if (!(await hx.ev(`!!document.querySelector('[data-peace="${id}"]')`))) { await hx.key('p'); await hx.sleep(700); }
    await hx.ev(`(() => { const b = document.querySelector('[data-peace="${id}"]'); b.disabled = false; b.click(); })()`);
    await hx.sleep(700);
  };
  const out = {};
  // 1) İlk hafta: masa kilitli olmalı (imza düğmesi kapalı, kilit yazısı).
  const s1 = await setup(0.4, 2);
  await openTalks(s1.foe);
  out.locked = await hx.ev(`(() => ({
    open: !!document.querySelector('.pz'),
    lock: document.querySelector('.pz-lock')?.innerText.trim() ?? null,
    signDisabled: document.querySelector('[data-sign-peace]')?.disabled ?? null,
  }))()`);
  await hx.shot(`${tag}-1-kilit`);
  // Kilit açılsın: savaş geriye yaşlanır.
  await hx.ev(`(async () => { const d = await import('/src/game/diplomacy.js'); d.relation(game.world, game.turns.playerNation, ${s1.foe}).since -= 30; game.emit('diplomacy'); })()`);
  for (let i = 0; i < 2; i++) await hx.key('Escape');
  await openTalks(s1.foe);
  await hx.shot(`${tag}-2-masa`);
  out.layoutEmpty = await probe();
  await hx.clickSel('[data-fill-peace]');
  await hx.sleep(500);
  out.table = await hx.ev(`(() => ({
    score: document.querySelector('.pz-score-num')?.innerText.trim(),
    parts: [...document.querySelectorAll('.pz-part')].map((p) => p.innerText.replace(/\\s+/g, ' ').trim()),
    budget: document.querySelector('.pz-budget')?.innerText.replace(/\\s+/g, ' ').trim(),
    demanded: document.querySelectorAll('.pz-claim.take').length,
    hint: document.querySelector('.pz-verdict')?.innerText.trim(),
    sign: document.querySelector('[data-sign-peace]')?.innerText.trim(),
  }))()`);
  await hx.shot(`${tag}-3-teklif`);
  out.layoutFilled = await probe();
  await hx.clickSel('[data-peace-tab="terms"]');
  await hx.sleep(300);
  await hx.shot(`${tag}-4-sartlar`);
  out.layoutTerms = await probe();
  await hx.clickSel('[data-peace-tab="take"]');
  await hx.sleep(200);
  const before = await hx.ev(`document.querySelectorAll('.pz-claim.take').length`);
  await hx.clickSel('[data-sign-peace]');
  await hx.sleep(600);
  out.signed = await hx.ev(`(async () => {
    const d = await import('/src/game/diplomacy.js'); const wd = await import('/src/game/withdrawal.js');
    const w = game.world; const me = game.turns.playerNation;
    return { atWar: d.atWar(w, me, ${s1.foe}), trespass: w.units.filter((x) => x.nationId === me && wd.trespasses(w, x)).length,
      log: (game.turns.log ?? []).slice(0, 4) };
  })()`);
  out.signed.before = before;
  await hx.shot(`${tag}-5-imza`);
  for (let i = 0; i < 3; i++) await hx.key('Escape');

  // 4) YZ teslim teklifi: oyuncu önde, teklif bir küme; cephe sonra oyuncu lehine kayar.
  const s2 = await setup(0.15, 40);
  out.offer = await hx.ev(`(async () => {
    const p = await import('/src/game/peace.js');
    const w = game.world; const me = game.turns.playerNation; const foe = ${s2.foe};
    const land = p.surrenderLand(w, me, foe, Math.max(0, p.warScore(w, me, foe))).slice(0, 1);
    const offer = { demands: [], concessions: land.map((e) => p.provinceKeyOf(e.province)), terms: [] };
    const entry = game.receivePeaceOffer(foe, me, offer);
    // Teklif geldikten sonra cephe ilerler: oyuncunun beklentisi yükselir.
    const theirs = w.provinces.filter((q) => q.owner === foe && q.econ && q.id !== w.nations[foe].capital?.provinceId);
    for (const q of theirs.slice(0, Math.ceil(theirs.length * 0.5))) for (const i of q.tileIdx) w.tiles[i].controller = me;
    p.invalidateWarCosts(w);
    return { id: entry?.id, score: p.warScore(w, me, foe), oldGate: p.offerRefusal(w, foe, me, offer) };
  })()`);
  await hx.key('p');
  await hx.sleep(700);
  await hx.shot(`${tag}-6-teklif-karti`);
  const card = await hx.ev(`!!document.querySelector('[data-accept-offer]')`);
  if (card) await hx.clickSel('[data-accept-offer]');
  await hx.sleep(500);
  out.accepted = await hx.ev(`(async () => { const d = await import('/src/game/diplomacy.js'); return { card, atWar: d.atWar(game.world, game.turns.playerNation, ${s2.foe}), log: (game.turns.log ?? []).slice(0, 3) }; })()`.replace('card,', `card: ${card},`));
  return out;
}
