// PARTİ PROGRAMI DENETİMİ — her bölüm gerçekten bir şey yapıyor mu? (TASARIM §20)
//
// İki ölçü:
//
// 1. KALDIRAÇ (varsayılan; 78×62, 3 tohum, 10 yıl barış): en kalabalık altı ulus
//    zorla bir partiyle yönetilir. Kollar aynı tohumda ayrı süreçlerde: `off` (bölüm
//    boş), `full` (bölümün bütün kademeleri), `nudge` (off + ilk ulusa 1 IC dürtü:
//    zincirin kaosu). Etki ulus başına eşli bağıl fark; eşik max(2 × dürtü, %5) ve
//    her tohumda aynı yön. Dünyanın geri kalanı ağaçsızdır (PROGRAMME_ARMS=none):
//    kollar yalnız bölümün kendisiyle ayrışır.
//
// 2. DÜNYA (--world; 160×96, 2 tohum × 30 yıl): PROGRAMME_ARMS kolları none, placebo
//    (none + HX_PLACEBO=1), all ve tek bölüm. Kullanım (kim ne kadar aldı, hangi parti
//    ne kadar yönetti), dünya ölçüleri (savaş, ulus, istikrar) ve tek bölüm kolunda
//    o partinin yönettiği ulus-haftaların hedef ölçüsü.
//
//   npm run audit:programme
//   npm run audit:programme -- --world [YIL]

import { fileURLToPath } from 'node:url';
import {
  section, sub, table, finding, reportFindings, headless, run, runPeaceful, runWorkers, mean, n2, pct,
} from './harness.mjs';
import { refreshModifiers } from '../../src/game/modifiers.js';
import { powerIncome } from '../../src/game/politics.js';
import { researchPointsOf } from '../../src/game/technology.js';
import { nationManpower } from '../../src/game/recruitment.js';
import { SECTIONS, SECTION_IDS } from '../../src/game/programmeDefs.js';
import { spentIn } from '../../src/game/programme.js';

const SCRIPT = fileURLToPath(import.meta.url);
const LEVER_SEEDS = ['PRG1', 'PRG2', 'PRG3'];
const WORLD_SEEDS = ['PRGW1', 'PRGW2'];
const WARMUP = 26;
const LEVER_YEARS = 10;
const FOCUS = 6;

/** Bölümün hedef ölçüleri: düğümlerin yazdığı anahtarların okunur sonucu. */
const TARGETS = {
  conservative: ['stability', 'powerIncome', 'unrest'],
  liberal: ['research', 'output', 'literacy'],
  nationalist: ['manpower', 'warSupport'],
  socialist: ['consumer', 'stability', 'population', 'output'],
};
// Huzursuzlukta düşüş iyidir; ölçü yönü raporda işaretle gösterilir.

function avgUnrest(world, nation) {
  let weighted = 0;
  let people = 0;
  for (const p of world.provinces ?? []) {
    if (p.owner !== nation.id || !p.econ) continue;
    weighted += (p.econ.unrest ?? 0) * p.econ.population;
    people += p.econ.population;
  }
  return people > 0 ? weighted / people : 0;
}

function metrics(world, nation) {
  const e = nation.economy ?? {};
  return {
    stability: nation.stability ?? 0,
    warSupport: nation.warSupport ?? 0,
    powerIncome: powerIncome(nation).total,
    output: e.ic?.output ?? 0,
    research: researchPointsOf(nation),
    manpower: nationManpower(world, nation.id),
    population: e.population ?? 0,
    literacy: e.literacy ?? 0,
    unrest: avgUnrest(world, nation),
    consumer: e.consumer?.ratio ?? 1,
  };
}

// ------------------------------------------------------------ İŞÇİLER ---

