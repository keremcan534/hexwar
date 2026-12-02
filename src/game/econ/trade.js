// DÜNYA TİCARETİ — kaynak başına tek fiyat, ikili akış (TASARIM.md §4).
//
// İhracat yalnız FAZLADIR ve ticaret yasasının izin verdiği pay kadardır;
// ithalat açığı kendiliğinden kapatmaya çalışır, kalkınma fonu yettiği sürece
// (ödeme ve gelir fona yazılır: ithalat kalkınmadan, ihracat kalkınmaya). Akış
// ikili kurulur çünkü üç mekanik "kimden" sorusunu ister: ambargo (o çiftle
// ticaret yok), abluka (deniz yolu kesilir) ve bağımlılık (açığın yarısından
// fazlası tek ülkeden).
//
// Dağıtım orantılıdır: ithalatçının talebi, ulaşabildiği ihracatçılara
// teklifleri oranında bölünür; teklifini aşan talep gören ihracatçı herkesi
// aynı oranda keser. İki tur yapılır ki bir yerde boşta kalan teklif ötekinin
// karşılanmamış talebine gitsin.

import { FUND_FLOOR_WEEKS, RESOURCES, RESOURCE_IDS, TRADE } from './defs.js';
import { lawOption } from '../laws.js';
import { mod } from '../modifiers.js';
import { settle } from '../treasury.js';
import { deed, noteDiplomacy, tradePactPairs } from '../relations.js';
import { TRADE_PACT } from '../dipDefs.js';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

export function ensureMarket(world) {
  world.market ??= {};
  const market = world.market;
  market.prices ??= {};
  market.history ??= {};
  market.volume ??= {};
  market.offered ??= {};
  market.wanted ??= {};
  for (const id of RESOURCE_IDS) {
    if (!Number.isFinite(market.prices[id])) market.prices[id] = RESOURCES[id].price;
    market.history[id] ??= [];
    market.volume[id] ??= 0;
    market.offered[id] ??= 0;
    market.wanted[id] ??= 0;
  }
  return market;
}

export function priceOf(world, id) {
  return world.market?.prices?.[id] ?? RESOURCES[id]?.price ?? 1;
}

/**
 * Bir kaynak biriminin ulusa değeri (IC): kullandığı kaynakta dünya fiyatı,
 * kullanmadığında dünyanın talep payı kadar (satılabildiği oranda).
 */
export function resourceValue(world, nation, id) {
  const used = (nation.economy?.resources?.[id]?.need ?? 0) > 0.01;
  const balance = world.market?.balance?.[id] ?? 1;
  return priceOf(world, id) * (used ? 1 : Math.max(0, Math.min(1, balance)));
}

/** Çift arasında ambargo var mı (iki yönden biri yeter)? */
export function embargoed(world, a, b) {
  const na = world.nations[a];
  const nb = world.nations[b];
  return Boolean(na?.embargoes?.includes(b) || nb?.embargoes?.includes(a));
}

/** Ambargo koyar/kaldırır. SG bedeli ve kural politics/diplomasi katmanında. */
export function setEmbargo(nation, targetId, on) {
  nation.embargoes = (nation.embargoes ?? []).filter((id) => id !== targetId);
  if (on) nation.embargoes.push(targetId);
}

/**
 * AMBARGO — oyuncunun aracı (DIP-06). Eskiden SG kesintisi arayüz
 * katmanındaydı (TASARIM ilke 2'ye aykırı) ve hedef hiçbir şey duymuyordu;
 * şimdi bedel burada ve acısı hedefin ilişki defterine yazılır (−20). YZ
 * ambargo kullanmaz: okuyan bir sistem yok (TASARIM §4/§15 düzeltildi).
 */
export const EMBARGO_POWER = 25;

export function embargoBlockers(world, me, other) {
  const out = [];
  if (!other?.alive || other.id === me.id) return ['Not a valid target'];
  if (embargoed(world, me.id, other.id) && (me.embargoes ?? []).includes(other.id)) return ['Already under embargo'];
  if ((me.power ?? 0) < EMBARGO_POWER) out.push(`Needs ${EMBARGO_POWER} political power`);
  return out;
}

