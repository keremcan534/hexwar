// Diplomasi: ülkeler arası savaş/barış durumu.
// Herkesin doğuştan savaşta olması haritayı erken mop-up'a çeviriyordu;
// barış varsayılan, savaş bir karar.

import { DIRS } from '../core/hex.js';
import { UNIT_TYPES, armyPower, isMilitia, shipClassOf } from './units.js';
import { noteCasualties } from './politics.js';
import { controllerOf } from './control.js';
import { TIER, announce, remember } from './chronicle.js';
import {
  cbOf, deed, guaranteeOf, isNeutral, markFaithless, napOf, noteDiplomacy, removePair,
} from './relations.js';
import { FAITHLESS, NAP, NEUTRALITY } from './dipDefs.js';
import { addTimedModifier } from './modifiers.js';

export const WAR = 'war';
export const PEACE = 'peace';
/**
 * ÜLTİMATOM: savaş ilan edilmiş ama ordular henüz sınırı geçemez. Vic2'nin
 * "ilan → seferberlik → ilk çatışma" gövdesi. İlan anında savaşa girmek
 * ölçüldü (bully senaryosu, 3 tohum): 2.5-3.4× üstün komşu ilk haftadan
 * saldırıyor, kurbanın ordusu savaş boyunca HİÇ büyümüyordu (3→3 alay). İki
 * tarafa da hazırlık süresi verilir; seferberlik tam bu pencereye sığar
 * (bkz. mobilization.js RAISE_WEEKS).
 */
export const CRISIS = 'crisis';
export const ULTIMATUM_WEEKS = 8;

/**
 * Barış görüşmesi için savaşın en az sürmesi gereken tur sayısı.
 *
 * 8'den 16'ya. Open Beta 3'te ölçüldü: savaşların ORTANCASI 12 hafta, %69'u
 * 16 haftanın altındaydı — oyuncunun 25 savaşının ortalaması 11,4 hafta ve
 * 4 muharebeydi. Bunlar savaş değil baskındı; masa açılana kadar cephe diye
 * bir şey kurulmuyordu. Dört ay, seferberliğin ve ilk kuşatmanın sığdığı
 * asgari gövdedir.
 */
export const MIN_WAR_TURNS = 16;

/**
 * Barıştan sonra yeniden savaş ilan edilemeyen tur sayısı. Ateşkes olmadan
 * barış yapıp ertesi tur yeniden saldırmak serbestti; tempoyu bu tutuyor.
 */
// 40 -> 52: ayni ciftin bir yil icinde yeniden savasmasi kartopunu
// besliyordu (audit:borders).
export const TRUCE_TURNS = 52;

/**
 * Ateşkes, AYNI kurbana tekrarlanan her savaşla uzar.
 *
 * NEDEN: Open Beta 3'te salam taktiği baskın stratejiydi ve ölçüldü — oyuncu
 * aynı komşuya her yıl saldırıp 1-3 küme aldı (Turesh 1855-56-57-58, Kazyldor
 * 1859-60-61-62-64-65), YZ de aynısını yaptı (bir çift 64 yılda 14 kez
 * savaştı). Sabit 40 haftalık ateşkes bir yıllık döngüye tam oturuyordu.
 *
 * Artık ilk savaş 40 hafta, ikincisi 72, üçüncüsü 104... dört yılda tavanlanır.
 * İlk savaşın temposu değişmez; tekrarlayan yağma pahalılaşır.
 */
export const TRUCE_REPEAT_STEP = 0.8;
export const TRUCE_MAX_TURNS = 208;

export function truceLengthFor(repeats) {
  const previous = Math.max(0, (repeats ?? 1) - 1);
  return Math.min(
    TRUCE_MAX_TURNS,
    Math.round(TRUCE_TURNS * (1 + previous * TRUCE_REPEAT_STEP)),
  );
}

/**
 * Simetrik ilişki tablosu: world.relations[a][b] ile [b][a] *aynı* nesnedir.
 * Kopyalarsak bir yönü güncelleyip diğerini unutmak mümkün olur.
 */
export function initRelations(world) {
  const n = world.nations.length;
  world.relations = Array.from({ length: n }, () => new Array(n).fill(null));
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      const rec = { state: PEACE, since: 1 };
      world.relations[a][b] = rec;
      world.relations[b][a] = rec;
    }
  }
}

export function relation(world, a, b) {
  if (a === b) return null;
  return world.relations?.[a]?.[b] ?? null;
}

export function atWar(world, a, b) {
  return relation(world, a, b)?.state === WAR;
}

export function atPeace(world, a, b) {
  return a !== b && !atWar(world, a, b);
}

/** İlan edilmiş ama henüz başlamamış savaş. */
export function inCrisis(world, a, b) {
  return relation(world, a, b)?.state === CRISIS;
}

