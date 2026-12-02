// DÜNYA KRİZLERİ — sabitler (TASARIM §19). Model ve haftalık giriş crises.js'te.
//
// Kriz yeni bir halk sistemi değildir: halkın iç hareketi (movements.js) bir
// BAŞKA devletin davası olur. Bütün sonuçlar mevcut kapılardan geçer; burada
// yalnız krizin kendi takvimi, terazisi ve çözümlerin tarifi durur.
//
// Katman: game. DOM yok.

/**
 * Kol: `CRISIS_ARMS=none` (Node) ya da `world.crisisArms = 'none'` krizleri
 * kapatır. Krizin zarı oyunun tur zarı değildir (kendi akışı), bu yüzden kapalı
 * kol parmak izini krizlerden önceki oyunla bayt bayt aynı bırakır.
 */
export const CRISIS_ARMS_ENV = typeof process !== 'undefined' ? (process.env?.CRISIS_ARMS ?? null) : null;

export const CRISIS = {
  /** Kıvılcım taraması ayda bir (turn % 4 === SCAN_OFFSET). */
  SCAN_EVERY: 4,
  SCAN_OFFSET: 2,
  /** Isı puana ayda bu payla yaklaşır. */
  HEAT_PULL: 0.35,
  /** Ekranda ve kürede tutulan en sıcak kıvılcım sayısı. */
  FLASHPOINTS_SHOWN: 12,
  /** Isısı bunun altındaki kıvılcım kriz açmaz. */
  OPEN_HEAT: 55,
  /** Ayda bir zar: (ısı − OPEN_HEAT) / (100 − OPEN_HEAT) × OPEN_CHANCE. */
  OPEN_CHANCE: 0.18,
  /** Ayda dünyada en çok bu kadar kriz açılır. */
  OPEN_PER_SCAN: 1,
  /** Dünyada aynı anda en çok bu kadar açık kriz. */
  MAX_OPEN: 3,
  /** Aynı ev sahibi × halk çifti bu kadar hafta yeniden krize girmez. */
  COOLDOWN: 260,
  /** Açılışta (katılımlar dahil) davacı tarafının karşı tarafa en düşük oranı. */
  MIN_OPEN_RATIO: 0.7,
  /** Zayıf kalan kıvılcım bu kadar hafta yeniden denenmez. */
  WEAK_RETRY: 52,
  /** Kriz kapanınca ev sahibi bu kadar hafta yeni krize açılmaz. */
  HOST_CALM: 104,
  /** Kampanyanın ilk haftaları sakin: dünya kurulurken kriz açılmaz. */
  GRACE: 26,

  /** İlk hafta sayısı katılma penceresidir; masa ondan sonra kurulur. */
  JOIN_WEEKS: 8,
  /** Krizin ömrü: bu haftada hesaplaşma gelir. */
  LENGTH: 26,
  /** Ev sahibi ve davacı dört haftada bir tartar. */
  REVIEW: 4,
  /** Oyuncu davacının hesaplaşma penceresi (savaş ya da geri adım). */
  SHOWDOWN_WEEKS: 2,

  /** Gerilim: açılışta kıvılcımın ısısının bu payı, sonra haftalık artış. */
  TENSION_START: 0.35,
  TENSION_BASE: 2.0,
  TENSION_PER_SUPPORTER: 0.5,
  TENSION_MEDIATOR: -1.6,

  /** Tarafın gücü: lider tam, destekçi bu ağırlıkla (WAR_GATE.ALLY_WEIGHT ile aynı ruh). */
  SUPPORTER_WEIGHT: 0.5,
  // Lider + 2 = diplomacy.MAX_ATTACKERS_ON_TARGET (3): fazlası savaşta kapıda kalır.
  // 5 iken savaşa dönen krizlerde sözlerin yarısı tutulmuyordu (39/78; ölçüldü).
  MAX_SUPPORTERS: 2,
  /** Hesaplaşmada savaş için davacı tarafının karşı tarafa oranı. */
  SHOWDOWN_RATIO: 0.85,
  /** Soydaş, ev sahibinin bu katı kadar güçlüyse davayı kendisi açar; değilse hamisinin arkasına geçer. */
  KIN_LEADS: 0.5,
  /** Reddedilen davacı tarafı bundan zayıfsa talebini bir basamak indirir. */
  CONCEDE_RATIO: 1.1,

  /** Katılma eğilimi: bağlı olan bu puanla, bağsız büyük güç ancak GP_LEAN ile katılır. */
  JOIN_LEAN: 2,
  GP_LEAN: 1.4,
  GREAT_POWERS: 8,

  /** Oyuncunun bedelleri (SG). */
  SUPPORT_COST: 10,
  MEDIATE_COST: 25,
  /** Destek ve karşı çıkış, karşı tarafın liderinin defterine yazılır. */
  SIDE_REGARD: -15,
  MEDIATOR_PRESTIGE: 5,
  MEDIATOR_REGARD: 15,
  PRESTIGE: 5,

  /** Çözülen kriz o çifte uzun bir sükûnet verir (ateşkes). */
  SETTLED_TRUCE: 104,
  /** Kapanmış krizler geçmişte bu kadar tutulur (ekranın "son kararlar" listesi). */
  HISTORY: 12,
};