export function declareEmbargo(game, me, otherId) {
  const world = game.world;
  const other = world.nations[otherId];
  if (embargoBlockers(world, me, other).length) return false;
  me.power -= EMBARGO_POWER;
  setEmbargo(me, otherId, true);
  const turn = game.turns?.turn ?? world.turn ?? 0;
  deed(world, otherId, me.id, 'embargoed_us', turn);
  noteDiplomacy(game, {
    tier: 1, title: `${me.name} embargoes ${other.name}`, actors: [me.id, otherId], key: `embargo:${me.id}:${otherId}`,
  });
  game.turns?.addLog?.(`Embargo declared on ${other.name}. They will remember it (relations −20).`, { kind: 'POLITICS' });
  return true;
}

/** Ambargoyu kaldır: bedava; kayıt defterde kendi hızıyla söner. */
export function liftEmbargo(game, me, otherId) {
  if (!(me.embargoes ?? []).includes(otherId)) return false;
  setEmbargo(me, otherId, false);
  return true;
}

/**
 * ABLUKA deniz hâkimiyetinden okunur (navy.js): kıyı province'i başına
 * düşmanın değdiği denizdeki hâkimiyet payı × kapsam; ulusun ortalaması
 * deniz ticaretini o oranda keser. Eski kural "2 hex yakındaki herhangi bir
 * düşman gemisi"ydi: tek yaralı gemi bütün kıyıyı kapatıyordu ve savunanın
 * filosu buna itiraz edemiyordu. Haftada bir, ekonomi başında (donanma
 * fazından sonra).
 */
export function computeBlockades(world) {
  const coastal = new Array(world.nations.length).fill(0);
  for (const province of world.provinces ?? []) {
    if (province.owner >= 0 && province.coastal) coastal[province.owner]++;
  }
  const naval = world.navyState?.blockade ?? [];
  for (const nation of world.nations) {
    if (!nation.economy) continue;
    nation.economy.coastal = coastal[nation.id] > 0;
    nation.economy.blockade = coastal[nation.id] ? Math.max(0, Math.min(1, naval[nation.id] ?? 0)) : 0;
  }
}

/**
 * Çiftin yol katsayısı: kara komşusu 1; deniz (1-abluka)² × yol katsayısı
 * (seaLanes: aradaki düşman denizi ve denizaltı akını); yol yoksa 0.
 * `lane` ayrı döner: kesilen yük panel için sayılır.
 */
function routeFactor(world, a, b) {
  if (world.contacts?.[a]?.[b] > 0) return { route: 1, base: 1, lane: 1, sea: false };
  const ea = world.nations[a].economy;
  const eb = world.nations[b].economy;
  if (!ea?.coastal || !eb?.coastal) return { route: 0, base: 0, lane: 1, sea: false };
  const base = (1 - (ea.blockade ?? 0)) * (1 - (eb.blockade ?? 0));
  const n = world.nations.length;
  const lane = world.navyState?.laneFactor?.get(a < b ? a * n + b : b * n + a) ?? 1;
  return { route: base * lane, base, lane, sea: true };
}

/**
 * Haftalık ticaret. Her ulusun `economy.resources[id]` kaydında `offered`
 * (ihraç teklifi) ve `wanted` (ithalat talebi) hazır olmalı. Akışı kurar,
 * altını öder, `imported`/`exported`/`topPartner`/`topShare` yazar, fiyatları
 * günceller. Determinizm: uluslar id sırasıyla, kaynaklar tablo sırasıyla.
 */