/** Savaş YA DA ültimatom: ordu hazırlığı isteyen her ilişki. */
export function hostile(world, a, b) {
  const state = relation(world, a, b)?.state;
  return state === WAR || state === CRISIS;
}

/** Ültimatomun bitmesine kaç hafta var; ültimatom yoksa 0. */
export function crisisLeft(world, a, b, turn) {
  const rec = relation(world, a, b);
  if (!rec || rec.state !== CRISIS) return 0;
  return Math.max(0, (rec.warAt ?? 0) - turn);
}

/** Bu ulusla savaşta ya da ültimatomda olan canlı ülkeler. */
export function hostileNations(world, nationId) {
  return world.nations.filter(
    (other) => other.alive && other.id !== nationId && hostile(world, nationId, other.id),
  );
}

function setState(world, a, b, state, turn, extra = {}) {
  const rec = { state, since: turn, ...extra };
  world.relations[a][b] = rec;
  world.relations[b][a] = rec;
}

/**
 * Bu savaşta iki tarafın kaybettiği asker. Kayıt ilişki kaydında durur: savaş
 * ilanı yeni bir kayıt kurduğu için sayaç her savaşta kendiliğinden sıfırlanır
 * ve barıştan sonra geçmiş savaşın kanı yeni savaşa taşınmaz.
 */
export function recordWarCasualties(world, a, b, aLoss, bLoss) {
  const rec = relation(world, a, b);
  if (!rec || rec.state !== WAR) return;
  const losses = rec.losses ?? (rec.losses = {});
  losses[a] = (losses[a] ?? 0) + Math.max(0, aLoss);
  losses[b] = (losses[b] ?? 0) + Math.max(0, bLoss);
  // Kayıp savaş desteğini aşındırır (politics.warSupportBreakdown).
  noteCasualties(world.nations[a], aLoss);
  noteCasualties(world.nations[b], bLoss);
}

/** Savaşın kayıp defteri; savaş yoksa boş. */
export function warLossesOf(world, a, b) {
  return relation(world, a, b)?.losses ?? {};
}

/**
 * `a`nın bu savaştaki en iyi skoru ne zamandır kımıldamıyor?
 *
 * Savaşa bir gövde vermek için gerekli: kazanan taraf cephe hâlâ ilerlerken
 * masaya oturmamalı. Dönen sayı, skorun son anlamlı iyileşmesinden bu yana
 * geçen hafta sayısıdır.
 */
export function recordWarProgress(world, a, b, score) {
  const rec = relation(world, a, b);
  if (!rec || rec.state !== WAR) return 0;
  const turn = world.turn ?? 0;
  const peaks = rec.peaks ?? (rec.peaks = {});
  const entry = peaks[a] ?? (peaks[a] = { best: score, turn });
  // Gürültü eşiği: bir-iki puanlık salınım "ilerleme" sayılmaz.
  if (score > entry.best + 2) {
    entry.best = score;
    entry.turn = turn;
  }
  return Math.max(0, turn - entry.turn);
}

/** Bu ulusa şu an kaç ayrı ülke saldırıyor? Çullanma sınırının ölçütü. */
export function attackerCount(world, nationId) {
  let count = 0;
  for (const other of world.nations) {
    // Ültimatom da sayılır: ilan edilmiş cephe, açılmış cephedir. Sayılmasa
    // çullanma tavanı sekiz haftalık pencerede delinirdi.
    if (other.alive && other.id !== nationId && hostile(world, other.id, nationId)) count++;
  }
  return count;
}

/** Ateşkes sürüyorsa savaş ilan edilemez. */
export function truceLeft(world, a, b, turn) {
  const rec = relation(world, a, b);
  if (!rec || rec.state === WAR) return 0;
  return Math.max(0, (rec.truceUntil ?? 0) - turn);
}

/**
 * Bir ulusa aynı anda binebilecek azami saldırgan — MERKEZÎ TAVAN.
 *
 * NEDEN BURADA: tavan önce yalnız `ai.js`'in hedef seçme döngüsündeydi ve
 * `checkCoalitions` o kapıdan geçmiyordu. Ölçüldü (tohum OB3-1836, tur 755):
 * oyuncu üç cephedeyken koalisyon dördüncüyü ekledi. Kural, kuralı çiğneyecek
 * her yolun ORTAK geçtiği yerde durmalı — o yer burasıdır.
 */
export const MAX_ATTACKERS_ON_TARGET = 3;

/**
 * Oyuncunun İSTEMSİZ taşıyabileceği azami cephe. Kendi ilan ettiği savaşlar
 * bu tavana takılmaz: oyuncu kendi mezarını kazabilir, ama dünya oyuncuyu
 * haberi olmadan dört cepheye sokamaz.
 */
