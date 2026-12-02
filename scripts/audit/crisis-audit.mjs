// DÜNYA KRİZLERİ DENETİMİ (TASARIM §19).
//
// Krizin çalıştığı varsayılmaz, ÖLÇÜLÜR: kaç kriz açılıyor, nasıl bitiyor
// (çözüm türü / savaş / geri adım / söndü), vahşet seçimleri ne sıklıkta ve
// sınırlara etkisi ne. Her tohum iki kez koşar: kol açık ve `none` (krizler
// kapalı, dünya krizlerden önceki oyunla bayt bayt aynı). Fark krizin etkisidir;
// tohum gürültüsü için border-change-audit'in placebo notuna bakılır.
//
//   node scripts/audit/crisis-audit.mjs [yil=30] [tohum,tohum=CRISIS1,CRISIS2] [160x96]
//
// İşçi kipi (kendi sürecinde tek koşu, stdout JSON): --worker TOHUM KOL YIL GENxYÜK

import { fileURLToPath } from 'node:url';
import { headless, section, sub, table, pct, finding, reportFindings, runWorkers } from './harness.mjs';
import { atWar } from '../../src/game/diplomacy.js';

const SELF = fileURLToPath(import.meta.url);

// KAYIT VE DETERMİNİZM (krizli dünyada): audit:save ve audit:determinism 40-100 hafta
// koşar, o sürede kriz açılmaz. Burada açık kriz varken kaydedilir; kesintisiz koşu ile
// yüklenen koşu 52 hafta sonra aynı krizleri, aynı sınırları vermeli; aynı tohum iki kez
// aynı noktaya aynı kriz kaydıyla varmalı.
//   node scripts/audit/crisis-audit.mjs --roundtrip [TOHUM] [160x96]
if (process.argv[2] === '--roundtrip') {
  const { serialize, deserialize } = await import('../../src/game/save.js');
  const seed = process.argv[3] ?? 'CRISIS1';
  const [cols, rows] = (process.argv[4] ?? '160x96').split('x').map(Number);
  section(`KRİZ KAYIT / DETERMİNİZM — ${seed} ${cols}x${rows}`);
  const toCrisis = () => {
    const game = headless(seed, { cols, rows });
    for (let week = 0; week < 15 * 52; week++) {
      game.turns.endTurn();
      if ((game.world.crises?.open?.length ?? 0) > 0 && (game.world.crises?.history?.length ?? 0) > 0) break;
    }
    return game;
  };
  const a = toCrisis();
  const b = toCrisis();
  const crisesOf = (g) => JSON.stringify(g.world.crises);
  const ownersOf = (g) => g.world.provinces.map((p) => p.owner).join(',');
  console.log(`  kayıt anı: hafta ${a.world.turn}, açık kriz ${a.world.crises?.open?.length ?? 0}, geçmiş ${a.world.crises?.history?.length ?? 0}`);
  if (crisesOf(a) !== crisesOf(b) || ownersOf(a) !== ownersOf(b)) {
    finding('CRITICAL', 'kriz determinizmi', 'aynı tohum aynı kriz kaydı', 'iki koşu ayrıştı');
  } else console.log('  -> aynı tohum iki kez aynı kriz kaydına vardı. DOĞRU.');
  const text = JSON.stringify(serialize(a));
  const loaded = headless(seed, { cols, rows });
  const ok = deserialize(loaded, JSON.parse(text));
  if (!ok) finding('CRITICAL', 'kriz kaydı', 'kayıt yüklenmeli', 'deserialize başarısız');
  if (crisesOf(loaded) !== crisesOf(a)) finding('HIGH', 'kriz kaydı', 'yüklenen kriz kaydı kaydedilenle aynı', 'farklı');
  for (let week = 0; week < 52; week++) { a.turns.endTurn(); loaded.turns.endTurn(); }
  const same = crisesOf(a) === crisesOf(loaded) && ownersOf(a) === ownersOf(loaded);
  if (!same) {
    finding('HIGH', 'kriz kaydı', 'kesintisiz ve yüklenen koşu 52 hafta sonra aynı', `kriz ${crisesOf(a) === crisesOf(loaded) ? 'aynı' : 'farklı'}, sınır ${ownersOf(a) === ownersOf(loaded) ? 'aynı' : 'farklı'}`);
  } else console.log(`  -> kayıttan dönen koşu 52 hafta birebir (açılan kriz ${a.world.crises.stats.opened}). DOĞRU.`);
  process.exit(reportFindings() > 0 ? 1 : 0);
}

