// SAVAŞIN GÖRSEL KAYDI — yalnız arayüzün belleği (savaş ayrıntısı, ui/warDetail.js).
//
// Simülasyonda savaşın geçmişi yoktur: ilişki kaydı bugünkü puanı, kaybı ve işgali
// tutar. Ayrıntı penceresinin puan eğrisi ve "son muharebeler" listesi burada, oturum
// boyunca biriktirilir. Kayda girmez, dünyaya yazmaz, zar çekmez; yüklenen kampanyada
// eğri savaşın başladığı haftadaki sıfırdan (her savaş 0 puanla başlar) bugüne açılır.

import { worldConflicts } from '../game/warView.js';
import { provinceName } from '../game/provinces.js';

const MAX_SAMPLES = 260;
const MAX_BATTLES = 120;

/** çatışma anahtarı → [{ turn, score }] */
const scores = new Map();
/** Biten muharebeler, en yenisi başta. */
const battles = [];
const seenBattle = new Set();

export function resetWarRecord() {
  scores.clear();
  battles.length = 0;
  seenBattle.clear();
}

/** Haftalık örnek: süren her çatışmanın puanı. Biten çatışmanın izi düşer. */
export function sampleConflicts(world, turn = world?.turn ?? 0) {
  if (!world) return;
  const live = new Set();
  for (const c of worldConflicts(world, -1, turn)) {
    live.add(c.key);
    let list = scores.get(c.key);
    if (!list) scores.set(c.key, list = []);
    const last = list[list.length - 1];
    if (last?.turn === turn) last.score = c.score;
    else list.push({ turn, score: c.score });
    if (list.length > MAX_SAMPLES) list.splice(0, list.length - MAX_SAMPLES);
  }
  for (const key of [...scores.keys()]) if (!live.has(key)) scores.delete(key);
}

/** game 'battles' olayı: sonucu yazılmış muharebe bir kez deftere girer. */
export function recordBattle(world, battle, turn = world?.turn ?? 0) {
  if (!battle?.result || seenBattle.has(battle.id) || !world) return;
  seenBattle.add(battle.id);
  const tile = world.get?.(battle.q, battle.r) ?? null;
  battles.unshift({
    id: battle.id,
    turn,
    started: battle.started ?? turn,
    attacker: battle.attackerNation,
    defender: battle.defenderNation,
    winner: battle.result === 'attacker' ? battle.attackerNation : battle.defenderNation,
    lossA: battle.attackerLosses ?? 0,
    lossD: battle.defenderLosses ?? 0,
    place: tile ? provinceName(tile) : '?',
    q: battle.q,
    r: battle.r,
  });
  if (battles.length > MAX_BATTLES) {
    for (const old of battles.splice(MAX_BATTLES)) seenBattle.delete(old.id);
  }
}

/** Eğrinin noktaları: savaşın başladığı haftada 0, örnekler, bugün. */
export function scoreHistory(c, turn) {
  const list = (scores.get(c.key) ?? []).filter((p) => p.turn >= c.since);
  const out = [{ turn: c.since, score: 0 }];
  for (const p of list) if (p.turn > c.since) out.push(p);
  if (out[out.length - 1].turn < turn) out.push({ turn, score: c.score });
  else out[out.length - 1].score = c.score;
  return out;
}

/** Çatışmanın iki tarafı arasında biten muharebeler (en yenisi başta). */
export function finishedBattles(c, limit = 8) {
  const side = new Map();
  for (const n of c.attackers) side.set(n.id, 0);
  for (const n of c.defenders) side.set(n.id, 1);
  const out = [];
  for (const b of battles) {
    if (b.turn < c.since) continue;
    const sa = side.get(b.attacker);
    const sd = side.get(b.defender);
    if (sa == null || sd == null || sa === sd) continue;
    out.push(b);
    if (out.length >= limit) break;
  }
  return out;
}