export const MAX_PLAYER_INVOLUNTARY_FRONTS = 2;

/**
 * SAVAŞ GEREKÇESİ — Siyasi Güç bedeli. Kendi halkımızın yaşadığı ya da
 * talep ettiğimiz (gündem "Soydaşları getir") province'i tutan ülkeye
 * savaş ucuzdur; sebepsiz saldırı pahalıdır. Müttefik çağrısı, koalisyon ve
 * isyan bedelsizdir (seçim değil yükümlülük).
 */
export const WAR_COST = { justified: 20, unjustified: 60 };

export function hasClaimOn(world, a, b) {
  const nation = world.nations[a];
  if (!nation) return false;
  const claims = new Set(nation.claims ?? []);
  for (const province of world.provinces ?? []) {
    if (province.owner !== b) continue;
    if (claims.has(province.id)) return true;
    if (province.culture === nation.culture || province.homeland === nation.culture) return true;
  }
  return false;
}

export function warDeclarationCost(world, a, b, reason = null) {
  if (reason === 'alliance' || reason === 'coalition' || reason === 'independence' || reason === 'crisis') return 0;
  const na = world.nations[a];
  // Reddedilen talebin gerekçesi (pacts.issueDemand) savaşı bedava yapar:
  // bedel talebin kendisinde ödendi.
  if (reason === 'demand' && cbOf(na, b, world.turn ?? 0)) return 0;
  // Elle ilan edilen rakip haklı bir hedeftir (yalnız oyuncu ilan eder;
  // YZ'nin bedelleri değişmez).
  if (na?.rivalChosen != null && na.rivalId === b) return WAR_COST.justified;
  return hasClaimOn(world, a, b) ? WAR_COST.justified : WAR_COST.unjustified;
}

/** `vassalId`nin efendisi (yoksa -1). Vassal anlaşması yalnız vassalın listesinde durur. */
export function overlordOf(world, vassalId, turn = world.turn ?? 0) {
  const treaty = (world.nations[vassalId]?.treaties ?? []).find(
    (t) => t.type === 'VASSALIZE' && (t.until ?? Infinity) > turn,
  );
  return treaty ? treaty.partner : -1;
}

/**
 * Savaş ilanını ne engelliyor? declareWar'ın ilan edenden bağımsız kapıları
 * (ateşkes, bağ, bedel, çullanma tavanı) burada tek yerde; ekran aynı listeyi
 * gösterir. Önce düğme etkin görünüp ilan SESSİZCE reddediliyordu (Kerem
 * 2026-10-15: "Ravoya'ya savaş ilan edemiyorum" — Ravoya onun vassalıydı).
 */
export function warBlockers(world, a, b, turn = world.turn ?? 0, reason = null, options = {}) {
  const out = [];
  const na = world.nations[a];
  const nb = world.nations[b];
  if (!na || !nb || a === b) return ['No such nation'];
  if (hostile(world, a, b)) return ['Already at war or under ultimatum'];
  const truce = truceLeft(world, a, b, turn);
  // Bağımsızlık savaşı ateşkese takılmaz: vassalı doğuran barışın ateşkesidir.
  if (truce > 0 && reason !== 'independence') out.push(`Truce: ${truce} more weeks`);
  const allied = (n, pid) => (n.treaties ?? []).some((t) => t.type === 'ALLIANCE' && t.partner === pid
    && (t.until ?? Infinity) > turn);
  if (allied(na, b) || allied(nb, a)) out.push('We are allied: break the alliance first');
  if (overlordOf(world, b, turn) === a) out.push(`${nb.name} is our vassal: release or annex them instead`);
  if (overlordOf(world, a, turn) === b) out.push(`${nb.name} is our overlord`);
  // PAKT bağlar: yalnız oyuncunun onaylı Savaş tıkı (allowBreach, fiyatlı
  // ihlal) ve dostu savunma çağrısı ('alliance', pakt ihlalsiz biter) geçer.
  const pact = napOf(na, b, turn);
  if (pact && reason !== 'alliance' && options.allowBreach !== true) {
    out.push(`Non-aggression pact with ${nb.name}: ${Math.max(0, (pact.until ?? turn) - turn)} more weeks`);
  }
  // Tarafsız devlet saldırı savaşı açmaz (TASARIM §21); bağımsızlık ve çağrı hariç.
  if (isNeutral(na) && reason !== 'alliance' && reason !== 'independence') out.push('We are neutral: renounce neutrality first');
  if (guaranteeOf(na, b)) out.push('We guarantee their independence: revoke the guarantee first');
  if (guaranteeOf(nb, a)) out.push(`${nb.name} guarantees our independence`);
  const cost = warDeclarationCost(world, a, b, reason);
  if (cost > 0 && (na.power ?? 0) < cost) out.push(`Needs ${cost} political power (have ${Math.floor(na.power ?? 0)})`);
  if (attackerCount(world, b) >= MAX_ATTACKERS_ON_TARGET) {
    out.push(`${MAX_ATTACKERS_ON_TARGET} nations are already at war with them`);
  }
  return out;
}