if (process.argv[2] === '--worker') {
  const [, , , seed, arm, yearsArg, sizeArg] = process.argv;
  const [cols, rows] = sizeArg.split('x').map(Number);
  process.stdout.write(JSON.stringify(runOne(seed, arm, Number(yearsArg), cols, rows)));
  process.exit(0);
}

function runOne(seed, arm, years, cols, rows) {
  const t0 = Date.now();
  // Placebo kolu: krizler kapalı, tur zarından bir sayı atılır (harness HX_PLACEBO).
  // none ile placebo farkı aynı tohumdaki kaos tabanıdır; krizin etkisi onun yanına konur.
  if (arm === 'placebo') process.env.HX_PLACEBO = '1';
  const game = headless(seed, { cols, rows });
  const world = game.world;
  world.crisisArms = arm === 'all' ? 'all' : 'none';
  const before = world.provinces.map((p) => p.owner);
  const primaryBefore = before.map((owner) => (owner >= 0 ? world.nations[owner]?.culture : -1));
  const nationsBefore = world.nations.filter((n) => n.alive).length;
  const aliveBefore = world.nations.map((n) => Boolean(n.alive));
  const viaUnion = new Set();
  const viaDemand = new Set();
  const viaCrisis = new Set();
  const claim = game.turns.claimAtPeace.bind(game.turns);
  game.turns.claimAtPeace = function (tile, nationId) {
    const id = tile?.provinceId;
    const ok = claim(tile, nationId);
    if (ok && id != null) {
      const stack = new Error().stack ?? '';
      viaUnion.delete(id);
      viaDemand.delete(id);
      viaCrisis.delete(id);
      if (stack.includes('crises.js')) viaCrisis.add(id);
      else if (stack.includes('proposeUnion')) viaUnion.add(id);
      else if (stack.includes('applyYield')) viaDemand.add(id);
    }
    return ok;
  };
  const wars = new Set();
  const crisisWars = new Set();
  let tensionSum = 0;
  let tensionMax = 0;
  let openWeeks = 0;
  const yearly = [];
  // DOĞUM KANALI: her uyanan ulus hangi yoldan geldi. Neden tahmin edilmez, sayılır:
  // krizin kendi çözümü / son 3 yılda kriz savaşı vermiş devletten kopuş / öteki kopuş /
  // bırakma (halklar politikası, dominyon) / barış masası ve kalan.
  const births = { crisis: 0, afterCrisisWar: 0, uprising: 0, release: 0, other: 0 };
  const lastCrisisWar = new Map();
  const closedSeen = new Set();
  let wasAlive = world.nations.map((n) => Boolean(n.alive));
  let wasOwner = world.provinces.map((p) => p.owner);
  let uprisingsSeen = 0;
  let releasesSeen = 0;
  for (let week = 0; week < years * 52; week++) {
    game.turns.endTurn();
    const settledNow = new Set();
    for (const c of world.crises?.history ?? []) {
      if (closedSeen.has(c.id)) continue;
      closedSeen.add(c.id);
      if (c.outcome?.kind === 'war') for (const id of [c.host, c.backer, ...c.pro, ...c.con]) lastCrisisWar.set(id, week);
      if (['release', 'partition', 'breakup', 'dismantle'].includes(c.outcome?.option)) settledNow.add(c.host);
    }
    for (const nation of world.nations) {
      if (!nation.alive || wasAlive[nation.id]) continue;
      const lands = world.provinces.filter((p) => p.owner === nation.id);
      const from = lands.map((p) => wasOwner[p.id]).find((id) => id >= 0 && id !== nation.id) ?? -1;
      if (settledNow.has(from)) births.crisis++;
      else if ((world.uprisings ?? 0) > uprisingsSeen) {
        if (week - (lastCrisisWar.get(from) ?? -Infinity) <= 156) births.afterCrisisWar++;
        else births.uprising++;
      } else if ((world.cultureReleases ?? 0) > releasesSeen) births.release++;
      else births.other++;
    }
    wasAlive = world.nations.map((n) => Boolean(n.alive));
    wasOwner = world.provinces.map((p) => p.owner);
    uprisingsSeen = world.uprisings ?? 0;
    releasesSeen = world.cultureReleases ?? 0;
    for (let a = 0; a < world.nations.length; a++) {
      for (let b = a + 1; b < world.nations.length; b++) {
        if (atWar(world, a, b)) wars.add(`${a}-${b}-${world.relations[a][b].since}`);
      }
    }
    const st = world.crises;
    if (st) {
      tensionSum += st.tension ?? 0;
      tensionMax = Math.max(tensionMax, st.tension ?? 0);
      if (st.open.length) openWeeks++;
      for (const c of st.history) {
        if (c.outcome?.kind === 'war') crisisWars.add(c.id);
      }
    }
    if (week % 52 === 51) {
      const fps = st?.flashpoints ?? [];
      yearly.push({ opened: st?.stats?.opened ?? 0, top: fps[0]?.heat ?? 0, hot: fps.filter((f) => f.heat >= 55).length, warm: fps.filter((f) => f.heat >= 35).length, n: fps.length });
      process.stderr.write(`  ${seed}/${arm} ${Math.round((week + 1) / 52)}y\n`);
    }
  }
  let changed = 0; let union = 0; let national = 0; let demand = 0; let crisis = 0;
  for (let i = 0; i < before.length; i++) {
    const owner = world.provinces[i].owner;
    if (owner === before[i]) continue;
    changed++;
    if (viaUnion.has(i)) union++;
    else if (viaDemand.has(i)) demand++;
    else if (viaCrisis.has(i)) crisis++;
    else if (owner >= 0 && world.nations[owner]?.culture === world.provinces[i].culture
      && primaryBefore[i] !== world.provinces[i].culture) national++;
  }
  const st = world.crises ?? { stats: {}, history: [], open: [] };
  return {
    seed, arm, years,
    provinces: before.length, changed, union, national, demand, crisis,
    wars: wars.size, nationsBefore, nationsAfter: world.nations.filter((n) => n.alive).length,
    // Ulus farkının kaynağı: doğan (başta yok, sonda var) ve ölen (başta var, sonda yok).
    born: world.nations.filter((n, i) => n.alive && !aliveBefore[i]).length,
    died: world.nations.filter((n, i) => !n.alive && aliveBefore[i]).length,
    births, stats: st.stats, open: st.open.length,
    tensionMean: tensionSum / (years * 52), tensionMax, openWeeksShare: openWeeks / (years * 52),
    yearly, ms: Date.now() - t0,
    sample: st.history.slice(0, 8).map((c) => ({
      id: c.id, kind: c.kind, key: c.key, opened: c.openedAt, host: world.nations[c.host]?.name, backer: world.nations[c.backer]?.name,
      people: world.cultures?.[c.culture]?.name, pro: c.pro.length, con: c.con.length,
      demand: c.demand, outcome: c.outcome?.kind, option: c.outcome?.option, weeks: (c.closedAt ?? 0) - c.openedAt,
      provinces: c.outcome?.provinces ?? 0,
    })),
  };
}

