// PARTİ PROGRAMI — sabitler ve ağacın kendisi (TASARIM §20).
//
// Dört sabit parti (politics.js PARTIES) tek büyük ağacın dört bölümüdür. Bölüm
// yalnız o parti hükûmetteyken YAZILIR; iktidar partisi her hafta yetki (mandate)
// kazandırır, yetki o partinin bölümünde düğüm kademesine harcanır. İlerleme parti
// başına saklanır: iktidar el değiştirince kaybolmaz, yalnız UYUR. Her bölümde iki
// "yasalaşmış" (enshrined) düğüm kalıcıdır — reform hükûmetinden uzun yaşar.
//
// Neden ağaç (gündemin aksine, agenda.js "neden ağaç değil"): gündem ülkenin
// durumuna cevaptır ve her ülkeye ayrı yazılamazdı; program ise PARTİNİN
// kimliğidir ve dört parti her ülkede aynıdır. Ağacı ülke değil ideoloji taşır.
//
// Etkiler tek değiştirici toplamına yazılır (modifiers.js MODIFIER_KEYS): yeni
// anahtar açılmadı, her düğüm okuyucusu olan bir anahtarı büyütür. Değerler
// KADEME BAŞINADIR (2/3 kademe = etki × 2).

/**
 * Yetki: hükûmetteki parti haftada `RATE × (FLOOR + destek payı)` kazandırır.
 * %40 destekle yılda ~2.3 puan, bir seçim dönemi (4 yıl) ~9 puan: bölümün üçte
 * biri. Halkın istemediği parti (taç atadıysa) daha yavaş yazar: meşruiyet burada
 * da bedeldir. Kasa bölümde kalan kademe kadar dolar; tamamlanan program yetki
 * biriktirmez (başka partiye geçmenin nedeni).
 */
export const MANDATE = {
  RATE: 0.05,
  FLOOR: 0.5,
  /** Kampanya başında (ve yeni doğan ülkede) hükûmetin elindeki yetki: ilk tık hemen. */
  START: 3,
};

/** Satır kapısı: r. satır için o bölüme harcanmış en az `ROW_POINTS × r` puan. */
export const ROW_POINTS = 4;
export const ROWS = 5;
export const COLS = 3;

/**
 * Ölçüm kolları (harness PROGRAMME_ARMS): kapalı bölümün partisi yetki
 * kazanmaz. `none` paketten önceki dünyadır (bayt bayt): kasa açılmaz, değiştirici yok.
 */
export const PROGRAMME_AI = { conservative: true, liberal: true, nationalist: true, socialist: true };
export const PROGRAMME_ARM_IDS = Object.keys(PROGRAMME_AI);

/**
 * Bölümler. Sütun = bir damar (üç sütun, yukarıdan aşağı derinleşir); `req` aynı
 * sütunda bir üst satırdaki düğümdür ve TAM kademe ister (ok). `tag` YZ'nin
 * kişiliğiyle eşleşir (nation.focus: economy / military / admin).
 */