/**
 * Savaş ilanı. `manual: true` yalnız OYUNCUNUN kendi kararı için geçilir;
 * YZ ve koalisyon bu bayrağı asla kullanmaz.
 *
 * Buradaki üç kapı nihai kapılardır — `ai.js`'teki kontroller ucuz erken
 * çıkışlardır, güvenlik onlara emanet değildir.
 */
export function declareWar(game, a, b, options = {}) {
  const world = game.world;
  const manual = options.manual === true;
  // Ateşkes, ittifak/vassal bağı, bedel ve çullanma tavanı tek listede
  // (warBlockers); ekran aynı listeyi gösterir. Bağlı çift arasında ilan YOK
  // — önce bozmak gerekir (VASSALIZE kartının "kalıcı barış" vaadi bu kapıya
  // kadar SAHTEYDİ: hiçbir şey barış tarafını uygulamıyordu, yalnız haracı).
  const reason = options.reason ?? null;
  if (warBlockers(world, a, b, game.turns.turn, reason, { allowBreach: options.allowBreach === true }).length) return false;
  const cost = warDeclarationCost(world, a, b, reason);

  const player = game.turns?.playerNation;
  // 1) Oyuncu ADINA otomatik savaş ilan edilemez. Koalisyon oyuncuya KARŞI
  //    kurulabilir; oyuncuyu üye yapamaz.
  //    TEK ISTISNA: oyuncu diplomasiyi KENDI ELIYLE devrettiyse (AUTO ON,
  //    bkz. delegation.js) disisleri bakanligi onun adina ilan verebilir.
  //    Bayrak ayri tutuldu — `manual` "oyuncu dugmeye basti" demektir ve iki
  //    yolun karistirilmasi izni sessizce genisletirdi.
  if (a === player && !manual && options.delegated !== true) return false;
  // 2) Çullanma tavanı (hiçbir ulusun üstüne üçten fazla saldırgan binmez)
  //    warBlockers'ta. 3) Oyuncuya istemsiz açılan cephe sayısı ayrıca dardır.
  if (b === player && !manual
    && attackerCount(world, player) >= MAX_PLAYER_INVOLUNTARY_FRONTS) return false;

  // PAKT: dostu savunma çağrısı paktı ihlalsiz bitirir (pakt dostlarımıza
  // saldırmayı hiç kapsamadı); kapıdan geçen başka her ilan onaylı bir
  // ihlaldir ve faturası burada kesilir (şartname §7.4).
  breakPactOnDeclaration(game, a, b, reason);
  violateNeutrality(game, a, b, reason);

  if (cost > 0) world.nations[a].power -= cost;
  // Kaçıncı savaş: ateşkes uzunluğu buna bakar, o yüzden barış kaydından
  // savaş kaydına taşınmalı (setState yeni bir nesne kurar).
  const wars = (relation(world, a, b)?.wars ?? 0) + 1;
  // İlan savaşı BAŞLATMAZ, ültimatomu başlatır: ordular ULTIMATUM_WEEKS
  // boyunca sınırı geçemez, iki taraf da seferber olabilir. Çağrıyla açılan
  // savaş (müttefik) saldırganla aynı takvime biner ki cephe birlikte açılsın.
  const warAt = options.reason === 'alliance' && Number.isFinite(options.warAt)
    ? options.warAt
    : game.turns.turn + ULTIMATUM_WEEKS;
  // SALDIRGAN: müttefik çağrısında savaşı İLAN EDEN (a, savunanın müttefiki)
  // saldırgan DEĞİLDİR; asıl saldırgan b'dir. Eskiden `aggressor: a`
  // yazılıyordu: savunmaya gelen müttefik "saldırgan" kayıtlanıyor, işgal
  // şöhretini o ödüyor, asıl saldırganın işgali bedava kalıyor, savaş desteği
  // de ters dönüyordu ("War of aggression" / "Defending the homeland").
  setState(world, a, b, CRISIS, game.turns.turn, {
    wars, warAt, reason: options.reason ?? null, aggressor: options.reason === 'alliance' ? b : a,
  });
  // SAVAS HEDEFI. Bir savasin NEDEN acildigi hicbir yerde yazmiyordu; masada
  // "ne istiyordum?" sorusunun cevabi yoktu. Hedef kume ilan aninda saklanir
  // ve baris masasinda birinci sirada gosterilir (bkz. peace.js warGoalOf).
  // Alan burada yaziliyor cunku peace.js bu dosyayi import ediyor -- ters
  // yon dongu olurdu. peace.js yalnizca OKUR.
  if (options.goal != null) {
    const rec = relation(world, a, b);
    if (rec) (rec.goals ??= {})[a] = options.goal;
  }
  remember(world.nations[a], game.turns.turn, 'war_with', b);
  remember(world.nations[b], game.turns.turn, 'war_with', a);
  // Saldırıya uğrayan saldırganı hatırlar. Çağrıya gelen, koalisyon üyesi ve
  // kopan vassal "saldırdı" sayılmaz: onların ilanı bir yükümlülüğün ya da
  // bir hareketin sonucudur.
  if (reason === null || reason === 'crisis' || reason === 'demand') {
    deed(world, b, a, 'attacked_us', game.turns.turn);
  }
  // Cagri-ile-savas KUYRUGA yazilir, burada cozulmez: alliances.js bu
  // dosyayi import eder, ters yon dongu olurdu. turn.js kuyrugu YZ evresi
  // sonunda bosaltir. Cagriyla acilan savas yeni cagri dogurmaz (zincir yok).
  // Müttefikler ilanla birlikte çağrılır ki ültimatom süresince onlar da
  // hazırlansın; kendi ültimatomları saldırganınkiyle aynı hafta biter.
  // Kopan vassalın savaşı çağrı doğurmaz: efendinin dostları bir isyanı
  // savunmaya çağrılmaz (şartname §5.2).
  if (reason !== 'alliance' && reason !== 'independence') {
    (world.pendingWarCalls ??= []).push({ aggressor: a, defender: b, warAt, reason });
  }
  // Savaş ilanının anlık harita izi yok (sınır rengi değişmez; işgal
  // taraması ancak kareler el değiştirince başlar) — tam geçersizleme
  // YZ'nin her ilanında tüm önbelleği boşuna yakıyordu.
  if (a === game.turns.playerNation || b === game.turns.playerNation) {
    const other = world.nations[a === game.turns.playerNation ? b : a];
    // İlan kartı kendiliğinden kapanmaz (NOTIFY.CRISIS ttl 0): görülmeden
    // geçmemeli. Ulusal olay olarak duyurulur ki VAKAYINAMEYE girsin (Open
    // Beta 4'te ilk savaş vakayinamede yoktu). Savaşın fiilen başlaması ayrı
    // bir kart alır (bkz. resolveCrises).
    const me = world.nations[game.turns.playerNation];
    const attacked = b === game.turns.playerNation;
    // Çağrıyla açılan savaş saldırganın takvimine biner: kalan hafta oradan.
    const weeks = Math.max(0, warAt - game.turns.turn);
    const defending = reason === 'alliance';
    announce(game, me, {
      kind: 'CRISIS', tier: TIER.MAJOR, key: `crisis-${other.id}`, ttl: 0,
      // Oyuncunun KENDİ tıkladığı ilan saati durdurmaz: kararı az önce verdi,
      // haberi yok değil. Saldırıya uğramak ya da devredilmiş diplomasinin
      // ilanı ise durdurur (Kerem: "oyun aşırı fazla duruyor").
      halt: !(manual && !attacked),
      urgent: attacked,
      leader: attacked ? other.id : null,
      title: attacked
        ? `${other.name} declares war on us — ${weeks} weeks to prepare`
        : `War declared on ${other.name} — armies march in ${weeks} weeks`,
      detail: attacked
        ? 'Mobilize now: the reserve arms within the ultimatum. Their armies cross once it expires.'
        : defending
          ? `We fight as a defender beside ${world.nations[options.calledBy]?.name ?? 'our partner'}: no war of aggression, no occupation infamy.`
          : 'Both sides may mobilize. The border opens when the ultimatum runs out; taken provinces cost infamy.',
    });
  }
  return true;
}

