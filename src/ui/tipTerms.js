// TERİM SÖZLÜĞÜ — bilgi kartlarındaki altı çizili kavramların TEK cümlelik açıklaması ve
// satır içi minik ikonları. Tek yer burasıdır: kart metni terimi `[[anahtar]]` ya da
// `term('anahtar')` ile anar, açıklama ve ikon buradan gelir.
//
// Kerem 2026-11-28: "açıklamaları sadeleştirelim ve her yeri açıklama cehennemine
// çevirmeyelim". Eskiden iç içe terim kavramın TAM kartını açıyordu (uyum kartı yedi
// cümle, döküm, satırlar): kartın içinde ikinci bir duvar. Şimdi iç kart kavramı bir
// cümleyle söyler; sayının dökümü kavramın kendi göstergesinin kartındadır.
//
// Cümlelerde sayı YAZILMAZ: ayar değişince sözlük oyundan ayrışmasın. Canlı değer
// (istikrar %63) iç kartın başlığına sağlayıcıdan gelir (tooltipGlossary.js NOW).
//
// `match` yalnız ikon içindir: kartın düz metninde kavramın İLK geçişinin önüne ikon
// konur (tooltip.js decorate). Her kelimeye değil; kart başına iki ikon.
//
// Katman notu: saf veri. DOM'a ve oyun durumuna dokunmaz.

const ICON = 'assets/icons';

/**
 * Anahtar → { name, word, icon, text, match }.
 *   name  iç kartın başlığı
 *   word  `[[anahtar]]` etiketsiz yazıldığında metindeki biçim
 *   icon  assets/icons altındaki çerçevesiz nesne (16 px'te okunan set: hud-photo,
 *         economy-photo, resources-photo; madalyon seti o boyda düz daireye döner)
 *   text  tek cümle; yoksa terim yalnız ikondur (kaynaklar kendi kartını açar)
 */