export function clearTrade(world, turn) {
  const market = ensureMarket(world);
  const nations = world.nations.filter((n) => n.alive && n.economy?.resources);
  const n = world.nations.length;
  // Çift başına yol, haftada bir: iç döngü kaynak × geçiş × çift kez sorar.
  const routes = new Map();
  const routeOf = (a, b) => {
    const key = a * n + b;
    let row = routes.get(key);
    if (!row) routes.set(key, (row = routeFactor(world, a, b)));
    return row;
  };
  // Deniz akışı (çift → {value, lost}, IC): deniz haritası yolları çizer,
  // panel kesilen payı yazar (seaLanes.seaLaneView). Türetilmiştir.
  const seaFlows = new Map();
  // flows[r][i][e]: kaynak r'de i'nin e'den aldığı (seyrek: Map).
  const flowsByRes = {};
  // İHRACAT ÇEKİCİLİĞİ (yasa, teknoloji, danışman, olay 'exportIncome'):
  // eskiden ihracatçıya ithalatçının ödediğinin ×1.15-1.58'ini ödüyordu —
  // ticaret her hafta yoktan para yaratıyordu (dünya gelirinin %4-5'i,
  // ithalat harcamasının %53-58'i; ölçüldü) ve büyük ihracatçı oyuncu hiç eksiye
  // düşmüyordu. TASARIM §17: ticaret miktarda VE parada denk kapanır. Çarpan
  // artık alıcı sırasında AĞIRLIKTIR: çekici satıcı talebin daha büyük payını
  // alır, ama sattığı malın parasını alıcı öder — fazlası değil.
  const appeal = new Float64Array(n);
  for (const nation of nations) {
    appeal[nation.id] = Math.max(0.1,
      (lawOption(nation, 'trade').exportIncome ?? 1) * (1 + mod(nation, 'exportIncome')));
  }
  // TİCARET ANTLAŞMASI (TASARIM §21): ortağın teklifi alıcı sırasında
  // PREFERENCE katıyla tartılır ve yasa payının üstündeki fazlası yalnız ortağa
  // açılır (aşağıdaki antlaşma geçişi). Antlaşma yoksa `pacts` null, ağırlık
  // 1 (× 1 kayan noktada tamdır): takas bayt bayt eskisi.
  const pacts = tradePactPairs(world, turn);
  const prefer = (i, e) => (pacts?.has(i * n + e) ? TRADE_PACT.PREFERENCE : 1);
  for (const id of RESOURCE_IDS) {
    const offers = new Float64Array(n);
    const wants = new Float64Array(n);
    let offeredTotal = 0;
    let wantedTotal = 0;
    for (const nation of nations) {
      const record = nation.economy.resources[id];
      offers[nation.id] = Math.max(0, record.offered);
      wants[nation.id] = Math.max(0, record.wanted);
      offeredTotal += offers[nation.id];
      wantedTotal += wants[nation.id];
    }
    market.offered[id] = offeredTotal;
    market.wanted[id] = wantedTotal;
    const flows = new Map();
    const addFlow = (i, e, amount) => {
      if (!(amount > 0)) return;
      let row = flows.get(i);
      if (!row) flows.set(i, (row = new Map()));
      row.set(e, (row.get(e) ?? 0) + amount);
    };
    if (offeredTotal > 0 && wantedTotal > 0) {
      for (let pass = 0; pass < 2; pass++) {
        // Talep payları: i'nin e'ye düşen talebi (teklif oranında).
        const asked = new Float64Array(n);
        const plan = [];
        for (const importer of nations) {
          const i = importer.id;
          if (!(wants[i] > 1e-9)) continue;
          let reach = 0;
          const options = [];
          for (const exporter of nations) {
            const e = exporter.id;
            if (e === i || !(offers[e] > 1e-9)) continue;
            if (world.relations?.[i]?.[e]?.state === 'war') continue;
            if (embargoed(world, i, e)) continue;
            const route = routeOf(i, e);
            if (route.route <= 0) continue;
            const weight = prefer(i, e);
            options.push({ e, route, weight });
            reach += offers[e] * appeal[e] * weight;
          }
          if (!(reach > 0)) continue;
          for (const option of options) {
            const share = wants[i] * offers[option.e] * appeal[option.e] * option.weight / reach;
            asked[option.e] += share;
            plan.push({ i, e: option.e, share, route: option.route });
          }
        }
        const fill = new Float64Array(n);
        for (let e = 0; e < n; e++) fill[e] = asked[e] > 0 ? Math.min(1, offers[e] / asked[e]) : 0;
        const usedOffer = new Float64Array(n);
        const gotWant = new Float64Array(n);
        for (const step of plan) {
          // Deniz yolu ablukayla kesilir: ithalatçı daha azını alır, ihracatçı
          // daha azını satar (mal yolda kalmaz, hiç yüklenmez).
          const amount = step.share * fill[step.e] * step.route.route;
          addFlow(step.i, step.e, amount);
          usedOffer[step.e] += amount;
          gotWant[step.i] += amount;
          if (step.route.sea) {
            const key = step.i < step.e ? step.i * n + step.e : step.e * n + step.i;
            const row = seaFlows.get(key) ?? { value: 0, lost: 0 };
            const price = market.prices[id];
            row.value += amount * price;
            row.lost += step.share * fill[step.e] * step.route.base * (1 - step.route.lane) * price;
            seaFlows.set(key, row);
          }
        }
        for (let k = 0; k < n; k++) {
          offers[k] = Math.max(0, offers[k] - usedOffer[k]);
          wants[k] = Math.max(0, wants[k] - gotWant[k]);
        }
      }
    }
    // ANTLAŞMA GEÇİŞİ: ortağın kalan açığı, ihracatçının yasa payında tuttuğu
    // fazladan (fazla − teklif) karşılanır. Korumacı ülke de ortağına satar.
    if (pacts && wantedTotal > 0) {
      const reserve = new Float64Array(n);
      for (const nation of nations) {
        const record = nation.economy.resources[id];
        const surplus = (record.produced ?? 0) - (record.need ?? 0);
        reserve[nation.id] = surplus > 0 ? Math.max(0, surplus - Math.max(0, record.offered)) * TRADE_PACT.RESERVE : 0;
      }
      const asked = new Float64Array(n);
      const plan = [];
      for (const importer of nations) {
        const i = importer.id;
        if (!(wants[i] > 1e-9)) continue;
        let reach = 0;
        const options = [];
        for (const exporter of nations) {
          const e = exporter.id;
          if (e === i || !(reserve[e] > 1e-9) || !pacts.has(i * n + e)) continue;
          if (world.relations?.[i]?.[e]?.state === 'war') continue;
          if (embargoed(world, i, e)) continue;
          const route = routeOf(i, e);
          if (route.route <= 0) continue;
          options.push({ e, route });
          reach += reserve[e];
        }
        if (!(reach > 0)) continue;
        for (const option of options) {
          const share = wants[i] * reserve[option.e] / reach;
          asked[option.e] += share;
          plan.push({ i, e: option.e, share, route: option.route });
        }
      }
      for (const step of plan) {
        const fill = Math.min(1, reserve[step.e] / asked[step.e]);
        const amount = step.share * fill * step.route.route;
        addFlow(step.i, step.e, amount);
        wants[step.i] = Math.max(0, wants[step.i] - amount);
        if (step.route.sea) {
          const key = step.i < step.e ? step.i * n + step.e : step.e * n + step.i;
          const row = seaFlows.get(key) ?? { value: 0, lost: 0 };
          const price = market.prices[id];
          row.value += amount * price;
          row.lost += step.share * fill * step.route.base * (1 - step.route.lane) * price;
          seaFlows.set(key, row);
        }
      }
    }
    flowsByRes[id] = flows;

    // FİYAT DÜNYA DENGESİNDEN: (dünya ihtiyacı ÷ dünya üretimi)^1.5, bant içinde,
    // haftada %10 yaklaşır. İlk sürüm takas tekliflerine bakıyordu
    // (√talep/teklif) ve dünya fazlası %11 olan gıdada bile fiyat hep
    // tabandaydı (audit:econ): takasa yalnız açıklar girdiği için oran
    // kıtlığı değil takasın darlığını ölçüyordu.
    let produced = 0;
    let need = 0;
    for (const nation of nations) {
      produced += nation.economy.resources[id].produced;
      need += nation.economy.resources[id].need;
    }
    const balance = produced > 0 ? need / produced : (need > 0 ? TRADE.maxPrice : 1);
    market.balance ??= {};
    market.balance[id] = balance;
    // Üs 1.5: kare, %26 dünya fazlasında bile fiyatı tabana çakıyordu.
    const target = RESOURCES[id].price * clamp(balance ** 1.5, TRADE.minPrice, TRADE.maxPrice);
    market.prices[id] += (target - market.prices[id]) * TRADE.priceSpeed;
  }

  // Ödeme: ithalatçının bütçesi (fon + tabana kalan pay) yetmezse BÜTÜN
  // alımları aynı oranda kısılır; ihracatçı da o kadar az satar.
  const costOf = new Float64Array(n);
  for (const id of RESOURCE_IDS) {
    for (const [i, row] of flowsByRes[id]) {
      const importer = world.nations[i];
      const mult = lawOption(importer, 'trade').importCost * Math.max(0.5, 1 + mod(importer, 'importCost'));
      for (const amount of row.values()) costOf[i] += amount * market.prices[id] * mult;
    }
  }
  const scale = new Float64Array(n).fill(1);
  for (const nation of nations) {
    const cost = costOf[nation.id];
    if (!(cost > 0)) continue;
    const budget = importBudget(nation);
    if (cost > budget) scale[nation.id] = budget > 0 ? budget / cost : 0;
  }

  for (const nation of nations) {
    // Bu haftanın takasına katıldı: aynı hafta elense de kaydı denetimde
    // sayılır (korunum dünya toplamıyla sınanır).
    nation.economy.tradeTurn = turn;
    for (const id of RESOURCE_IDS) {
      const record = nation.economy.resources[id];
      record.imported = 0;
      record.exported = 0;
      record.topPartner = -1;
      record.topShare = 0;
      record.price = market.prices[id];
    }
  }
  for (const id of RESOURCE_IDS) {
    let volume = 0;
    for (const [i, row] of flowsByRes[id]) {
      const importer = world.nations[i];
      const record = importer.economy.resources[id];
      const mult = lawOption(importer, 'trade').importCost * Math.max(0.5, 1 + mod(importer, 'importCost'));
      let top = 0;
      for (const [e, raw] of row) {
        const amount = raw * scale[i];
        if (!(amount > 0)) continue;
        const exporter = world.nations[e];
        const price = market.prices[id];
        // Para korunur: ihracatçı ithalatçının ödediğini alır, bir kuruş fazla
        // değil (ithalat yasası/indirimi fiyatı iki taraf için birlikte değiştirir).
        const paid = amount * price * mult;
        settle(importer, 'imports', -paid);
        settle(exporter, 'exports', paid);
        record.imported += amount;
        exporter.economy.resources[id].exported += amount;
        volume += amount;
        if (amount > top) {
          top = amount;
          record.topPartner = e;
        }
      }
      record.topShare = record.need > 0 ? top / record.need : 0;
    }
    market.volume[id] = volume;
    const history = market.history[id];
    history.push(Number(market.prices[id].toFixed(3)));
    if (history.length > 52) history.shift();
  }
  if (world.navyState) world.navyState.flows = seaFlows;
}

/**
 * İthalat bütçesi: kalkınma fonunun tabanına kalan pay (fon eksiye
 * haftalık çıktının FUND_FLOOR_WEEKS katı kadar inebilir). Tabana dayanan
 * ülke ithalat yapamaz: açığı kıtlık olarak yaşar.
 */
export function importBudget(nation) {
  return Math.max(0, (nation.fund ?? 0) + FUND_FLOOR_WEEKS * Math.max(0, nation.economy?.outputAvg ?? 0));
}
