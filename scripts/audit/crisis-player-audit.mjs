// OYUNCUNUN KRİZ EYLEMLERİ (TASARIM §19.6). Ekranın çizilmesi eylemin çalıştığını
// göstermez: burada her düğmenin çağırdığı fonksiyon gerçek bir krizde çalıştırılır ve
// sonucu dünyadan okunur (toprak, SG, savaş, gerekçe), ardından birkaç hafta yürütülür.
//
//   node scripts/audit/crisis-player-audit.mjs [TOHUM] [160x96]

import { headless, section, finding, reportFindings, scanInvariants } from './harness.mjs';
import { serialize, deserialize } from '../../src/game/save.js';
import { hostile, relation } from '../../src/game/diplomacy.js';
import {
  backerRespond, countersOf, crisisById, crisisWarBlockers, hostRespond, joinCrisis, ladderOf,
  mediateBlockers, mediateCrisis, planOf, sideBlockers,
} from '../../src/game/crises.js';
import { COUNTERS, CRISIS, MIDDLE } from '../../src/game/crisisDefs.js';

const SEED = process.argv[2] ?? 'CRISIS1';
const [cols, rows] = (process.argv[3] ?? '160x96').split('x').map(Number);
section(`OYUNCUNUN KRİZ EYLEMLERİ — ${SEED} ${cols}x${rows}`);

let passed = 0;
const tried = new Map();
const failed = new Map();
function check(name, ok, detail = '') {
  const key = name.split(':')[0];
  tried.set(key, (tried.get(key) ?? 0) + 1);
  if (ok) { passed++; return; }
  const list = failed.get(key) ?? [];
  list.push(`${name}: ${detail}`);
  failed.set(key, list);
}
const fresh = () => headless(SEED, { cols, rows });
const snaps = []; // masadaki krizler
const wars = []; // ertesi hafta savaşa dönen krizler
const game = fresh();
const seen = new Set();
for (let week = 0; week < 22 * 52 && (snaps.length < 4 || wars.length < 3); week++) {
  const open = [...(game.world.crises?.open ?? [])];
  const ripe = open.filter((c) => c.tension >= 90 || game.world.turn + 1 >= c.endsAt);
  const fresh6 = open.filter((c) => c.stage === 'talks' && !seen.has(c.id) && snaps.length < 4);
  const text = ripe.length || fresh6.length ? JSON.stringify(serialize(game)) : null;
  for (const c of fresh6) { seen.add(c.id); snaps.push({ text, id: c.id }); }
  game.turns.endTurn();
  for (const c of ripe) {
    const done = crisisById(game.world, c.id);
    if (done?.outcome?.kind !== 'war') continue;
    // Yapay zekânın sözleri de tutulur: yaşayan her destekçi karşı lidere düşman olmalı.
    for (const [list, foe] of [[done.pro, done.host], [done.con, done.backer]]) {
      for (const id of list) {
        if (game.world.nations[id]?.alive) check('YZ sözü tutulur', hostile(game.world, id, foe), `kriz ${c.id}, ulus ${id}`);
      }
    }
    if (wars.length < 3) wars.push({ text, id: c.id });
  }
}
console.log(`  ${snaps.length} masa anı, ${wars.length} savaş anı (hafta ${game.world.turn})`);

/** Kayıttan döner, oyuncuyu role oturtur. */
function load(snap, pick) {
  const g = fresh();
  if (!deserialize(g, JSON.parse(snap.text))) throw new Error('kayıt yüklenmedi');
  const c = crisisById(g.world, snap.id);
  const me = pick(g, c);
  if (me == null) return null;
  g.turns.playerNation = me;
  const nation = g.world.nations[me];
  nation.delegation = {};
  nation.power = Math.max(nation.power ?? 0, 200);
  return { g, c, me, nation, w: g.world };
}