/**
 * İlan kapıdan geçti ve iki taraf arasında yürürlükte bir pakt var: ya
 * dostu savunma çağrısıdır (pakt ihlalsiz biter) ya oyuncunun onaylı
 * ihlalidir (YZ ve devredilmiş bakanlık paktı asla çiğnemez: hedef
 * döngüsü ortağı eler, warBlockers ihlal bayraksız ilanı reddeder).
 */
function breakPactOnDeclaration(game, a, b, reason) {
  const world = game.world;
  const turn = game.turns.turn;
  if (!napOf(world.nations[a], b, turn)) return;
  const na = world.nations[a];
  const nb = world.nations[b];
  const player = game.turns.playerNation;
  if (reason === 'alliance') {
    removePair(world, a, b, 'NAP');
    for (const [me, other] of [[na, nb], [nb, na]]) {
      if (me.id !== player) continue;
      announce(game, me, {
        kind: 'DIPLOMACY', tier: TIER.IMPORTANT, key: `nap:${other.id}`,
        title: `Our pact with ${other.name} ends`,
        detail: me === na
          ? `We answer a friend's call against them; a pact never covered attacking our friends.`
          : `They answer a friend's call against us; a pact never covered attacking their friends.`,
      });
    }
    return;
  }
  // İhlal: şöhret, kurbanın kini, bütün ortakların güveni, pakt düşer.
  markFaithless(world, a, b, FAITHLESS.pact_broken, turn);
  na.infamy = Math.max(0, (na.infamy ?? 0) + NAP.BREACH_INFAMY);
  deed(world, b, a, 'pact_broken', turn);
  removePair(world, a, b, 'NAP');
  noteDiplomacy(game, {
    tier: 2, title: `${na.name} breaks its pact and attacks ${nb.name}`,
    detail: `+${NAP.BREACH_INFAMY} infamy; every partner of ${na.name} trusts it less.`,
    actors: [a, b], key: `nap:${Math.min(a, b)}:${Math.max(a, b)}`,
  });
  if (a === player) {
    announce(game, na, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `nap:${b}`,
      title: `We broke our pact with ${nb.name}`,
      detail: `+${NAP.BREACH_INFAMY} infamy. ${nb.name} will remember the betrayal, and every partner of ours trusts us less.`,
    });
  } else if (b === player) {
    announce(game, nb, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `nap:${a}`,
      title: `${na.name} broke its pact with us`,
      detail: 'The non-aggression pact is void; the world has seen what their word is worth.',
    });
  }
}