export const SECTIONS = {
  conservative: {
    id: 'conservative',
    motto: 'Crown, church and order',
    columns: ['Throne', 'Altar', 'Sword'],
    nodes: [
      { id: 'royal_chancery', name: 'Royal Chancery', row: 0, col: 0, max: 3, tag: 'admin',
        effects: { power: 0.08 }, desc: 'The crown\'s own clerks draft the decrees.' },
      { id: 'established_church', name: 'Established Church', row: 0, col: 1, max: 3, tag: 'admin',
        effects: { stability: 0.01 }, desc: 'Every pulpit preaches obedience on Sunday.' },
      { id: 'officer_caste', name: 'Officer Caste', row: 0, col: 2, max: 3, tag: 'military',
        effects: { defense: 0.02 }, desc: 'Sons of the old families hold every commission.' },
      { id: 'old_families', name: 'Old Families', row: 1, col: 0, max: 2, tag: 'admin', req: 'royal_chancery',
        effects: { lawCost: -0.1 }, desc: 'The great houses wave laws through the upper chamber.' },
      { id: 'gendarmerie', name: 'Gendarmerie', row: 1, col: 1, max: 3, tag: 'admin',
        effects: { unrest: -0.05 }, desc: 'Mounted police in every market town.' },
      { id: 'fortress_doctrine', name: 'Fortress Doctrine', row: 1, col: 2, max: 2, tag: 'military', req: 'officer_caste',
        effects: { defense: 0.03, organization: 0.05 }, desc: 'Hold the line and let them break on the forts.' },
      { id: 'concert_of_powers', name: 'Concert of Powers', row: 2, col: 0, max: 2, tag: 'admin',
        effects: { infamyDecay: 0.15 }, desc: 'Old dynasties forgive old dynasties.' },
      { id: 'imperial_schools', name: 'Imperial Schools', row: 2, col: 1, max: 2, tag: 'admin', req: 'gendarmerie',
        effects: { assimilation: 0.1 }, desc: 'One catechism, one language, one crown.' },
      { id: 'loyal_regiments', name: 'Loyal Regiments', row: 2, col: 2, max: 2, tag: 'military',
        effects: { reinforce: 0.1 }, desc: 'Regiments raised on the crown\'s own estates.' },
      { id: 'landed_estates', name: 'Landed Estates', row: 3, col: 0, max: 2, tag: 'economy',
        effects: { food: 0.03 }, desc: 'The estates are protected, and farmed hard.' },
      // Yasalaşmış iki düğüm istikrarı az verir: istikrar muhafazakâr desteğinin terimidir
      // (politics.supportTargets) ve kalıcı istikrar iktidarı kendini besleyen bir döngüye
      // çeviriyordu (160×96 × 30 yıl: muhafazakâr payı %72 → %78, iktidar değişimi 43 → 31).
      { id: 'crown_council', name: 'Crown Council', row: 3, col: 1, max: 1, tag: 'admin', req: 'imperial_schools', enshrined: true,
        effects: { stability: 0.01, power: 0.15 }, desc: 'A privy council outlasts any cabinet.' },
      { id: 'old_order', name: 'The Old Order Endures', row: 4, col: 1, max: 1, tag: 'admin', req: 'crown_council', enshrined: true,
        effects: { stability: 0.02, lawCost: -0.15 }, desc: 'What the crown built, no election can undo.' },
    ],
  },
  liberal: {
    id: 'liberal',
    motto: 'Liberty, commerce and progress',
    columns: ['Capital', 'Enlightenment', 'Commerce'],
    nodes: [
      { id: 'joint_stock', name: 'Joint-Stock Companies', row: 0, col: 0, max: 3, tag: 'economy',
        effects: { investment: 0.05 }, desc: 'Limited liability turns savings into railways.' },
      { id: 'free_press', name: 'Free Press', row: 0, col: 1, max: 3, tag: 'economy',
        effects: { research: 0.04 }, desc: 'Ideas travel faster than the censor.' },
      { id: 'free_ports', name: 'Free Ports', row: 0, col: 2, max: 3, tag: 'economy',
        effects: { exportIncome: 0.06 }, desc: 'No duty at the quay, every flag welcome.' },
      { id: 'stock_exchange', name: 'Stock Exchange', row: 1, col: 0, max: 3, tag: 'economy', req: 'joint_stock',
        effects: { output: 0.01 }, desc: 'Capital finds the busiest mill in the country.' },
      { id: 'public_libraries', name: 'Public Libraries', row: 1, col: 1, max: 2, tag: 'admin',
        effects: { literacy: 0.03 }, desc: 'A reading room in every town hall.' },
      { id: 'commercial_treaties', name: 'Commercial Treaties', row: 1, col: 2, max: 2, tag: 'economy', req: 'free_ports',
        effects: { importCost: -0.05 }, desc: 'Most-favoured-nation clauses with every partner.' },
      { id: 'engineering_colleges', name: 'Engineering Colleges', row: 2, col: 0, max: 2, tag: 'economy',
        effects: { ic: 0.03 }, desc: 'Polytechnics feed engineers to the factories.' },
      { id: 'universities_act', name: 'Universities Act', row: 2, col: 1, max: 2, tag: 'admin', req: 'public_libraries',
        effects: { research: 0.05 }, desc: 'Chartered universities, free to teach and test.' },
      { id: 'open_immigration', name: 'Open Immigration', row: 2, col: 2, max: 2, tag: 'economy',
        effects: { growth: 0.05 }, desc: 'Ships full of hands for the new industries.' },
      { id: 'industrial_charter', name: 'Industrial Charter', row: 3, col: 0, max: 1, tag: 'economy', req: 'engineering_colleges',
        effects: { developmentCap: 1 }, desc: 'The state charters what the market dares to build.' },
      { id: 'bill_of_rights', name: 'Bill of Rights', row: 3, col: 1, max: 1, tag: 'admin', req: 'universities_act', enshrined: true,
        effects: { unrest: -0.05, stability: 0.01 }, desc: 'Rights written down cannot be voted away.' },
      { id: 'age_of_progress', name: 'Age of Progress', row: 4, col: 1, max: 1, tag: 'economy', req: 'bill_of_rights', enshrined: true,
        effects: { output: 0.02, research: 0.05 }, desc: 'Progress becomes the nation\'s habit.' },
    ],
  },
  nationalist: {
    id: 'nationalist',
    motto: 'One people, one state, one army',
    columns: ['Army', 'Nation', 'Arsenal'],
    nodes: [
      { id: 'general_staff', name: 'General Staff', row: 0, col: 0, max: 3, tag: 'military',
        effects: { attack: 0.02 }, desc: 'The war is planned years before it starts.' },
      { id: 'patriotic_leagues', name: 'Patriotic Leagues', row: 0, col: 1, max: 3, tag: 'military',
        effects: { warSupport: 0.02 }, desc: 'Flags, choirs and rifle clubs in every town.' },
      { id: 'state_arsenals', name: 'State Arsenals', row: 0, col: 2, max: 3, tag: 'military',
        effects: { lineEfficiency: 0.03 }, desc: 'The state owns the gun shops, and runs them hot.' },
      { id: 'drill_regulations', name: 'Drill Regulations', row: 1, col: 0, max: 2, tag: 'military', req: 'general_staff',
        effects: { training: 0.1 }, desc: 'One manual, one drill, from the border to the capital.' },
      { id: 'national_service', name: 'National Service', row: 1, col: 1, max: 3, tag: 'military',
        effects: { manpower: 0.04 }, desc: 'Every young man owes the nation two years.' },
      { id: 'strategic_railways', name: 'Strategic Railways', row: 1, col: 2, max: 2, tag: 'military',
        effects: { supply: 0.1 }, desc: 'Lines laid for troop trains, not for trade.' },
      { id: 'storm_doctrine', name: 'Storm Doctrine', row: 2, col: 0, max: 2, tag: 'military', req: 'drill_regulations',
        effects: { attack: 0.03, organization: 0.05 }, desc: 'Attack, attack, and attack again.' },
      { id: 'one_people', name: 'One People', row: 2, col: 1, max: 2, tag: 'admin', req: 'national_service',
        effects: { assimilation: 0.1 }, desc: 'The barracks teach one language to every recruit.' },
      { id: 'naval_league', name: 'Naval League', row: 2, col: 2, max: 2, tag: 'military',
        effects: { naval: 0.05 }, desc: 'Schoolchildren save pennies for battleships.' },
      { id: 'armoured_fist', name: 'Armoured Fist', row: 3, col: 0, max: 2, tag: 'military', req: 'storm_doctrine',
        effects: { armor: 0.05, air: 0.05 }, desc: 'Steel and engines lead the storm.' },
      { id: 'unbroken_will', name: 'Unbroken Will', row: 3, col: 1, max: 1, tag: 'military', req: 'one_people', enshrined: true,
        effects: { warSupport: 0.03, manpower: 0.03 }, desc: 'The nation remembers what it fought for.' },
      { id: 'nation_in_arms', name: 'Nation in Arms', row: 4, col: 1, max: 1, tag: 'military', req: 'unbroken_will', enshrined: true,
        effects: { manpower: 0.05, warSupport: 0.03 }, desc: 'Every citizen a soldier, every soldier a citizen.' },
    ],
  },
  socialist: {
    id: 'socialist',
    motto: 'Bread, schools and the eight-hour day',
    columns: ['Labour', 'Welfare', 'Planning'],
    nodes: [
      { id: 'trade_unions', name: 'Trade Union Law', row: 0, col: 0, max: 3, tag: 'admin',
        effects: { stability: 0.01 }, desc: 'Strikes are settled at the table, not with sabres.' },
      { id: 'peoples_kitchens', name: 'People\'s Kitchens', row: 0, col: 1, max: 3, tag: 'economy',
        effects: { consumerNeed: -0.03 }, desc: 'A hot meal for a few coins in every district.' },
      { id: 'state_workshops', name: 'State Workshops', row: 0, col: 2, max: 3, tag: 'economy',
        effects: { ic: 0.02 }, desc: 'The state builds where private capital will not.' },
      { id: 'workers_councils', name: 'Workers\' Councils', row: 1, col: 0, max: 2, tag: 'admin', req: 'trade_unions',
        effects: { unrest: -0.05 }, desc: 'Every factory floor has a voice.' },
      { id: 'public_health', name: 'Public Health', row: 1, col: 1, max: 3, tag: 'economy',
        effects: { growth: 0.05 }, desc: 'Clean water, vaccination, a doctor for the poor.' },
      { id: 'planning_bureau', name: 'Planning Bureau', row: 1, col: 2, max: 2, tag: 'economy', req: 'state_workshops',
        effects: { lineGain: 0.1 }, desc: 'Quotas, ledgers and engineers with authority.' },
      { id: 'popular_front', name: 'Popular Front', row: 2, col: 0, max: 2, tag: 'admin',
        effects: { power: 0.1 }, desc: 'The movement marches behind the government.' },
      { id: 'free_schools', name: 'Free Schools', row: 2, col: 1, max: 2, tag: 'admin', req: 'public_health',
        effects: { literacy: 0.03 }, desc: 'Free and compulsory, for girls as for boys.' },
      { id: 'nationalised_mines', name: 'Nationalised Mines', row: 2, col: 2, max: 2, tag: 'economy',
        effects: { resources: 0.04 }, desc: 'The pits belong to those who dig them.' },
      { id: 'five_year_plan', name: 'Five-Year Plan', row: 3, col: 2, max: 2, tag: 'military', req: 'nationalised_mines',
        effects: { ic: 0.03, obligationCap: 0.03 }, desc: 'The whole economy on one schedule.' },
      { id: 'social_insurance', name: 'Social Insurance', row: 3, col: 1, max: 1, tag: 'economy', req: 'free_schools', enshrined: true,
        effects: { consumerNeed: -0.05 }, desc: 'Sickness, age and accident no longer mean ruin.' },
      { id: 'commonwealth', name: 'Commonwealth of Labour', row: 4, col: 1, max: 1, tag: 'admin', req: 'social_insurance', enshrined: true,
        effects: { stability: 0.03, growth: 0.05 }, desc: 'The welfare state outlives the party that built it.' },
    ],
  },
};

export const SECTION_IDS = Object.keys(SECTIONS);

/** Düğüm kimliği → { ...düğüm, party }. */
export const NODES = Object.fromEntries(SECTION_IDS.flatMap((party) => SECTIONS[party].nodes
  .map((node) => [node.id, { ...node, party }])));

/** Bölümün bütün kademeleri (tam program). */
export const SECTION_TOTAL = Object.fromEntries(SECTION_IDS.map((party) => [
  party, SECTIONS[party].nodes.reduce((sum, node) => sum + node.max, 0),
]));