/** Kaldıraç kolu: zorla yönetilen altı ulus, son beş yılın haftalık ortalaması. */
function leverChild(seed, party, arm) {
  const game = headless(seed);
  const world = game.world;
  run(game, WARMUP);
  const focus = world.nations.filter((n) => n.alive && n.economy)
    .sort((a, b) => (b.economy.population ?? 0) - (a.economy.population ?? 0) || a.id - b.id).slice(0, FOCUS);
  // Parti zorla tutulur: halk onu ister (meşruiyet farkı yok, taç atamaz), seçim yok.
  const force = () => {
    for (const nation of focus) {
      const politics = nation.politics;
      politics.government = 'absolutism';
      politics.ruling = party;
      for (const id of Object.keys(politics.support)) politics.support[id] = id === party ? 70 : 10;
      refreshModifiers(nation, world.turn ?? 0);
    }
  };
  if (arm === 'full') {
    for (const nation of focus) {
      const prog = (nation.politics.programme ??= { bank: {}, ranks: {} });
      for (const node of SECTIONS[party].nodes) prog.ranks[node.id] = node.max;
    }
  }
  if (arm === 'nudge') focus[0].fund = (focus[0].fund ?? 0) + 1;
  force();
  const sums = focus.map(() => ({}));
  let samples = 0;
  const weeks = LEVER_YEARS * 52;
  for (let w = 1; w <= weeks; w++) {
    runPeaceful(game, 1);
    force();
    if (w <= weeks / 2) continue;
    samples++;
    focus.forEach((nation, i) => {
      if (!nation.alive) return;
      for (const [key, value] of Object.entries(metrics(world, nation))) sums[i][key] = (sums[i][key] ?? 0) + value;
    });
  }
  return {
    seed, party, arm,
    nations: focus.map((nation, i) => ({
      id: nation.id, name: nation.name,
      ...Object.fromEntries(Object.entries(sums[i]).map(([k, v]) => [k, v / samples])),
    })),
  };
}

/** Dünya kolu: 160×96, dört haftada bir örnek. Kol ortam değişkeniyle gelir. */
function worldChild(seed, years) {
  const game = headless(seed, { cols: 160, rows: 96 });
  const world = game.world;
  const t0 = Date.now();
  const ruled = Object.fromEntries(SECTION_IDS.map((id) => [id, 0]));
  const byParty = Object.fromEntries(SECTION_IDS.map((id) => [id, {}]));
  const all = {};
  let samples = 0;
  let warsStarted = 0;
  let changes = 0;
  const lastRuling = new Map();
  const atWarPair = new Set();
  for (let w = 1; w <= years * 52; w++) {
    game.turns.endTurn();
    // Savaş başlangıcı: barıştan savaşa geçen çift.
    for (let a = 0; a < world.nations.length; a++) {
      for (let b = a + 1; b < world.nations.length; b++) {
        const key = a * 4096 + b;
        const war = world.relations[a]?.[b]?.state === 'war';
        if (war && !atWarPair.has(key)) { atWarPair.add(key); warsStarted++; }
        else if (!war) atWarPair.delete(key);
      }
    }
    if (w % 4) continue;
    for (const nation of world.nations) {
      if (!nation.alive || !nation.politics || !nation.economy) continue;
      const r = nation.politics.ruling;
      ruled[r] = (ruled[r] ?? 0) + 1;
      if (lastRuling.has(nation.id) && lastRuling.get(nation.id) !== r) changes++;
      lastRuling.set(nation.id, r);
      samples++;
      const m = metrics(world, nation);
      // Kişi başı ölçüler: büyük ülke ortalamayı yutmasın.
      const per = Math.max(1, m.population / 1e6);
      const row = { ...m, outputPc: m.output / per, manpowerPc: m.manpower / per };
      for (const [key, value] of Object.entries(row)) {
        all[key] = (all[key] ?? 0) + value;
        byParty[r][key] = (byParty[r][key] ?? 0) + value;
      }
    }
    if (w % 520 === 0) process.stderr.write(`  ${seed} ${process.env.PROGRAMME_ARMS ?? 'all'}${process.env.HX_PLACEBO ? '+placebo' : ''} yıl ${w / 52} (${Math.round((Date.now() - t0) / 1000)} sn)\n`);
  }
  const alive = world.nations.filter((n) => n.alive);
  const spent = Object.fromEntries(SECTION_IDS.map((id) => [id, alive.reduce((s, n) => s + spentIn(n, id), 0)]));
  return {
    seed, years, samples, warsStarted, changes, nations: alive.length,
    ruled: Object.fromEntries(Object.entries(ruled).map(([k, v]) => [k, v / samples])),
    spent,
    adoptedPerNation: Object.values(spent).reduce((a, b) => a + b, 0) / Math.max(1, alive.length),
    all: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v / samples])),
    byParty: Object.fromEntries(Object.entries(byParty).map(([party, sums]) => [party,
      Object.fromEntries(Object.entries(sums).map(([k, v]) => [k, v / Math.max(1, ruled[party])]))])),
    secs: Math.round((Date.now() - t0) / 1000),
  };
}

// ------------------------------------------------------------- ANA ---

const args = process.argv.slice(2);
if (args[0] === '--lever-child') {
  process.stdout.write(JSON.stringify(leverChild(args[1], args[2], args[3])));
} else if (args[0] === '--world-child') {
  process.stdout.write(JSON.stringify(worldChild(args[1], Number(args[2]))));
} else if (args.includes('--world')) {
  const yearsArg = Number(args[args.indexOf('--world') + 1]);
  await worldAudit(Number.isFinite(yearsArg) && yearsArg > 0 ? yearsArg : 30);
  process.exitCode = reportFindings() ? 1 : 0;
} else {
  await leverAudit();
  process.exitCode = reportFindings() ? 1 : 0;
}