export const TERMS = {
  power: {
    name: 'Political power', word: 'political power', icon: 'hud-photo/power', match: /\bpolitical power\b/i,
    text: 'The currency of government: laws, advisors, decisions and diplomacy are paid in it.',
  },
  stability: {
    name: 'Stability', icon: 'hud-photo/stability', match: /\bstability\b/i,
    text: 'How firmly the country holds together; it multiplies [[power|political power]], output and population growth.',
  },
  warsupport: {
    name: 'War support', word: 'war support', icon: 'hud-photo/war_support', match: /\bwar support\b/i,
    text: 'How willing the people are to fight; war laws and Call to Arms need enough of it.',
  },
  infamy: {
    name: 'Infamy', icon: 'hud-photo/infamy', match: /\binfamy\b/i,
    text: 'How much the world resents your conquests; past the threshold your neighbours may form a coalition against you.',
  },
  manpower: {
    name: 'Manpower', icon: 'hud-photo/manpower', match: /\bmanpower\b/i,
    text: 'Recruits ready for new regiments and reinforcements; the conscription law sets how many can be called up.',
  },
  exhaustion: {
    name: 'War exhaustion', word: 'war exhaustion', icon: 'hud-photo/exhaustion', match: /\bwar exhaustion\b/i,
    text: 'The toll of war — casualties, years at war, lost land — that costs [[stability]], cracks [[warsupport|war support]] and outlasts the peace.',
  },
  output: {
    name: 'Output', icon: 'hud-photo/output', match: /\boutput\b/i,
    text: 'Everything the nation makes in a week, in IC; bills, the army, the people and development share it.',
  },
  industry: {
    name: 'Industry', icon: 'buildings/factory', match: /\bindustry\b/i,
    text: 'The part of output that [[development]] builds; it burns coal, iron and timber and feeds the army\'s production lines.',
  },
  development: {
    name: 'Development', icon: 'economy-photo/development', match: /\bdevelopment\b(?! fund)/i,
    text: 'A state\'s roads, towns and factories, bought level by level; each level adds industry, deposit output and growth.',
  },
  fund: {
    name: 'Development fund', word: 'development fund', icon: 'budget/treasury', match: /\bdevelopment fund\b/i,
    text: 'The output nobody spent; it buys [[development]] levels state by state, the best gain for its cost first.',
  },
  develop: {
    name: 'Develop focus', word: 'Develop focus', icon: 'buildings/railway',
    text: 'A state focus that puts the state first in line for the development fund and makes its levels cheaper.',
  },
  bills: {
    name: 'Bills', icon: 'economy-photo/bills', match: /\bbills\b/i,
    text: 'Army supply, schools, martial law and treaty payments, paid off the top of output; past their ceiling the nation is in a supply crisis.',
  },
  upkeep: {
    name: 'Army supply', word: 'army supply', icon: 'equipment-photo/supply',
    text: 'The weekly bill for every regiment and warship; it grows with the era and at war.',
  },
  feeding: {
    name: 'Feeding the people', word: 'feeding', icon: 'economy-photo/feeding',
    text: 'The one handle of the economy: how well the people are fed; whatever they are not fed goes to the [[fund|development fund]].',
  },
  consumer: {
    name: 'Consumer goods', word: 'consumer goods', icon: 'economy-photo/feeding', match: /\bconsumer goods\b/i,
    text: 'What the people consume; short goods cost [[stability]] and growth and stir [[unrest]].',
  },
  unrest: {
    name: 'Unrest', icon: 'history-photo/revolution', match: /\bunrest\b/i,
    text: 'How restless a state is; it drags [[compliance]] down, costs [[stability]] and feeds national movements.',
  },
  compliance: {
    name: 'Compliance', icon: 'history-photo/treaty',
    text: 'How far a state answers to your rule; a state that is not a [[core]] gives only part of its output, recruits and resources.',
  },
  core: {
    name: 'Core state', word: 'core', icon: 'economy-photo/citizenship',
    text: 'A state that counts in full: its majority is accepted, it is your people\'s homeland, or you have ruled it long enough.',
  },
  consent: {
    name: 'Consent', icon: 'history-photo/concession',
    text: 'What the people of a core state are willing to give; subject and Home Rule peoples withhold part of their output.',
  },
  acceptance: {
    name: 'Accepted people', word: 'accepted', icon: 'economy-photo/citizenship',
    text: 'A people with citizens\' rights: calmer, it sends its full share of recruits and the states where it is the majority become cores.',
  },
  homerule: {
    name: 'Home Rule', icon: 'history-photo/home_rule', match: /\bHome Rule\b/,
    text: 'A people that governs itself: it keeps part of its output, sends fewer recruits and in time asks for a state of its own.',
  },
  legitimacy: {
    name: 'Legitimacy', icon: 'emblems/people',
    text: 'Whether the people want the party that governs; when another party leads in support, [[stability]] suffers.',
  },
  course: {
    name: 'Course of the state', word: 'course of the state', icon: 'economy-photo/economy',
    text: 'Where the state heads on the party square; funding it spends [[power|political power]] and draws support toward that corner.',
  },
  literacy: {
    name: 'Literacy', icon: 'economy-photo/schools', match: /\bliteracy\b/i,
    text: 'Schooling of the nation; it feeds research, raises the development cap and opens state focus slots.',
  },
  research: {
    name: 'Research points', word: 'research points', icon: 'economy-photo/schools',
    text: 'Weekly progress toward technologies; [[literacy]] raises it.',
  },
  officers: {
    name: 'Officers', icon: 'history-photo/martial_law',
    text: 'Generals and admirals; skill and traits add to the battle strength of the force they command.',
  },
  warscore: {
    name: 'War score', word: 'war score', icon: 'hud-photo/war_support',
    text: 'How the war stands — occupied land, the enemy capital, losses — and what the winner can spend at the peace table.',
  },
  truce: {
    name: 'Truce', icon: 'diplomacy-photo/peace',
    text: 'After a peace the two nations cannot declare war on each other for a while; every earlier war between them lengthens it.',
  },
  casusbelli: {
    name: 'Casus belli', word: 'casus belli', icon: 'diplomacy-photo/demand',
    text: 'A justified reason for war — a claim, kin or a declared rival — that makes declaring war far cheaper in [[power|political power]].',
  },
  autonomy: {
    name: 'Autonomy', icon: 'diplomacy-photo/vassal',
    text: 'How freely a vassal acts; high autonomy blocks annexation and lets it break away when its overlord falters.',
  },
  blockade: {
    name: 'Blockade', icon: 'navy-photo/blockade', match: /\bblockade[sd]?\b/i,
    text: 'An enemy fleet that holds a sea off your coast cuts the sea trade of the coastal states on it.',
  },
  seacontrol: {
    name: 'Sea control', word: 'sea control', icon: 'navy-photo/sea_control', match: /\bsea control\b/i,
    text: 'Each sea belongs to the side with more fleet strength there; a sea the enemy holds firmly is closed to your troops.',
  },
  // Kaynaklar: yalnız ikon. Kendi kartları var (tooltipData 'resource').
  food: { name: 'Food', icon: 'resources-photo/food', match: /\bfood\b/i },
  coal: { name: 'Coal', icon: 'resources-photo/coal', match: /\bcoal\b/i },
  iron: { name: 'Iron', icon: 'resources-photo/steel', match: /\biron\b/i },
  timber: { name: 'Timber', icon: 'resources/timber', match: /\btimber\b/i },
  horses: { name: 'Horses', icon: 'resources-photo/horses', match: /\bhorses\b/i },
  saltpeter: { name: 'Saltpeter', icon: 'resources-photo/nitrates', match: /\bsaltpeter\b/i },
  oil: { name: 'Oil', icon: 'resources-photo/oil', match: /\boil\b/i },
  rubber: { name: 'Rubber', icon: 'resources-photo/rubber', match: /\brubber\b/i },
};

/** Satır içi minik ikon; anahtarın resmi yoksa ''. Metinle aynı satırda, alt çizgisiz. */
export function termIcon(key) {
  const file = TERMS[key]?.icon;
  return file ? `<img class="tip-ico" src="${ICON}/${file}.png" alt="" draggable="false">` : '';
}

/**
 * Kartın içindeki sağlayıcı → sözlük anahtarı: `tipTerm('stability', ...)` ya da
 * eski `tipTerm('term', ..., 'unrest')` ile açılan terim de ikonunu alır.
 */
const TIP_KEY = {
  power: 'power', stability: 'stability', warsupport: 'warsupport', infamy: 'infamy', manpower: 'manpower',
  output: 'output', ic: 'industry', bills: 'bills', fund: 'fund', feed: 'feeding', develop: 'develop',
};
export function termKeyOf(tip, arg = '') {
  if (tip === 'def' || tip === 'term') return TERMS[arg] ? arg : null;
  if (tip === 'resource') return TERMS[String(arg).toLowerCase()] ? String(arg).toLowerCase() : null;
  return TIP_KEY[tip] ?? null;
}

/** İkon eşlemesi yapılan anahtarlar, uzun kalıp önce (development fund > development). */
export const MATCHED = Object.keys(TERMS).filter((key) => TERMS[key].match);