/**
 * TARAFSIZA SALDIRI (TASARIM §21): saldıran pakt ihlali kadar şöhret öder,
 * tarafsızın komşuları ve garantörleri hatırlar, kurbanın iradesi bir yıl
 * toplanır. Tarafsız yoksa hiçbir şey olmaz. Çağrı, koalisyon ve isyan değil.
 */
function violateNeutrality(game, a, b, reason) {
  const world = game.world;
  const nb = world.nations[b];
  if (!isNeutral(nb) || reason === 'alliance' || reason === 'coalition' || reason === 'independence') return;
  const na = world.nations[a];
  const turn = game.turns.turn;
  na.infamy = Math.max(0, (na.infamy ?? 0) + NEUTRALITY.VIOLATION);
  for (const other of world.nations) {
    if (!other.alive || other.id === a || other.id === b) continue;
    if (world.contacts?.[b]?.[other.id] || guaranteeOf(other, b)) deed(world, other.id, a, 'violated_neutrality', turn);
  }
  addTimedModifier(nb, 'neutral-rally', 'Our neutrality violated', 52, { warSupport: NEUTRALITY.RALLY }, turn);
  noteDiplomacy(game, {
    tier: 2, title: `${na.name} violates the neutrality of ${nb.name}`,
    detail: `+${NEUTRALITY.VIOLATION} infamy; every neighbour of ${nb.name} takes note.`,
    actors: [a, b], key: `neutral:${a}:${b}`,
  });
  const player = game.turns.playerNation;
  if (a === player) {
    announce(game, na, {
      kind: 'DIPLOMACY', tier: TIER.MAJOR, key: `neutral:${b}`,
      title: `We violate ${nb.name}'s neutrality`,
      detail: `+${NEUTRALITY.VIOLATION} infamy; their neighbours and guarantors remember it (−20), and their people rally.`,
    });
  }
}

/**
 * ISYAN SAVASI. Kopan halkin devleti eski efendisine ultimatomsuz savas acar:
 * isyan ilan edilmez, patlar. `declareWar`in uc kapisi (cullanma tavani,
 * oyuncuya istemsiz cephe, ittifak) BURADA SORULMAZ — o kapilar devletlerin
 * secimini sinirlar; ayaklanma bir secim degil, hareketin sonucudur
 * (bkz. movements.js). Muttefik cagrisi da yok: yeni devletin muttefiki yok.
 */
export function startRebellionWar(game, rebelId, targetId) {
  const world = game.world;
  const turn = game.turns?.turn ?? world.turn ?? 0;
  if (rebelId === targetId || atWar(world, rebelId, targetId)) return false;
  const wars = (relation(world, rebelId, targetId)?.wars ?? 0) + 1;
  setState(world, rebelId, targetId, WAR, turn, {
    wars, reason: 'independence', aggressor: rebelId,
  });
  remember(world.nations[rebelId], turn, 'war_with', targetId);
  remember(world.nations[targetId], turn, 'war_with', rebelId);
  return true;
}

