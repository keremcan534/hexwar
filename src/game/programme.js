// PARTİ PROGRAMI — yetki, kademe, kalıcı reform, YZ ve ekranın dökümü (TASARIM §20).
// Veri programmeDefs.js'tedir. Durum `nation.politics.programme` içinde (kayıt
// politics'i bütün yazar; sürüm 28 kalır, alan yoksa ağaç boştur):
//
//   bank  { parti: yetki }      harcanmamış puan, partinin kendi kasası
//   ranks { düğüm: kademe }     alınmış kademeler (parti iktidardan düşse de durur)
//
// Kapı tek: oyuncu, AUTO kabinesi ve YZ `adoptReform`dan geçer.

import { INCUMBENCY, PARTIES, incumbencyOf } from './politics.js';
import { describeEffects, refreshModifiers, registerModifierSource } from './modifiers.js';
import {
  MANDATE, NODES, PROGRAMME_AI, ROW_POINTS, SECTIONS, SECTION_IDS, SECTION_TOTAL,
} from './programmeDefs.js';

const turnOf = (game) => game.turns?.turn ?? game.world?.turn ?? 0;

/** Kasa yoksa null: ağaç kapalı koşuda (PROGRAMME_ARMS=none) hiç kurulmaz. */
export function programmeOf(nation) {
  return nation?.politics?.programme ?? null;
}

function ensureProgramme(nation) {
  const politics = nation.politics;
  if (!politics) return null;
  if (!politics.programme) {
    politics.programme = { bank: {}, ranks: {} };
    // İlk hükûmet programını elinde yetkiyle kurar: ağaç ilk haftadan oynanır.
    const ruling = politics.ruling;
    if (PROGRAMME_AI[ruling]) politics.programme.bank[ruling] = MANDATE.START;
  }
  const programme = politics.programme;
  programme.bank ??= {};
  programme.ranks ??= {};
  return programme;
}

export const rankOf = (nation, nodeId) => programmeOf(nation)?.ranks?.[nodeId] ?? 0;

/** Bir bölüme harcanmış puan (satır kapısı bunu okur). */
export function spentIn(nation, party) {
  const ranks = programmeOf(nation)?.ranks;
  if (!ranks) return 0;
  let sum = 0;
  for (const node of SECTIONS[party].nodes) sum += ranks[node.id] ?? 0;
  return sum;
}

/** Haftalık yetki ve dökümü (ekran ve motor aynı sayıyı okur). */
export function mandateRate(nation) {
  const politics = nation?.politics;
  const ruling = politics?.ruling;
  if (!ruling || !PROGRAMME_AI[ruling]) return { weekly: 0, support: 0, ruling, complete: false };
  const support = Math.max(0, Math.min(1, (politics.support?.[ruling] ?? 0) / 100));
  const complete = spentIn(nation, ruling) >= SECTION_TOTAL[ruling];
  return {
    weekly: complete ? 0 : MANDATE.RATE * (MANDATE.FLOOR + support),
    support, ruling, complete,
  };
}

/** Haftalık giriş: yalnız hükûmetteki parti yazar (siyaset evresinden sonra). */
export function runProgramme(game) {
  for (const nation of game.world.nations) {
    if (!nation.alive || !nation.politics) continue;
    const ruling = nation.politics.ruling;
    if (!PROGRAMME_AI[ruling]) continue;
    const programme = ensureProgramme(nation);
    const { weekly } = mandateRate(nation);
    // Kasa bölümde kalan kademe kadar dolar: bitmiş programın yetkisi yoktur.
    const room = SECTION_TOTAL[ruling] - spentIn(nation, ruling);
    programme.bank[ruling] = Math.min(room, (programme.bank[ruling] ?? 0) + weekly);
  }
}

/** Düğümün kapıları (boş dizi = alınabilir). Ekran bunları aynen basar. */
export function adoptBlockers(nation, nodeId) {
  const node = NODES[nodeId];
  if (!node) return ['Unknown reform'];
  const rank = rankOf(nation, nodeId);
  if (rank >= node.max) return ['Fully adopted'];
  const out = [];
  const party = PARTIES[node.party];
  if (nation.politics?.ruling !== node.party) out.push(`Only while the ${party.name} govern`);
  const spent = spentIn(nation, node.party);
  const need = node.row * ROW_POINTS;
  if (spent < need) out.push(`Needs ${need} reforms in the ${party.name}' programme (${spent} so far)`);
  if (node.req) {
    const req = NODES[node.req];
    if (rankOf(nation, node.req) < req.max) out.push(`Needs ${req.name} in full`);
  }
  const bank = programmeOf(nation)?.bank?.[node.party] ?? 0;
  if (bank < 1) out.push('Needs 1 mandate');
  return out;
}

/** Tek kapı: bir kademe al. Oyuncuya günlük satırı yazılır. */
export function adoptReform(game, nation, nodeId, { log = true } = {}) {
  if (adoptBlockers(nation, nodeId).length) return false;
  const node = NODES[nodeId];
  const programme = ensureProgramme(nation);
  programme.bank[node.party] -= 1;
  programme.ranks[nodeId] = (programme.ranks[nodeId] ?? 0) + 1;
  refreshModifiers(nation, turnOf(game));
  if (log && nation.id === game.turns?.playerNation) {
    const rank = programme.ranks[nodeId];
    game.turns.addLog(`Programme: ${node.name}${node.max > 1 ? ` (${rank}/${node.max})` : ''} adopted.`, { kind: 'POLITICS' });
  }
  game.emit?.('politics', nation.id);
  return true;
}

/**
 * Değiştirici kaynağı: hükûmetteki partinin programı (bölüm başına tek satır,
 * döküm "Conservatives' programme" der) ve bütün bölümlerin yasalaşmış düğümleri.
 */
