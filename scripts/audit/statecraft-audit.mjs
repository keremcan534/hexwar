// §21 DİPLOMASİ SEÇENEKLERİ DENETİMİ — her yeni seçenek gerçekten etki ediyor mu,
// YZ onu kullanıyor mu? (TASARIM §21)
//
// İki katman:
//   KALDIRAÇ (audit:policies'in yöntemi): aynı tohumda ayrı süreçlerde üç kol —
//     düşük uç (seçenek yok), yüksek uç (seçenek zorla kurulu), düşük uç + 1 IC
//     dürtü. Etki tohum içi eşli bağıl fark; eşik max(2 × dürtü gürültüsü, %5)
//     ve her tohumda aynı yön. Zorla kurulan kayıt, oyuncunun ya da YZ'nin
//     imzalayacağı kaydın aynısıdır; yeni YZ kolları (`DIP_ARMS=base`) kapalıdır
//     ki ölçülen yalnız o kayıt olsun. Savaşsız koşu (runPeaceful), YZ kolu
//     ölçenler (tarafsızlık, boyun eğme, arabuluculuk) savaşlı.
//   YZ KULLANIMI: bütün kollar açık, 78×62, 3 tohum × 20 yıl: her seçeneğin YZ
//     tarafından kaç kez kullanıldığı (tarih kayıtları + çeyreklik antlaşma
//     sayımı). Üç tohumda sıfır = ölü YZ kolu (HIGH).
//
//   npm run audit:statecraft
//   LEVERS=trade-exports,arms-stock npm run audit:statecraft
//   npm run audit:statecraft -- --census-only

import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { section, sub, table, pct, finding, reportFindings, headless, runPeaceful, run, scanInvariants } from './harness.mjs';
import { DIP_AI, DIP_ARM_BASE, DIP_ARM_IDS, FUNDING } from '../../src/game/dipDefs.js';
import { settle } from '../../src/game/treasury.js';
import { atWar, nationStrength } from '../../src/game/diplomacy.js';
import { tradeGain, tradeRoute } from '../../src/game/accords.js';
import { fundingParty } from '../../src/game/intrigue.js';
import { exchangePeoples, peopleShare } from '../../src/game/crises.js';
import { isAccepted } from '../../src/game/culture.js';
import { addEquipment, equipmentTargets } from '../../src/game/econ/industry.js';

const SEEDS = ['SC1', 'SC2', 'SC3'];
const WARMUP = 26;
const NEW_ARMS = DIP_ARM_IDS.filter((id) => !DIP_ARM_BASE.includes(id));
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);

const alive = (world) => world.nations.filter((n) => n.alive && n.economy);
const contact = (world, a, b) => (world.contacts?.[a]?.[b] ?? 0) > 0;
const largest = (world) => [...alive(world)].sort((a, b) => (b.economy.ic?.output ?? 0) - (a.economy.ic?.output ?? 0) || a.id - b.id)[0];
const neighbours = (world, n) => alive(world).filter((o) => o.id !== n.id && contact(world, n.id, o.id));
const development = (world, id) => {
  let pop = 0; let dev = 0;
  for (const p of world.provinces ?? []) {
    if (p.owner !== id || !p.econ) continue;
    pop += p.econ.population ?? 0;
    dev += (p.econ.development ?? 1) * (p.econ.population ?? 0);
  }
  return dev / Math.max(1, pop);
};

/** Oyuncu yapılır ve AUTO kapatılır: kendi YZ'si kurulan kaydı bozmasın. */
function focus(game, nation) {
  game.turns.playerNation = nation.id;
  nation.delegation = null;
  return nation;
}

/**
 * İki ulus arasında halk çifti: `kin`in halkı `host`ta kabul edilmemiş. Propaganda
 * ve azınlık antlaşması yalnız BÜYÜYEN harekete işler (sönen hareket zaten
 * sakindir): hareketi büyüyen çift önce, sonra en kalabalık.
 */