/**
 * Kıvılcım puanının parçaları (0-100 civarı). Ağırlıklar ölçülerek seçilir
 * (audit:crises); okunur cümle crisisView'dadır.
 */
export const SPARK = {
  /** Hareketin ilerlemesi × bu (0-100 → 0-30). */
  MOVEMENT: 0.3,
  /** Talep izindeki (vatandaş/Home Rule) halkın açık krizi. */
  DEMAND_CRISIS: 15,
  /** Yaşayan soydaş devlet: bitişikse tam, uzaksa yarısı. */
  KIN_ADJACENT: 25,
  KIN_FAR: 12,
  /** Zulüm (kamp, zorla asimilasyon, reddedilen talep): */
  OPPRESSION: 22,
  /** Repress duruşu tek başına. */
  REPRESS: 6,
  /** Ev sahibi sarsılıyor (movements.faltering). */
  FALTERING: 15,
  /** Halkın ulus içindeki payı × bu, en çok SHARE_CAP. */
  SHARE: 60,
  SHARE_CAP: 15,
  /** İmparatorluk: Direniş'teki (≥50) her hareket. */
  EMPIRE_MOVEMENT: 15,
  EMPIRE_BASE: 15,
  /** Kıvılcımın taban şartı: hareket en az Agitation ya da açık talep krizi. */
  MIN_PROGRESS: 25,
};

/**
 * ÇÖZÜMLER. `give`: davacının gözünde talebin halka verdiği (0-1); ev sahibinin
 * kaybı (`stake`) ayrıca hesaplanır (toprak için realm payı). `side`: kim önerir
 * (pro davacı, con ev sahibi, both ikisi). `harsh`: tek taraflı, ağır bedelli,
 * krizi ev sahibi lehine kapatır ama davacıya gerekçe bırakır.
 */
export const RESOLUTIONS = {
  dismantle: {
    name: 'Dismantle the state', side: 'pro', give: 1.0,
    desc: 'Every people goes: kin take their own, the rest form their own states. Only the national core remains.',
  },
  breakup: {
    name: 'Break up the empire', side: 'pro', give: 0.9,
    desc: 'Every subject people with a majority somewhere is released as its own state.',
  },
  cede: {
    name: 'Cede to the kin state', side: 'pro', give: 0.9,
    desc: 'Their majority provinces bordering the kin state pass to it without a war.',
  },
  redraw: {
    name: 'Redraw ethnic borders', side: 'both', give: 0.8,
    desc: 'Every border province goes to the state of its majority, in both directions.',
  },
  release: {
    name: 'Release them', side: 'pro', give: 0.75,
    desc: 'Their majority provinces form their own state.',
  },
  partition: {
    name: 'Partition the people', side: 'both', give: 0.65,
    desc: 'The provinces nearest the kin state join it; the rest form their own state. The people end up divided.',
  },
  exchange: {
    name: 'Population exchange', side: 'both', give: 0.45,
    desc: 'They move to the kin state, and our people there move to us. Borders stay; some die on the way.',
  },
  homeRule: {
    name: 'Home Rule', side: 'both', give: 0.35,
    desc: 'They become citizens and govern themselves inside our state.',
  },
  resettle: {
    name: 'Resettle overseas', side: 'con', give: 0.12,
    desc: 'They are moved to lands on another continent. Many do not survive the move.',
  },
  disperse: {
    name: 'Expel and disperse', side: 'con', give: 0, harsh: true,
    desc: 'They are forced out to their kin, to neighbours and across the world.',
  },
  erase: {
    name: 'Suppress their nationhood', side: 'con', give: 0, harsh: true,
    desc: 'Their schools, press and language are banned and their movement broken. No one is killed; their identity is.',
  },
  standFirm: {
    name: 'Stand firm', side: 'con', give: 0,
    desc: 'Concede nothing. They back down, or it comes to war.',
  },
};