const YEARS = Number(process.argv[2] ?? 30);
const SEEDS = (process.argv[3] ?? 'CRISIS1,CRISIS2').split(',');
const SIZE = process.argv[4] ?? '160x96';

section(`DÜNYA KRİZLERİ DENETİMİ — ${SIZE}, ${YEARS} yıl × ${SEEDS.length} tohum, kol açık / none`);
const jobs = [];
// CRISIS_PLACEBO=1: üçüncü kol (none + HX_PLACEBO=1), tohum başına kaos tabanı.
const ARMS = process.env.CRISIS_PLACEBO === '1' ? ['all', 'none', 'placebo'] : ['all', 'none'];
for (const seed of SEEDS) for (const arm of ARMS) jobs.push(['--worker', seed, arm, YEARS, SIZE]);
const results = await runWorkers(SELF, jobs);
const on = results.filter((r) => r.arm === 'all');
const off = results.filter((r) => r.arm === 'none');
const placebo = results.filter((r) => r.arm === 'placebo');
const warShare = (r) => (r.changed - r.union - r.national - r.demand - r.crisis) / r.provinces;
const s = (r, key) => r.stats?.[key] ?? 0;

sub('KRİZLER (kol açık)');
console.log(table(on, [
  { label: 'tohum', get: (r) => r.seed, right: false },
  { label: 'açılan', get: (r) => s(r, 'opened') },
  { label: 'yılda', get: (r) => (s(r, 'opened') / r.years).toFixed(2) },
  { label: 'irredenta', get: (r) => s(r, 'kind:irredenta') },
  { label: 'kurtuluş', get: (r) => s(r, 'kind:liberation') },
  { label: 'zulüm', get: (r) => s(r, 'kind:oppression') },
  { label: 'imparatorluk', get: (r) => s(r, 'kind:breakup') },
  { label: 'açık (son)', get: (r) => r.open },
  { label: 'gerginlik ort/en', get: (r) => `${r.tensionMean.toFixed(0)}/${r.tensionMax.toFixed(0)}` },
  { label: 'krizli hafta', get: (r) => pct(r.openWeeksShare) },
]));