function kinPair(world) {
  let best = null;
  for (const host of alive(world)) {
    for (const kin of neighbours(world, host)) {
      const c = kin.culture;
      if (c == null || c === host.culture || isAccepted(host, c)) continue;
      const share = peopleShare(world, host, c);
      if (share < 0.01) continue;
      const trend = host.movements?.[c]?.trend ?? 0;
      const progress = host.movements?.[c]?.progress ?? 0;
      // Uçuruma (90) yakın hareket tavana çarpar: yolun başındaki büyüyen hareket önce.
      const score = (trend > 0 ? 1000 : 0) + (progress < 60 ? 500 : 0) + trend * 100 + share;
      if (!best || score > best.score) best = { host, kin, culture: c, share, score };
    }
  }
  return best;
}

const LEVERS = [
  {
    id: 'trade-exports', note: 'no treaty vs trade treaties with the three most complementary partners → exporter income', weeks: 52,
    setup(game, end) {
      const world = game.world;
      const focal = focus(game, largest(world));
      const partners = alive(world).filter((n) => n.id !== focal.id && tradeRoute(world, focal, n))
        .map((n) => ({ n, g: tradeGain(world, focal, n) + tradeGain(world, n, focal) }))
        .sort((a, b) => b.g - a.g || a.n.id - b.n.id).slice(0, 3).map((r) => r.n);
      if (end === 'hi') {
        for (const p of partners) {
          (focal.treaties ??= []).push({ type: 'TRADE', partner: p.id, since: world.turn, until: world.turn + 520 });
          (p.treaties ??= []).push({ type: 'TRADE', partner: focal.id, since: world.turn, until: world.turn + 520 });
        }
      }
      return { focal, acc: 0 };
    },
    each(game, ctx) { ctx.acc += ctx.focal.economy.ledger?.exports ?? 0; },
    read(game, ctx) { return ctx.acc + 1; },
  },
  {
    id: 'subsidy-dev', note: 'no subsidy vs the largest economy subsidising its smallest neighbour → recipient development (6 years)', weeks: 312,
    setup(game, end) {
      const world = game.world;
      const giver = focus(game, largest(world));
      const recipient = neighbours(world, giver).sort((a, b) => (a.economy.ic?.output ?? 0) - (b.economy.ic?.output ?? 0) || a.id - b.id)[0];
      if (end === 'hi') (giver.treaties ??= []).push({ type: 'SUBSIDY', partner: recipient.id, since: world.turn, lastThreat: world.turn });
      return { giver, recipient };
    },
    read(game, ctx) { return development(game.world, ctx.recipient.id); },
  },
  {
    id: 'arms-stock', note: 'no arms vs lending the depot surplus to the smallest neighbour → recipient rifles', weeks: 26,
    setup(game, end) {
      const world = game.world;
      const donor = focus(game, largest(world));
      const recipient = neighbours(world, donor).sort((a, b) => nationStrength(world, a) - nationStrength(world, b) || a.id - b.id)[0];
      // İki uçta aynı fazla: ölçülen akış, depo değil.
      const target = equipmentTargets(world, donor);
      addEquipment(donor, 'rifles', Math.max(0, target.rifles * 1.5 - (donor.economy.stock.rifles ?? 0)));
      if (end === 'hi') (donor.treaties ??= []).push({ type: 'ARMS', partner: recipient.id, since: world.turn, mode: 'lend', last: 0, lastThreat: world.turn });
      return { donor, recipient };
    },
    read(game, ctx) { return ctx.recipient.economy.stock.rifles + 1; },
  },
  {
    id: 'funding-support', note: 'no money vs funding a party in a neighbour → that party\'s support', weeks: 104,
    setup(game, end) {
      const world = game.world;
      const sponsor = focus(game, largest(world));
      const target = neighbours(world, sponsor)[0];
      const party = fundingParty(sponsor, target);
      if (end === 'hi') (sponsor.treaties ??= []).push({ type: 'FUNDING', partner: target.id, party, since: world.turn });
      sponsor.power = 400;
      return { sponsor, target, party };
    },
    read(game, ctx) { return ctx.target.politics.support[ctx.party] ?? 0; },
  },
  {
    id: 'propaganda-movement', note: 'no agitators vs stirring our people in a neighbour → their movement (progress summed weekly)', weeks: 52, warmup: 260,
    setup(game, end) {
      const pair = kinPair(game.world);
      focus(game, pair.kin);
      pair.kin.power = 400;
      if (end === 'hi') (pair.kin.treaties ??= []).push({ type: 'PROPAGANDA', partner: pair.host.id, culture: pair.culture, since: game.world.turn });
      return { ...pair, acc: 0 };
    },
    // Hareket barışta uçurumda (90) durur: ölçülen varışa kadarki alandır (hız), son değer değil.
    each(game, ctx) { ctx.acc += ctx.host.movements?.[ctx.culture]?.progress ?? 0; },
    read(game, ctx) { return ctx.acc + 1; },
  },
  {
    id: 'minority-movement', note: 'no treaty vs a minority treaty for that people → their movement (progress summed weekly; lower)', weeks: 52, warmup: 260,
    // Asıl etki krizin kıvılcımıdır (×0.5, crises.scanFlashpoints); hareket ×0.75 yan etkidir.
    // İkisi de ölçülür: hüküm kıvılcımdan (minority-spark), hareket bilgi için.
    setup(game, end) {
      const world = game.world;
      const pair = kinPair(world);
      focus(game, pair.kin);
      if (end === 'hi') {
        (pair.host.treaties ??= []).push({ type: 'MINORITY', partner: pair.kin.id, culture: pair.culture, role: 'host', since: world.turn, until: world.turn + 520 });
        (pair.kin.treaties ??= []).push({ type: 'MINORITY', partner: pair.host.id, culture: pair.culture, role: 'kin', since: world.turn, until: world.turn + 520 });
      }
      return { ...pair, acc: 0 };
    },
    each(game, ctx) { ctx.acc += ctx.host.movements?.[ctx.culture]?.progress ?? 0; },
    read(game, ctx) { return ctx.acc + 1; },
  },
  {
    id: 'minority-spark', note: 'no treaty vs a minority treaty for that people → crisis flashpoint heat over them (summed weekly; lower)', weeks: 52, warmup: 260,
    setup(game, end) {
      const world = game.world;
      const pair = kinPair(world);
      focus(game, pair.kin);
      if (end === 'hi') {
        (pair.host.treaties ??= []).push({ type: 'MINORITY', partner: pair.kin.id, culture: pair.culture, role: 'host', since: world.turn, until: world.turn + 520 });
        (pair.kin.treaties ??= []).push({ type: 'MINORITY', partner: pair.host.id, culture: pair.culture, role: 'kin', since: world.turn, until: world.turn + 520 });
      }
      return { ...pair, acc: 0 };
    },
    each(game, ctx) {
      const fp = (game.world.crises?.flashpoints ?? []).find((f) => f.key === `${ctx.host.id}:${ctx.culture}`);
      ctx.acc += fp?.heat ?? 0;
    },
    read(game, ctx) { return ctx.acc + 1; },
  },
  {
    id: 'exchange-share', note: 'no exchange vs a population exchange → the other people\'s share among us (lower)', weeks: 13,
    setup(game, end) {
      const pair = kinPair(game.world);
      focus(game, pair.host);
      if (end === 'hi') exchangePeoples(game, pair.host, pair.kin, 0.03);
      return pair;
    },
    read(game, ctx) { return peopleShare(game.world, ctx.host, ctx.culture) + 0.001; },
  },
  {
    id: 'neutrality-exports', note: 'not neutral vs neutral → export income of a mid-sized exporter', weeks: 52,
    setup(game, end) {
      const world = game.world;
      const list = [...alive(world)].sort((a, b) => (b.economy.ic?.output ?? 0) - (a.economy.ic?.output ?? 0) || a.id - b.id);
      const focal = focus(game, list[Math.floor(list.length / 3)]);
      if (end === 'hi') focal.neutrality = { since: world.turn, lockUntil: null };
      return { focal, acc: 0 };
    },
    each(game, ctx) { ctx.acc += ctx.focal.economy.ledger?.exports ?? 0; },
    read(game, ctx) { return ctx.acc + 1; },
  },
  {
    id: 'neutrality-attacked', note: 'small states not neutral vs neutral (and the AI target weight on) → wars declared on them (10 years, all AI)', weeks: 520, war: true,
    arms: ['neutrality'],
    setup(game, end) {
      const world = game.world;
      game.turns.playerNation = -1;
      const strengths = alive(world).map((n) => nationStrength(world, n)).sort((a, b) => a - b);
      const median = strengths[Math.floor(strengths.length / 2)];
      const small = alive(world).filter((n) => nationStrength(world, n) < 0.6 * median).map((n) => n.id);
      if (end === 'hi') for (const id of small) world.nations[id].neutrality = { since: world.turn, lockUntil: null };
      DIP_AI.neutrality = end === 'hi';
      return { small: new Set(small), wars: 0, seen: new Set() };
    },
    each(game, ctx) {
      const world = game.world;
      for (const a of alive(world)) {
        for (const id of ctx.small) {
          if (a.id === id || !atWar(world, a.id, id)) continue;
          const key = `${a.id}:${id}:${world.relations[a.id][id].since}`;
          if (!ctx.seen.has(key)) { ctx.seen.add(key); ctx.wars++; }
        }
      }
    },
    read(game, ctx) { return ctx.wars + 1; },
  },
  {
    id: 'submission-vassals', note: 'arm off vs on → vassals at the end (10 years, all AI)', weeks: 520, war: true,
    setup(game, end) { game.turns.playerNation = -1; DIP_AI.submission = end === 'hi'; return {}; },
    read(game) { return sum(alive(game.world), (n) => ((n.treaties ?? []).some((t) => t.type === 'VASSALIZE') ? 1 : 0)) + 1; },
  },
  {
    id: 'mediation-warweeks', note: 'arm off vs on → nation-weeks at war (10 years, all AI; lower)', weeks: 520, war: true,
    setup(game, end) { game.turns.playerNation = -1; DIP_AI.mediation = end === 'hi'; return { acc: 0 }; },
    each(game, ctx) {
      const world = game.world;
      for (const a of alive(world)) for (const b of alive(world)) if (a.id < b.id && atWar(world, a.id, b.id)) ctx.acc++;
    },
    read(game, ctx) { return ctx.acc + 1; },
  },
];