async function leverAudit() {
  section('PARTİ PROGRAMI — KALDIRAÇ (78×62, 3 tohum × 10 yıl, zorla yönetilen 6 ulus)');
  process.env.PROGRAMME_ARMS = 'none';
  const jobs = [];
  for (const seed of LEVER_SEEDS) for (const party of SECTION_IDS) for (const arm of ['off', 'full', 'nudge']) jobs.push(['--lever-child', seed, party, arm]);
  const results = await runWorkers(SCRIPT, jobs);
  const pick = (seed, party, arm) => results.find((r) => r.seed === seed && r.party === party && r.arm === arm);
  const rel = (a, b) => (Math.abs(b) > 1e-9 ? (a - b) / Math.abs(b) : 0);
  for (const party of SECTION_IDS) {
    sub(`${party}: ${TARGETS[party].join(', ')}`);
    const rows = [];
    let working = 0;
    for (const metric of TARGETS[party]) {
      const effects = [];
      const noises = [];
      for (const seed of LEVER_SEEDS) {
        const off = pick(seed, party, 'off').nations;
        const full = pick(seed, party, 'full').nations;
        const nudge = pick(seed, party, 'nudge').nations;
        effects.push(mean(off.map((o, i) => rel(full[i][metric], o[metric]))));
        noises.push(mean(off.map((o, i) => Math.abs(rel(nudge[i][metric], o[metric])))));
      }
      const effect = mean(effects);
      const noise = mean(noises);
      const threshold = Math.max(2 * noise, 0.05);
      const sameSign = effects.every((e) => Math.sign(e) === Math.sign(effect));
      const verdict = Math.abs(effect) >= threshold && sameSign ? 'çalışıyor' : Math.abs(effect) >= noise && sameSign ? 'zayıf' : 'gürültü altı';
      if (verdict === 'çalışıyor') working++;
      rows.push({ metric, effect, seeds: effects, noise, threshold, verdict });
    }
    console.log(table(rows, [
      { label: 'ölçü', get: (r) => r.metric, right: false },
      { label: 'etki', get: (r) => pct(r.effect) },
      { label: 'tohumlar', get: (r) => r.seeds.map(pct).join(' / ') },
      { label: 'dürtü', get: (r) => pct(r.noise) },
      { label: 'eşik', get: (r) => pct(r.threshold) },
      { label: 'hüküm', get: (r) => r.verdict, right: false },
    ]));
    if (!working) finding('HIGH', `${party} bölümü ölü`, 'en az bir hedef ölçü eşiği her tohumda aynı yönde geçer', rows.map((r) => `${r.metric} ${pct(r.effect)}`).join(', '));
  }
}