/** Davacının talep merdiveni (ağırdan hafife), krizin türüne göre. */
export const LADDERS = {
  irredenta: ['cede', 'redraw', 'partition', 'release', 'exchange', 'homeRule'],
  liberation: ['release', 'homeRule'],
  oppression: ['release', 'exchange', 'homeRule'],
  breakup: ['dismantle', 'breakup', 'release'],
};

/** Ev sahibinin karşı önerileri (hafiften ağıra; harsh olanlar ayrı kapıdan). */
export const COUNTERS = ['homeRule', 'exchange', 'resettle', 'partition', 'redraw'];

/** Arabulucunun önerdiği orta yol, türe göre (YZ arabulucu bunu önerir). */
export const MIDDLE = {
  irredenta: ['partition', 'exchange', 'homeRule'],
  liberation: ['homeRule'],
  oppression: ['homeRule', 'exchange'],
  breakup: ['release', 'breakup'],
};

/** Sonuçların bedelleri. */
export const COSTS = {
  /** Nüfus mübadelesi: yolda ölen pay, iki tarafa şöhret, istikrar. */
  EXCHANGE_LOSS: 0.03,
  EXCHANGE_INFAMY: 2,
  EXCHANGE_STABILITY: 0.03,
  /** Başka kıtaya iskân: yolda ölen pay, şöhret (sürgün ölçüsünün payı), istikrar. */
  RESETTLE_LOSS: 0.08,
  RESETTLE_INFAMY_SHARE: 0.75,
  RESETTLE_STABILITY: 0.04,
  /** Dağıtma: sürgün şöhretinin katı, istikrar, davacı tarafının kini. */
  DISPERSE_INFAMY_SHARE: 1.25,
  DISPERSE_STABILITY: 0.05,
  DISPERSE_LOSS: 0.05,
  /** Kimliğin silinmesi: şöhret, istikrar (52 hafta), şikâyet, hareket bastırılır. */
  ERASE_INFAMY: 12,
  ERASE_STABILITY: 0.06,
  ERASE_GRIEVANCE: 3,
  ERASE_PROGRESS: 30,
  /** Tek taraflı vahşet davacı tarafının her üyesinin defterine. */
  HARSH_REGARD: -40,
  /** Vahşetten sonra davacının bedava gerekçesi (hafta). */
  HARSH_CB_WEEKS: 52,
  /** Toprak kaybeden ev sahibine istikrar darbesi (26 hafta), realm payıyla. */
  LOSS_STABILITY: 0.08,
};

/** YZ'nin vahşet kapısı (TASARIM §19.5): yalnız Repress, küçük halk, düşük şöhret. */
export const HARSH_AI = { MAX_SHARE: 0.08, MAX_INFAMY: 10, CHANCE: 0.35 };

export const CRISIS_KINDS = {
  irredenta: { name: 'Irredentist crisis', short: 'Irredenta' },
  liberation: { name: 'Liberation crisis', short: 'Liberation' },
  oppression: { name: 'Persecution crisis', short: 'Persecution' },
  breakup: { name: 'Imperial crisis', short: 'Empire' },
};

/** Dünya gerginliğinin dört kademesi (kürenin resmi). */
export const TENSION_STAGES = [
  { at: 0, id: 'calm', name: 'Calm' },
  { at: 25, id: 'smoulder', name: 'Smouldering' },
  { at: 50, id: 'burning', name: 'Burning' },
  { at: 75, id: 'ablaze', name: 'Ablaze' },
];