// ------------------------------------------------------------- İŞÇİ SÜRECİ ---

function census(game) {
  const counts = {};
  const bump = (k, n = 1) => { counts[k] = (counts[k] ?? 0) + n; };
  return {
    weekly(world) {
      if ((world.turn ?? 0) % 13 !== 0) return;
      for (const n of alive(world)) {
        for (const t of n.treaties ?? []) {
          if (['TRADE', 'SUBSIDY', 'ARMS', 'FUNDING', 'PROPAGANDA', 'MINORITY'].includes(t.type)) bump(`q:${t.type}`);
        }
        if (n.neutrality?.since != null) bump('q:NEUTRAL');
      }
    },
    final(world) {
      const rules = [
        ['trade signed', /sign a trade treaty/], ['subsidy started', /subsidises/], ['arms lent', /lends arms/], ['arms sold', /sells arms/],
        ['access granted', /grants .* military access/], ['war brokered', /brokers peace/], ['agents exposed', /agents exposed/],
        ['submission demanded', /demands the submission/], ['submitted', /submits to/], ['neutral declared', /declares its neutrality/],
        ['neutrality violated', /violates the neutrality/], ['minority treaty', /sign a minority treaty/], ['exchange', /exchange populations/],
        ['purchase', /buys .* from/],
      ];
      for (const e of world.history ?? []) for (const [k, re] of rules) if (re.test(e.title)) bump(k);
      return counts;
    },
  };
}