async function worldAudit(years) {
  section(`PARTİ PROGRAMI — DÜNYA (160×96, ${WORLD_SEEDS.length} tohum × ${years} yıl)`);
  // `--incumbency`: ağaç açık, iktidar yıpranması (politics.INCUMBENCY) kapalı taban ↔ açık.
  // Kol adları aynı kalır (`none` taban, `all` deneme) ki tablolar ortak olsun.
  const incumbency = args.includes('--incumbency');
  const ARMS = incumbency ? [
    { id: 'none', env: { PROGRAMME_ARMS: 'all', INCUMBENCY: '0' } },
    { id: 'placebo', env: { PROGRAMME_ARMS: 'all', INCUMBENCY: '0', HX_PLACEBO: '1' } },
    { id: 'all', env: { PROGRAMME_ARMS: 'all', INCUMBENCY: '1' } },
  ] : [
    { id: 'none', env: { PROGRAMME_ARMS: 'none', INCUMBENCY: '0' } },
    { id: 'placebo', env: { PROGRAMME_ARMS: 'none', INCUMBENCY: '0', HX_PLACEBO: '1' } },
    { id: 'all', env: { PROGRAMME_ARMS: 'all', INCUMBENCY: '0' } },
    ...SECTION_IDS.map((id) => ({ id, env: { PROGRAMME_ARMS: id, INCUMBENCY: '0' } })),
  ];
  if (incumbency) console.log('  Kollar: none = ağaç açık, yıpranma kapalı · all = ikisi de açık');
  // Kol ortam değişkeniyle seçilir; runWorkers ortamı süreçten miras alır, kol başına ayrı havuz.
  // `--arms all,conservative`: yalnız bu kollar koşar, ötekiler son ham sonuçtan okunur (ağaç
  // değeri değişince `none` ve `placebo` değişmez: ağaç orada kapalıdır).
  const { existsSync, readFileSync, mkdirSync, writeFileSync } = await import('node:fs');
  const file = fileURLToPath(new URL(incumbency ? './_tmp/programme-incumbency.json' : './_tmp/programme-world.json', import.meta.url));
  const only = args.includes('--arms') ? args[args.indexOf('--arms') + 1].split(',') : null;
  const out = only && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
  if (only) console.log(`  Yeniden koşan kollar: ${only.join(', ')}; ötekiler ${file}`);
  await Promise.all(ARMS.filter((arm) => !only || only.includes(arm.id)).map(async (arm) => {
    const saved = { ...process.env };
    Object.assign(process.env, arm.env);
    if (!arm.env.HX_PLACEBO) delete process.env.HX_PLACEBO;
    const pending = runWorkers(SCRIPT, WORLD_SEEDS.map((seed) => ['--world-child', seed, years]), { concurrency: WORLD_SEEDS.length });
    process.env = saved;
    out[arm.id] = await pending;
  }));
  const S = (arm, seed) => out[arm].find((r) => r.seed === seed);
  sub('Kullanım ve dünya (kol × tohum)');
  const rows = [];
  for (const arm of ARMS) {
    for (const seed of WORLD_SEEDS) {
      const r = S(arm.id, seed);
      rows.push({ arm: arm.id, seed, ...r });
    }
  }
  console.log(table(rows, [
    { label: 'kol', get: (r) => r.arm, right: false },
    { label: 'tohum', get: (r) => r.seed, right: false },
    { label: 'savaş', get: (r) => r.warsStarted },
    { label: 'ulus', get: (r) => r.nations },
    { label: 'iktidar değişimi', get: (r) => r.changes },
    { label: 'kademe/ulus', get: (r) => n2(r.adoptedPerNation) },
    { label: 'C/L/N/S yönetim', get: (r) => SECTION_IDS.map((id) => pct(r.ruled[id] ?? 0)).join(' ') },
    { label: 'C/L/N/S kademe/ulus', get: (r) => SECTION_IDS.map((id) => n2((r.spent?.[id] ?? 0) / Math.max(1, r.nations))).join(' ') },
    { label: 'istikrar', get: (r) => pct(r.all.stability) },
    { label: 'çıktı/M', get: (r) => n2(r.all.outputPc) },
    { label: 'araştırma', get: (r) => n2(r.all.research) },
    { label: 'sn', get: (r) => r.secs },
  ]));
  if (incumbency) {
    mkdirSync(fileURLToPath(new URL('./_tmp/', import.meta.url)), { recursive: true });
    writeFileSync(file, JSON.stringify(out, null, 1));
    console.log(`
  Ham sonuç: ${file}`);
    return;
  }
  sub('Tek bölüm kolu: o partinin yönettiği ulus-örneklerde hedef ölçü (kol − none, placebo − none)');
  const prow = [];
  for (const party of SECTION_IDS) {
    for (const metric of [...TARGETS[party], 'outputPc', 'manpowerPc']) {
      if (metric === 'output' || metric === 'manpower') continue;
      const diff = (arm) => WORLD_SEEDS.map((seed) => {
        const a = S(arm, seed).byParty[party]?.[metric];
        const b = S('none', seed).byParty[party]?.[metric];
        return Number.isFinite(a) && Number.isFinite(b) && Math.abs(b) > 1e-9 ? (a - b) / Math.abs(b) : NaN;
      });
      prow.push({ party, metric, arm: diff(party), all: diff('all'), placebo: diff('placebo'),
        share: mean(WORLD_SEEDS.map((seed) => S(party, seed).ruled[party] ?? 0)) });
    }
  }
  console.log(table(prow, [
    { label: 'bölüm', get: (r) => r.party, right: false },
    { label: 'yönetim payı', get: (r) => pct(r.share) },
    { label: 'ölçü', get: (r) => r.metric, right: false },
    { label: 'tek bölüm', get: (r) => r.arm.map(pct).join(' / ') },
    { label: 'all', get: (r) => r.all.map(pct).join(' / ') },
    { label: 'placebo', get: (r) => r.placebo.map(pct).join(' / ') },
  ]));
  mkdirSync(fileURLToPath(new URL('./_tmp/', import.meta.url)), { recursive: true });
  writeFileSync(file, JSON.stringify(out, null, 1));
  console.log(`\n  Ham sonuç: ${file}`);
}
