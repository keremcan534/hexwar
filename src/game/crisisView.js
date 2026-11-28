// DÜNYA KRİZLERİ — ekranın dökümü (TASARIM §19). Ekran sayı kurmaz; bunu basar.
// Yalnız okur: dünyaya yazmaz, zar çekmez.

import { COUNTERS, CRISIS, CRISIS_KINDS, MIDDLE, RESOLUTIONS, TENSION_STAGES } from './crisisDefs.js';
import {
  backerVerdict, crisisById, crisisKin, crisisWarBlockers, crisesEnabled, hostVerdict, ladderOf,
  mediateBlockers, outcomeText, peopleName, peopleShare, planOf, roleOf, sideBlockers, sideIds, sideStrength, stakeOf,
} from './crises.js';
import { releaseProvincesOf } from './nationBirth.js';
import { regardOf } from './relations.js';

const nameOf = (world, id) => world.nations[id]?.name ?? '?';

/** Gerginliğin kademesi (0-3): kürenin resmi ve adı. */
export function tensionStage(tension) {
  let index = 0;
  for (let i = 0; i < TENSION_STAGES.length; i++) if (tension >= TENSION_STAGES[i].at) index = i;
  return { index, ...TENSION_STAGES[index] };
}

/** Üst çubuğun küresi: gerginlik, kademe, açık kriz sayısı, oyuncunun payı. */
export function globeView(world, playerId) {
  const st = world?.crises;
  const tension = st?.tension ?? 0;
  const open = st?.open ?? [];
  const mine = open.filter((c) => roleOf(c, playerId));
  const urgent = open.find((c) => c.host === playerId || (c.backer === playerId && c.stage === 'showdown')) ?? null;
  return { enabled: crisesEnabled(world), tension, stage: tensionStage(tension), open: open.length, mine: mine.length, urgent: urgent?.id ?? null };
}

function weeksLeft(world, crisis) {
  const turn = world.turn ?? 0;
  if (crisis.stage === 'showdown') return Math.max(0, (crisis.showdownEnds ?? turn) - turn);
  return Math.max(0, crisis.endsAt - turn);
}

const STAGE_NAMES = { joining: 'Taking sides', talks: 'At the table', showdown: 'Showdown' };

function crisisRow(world, crisis, playerId) {
  return {
    id: crisis.id,
    kind: crisis.kind,
    kindName: CRISIS_KINDS[crisis.kind]?.short ?? crisis.kind,
    title: `${nameOf(world, crisis.backer)} vs ${nameOf(world, crisis.host)}`,
    people: peopleName(world, crisis.culture),
    host: crisis.host,
    backer: crisis.backer,
    stage: crisis.closed ? 'closed' : crisis.stage,
    stageName: crisis.closed ? 'Over' : STAGE_NAMES[crisis.stage] ?? crisis.stage,
    weeksLeft: crisis.closed ? 0 : weeksLeft(world, crisis),
    tension: crisis.tension,
    demand: RESOLUTIONS[crisis.demand]?.name ?? '—',
    role: roleOf(crisis, playerId),
    sides: [crisis.pro.length, crisis.con.length],
    outcome: crisis.closed ? outcomeText(world, crisis) : null,
    outcomeKind: crisis.outcome?.kind ?? null,
    closedAt: crisis.closedAt ?? null,
  };
}

/** Ekranın sol sütunu: gerginlik, açık krizler, kıvılcımlar, son kararlar. */
export function crisesOverview(world, playerId) {
  const st = world?.crises ?? null;
  const tension = st?.tension ?? 0;
  const turn = world.turn ?? 0;
  const flashpoints = (st?.flashpoints ?? [])
    .filter((f) => world.nations[f.host]?.alive && !(st.open ?? []).some((c) => c.key === f.key))
    .slice(0, CRISIS.FLASHPOINTS_SHOWN)
    .map((f) => ({
      key: f.key,
      host: f.host,
      hostName: nameOf(world, f.host),
      people: f.kind === 'breakup' ? `${nameOf(world, f.host)}'s peoples` : peopleName(world, f.culture),
      kind: f.kind,
      kindName: CRISIS_KINDS[f.kind]?.short ?? f.kind,
      heat: f.heat,
      rising: f.score > f.heat,
      cooling: (st.cooldown?.[f.key] ?? -Infinity) > turn,
      ripe: f.heat >= CRISIS.OPEN_HEAT,
    }));
  return {
    enabled: crisesEnabled(world),
    tension,
    stage: tensionStage(tension),
    open: (st?.open ?? []).map((c) => crisisRow(world, c, playerId)),
    flashpoints,
    history: (st?.history ?? []).slice(0, 8).map((c) => crisisRow(world, c, playerId)),
    opened: st?.stats?.opened ?? 0,
  };
}

function verdictRows(verdict) {
  return verdict.parts.map((p) => ({ label: p.label, value: p.value }));
}