sub('SONUÇLAR');
const outcomes = ['accepted', 'compromise', 'mediated', 'imposed', 'backedDown', 'war', 'overtaken', 'fizzled'];
console.log(table(on, [
  { label: 'tohum', get: (r) => r.seed, right: false },
  ...outcomes.map((o) => ({ label: o, get: (r) => s(r, `outcome:${o}`) })),
  { label: 'savaşa dönen', get: (r) => pct(s(r, 'outcome:war') / Math.max(1, s(r, 'opened') - r.open)) },
]));
const options = ['dismantle', 'breakup', 'cede', 'redraw', 'release', 'partition', 'exchange', 'homeRule', 'resettle', 'disperse', 'erase'];
console.log(table(on, [
  { label: 'tohum', get: (r) => r.seed, right: false },
  ...options.map((o) => ({ label: o, get: (r) => s(r, `option:${o}`) })),
]));
console.log(table(on, [
  { label: 'tohum', get: (r) => r.seed, right: false },
  { label: 'el değiştiren province', get: (r) => s(r, 'provinces') },
  { label: 'taşınan insan', get: (r) => `${Math.round(s(r, 'people') / 1000)}k` },
  { label: 'yolda ölen', get: (r) => `${Math.round(s(r, 'dead') / 1000)}k` },
  { label: 'vahşet (silme/dağıtma)', get: (r) => `${s(r, 'harsh:erase')}/${s(r, 'harsh:disperse')}` },
  { label: 'savaşa katılan destekçi', get: (r) => s(r, 'warJoiners') },
  { label: 'süre (dk)', get: (r) => (r.ms / 60000).toFixed(1) },
]));

sub('SINIRLAR (açık ↔ none, aynı tohum)');
const pairs = SEEDS.map((seed) => ({ seed, a: on.find((r) => r.seed === seed), b: off.find((r) => r.seed === seed) }));
console.log(table(pairs, [
  { label: 'tohum', get: (p) => p.seed, right: false },
  { label: 'savaş payı none', get: (p) => pct(warShare(p.b)) },
  { label: 'savaş payı açık', get: (p) => pct(warShare(p.a)) },
  { label: 'kriz payı', get: (p) => pct(p.a.crisis / p.a.provinces) },
  { label: 'halk payı none/açık', get: (p) => `${pct(p.b.national / p.b.provinces)} / ${pct(p.a.national / p.a.provinces)}` },
  { label: 'savaş none/açık', get: (p) => `${p.b.wars} / ${p.a.wars}` },
  { label: 'ulus none', get: (p) => `${p.b.nationsBefore} -> ${p.b.nationsAfter}` },
  { label: 'ulus açık', get: (p) => `${p.a.nationsBefore} -> ${p.a.nationsAfter}` },
]));