/**
 * Ültimatomsuz savaş: ilan ve aynı hafta açık cephe. Denetim ve tanılama
 * betikleri içindir ("bu savaşın masası ne verir" sorusu sekiz hafta
 * beklemeden sorulabilsin); oyunun kendisi her ilanı ültimatomdan geçirir
 * (YZ, koalisyon, oyuncu — hepsi `declareWar`).
 */
export function declareWarNow(game, a, b, options = {}) {
  if (!declareWar(game, a, b, options)) return false;
  const rec = relation(game.world, a, b);
  if (rec) rec.warAt = game.turns.turn;
  resolveCrises(game);
  return atWar(game.world, a, b);
}

/**
 * Süresi dolan ültimatomları savaşa çevirir. Kayıt YERİNDE değişir: `wars`,
 * `goals`, `aggressor` savaşa taşınır; `since` savaşın gerçek başlangıcıdır
 * (MIN_WAR_TURNS ve savaş yükü buna bakar).
 * @returns {number} bu hafta başlayan savaş sayısı
 */
export function resolveCrises(game) {
  const world = game.world;
  const turn = game.turns.turn;
  const n = world.nations.length;
  let started = 0;
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      const rec = world.relations[a]?.[b];
      if (!rec || rec.state !== CRISIS || turn < (rec.warAt ?? 0)) continue;
      // Ölen taraf: ültimatom sessizce düşer, savaş hiç başlamaz.
      if (!world.nations[a]?.alive || !world.nations[b]?.alive) {
        setState(world, a, b, PEACE, turn, { wars: rec.wars ?? 0 });
        continue;
      }
      rec.state = WAR;
      rec.since = turn;
      delete rec.warAt;
      started++;
      const player = game.turns.playerNation;
      if (a === player || b === player) {
        const me = world.nations[player];
        const other = world.nations[a === player ? b : a];
        const attacked = rec.aggressor !== player;
        // Ilan karti burada duser, bir sonraki HUD tazelemesinde degil:
        // "armies march in 8 weeks" ile "war begins" ayni anda ekranda
        // durmasin.
        game.notifications?.dismissKeys?.(`crisis-${other.id}`);
        announce(game, me, {
          kind: 'WAR', tier: TIER.MAJOR, key: `war-${other.id}`, ttl: 0, urgent: attacked,
          title: attacked ? `${other.name}'s armies cross the border` : `War with ${other.name} begins`,
          // Generaller emir gelene kadar TUTAR: kart bunu soylemezse savas
          // haftalarca "0 engaged" ile gecer (kor oyun testi, 6 hafta).
          detail: attacked
            ? 'The ultimatum has expired; hold the line or take theirs. Your commands hold until ordered: Military → All commands → Advance.'
            : 'Your commands hold the line until ordered: Military → All commands → Advance. The peace table opens once provinces are held; each taken province costs infamy.',
        });
      }
    }
  }
  return started;
}

/** Baris masasi: yalniz karsi taraftan fiilen isgal edilen province'ler devredilir. */
export function settleOccupations(game, a, b) {
  const world = game.world;
  let transferred = 0;
  let aTook = 0;
  let bTook = 0;
  const changedTiles = [];
  for (const tile of world.tiles) {
    const controller = controllerOf(tile);
    const validTransfer = (tile.owner === a && controller === b)
      || (tile.owner === b && controller === a);
    if (!validTransfer) continue;
    const oldOwner = tile.owner;
    world.nations[oldOwner].tiles = Math.max(0, world.nations[oldOwner].tiles - 1);
    world.nations[controller].tiles++;
    tile.owner = controller;
    tile.controller = controller;
    tile.heldSince = game.turns.turn;
    if (tile.province) tile.province.control = 25;
    if (tile.city) tile.city.nationId = controller;
    changedTiles.push(tile);
    if (controller === a) aTook++; else bTook++;
    transferred++;
  }
  // Toprak devri diplomatik hafizaya gecer: ulke paneli "kime toprak
  // kaybetti, kimden aldi" diyebilsin (yalniz NET yon, iki uc da yazilmaz).
  if (aTook > bTook) {
    remember(world.nations[a], game.turns.turn, 'took_land_from', b);
    remember(world.nations[b], game.turns.turn, 'lost_land_to', a);
  } else if (bTook > aTook) {
    remember(world.nations[b], game.turns.turn, 'took_land_from', a);
    remember(world.nations[a], game.turns.turn, 'lost_land_to', b);
  }
  // Yalnız el değiştiren kareler mürekkeplenir; küme 512'yi aşarsa
  // invalidateTiles kendisi tam pişirmeye düşer.
  if (changedTiles.length) game.renderer.invalidateTiles(changedTiles);
  return transferred;
}