function sideRows(world, crisis, side, cache) {
  return sideIds(crisis, side).map((id, i) => ({
    id,
    name: nameOf(world, id),
    lead: i === 0,
    alive: Boolean(world.nations[id]?.alive),
    strength: Math.round(cache.get(id) ?? 0),
  }));
}

/** Seçili krizin dosyası: taraflar, masa, oyuncunun kapıları (engelleriyle). */
export function crisisDossier(world, crisisId, playerId) {
  const crisis = crisisById(world, crisisId);
  if (!crisis) return null;
  const me = world.nations[playerId] ?? null;
  const cache = new Map();
  const pro = sideStrength(world, crisis, 'pro', cache);
  const con = sideStrength(world, crisis, 'con', cache);
  const role = roleOf(crisis, playerId);
  const host = world.nations[crisis.host];
  const kin = crisisKin(world, crisis);
  const land = host?.alive ? releaseProvincesOf(world, host, crisis.culture) : [];
  const optionRow = (id, verdict = null) => {
    const plan = planOf(world, crisis, id);
    return {
      id,
      name: RESOLUTIONS[id].name,
      desc: RESOLUTIONS[id].desc,
      harsh: Boolean(RESOLUTIONS[id].harsh),
      give: RESOLUTIONS[id].give,
      provinces: plan.lost.length + plan.gained.length,
      stake: Math.round(stakeOf(world, crisis, id, plan) * 100),
      blockers: plan.blockers,
      verdict: verdict ? verdict(id) : null,
    };
  };
  const hostV = (id) => { const v = hostVerdict(world, crisis, id, cache); return { yes: v.yes, sum: v.sum, parts: verdictRows(v) }; };
  const backerV = (id) => { const v = backerVerdict(world, crisis, id, cache); return { yes: v.yes, sum: v.sum, parts: verdictRows(v) }; };
  const open = !crisis.closed;
  const out = {
    ...crisisRow(world, crisis, playerId),
    kindLong: CRISIS_KINDS[crisis.kind]?.name ?? crisis.kind,
    openedAt: crisis.openedAt,
    joinLeft: Math.max(0, crisis.openedAt + CRISIS.JOIN_WEEKS - (world.turn ?? 0)),
    share: host?.alive && crisis.culture >= 0 ? peopleShare(world, host, crisis.culture) : 0,
    provinces: land.map((p) => p.id),
    kin: kin?.id ?? null,
    pro: sideRows(world, crisis, 'pro', cache),
    con: sideRows(world, crisis, 'con', cache),
    strength: { pro: Math.round(pro), con: Math.round(con), ratio: pro / Math.max(1, con) },
    demandRow: open && crisis.demand ? optionRow(crisis.demand, hostV) : null,
    offerRow: open && crisis.offer ? optionRow(crisis.offer, backerV) : null,
    mediation: open && crisis.mediation ? { mediator: crisis.mediator, name: nameOf(world, crisis.mediator), option: optionRow(crisis.mediation) } : null,
    log: [...crisis.log].reverse(),
    outcome: crisis.outcome ?? null,
    actions: null,
  };
  if (!open || !me?.alive) return out;
  if (role === 'host') {
    out.actions = {
      kind: 'host',
      accept: optionRow(crisis.demand),
      counters: COUNTERS.filter((id) => RESOLUTIONS[id].give < (RESOLUTIONS[crisis.demand]?.give ?? 1))
        .map((id) => optionRow(id, backerV)).filter((row) => !row.blockers.length),
      harsh: ['disperse', 'erase'].map((id) => optionRow(id)),
      stood: Boolean(crisis.hostStand),
      mediation: Boolean(crisis.mediation),
    };
  } else if (role === 'backer') {
    const ladder = ladderOf(world, crisis);
    out.actions = {
      kind: 'backer',
      ladder: ladder.map((id) => optionRow(id, hostV)),
      offer: Boolean(crisis.offer),
      mediation: Boolean(crisis.mediation),
      war: crisisWarBlockers(world, crisis),
      showdown: crisis.stage === 'showdown',
    };
  } else {
    const turn = world.turn ?? 0;
    const options = [...new Set([...(MIDDLE[crisis.kind] ?? []), ...COUNTERS])]
      .filter((id) => RESOLUTIONS[id].give < (RESOLUTIONS[crisis.demand]?.give ?? 1));
    out.actions = {
      kind: role ?? 'third',
      pro: { cost: CRISIS.SUPPORT_COST, blockers: sideBlockers(world, crisis, me, 'pro') },
      con: { cost: CRISIS.SUPPORT_COST, blockers: sideBlockers(world, crisis, me, 'con') },
      regard: { host: Math.round(regardOf(world, playerId, crisis.host, turn)), backer: Math.round(regardOf(world, playerId, crisis.backer, turn)) },
      mediate: {
        cost: CRISIS.MEDIATE_COST,
        options: options.map((id) => ({
          ...optionRow(id),
          host: hostV(id),
          backer: backerV(id),
          blockers: mediateBlockers(world, crisis, me, id),
        })),
      },
    };
  }
  return out;
}

export { RESOLUTIONS, CRISIS };