function after(name, x, weeks = 8) {
  try {
    for (let i = 0; i < weeks; i++) x.g.turns.endTurn();
    const bad = scanInvariants(x.w);
    const list = Array.isArray(bad) ? bad : [];
    check(`${name} sonrası değişmez`, list.length === 0, JSON.stringify(list.slice(0, 2)));
  } catch (e) {
    check(`${name} sonrası çökme`, false, String(e.stack ?? e).slice(0, 300));
  }
}
const enemies = (x) => x.w.nations.filter((n) => n.alive && n.id !== x.me && hostile(x.w, x.me, n.id)).map((n) => n.id);
const asHost = (g, c) => c.host;
const asBacker = (g, c) => c.backer;
const outsider = (g, c) => {
  const taken = new Set([c.host, c.backer, ...c.pro, ...c.con, c.mediator]);
  const free = g.world.nations.find((n) => n.alive && n.economy && !taken.has(n.id)
    && !g.world.nations.some((o) => o.alive && o.id !== n.id && hostile(g.world, n.id, o.id)));
  return free ? free.id : null;
};
const peopleOf = (w) => w.provinces.reduce((sum, p) => sum + (p.econ?.population ?? 0), 0);

for (const snap of snaps) {
  let x = load(snap, asHost);
  const owned = planOf(x.w, x.c, x.c.demand).lost.map((p) => p.id);
  check('kabul', hostRespond(x.g, snap.id, 'accept') && x.c.outcome?.kind === 'accepted', `${x.c.demand} > ${x.c.outcome?.kind}`);
  const kept = owned.filter((id) => x.w.provinces[id].owner === x.me).length;
  check('kabulde toprak geçer', kept === 0, `${kept}/${owned.length} hâlâ bizde (${x.c.demand})`);
  after('kabul', x);

  x = load(snap, asHost);
  for (const option of countersOf(x.w, x.c)) {
    const y = load(snap, asHost);
    check(`teklif:${option}`, hostRespond(y.g, snap.id, 'offer', option), 'kabul edilmedi');
    check('teklif izi', y.c.closed ? y.c.outcome.option === option : y.c.offer === option, `${y.c.offer}/${y.c.outcome?.option}`);
    after('teklif', y, 4);
  }
  for (const option of ['erase', 'disperse']) {
    x = load(snap, asHost);
    if (planOf(x.w, x.c, option).blockers.length) continue;
    const infamy = x.nation.infamy ?? 0;
    const before = peopleOf(x.w);
    check(`tek taraflı:${option}`, hostRespond(x.g, snap.id, 'impose', option) && x.c.outcome?.kind === 'imposed', x.c.outcome?.kind);
    check('tek taraflı şöhret', (x.nation.infamy ?? 0) > infamy + 4, `${option} ${infamy.toFixed(1)} > ${(x.nation.infamy ?? 0).toFixed(1)}`);
    const gone = before - peopleOf(x.w);
    check('tek taraflı nüfus defteri', Math.abs(gone - (x.c.outcome?.dead ?? 0)) <= Math.max(2000, 0.02 * (x.c.outcome?.people ?? 0)),
      `${option} kayıp ${Math.round(gone)} / yazılan ölü ${x.c.outcome?.dead} / taşınan ${x.c.outcome?.people}`);
    check('tek taraflı gerekçe', hostile(x.w, x.c.backer, x.me)
      || (x.w.nations[x.c.backer].treaties ?? []).some((t) => t.type === 'CB' && t.partner === x.me), 'davacının gerekçesi yok');
    after('tek taraflı', x);
  }
  x = load(snap, asHost);
  hostRespond(x.g, snap.id, 'standFirm');
  for (let i = 0; i < 40 && !x.c.closed; i++) x.g.turns.endTurn();
  check('direnen ev sahibi adına boyun eğilmez', x.c.closed && !['accepted', 'compromise', 'mediated'].includes(x.c.outcome?.kind), `${x.c.outcome?.kind}`);

  x = load(snap, asBacker);
  for (const option of ladderOf(x.w, x.c)) {
    const y = load(snap, asBacker);
    check(`talep:${option}`, backerRespond(y.g, snap.id, 'demand', option) && (y.c.closed || y.c.demand === option), `${y.c.demand}`);
  }
  x = load(snap, asBacker);
  const prestige = x.nation.prestige ?? 0;
  check('geri adım', backerRespond(x.g, snap.id, 'backDown') && x.c.outcome?.kind === 'backedDown' && (x.nation.prestige ?? 0) <= prestige, `${x.c.outcome?.kind}`);
  check('geri adım savaş açmaz', !hostile(x.w, x.me, x.c.host), 'savaş çıktı');
  x = load(snap, asBacker);
  for (let i = 0; i < 40 && !x.c.closed; i++) x.g.turns.endTurn();
  check('cevapsız davacı savaşa girmez', x.c.closed && x.c.outcome?.kind !== 'war', `${x.c.outcome?.kind ?? 'açık kaldı'}`);
  x = load(snap, asBacker);
  if (!crisisWarBlockers(x.w, x.c).length) {
    const pp = x.nation.power;
    check('savaş düğmesi', backerRespond(x.g, snap.id, 'war') && hostile(x.w, x.me, x.c.host), 'ilan olmadı');
    check('savaş SG istemez', x.nation.power === pp, `${pp} > ${x.nation.power}`);
    check('savaşta destekçimiz düşman değil', !x.c.pro.some((id) => hostile(x.w, x.me, id)), 'destekçimizle savaştayız');
    after('savaş', x);
  }
  for (const side of ['pro', 'con']) {
    x = load(snap, outsider);
    if (!x || sideBlockers(x.w, x.c, x.nation, side).length) continue;
    const pp = x.nation.power;
    check(`söz:${side}`, joinCrisis(x.g, snap.id, side) && x.c[side].includes(x.me), 'katılmadı');
    check('söz bedeli', Math.abs(pp - x.nation.power - CRISIS.SUPPORT_COST) < 1e-9, `${pp} > ${x.nation.power}`);
  }
  x = load(snap, outsider);
  for (const option of x ? new Set([...(MIDDLE[x.c.kind] ?? []), ...COUNTERS]) : []) {
    const y = load(snap, outsider);
    y.c.mediator = null;
    y.c.mediation = null;
    if (mediateBlockers(y.w, y.c, y.nation, option).length) continue;
    const pp = y.nation.power;
    check(`arabulucu:${option}`, mediateCrisis(y.g, snap.id, option) && y.c.mediator === y.me, 'olmadı');
    check('arabulucu bedeli', Math.abs(pp - y.nation.power - CRISIS.MEDIATE_COST) < 1e-9, `${pp} > ${y.nation.power}`);
    after('arabulucu', y, 4);
  }
}