if (process.argv[2] === '--job') {
  const job = JSON.parse(process.argv[3]);
  // Yeni YZ kolları kapalı: ölçülen yalnız kurulan kayıt (kollu kaldıraçlar kendi kolunu açar).
  if (job.lever !== 'census') for (const id of NEW_ARMS) DIP_AI[id] = false;
  if (job.lever === 'census') {
    const game = headless(job.seed);
    const c = census(game);
    for (let w = 0; w < job.weeks; w++) { game.turns.endTurn(); c.weekly(game.world); }
    process.stdout.write(JSON.stringify({ counts: c.final(game.world), violations: scanInvariants(game.world).slice(0, 5) }));
    process.exit(0);
  }
  const lever = LEVERS.find((row) => row.id === job.lever);
  const game = headless(job.seed);
  // Hareket kaldıraçları büyüyen hareket ister: 1900'ün ilk aylarında hemen hiç yok,
  // beş yıllık (savaşlı) dünyada tohum başına 20+ (ölçüldü). Isınma iki uçta aynıdır.
  if (lever.warmup) run(game, lever.warmup);
  else runPeaceful(game, WARMUP);
  const ctx = lever.setup(game, job.end);
  if (job.nudge) settle(game.world.nations[game.turns.playerNation] ?? largest(game.world), 'grant', 1);
  const violations = [];
  for (let week = 0; week < lever.weeks; week++) {
    (lever.war ? run : runPeaceful)(game, 1);
    lever.each?.(game, ctx);
    if (week % 26 === 0) violations.push(...scanInvariants(game.world));
  }
  process.stdout.write(JSON.stringify({ value: lever.read(game, ctx), violations: violations.slice(0, 5) }));
  process.exit(0);
}