sub('ÖRNEK KRİZLER');
for (const r of on) {
  for (const c of r.sample) {
    console.log(`  ${r.seed} #${c.id} ${c.kind}: ${c.backer} → ${c.host} (${c.people}), +${c.pro}/−${c.con}, talep ${c.demand} → ${c.outcome}${c.option ? ` (${c.option})` : ''}, ${c.weeks} hf, ${c.provinces} province`);
  }
}

sub('ULUSLAR: doğan / ölen / birleşmeyle giden province');
console.log(table(results, [
  { label: 'tohum', get: (r) => r.seed, right: false },
  { label: 'kol', get: (r) => r.arm, right: false },
  { label: 'doğan', get: (r) => r.born },
  { label: 'ölen', get: (r) => r.died },
  { label: 'birleşme province', get: (r) => r.union },
  { label: 'halkın kendi devletine', get: (r) => r.national },
  { label: 'ulus sonda', get: (r) => r.nationsAfter },
  { label: 'el değiştiren (hepsi)', get: (r) => pct(r.changed / r.provinces) },
]));
console.log('  Doğum olayları (kampanya boyunca, yeniden doğan dahil), kol toplamı:');
console.log(table(ARMS.map((arm) => ({ arm, rows: results.filter((r) => r.arm === arm) })), [
  { label: 'kol', get: (a) => a.arm, right: false },
  ...['crisis', 'afterCrisisWar', 'uprising', 'release', 'other'].map((k) => ({
    label: { crisis: 'kriz çözümü', afterCrisisWar: 'kriz savaşı sonrası kopuş', uprising: 'öteki kopuş', release: 'bırakma', other: 'barış/kalan' }[k],
    get: (a) => a.rows.reduce((sum, r) => sum + r.births[k], 0),
  })),
]));

// Kaos tabanı: aynı tohumda none ile placebo (none + tek zar) farkı. Krizin etkisi bu
// oynamadan büyük değilse ölçü gürültü içindedir (CLAUDE.md "Kaos tabanı").
const noise = [];
if (placebo.length) {
  sub('KAOS TABANI (none ↔ placebo, aynı tohum)');
  const rowsN = SEEDS.map((seed) => {
    const a = on.find((r) => r.seed === seed);
    const b = off.find((r) => r.seed === seed);
    const c = placebo.find((r) => r.seed === seed);
    const effect = (warShare(a) + a.crisis / a.provinces - warShare(b)) * 100;
    const chaos = (warShare(c) - warShare(b)) * 100;
    noise.push(chaos);
    return { seed, effect, chaos, nEffect: a.nationsAfter - b.nationsAfter, nChaos: c.nationsAfter - b.nationsAfter };
  });
  console.log(table(rowsN, [
    { label: 'tohum', get: (r) => r.seed, right: false },
    { label: 'kriz etkisi (puan)', get: (r) => r.effect.toFixed(1) },
    { label: 'placebo oynaması (puan)', get: (r) => r.chaos.toFixed(1) },
    { label: 'ulus: kriz / placebo', get: (r) => `${r.nEffect} / ${r.nChaos}` },
  ]));
  const mean = (list) => list.reduce((x, y) => x + y, 0) / Math.max(1, list.length);
  console.log(`  ortalama: kriz ${mean(rowsN.map((r) => r.effect)).toFixed(2)} puan · placebo ${mean(noise).toFixed(2)} puan`
    + ` (tohum başına ${Math.min(...noise).toFixed(1)}…${Math.max(...noise).toFixed(1)})`);
}