// Söz tutulur: YZ davacı savaşa giderken sözü veren oyuncu o savaşta doğru tarafta olmalı.
for (const snap of wars) {
  for (const side of ['pro', 'con']) {
    const x = load(snap, outsider);
    if (!x || sideBlockers(x.w, x.c, x.nation, side).length) continue;
    joinCrisis(x.g, snap.id, side);
    x.g.turns.endTurn();
    if (x.c.outcome?.kind !== 'war') {
      console.log(`  (söz ${side}: oyuncunun katılımı savaşı önledi, sonuç ${x.c.outcome?.kind ?? 'sürüyor'})`);
      continue;
    }
    const foe = side === 'pro' ? x.c.host : x.c.backer;
    const friend = side === 'pro' ? x.c.backer : x.c.host;
    check(`söz savaşta tutulur:${side}`, hostile(x.w, x.me, foe), `düşmanlar: ${enemies(x).join(',') || 'yok'}; ateşkes ${relation(x.w, x.me, foe)?.truceUntil ?? 0}`);
    check('sözde kendi tarafımızla savaş yok', !hostile(x.w, x.me, friend), 'kendi tarafımızla savaştayız');
    after('söz savaşta', x);
  }
}

console.log(`  ${passed} sınama geçti · ${[...tried].map(([k, v]) => `${k} ${v}`).join(' · ')}`);
for (const [key, list] of failed) finding('HIGH', key, `${tried.get(key)} denemede hep tutmalı`, `${list.length} kez tutmadı`, list.slice(0, 4).join(' | '));
process.exit(reportFindings() > 0 ? 1 : 0);