registerModifierSource((nation) => {
  const ranks = programmeOf(nation)?.ranks;
  if (!ranks) return [];
  const ruling = nation.politics.ruling;
  const active = {};
  const enshrined = {};
  for (const party of SECTION_IDS) {
    for (const node of SECTIONS[party].nodes) {
      const rank = ranks[node.id] ?? 0;
      if (!rank) continue;
      const into = node.enshrined ? enshrined : party === ruling ? active : null;
      if (!into) continue;
      for (const [key, value] of Object.entries(node.effects)) into[key] = (into[key] ?? 0) + value * rank;
    }
  }
  const out = [];
  if (Object.keys(active).length) out.push({ label: `${PARTIES[ruling]?.name ?? 'Party'}' programme`, effects: active });
  if (Object.keys(enshrined).length) out.push({ label: 'Enshrined reforms', effects: enshrined });
  return out;
});

// ------------------------------------------------------------------- YZ ---

/**
 * YZ ve AUTO kabinesi: elde yetki varsa en iyi düğüm. Kişilik (focus) kendi
 * damarını, savaş orduyu öne alır; başlanmış düğüm bitirilir, kalıcı düğüm
 * biraz değerlidir. Zarsız ve sıralı: aynı tohum aynı programı yazar.
 * Döner: alınan düğümlerin adları (AUTO notu için).
 */
export function programmeAI(game, nation) {
  const programme = programmeOf(nation);
  const ruling = nation?.politics?.ruling;
  if (!programme || !ruling || !PROGRAMME_AI[ruling] || (programme.bank[ruling] ?? 0) < 1) return [];
  const atWar = (nation.economy?.warFronts ?? 0) > 0;
  const adopted = [];
  for (let guard = 0; guard < 4 && (programme.bank[ruling] ?? 0) >= 1; guard++) {
    let best = null;
    let bestScore = -Infinity;
    SECTIONS[ruling].nodes.forEach((node, index) => {
      if (adoptBlockers(nation, node.id).length) return;
      const score = 1 + (node.tag === nation.focus ? 1.5 : 0) + (atWar && node.tag === 'military' ? 1 : 0)
        + (node.enshrined ? 0.6 : 0) + ((programme.ranks[node.id] ?? 0) > 0 ? 0.4 : 0) - index * 0.01;
      if (score > bestScore) { best = node; bestScore = score; }
    });
    if (!best || !adoptReform(game, nation, best.id, { log: false })) break;
    adopted.push(best.name);
  }
  return adopted;
}

// ---------------------------------------------------------------- DÖKÜM ---

/** Düğümün hâli: tam · alınabilir · yetki bekliyor · kilitli. */
function nodeState(nation, node, blockers) {
  const rank = rankOf(nation, node.id);
  if (rank >= node.max) return 'maxed';
  if (!blockers.length) return 'open';
  // Tek engel yetkiyse düğüm "hazır": puan gelince açılır.
  if (blockers.length === 1 && blockers[0] === 'Needs 1 mandate') return 'ready';
  return 'locked';
}

/** Ekranın modeli: dört bölüm, düğümler, kasa ve hız. Ekran sayı kurmaz. */
export function programmeView(world, nation) {
  const programme = programmeOf(nation);
  const ruling = nation.politics?.ruling ?? null;
  const rate = mandateRate(nation);
  const bank = programme?.bank?.[ruling] ?? 0;
  const sections = SECTION_IDS.map((party) => {
    const section = SECTIONS[party];
    const spent = spentIn(nation, party);
    const governing = party === ruling;
    const nodes = section.nodes.map((node) => {
      const rank = rankOf(nation, node.id);
      const blockers = adoptBlockers(nation, node.id);
      return {
        ...node,
        rank,
        state: nodeState(nation, node, blockers),
        blockers,
        // Etki şu an çalışıyor mu: hükûmetteyken ya da yasalaşmışsa.
        active: rank > 0 && (governing || Boolean(node.enshrined)),
        perRank: describeEffects(node.effects),
        now: rank > 0 ? describeEffects(Object.fromEntries(Object.entries(node.effects).map(([k, v]) => [k, v * rank]))) : [],
        rowNeed: node.row * ROW_POINTS,
      };
    });
    return {
      id: party,
      name: PARTIES[party].name,
      color: PARTIES[party].color,
      pitch: PARTIES[party].pitch,
      motto: section.motto,
      columns: section.columns,
      governing,
      support: nation.politics?.support?.[party] ?? 0,
      platform: describeEffects(PARTIES[party].effects),
      bank: programme?.bank?.[party] ?? 0,
      spent,
      total: SECTION_TOTAL[party],
      enshrinedDone: nodes.filter((node) => node.enshrined && node.rank > 0).length,
      enshrinedTotal: nodes.filter((node) => node.enshrined).length,
      dormant: !governing && nodes.some((node) => node.rank > 0 && !node.enshrined),
      nodes,
    };
  });
  return {
    ruling,
    rulingName: ruling ? PARTIES[ruling]?.name : null,
    // İktidar yıpranması (politics.INCUMBENCY): yıl ve ham destek bedeli.
    incumbency: { ...incumbencyOf(nation, world.turn ?? 0), max: INCUMBENCY.MAX, enabled: INCUMBENCY.enabled },
    bank,
    weekly: rate.weekly,
    perYear: rate.weekly * 52,
    support: rate.support,
    complete: rate.complete,
    weeksToNext: rate.weekly > 0 && bank < 1 ? Math.ceil((1 - (bank % 1)) / rate.weekly) : null,
    rowPoints: ROW_POINTS,
    sections,
    adopted: sections.reduce((sum, s) => sum + s.spent, 0),
    total: sections.reduce((sum, s) => sum + s.total, 0),
  };
}