// ------------------------------------------------------------------ ANA AKIŞ ---

function runJob(job) {
  return new Promise((resolveJob, rejectJob) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--job', JSON.stringify(job)], { stdio: ['ignore', 'pipe', 'inherit'] });
    const chunks = [];
    child.stdout.on('data', (chunk) => chunks.push(chunk));
    child.on('close', (code) => {
      try { resolveJob(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { rejectJob(new Error(`işçi çöktü (${JSON.stringify(job)}), çıkış ${code}`)); }
    });
  });
}

async function pool(jobs) {
  const results = new Array(jobs.length);
  let cursor = 0;
  const lanes = Math.max(1, Number(process.env.AUDIT_JOBS) || availableParallelism() - 2);
  await Promise.all(Array.from({ length: lanes }, async () => {
    while (cursor < jobs.length) {
      const index = cursor++;
      results[index] = await runJob(jobs[index]);
    }
  }));
  return results;
}

const CENSUS_ONLY = process.argv.includes('--census-only');
const ONLY = process.env.LEVERS ? new Set(process.env.LEVERS.split(',')) : null;
const levers = CENSUS_ONLY ? [] : LEVERS.filter((row) => !ONLY || ONLY.has(row.id));
section(`§21 DİPLOMASİ SEÇENEKLERİ — ${levers.length} kaldıraç · ${SEEDS.length} tohum · YZ kullanımı`);

const jobs = [];
for (const lever of levers) {
  for (const seed of SEEDS) {
    jobs.push({ lever: lever.id, end: 'lo', seed, slot: 'lo' });
    jobs.push({ lever: lever.id, end: 'hi', seed, slot: 'hi' });
    jobs.push({ lever: lever.id, end: 'lo', seed, slot: 'nudged', nudge: true });
  }
}
const censusJobs = ONLY ? [] : SEEDS.map((seed) => ({ lever: 'census', seed, weeks: 20 * 52 }));
const results = await pool([...jobs, ...censusJobs]);

const rel = (a, b) => (b - a) / Math.max(Math.abs(a), Math.abs(b), 1e-9);
const mean = (list) => list.reduce((s, v) => s + v, 0) / list.length;
if (levers.length) {
  const rows = levers.map((lever) => {
    const of = (slot) => SEEDS.map((seed) => results[jobs.findIndex((j) => j.lever === lever.id && j.seed === seed && j.slot === slot)].value);
    const lo = of('lo');
    const hi = of('hi');
    const nudged = of('nudged');
    const effects = SEEDS.map((_, i) => rel(lo[i], hi[i]));
    const noise = mean(SEEDS.map((_, i) => Math.abs(rel(lo[i], nudged[i]))));
    const effect = mean(effects);
    const floor = Math.max(noise * 2, 0.05);
    const same = effects.every((e) => e !== 0 && Math.sign(e) === Math.sign(effect));
    const dead = lo.every((v, i) => Math.abs(v - hi[i]) < 1e-9);
    const verdict = dead ? 'ÖLÜ' : Math.abs(effect) >= floor && same ? 'ÇALIŞIYOR' : 'GÜRÜLTÜ ALTI';
    return { lever, effect, effects, noise, floor, verdict, lo, hi };
  });
  sub('Kaldıraçlar (zorla kurulan kayıt, eşli)');
  console.log(table(rows, [
    { label: 'kaldıraç', get: (r) => r.lever.id, right: false },
    { label: 'eşli etki', get: (r) => pct(r.effect) },
    { label: 'tohum başına', get: (r) => r.effects.map((e) => pct(e)).join(' '), right: false },
    { label: 'dürtü gürültüsü', get: (r) => pct(r.noise) },
    { label: 'kat', get: (r) => (Math.abs(r.effect) / r.floor).toFixed(2) },
    { label: 'hüküm', get: (r) => r.verdict, right: false },
  ]));
  for (const row of rows) console.log(`  ${row.lever.id}: ${row.lever.note}`);
  for (const row of rows) {
    if (row.verdict === 'ÖLÜ') finding('HIGH', `${row.lever.id} ölü`, row.lever.note, 'iki uç birebir aynı');
    else if (row.verdict !== 'ÇALIŞIYOR') finding('MEDIUM', `${row.lever.id} hissedilmiyor`, row.lever.note, `eşli etki ${pct(row.effect)}, eşik ${pct(row.floor)}`);
  }
}

if (censusJobs.length) {
  const counts = results.slice(jobs.length).map((r) => r.counts);
  const keys = [...new Set(counts.flatMap((c) => Object.keys(c)))].sort();
  sub('YZ kullanımı (bütün kollar, 78×62, 20 yıl; q: = çeyreklik kayıt sayımı toplamı)');
  console.log(table(keys.map((k) => ({ k, v: counts.map((c) => c[k] ?? 0) })), [
    { label: 'olay', get: (r) => r.k, right: false },
    ...SEEDS.map((seed, i) => ({ label: seed, get: (r) => String(r.v[i]) })),
  ]));
  const expect = {
    trade: 'trade signed', subsidy: 'subsidy started', arms: ['arms lent', 'arms sold'], mediation: 'war brokered',
    funding: 'q:FUNDING', submission: 'submission demanded', neutrality: 'neutral declared', minority: 'minority treaty',
    exchange: 'exchange', purchase: 'purchase', propaganda: 'q:PROPAGANDA',
  };
  for (const [arm, key] of Object.entries(expect)) {
    const total = sum(counts, (c) => sum([].concat(key), (k) => c[k] ?? 0));
    if (!total) finding('HIGH', `YZ ${arm} kolu ölü`, 'üç tohumda en az bir kullanım', `${[].concat(key).join('/')} = 0`);
  }
}
const bad = results.flatMap((r) => r.violations ?? []);
if (bad.length) finding('HIGH', 'Değişmez ihlali', 'scanInvariants temiz', JSON.stringify(bad.slice(0, 4)));
// FUNDING ifşa şansı sabit: denetim adını doğrulasın (sayı değişince not güncellenir).
if (!(FUNDING.EXPOSE > 0)) finding('MEDIUM', 'İfşa kapalı', 'gizli işin bir riski olmalı', String(FUNDING.EXPOSE));

process.exit(reportFindings() > 0 ? 1 : 0);