/**
 * Barisi imzalar. `settle: false` ile cagrildiginda isgalleri otomatik
 * devretmez: toprak degisimini peace.js'teki anlasma belirler (bkz. signPeace).
 */
export function makePeace(game, a, b, options = {}) {
  const world = game.world;
  if (!atWar(world, a, b)) return false;
  const transferred = options.settle === false ? 0 : settleOccupations(game, a, b);
  const wars = relation(world, a, b)?.wars ?? 1;
  setState(world, a, b, PEACE, game.turns.turn, {
    truceUntil: game.turns.turn + truceLengthFor(wars),
    wars,
  });
  // Barış orduyu imza anında evine koyar (withdrawal.js). Haftanın sonunu
  // beklemek, masada (tur arası) imzalanan barışın tümenini bir hafta düşman
  // toprağında emirsiz bırakıyordu. Çağrı tur yöneticisinden geçer: barış
  // kodu ordu katmanını içe almaz, içe alma döngüsü kurulmaz.
  game.turns?.armiesHomeAfterPeace?.(a, b);
  // Toprak devri settleOccupations/claimAtPeace içinde nokta geçersizleme
  // ile işaretlendi; barışın kendisinin ayrıca harita izi yok.
  if (a === game.turns.playerNation || b === game.turns.playerNation) {
    const other = world.nations[a === game.turns.playerNation ? b : a];
    // Bu savasin kendi kartlari duser (ilan + baslangic). Eskiden yalniz
    // "hic savas kalmadi" halinde tur bazinda dusuyordu: iki savastan biri
    // bitince bitenin karti ekranda kaliyordu.
    game.notifications?.dismissKeys?.([`war-${other.id}`, `crisis-${other.id}`]);
    // `settle: false` geldiginde toprak devrini anlasma yapar; isgal sayisini
    // burada bildirmek yaniltici olur (her zaman 0 yazardi).
    // Anahtar savasa ozel: anahtarsiz kart TURE gore birlesiyordu, yani ayni
    // hafta ikinci bir baris ilkinin kartina yapisip "Peace with X" derken
    // Y ile imzalanmis oluyordu. peace.js kendi kartini ayni anahtarla basar;
    // ikisi birlesince tek kart kalir (Astra6 B5).
    // `logged`: barış masası (peace.signPeace) kendi satırını ve kartını yazdı;
    // ikinci "Peace signed" satırı günlükte aynı barışı iki kez anıyordu.
    if (!options.logged) game.turns.addLog(options.settle === false
      ? `Peace signed with ${other.name}.`
      : `Peace signed with ${other.name}; ${transferred} occupied provinces changed sovereignty.`,
    { kind: 'PEACE', key: `peace-${other.id}` });
  }
  return true;
}

/** Kaba askerî güç: ordu + şehir gücü. Savaş/barış kararlarının ölçütü. */
export function nationStrength(world, nation) {
  let power = 0;
  for (const unit of world.units) {
    // Milis (levée) sayılmaz: yalnız kendi toprağını tutar, saldırmaz.
    // Sayılsaydı saldıranın YZ'si HOLD'a döner, kaybeden teslim teklif
    // etmez ve savaş skoru şişerdi (redesign D6, ai.js:193/766).
    if (unit.nationId === nation.id && !isMilitia(unit)) power += armyPower(unit);
  }
  // Filo haritada değil havuzdadır (navy.js): eski WARSHIP birimiyle aynı ağırlık.
  for (const ship of nation.navy?.ships ?? []) {
    power += ship.kind === 'sub'
      ? UNIT_TYPES.SUBMARINE.attack * ship.hp
      : UNIT_TYPES.WARSHIP.attack * ship.hp * shipClassOf(ship).power;
  }
  for (const city of world.cities) {
    if (city.nationId === nation.id) power += 3;
  }
  return power;
}

/**
 * Ülkelerin kaç kareden temas ettiği. Savaş ilanı ancak komşuya yapılır,
 * yoksa YZ haritanın öbür ucundaki ülkeye savaş açıyor.
 */
export function computeContacts(world) {
  const n = world.nations.length;
  const contacts = Array.from({ length: n }, () => new Int32Array(n));
  // world.neighbors kare basina yeni dizi kurar; 15k+ hexlik haftalik tam
  // taramada bu tek basina ~0.8 MB coptu (olculdu). Yon tablosuyla dogrudan
  // gezilir, ziyaret sirasi birebir ayni.
  world.forEach((tile) => {
    if (tile.owner < 0) return;
    for (let d = 0; d < DIRS.length; d++) {
      const nb = world.get(tile.q + DIRS[d][0], tile.r + DIRS[d][1]);
      if (nb && nb.owner >= 0 && nb.owner !== tile.owner) contacts[tile.owner][nb.owner]++;
    }
  });
  return contacts;
}