sub('KABUL');
{
  // Bant tohum ORTALAMASINA uygulanır: sakin bir dünya (8 kriz) çeşitliliktir, bulgu değil;
  // bandın dışındaki tohumlar yine yazılır.
  const perCampaign = on.map((r) => s(r, 'opened') * 30 / r.years);
  const avg = perCampaign.reduce((x, y) => x + y, 0) / perCampaign.length;
  const outside = on.filter((r, i) => perCampaign[i] < 10 || perCampaign[i] > 40);
  if (on.some((r) => s(r, 'opened') === 0)) {
    finding('HIGH', 'ölü kriz', 'her tohumda kriz açılmalı', on.map((r) => `${r.seed} ${s(r, 'opened')}`).join(', '));
  } else if (avg < 10 || avg > 40) {
    finding('MEDIUM', 'kriz sıklığı', '30 yılda ortalama 10-40 kriz', `${avg.toFixed(1)} (${on.map((r) => `${r.seed} ${s(r, 'opened')}`).join(', ')})`);
  } else {
    console.log(`  -> kriz sıklığı ortalaması ${avg.toFixed(1)} (30 yılda 10-40). DOĞRU.`);
    if (outside.length) finding('LOW', 'kriz sıklığı (tohum)', 'tohum başına 10-40', outside.map((r) => `${r.seed} ${s(r, 'opened')}`).join(', '));
  }
  const closed = on.reduce((sum, r) => sum + s(r, 'opened') - r.open, 0);
  const war = on.reduce((sum, r) => sum + s(r, 'outcome:war'), 0) / Math.max(1, closed);
  if (closed && (war < 0.15 || war > 0.45)) finding('MEDIUM', 'savaşa dönüş', 'kapanan krizlerin %15-45i savaş', pct(war));
  else console.log(`  -> savaşa dönen ${pct(war)} (bant %15-45). DOĞRU.`);
  const dShare = pairs.map((p) => (warShare(p.a) + p.a.crisis / p.a.provinces - warShare(p.b)) * 100);
  const mean = dShare.reduce((a, b) => a + b, 0) / dShare.length;
  // Eşik sıkıdır: gürültü payı düşülmez. Gürültünün kendisi yukarıdaki tabloda durur.
  if (Math.abs(mean) > 4) finding('MEDIUM', 'sınır kartopu', 'savaş + kriz payı tabandan ±4 puan', `${mean.toFixed(2)} puan (${dShare.map((d) => d.toFixed(1)).join(', ')})`);
  else console.log(`  -> savaş + kriz payı farkı ${mean.toFixed(2)} puan (±4). DOĞRU.`);
  // Ulus sayısı aynı tohumda, krizsiz koşular arasında bile ±6 oynar (4 kapalı koşu/tohum,
  // 2026-12-02): ±8 toplam bandı tek başına şansı bulgu sayardı. Bulgu için fark hem bandın
  // hem tohumlar arası standart hatanın iki katının dışında olmalı. Taban, kapalı kolların
  // (none + varsa placebo) ortalamasıdır.
  for (const [label, key] of [['ulus sayısı', 'nationsAfter'], ['ölen ulus', 'died'], ['doğan ulus', 'born']]) {
    const diffs = SEEDS.map((seed) => {
      const offRows = [...off, ...placebo].filter((r) => r.seed === seed);
      return on.find((r) => r.seed === seed)[key] - offRows.reduce((sum, r) => sum + r[key], 0) / offRows.length;
    });
    const total = diffs.reduce((a, b) => a + b, 0);
    const m = total / diffs.length;
    const se = diffs.length > 1 ? Math.sqrt(diffs.reduce((a, d) => a + (d - m) ** 2, 0) / (diffs.length - 1) / diffs.length) : 0;
    const text = `toplam ${total.toFixed(1)}, tohum başına ${m.toFixed(2)} ± ${se.toFixed(2)}`;
    if (Math.abs(total) > 8 && Math.abs(m) > 2 * se) finding('MEDIUM', label, 'toplam ±8 ya da 2 standart hata içinde', text);
    else console.log(`  -> ${label} farkı ${text}. DOĞRU.`);
  }
}

console.log(`CRISES_JSON ${JSON.stringify(results.map((r) => ({ seed: r.seed, arm: r.arm, stats: r.stats, war: +(warShare(r) * 100).toFixed(2), crisis: +(r.crisis / r.provinces * 100).toFixed(2), nations: [r.nationsBefore, r.nationsAfter], born: r.born, died: r.died, births: r.births, changed: +(r.changed / r.provinces * 100).toFixed(2), tensionMax: r.tensionMax, union: r.union, national: r.national, wars: r.wars })))}`);
process.exit(reportFindings() > 0 ? 1 : 0);
