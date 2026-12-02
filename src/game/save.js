// Kayıt/yükleme. 300 turluk oyun tek oturumda bitmediği için zorunlu.
//
// Kaydın içine arazi **yazılmaz**: dünya seed'den birebir yeniden üretilebiliyor
// (aynı seed -> aynı yükseklik, iklim, kültür). Yalnız oyun sırasında değişen
// şeyler saklanır. Bu, kaydı küçük tutar ama bir bedeli var: worldgen
// değişirse eski kayıtlar geçersizleşir, o yüzden SAVE_VERSION var.

import {
  AUTO_SLOT, listSaves, newSlotId, readSave, writeSave,
} from './saveStore.js';
import {
  createUnit, placeUnit, refreshArmy, resetUnitIds, resolveTypeId, stackFull, unitIdCursor, unitsOn,
} from './units.js';
import { refreshNavyState } from './navy.js';
import { refreshSeaLanes } from './seaLanes.js';
import { nodeNeighbors, nodeOf } from '../world/provinceGraph.js';
import { createCity, englishCityName } from './cities.js';
import { generateWorld } from '../world/worldgen.js';
import { generateNations } from '../world/nations.js';
import { cultureChecksum } from '../world/peoples.js';
import { ensureEconomy } from './economy.js';
import { ensureCommand, ensureCommandOptions } from './command.js';
import { ensureTraining } from './recruitment.js';
import { ensureBattles } from './battles.js';
import { ensureProvinces, refreshProvinceOwner } from './provinces.js';
import { ensurePolitics } from './politics.js';
import { ensureDelegation, restoreDelegation } from './delegation.js';
import { copyDiplo, copyRegard } from './relations.js';
import { restoreReplay, serializeReplay } from './replay.js';
import { copyLeader } from './leaders.js';

/** Barış teklifinin tam kopyası (listeler ayrı dizi; canlı oyunla paylaşılmaz). */
function copyPeaceOffer(entry) {
  const offer = entry?.offer ?? {};
  return {
    ...entry,
    offer: {
      ...offer,
      demands: [...(offer.demands ?? [])],
      concessions: [...(offer.concessions ?? [])],
      terms: [...(offer.terms ?? [])],
    },
  };
}

// Ordu sistemi yeniden yazıldı: cephe artık saklanmıyor (sınırdan türetiliyor),
// komuta tek listede toplandı ve muharebe kare anahtarlı oldu. v8'de kaldırılan
// yol ve şehir binası katmanları kare kaydından da çıktı.
// 9: silindirik sarmal dünya — worldgen çıktısı (falloff + periyodik gürültü)
// değişti, eski kayıtların dünyası aynı seed'den artık üretilemez.
// 10: ekonomi 2-7 hexlik province kümelerine taşındı — kare satırından
// province payload'ı çıktı, kümeler kendi bölümünde saklanıyor.
// 11: makro dünya şablonu — kıta iskeleti, bölge bazlı province boyları ve
// arketip ülke yerleşimi worldgen çıktısını kökten değiştirdi.
// 12: fiziksel coğrafya yeniden yazıldı (geography.js: omurga tabanlı kıtalar)
// ve standart dünya 160x96'ya sabitlendi — aynı seed başka bir dünya üretir.
// 13: alay artık anında belirmiyor, eğitim kuyruğuna giriyor (nation.training)
// ve subayların bir kolu var (general.branch). İkisi de türetilemez durumdur:
// yazılmazsa yüklemede sipariş edilmiş ordu ve amiraller buhar olur.
// 14: (önceki sürüm) dört yerleşik bina tipi.
// 15: bina donusumu — Construction Sector / University / Administration yerlesik
// binalari ulusal kurumlara cevrildi (nation.construction.capacity). v14
// kayitlari migrateConstructionV14 ile KAYIPSIZ yuklenir (bkz. construction.js).
// 16: butce yeniden yapilandirildi. economy.taxes -> taxRate,
// militaryWages/militaryProcurement -> armyFunding, adminFunding ve
// subsidyPolicy kaldirildi, social.health refaha katildi, defter satirlari
// yeniden adlandirildi (treasury.js LEDGER_LINES) ve on bir *Gold cizik alani
// silindi. Eski kayitlar TEMIZ REDDEDILIR — deneysel dalda karmasik goc
// yazmak, sessizce bozuk bir defterden iyidir.
// 17: vergi tek orandan UC SINIF ORANINA acildi. economy.taxRate ->
// economy.tax = { lower, middle, upper }. v16 kayitlari KAYIPSIZ yuklenir:
// eski tek oran, o kaydin hukumet yapisindaki agirliklarla uc orana bolunur
// (bkz. economy.js ensure + taxWeightsFor), yani yuklenen ulke ayni vergiyi
// ayni siniflardan toplamaya devam eder.
// 18: NUFUS OLCEGI. Butun nufus kaynaklari ve nufusa oranli butun sabitler
// POPULATION_SCALE ile carpildi (bkz. game/populationScale.js). Kayit
// dosyasindaki her nufus alani (province, sinif, alay insan gucu, tesis
// kadrosu, RGO kotasi) ESKI olcektedir; goc yazilsa on yerde bir alani
// atlamak yarim goc etmis bir kayit birakirdi ve yarim kayit reddedilen
// kayittan daha kotudur. v17 bilerek gocurulmez.
// 19: ASKER ARTIK NUFUSTAN SILINMIYOR. Askere alma province nufusundan adam
// cikariyordu; province.econ artik `soldiers` sayaciyla yalnizca "silah
// altinda" isaretler. v18 kayitlarinda nufus askerleri ICERMEZ ve `soldiers`
// alani yoktur; yuklenirse ulke nufusu oldugundan az gorunurdu.
// 20+: ANA YURT (bkz. world/cultures.js). province tuple'ina dorduncu alan
// olarak `homeland` eklendi. Surum ARTMADI: alan istege baglidir ve eski
// kayitta yoksa uretimden gelen deger zaten dogrudur (yalniz surgun onu
// degistirir ve surgun bu surumden once yoktu).
// 20: KULTUR CANLANDI (bkz. culture.js). province.econ'a `unrest`/`revoltWeeks`
// eklendi ve kume kultur bilesimi (province.cultures) artik KAYDA GIRIYOR —
// asimilasyon paylari yillar icinde kaydiriyor, uretimden turetilemez.
// v19 kayitlari kayipsiz yuklenir: alan yoksa bilesim uretilmis haliyle
// kalir, huzursuzluk sifirdan kendi hedefine yaklasir.
// 21: SIYASET SADELESTI (bkz. politics.js). nation.politics artik dort sabit
// parti, bes yasa (`laws`), yasa kilitleri ve dort yillik hukumet kilidi
// tasir; secim sayaclari ve 18 merdivenlik `reforms` dustu. v20 kayitlari
// KAYIPSIZ gocer: ensurePolitics eski bicimi tanir, iktidarin ideolojisini
// dort partiden birine, merdivenlerin ortalama ilerlemesini en yakin yasa
// kademesine cevirir; ozel sermaye aynen tasinir.
//
// v22: province ureteci surumlendi (worldgen genOptions.provinceGen; v2 sinirlari
// nehir/sirt/kiyi boyunca). Kayit bicimi ayni; v21 kaydi genOptions'unda alan
// tasimaz ve v1 bolumlemesiyle yeniden kurulur — goc kayipsiz.
//
// v23: ordular province MERKEZINDE durur, yuruyus province grafinda
// (world/provinceGraph). v22 kaydindaki ordu herhangi bir hexte olabilir:
// yuklemede kendi province merkezine (dolu ya da yabanci tumenliyse en yakin
// uygun merkeze) tasinir, hex yolu duser (general/emir ertesi hafta yeniden
// kurar), hex karede kurulmus muharebeler kapanir.
//
// v24: ULUSLAR ÇAĞI (bkz. TASARIM.md). Ekonomi baştan yazıldı: sınıflar, 42
// mal, fabrika kayıtları ve piyasa gitti; province econ'u kalkınma ve bina
// taşır, ulusun ekonomisi IC/kaynak/teçhizat stoğu, siyaseti SG/istikrar/
// savaş desteği/parti/yasa/danışman. Eski kayıtlar TEMİZ REDDEDİLİR: göç
// edilecek bir eşdeğer yoktur (sınıf parası bina değildir).
//
// v25: ÇAĞ 1900-1945 (calendar.js, era.js). Tur numarası artık 1900'den
// sayılır ve kampanya 2401 haftadır; 1836 kaydı yeni takvimde yanlış yılı
// gösterir, 3341. turdaki bir kayıt yüklenir yüklenmez zaferle biterdi.
// Şema aynı ama takvim değil: eski kayıtlar TEMİZ REDDEDİLİR.
//
// v26: DONANMA HAVUZU (navy.js). Savaş gemisi artık haritada birim değil,
// ulusun filosudur (nation.navy: gemiler, mürettebat draws'ı, bölge
// öncelikleri). v25 kaydındaki gemi birimleri bu şemada anlamsızdır:
// eski kayıtlar TEMİZ REDDEDİLİR.
//
// v27: TEK ÇUBUK (2026-10-15). Altın, borç, iflas, binalar ve inşaat kuyruğu
// kalktı: ulusun stoğu kalkınma fonudur (`nation.fund`, IC), province'te
// bina yerine sabit kale (`econ.fort`), ekonomide çubuk ve doyurma kolu.
// v26 kayıtlarının altını ve binaları bu şemada anlamsızdır: TEMİZ REDDEDİLİR.
//
// v28: HALKLAR DOĞUŞTA (2026-10-15, redesign D3; world/peoples.js). Ana halk
// artık çekirdeğin en büyük halkıdır, imparatorluklar alt halklarla doğar
// (yeni kültürler, yeni ana yurtlar, yeni Özgür Devlet yuvaları) ve başlangıçta
// komşu halk kabul edilmez. Aynı tohum başka bir halk haritası üretir: v27
// kaydının kültür satırları, ana yurtları ve ulus dizinleri yanlış halklara
// otururdu. Eski kayıtlar TEMİZ REDDEDİLİR. Yeni ulus alanı `homeRule`
// (özerk halklar, accepted'ın alt kümesi).
//
// 28+: TEKRAR KAYDI (replay.js). `replay` alanı eklendi, sürüm ARTMADI: alan
// isteğe bağlıdır, simülasyon onu okumaz. Alanı olmayan kayıt aynen yüklenir ve
// tekrar yükleme ayından başlar; sürümü artırmak bütün v28 kampanyalarını
// reddederdi.
//
// 28+: KÜLTÜR ÜRETECİ SÜRÜMÜ (genOptions.cultureGen; world/cultures.js). Sürüm
// ARTMADI: v22 provinceGen deseni. Alanı olmayan v28 kaydı cultureGen 1 ile,
// yani kendi halk haritasıyla kurulur; kültür izi (cultureChecksum) tutar.
export const SAVE_VERSION = 28;
/** Göçü bilinen eski sürümler: deserialize bunları da kabul eder. */
const MIGRATABLE_VERSIONS = new Set([]);

/**
 * Siparişin tuttuğu insanlar (recruitment.js): halk defteriyle derin kopya.
 * Alanı olmayan v26 kaydının siparişi eski yoldan, sahaya çıkarken toplanır.
 */
function copyDraws(item) {
  if (!Array.isArray(item.draws)) return {};
  return { draws: item.draws.map((draw) => ({ ...draw, by: { ...(draw.by ?? {}) } })) };
}

/**
 * Bölümleme parmak izi. Kayıt, kümelerin seed'den birebir yeniden
 * üretileceğine güvenir; worldgen kayarsa econ satırları yanlış kümelere
 * oturur. Checksum uyuşmazsa yükleme sessiz bozulma yerine temiz reddeder.
 */
function partitionChecksum(world) {
  let h = 2166136261 >>> 0;
  for (const province of world.provinces ?? []) {
    h = Math.imul(h ^ province.id, 16777619) >>> 0;
    for (const idx of province.tileIdx) h = Math.imul(h ^ idx, 16777619) >>> 0;
  }
  return h;
}

/** Ulusun tur içinde değişen alanları. */
// `mobilization` kucuk bir nesnedir ({active, since, target}); yazilmazsa
// yuklenen oyunda seferber ordu "duzenli" sayilir ve baristа hic terhis olmaz.
// `cultureBacklashUntil`: kultur kabulunun milliyetci tepkisi (culture.js).
// Yazilmazsa yuklenen oyun bedeli odemeden kazanci devralir.
// `accepted`: kabul edilen kulturler. Kurulusta tohumdan turetilir ama ARTIK
// OYUN ICINDE DEGISIR (acceptCulture); yazilmazsa yuklemede imparatorlugun
// butun siyasi kazanimi silinir.
const NATION_FIELDS = [
  'fund', 'infamy', 'alive', 'mobilization', 'cultureBacklashUntil', 'accepted',
  // Ulusal hareketler (movements.js): ilerleme, sikiyonetim/taviz/katliam
  // tarihleri. Turetilemez: yazilmazsa yuklenen oyunda bomba sifirlanir.
  'movements',
  // Uluslar Çağı: siyasi sayaçlar, ambargo, talepler, zafer hedefi,
  // geçici değiştiriciler, kalıcı fikirler, gündem ve bekleyen olay kartları.
  'power', 'stability', 'warSupport', 'prestige', 'embargoes', 'claims',
  'goal', 'startProvinces', 'timed', 'ideas', 'agenda', 'cards', 'fullName', 'formerName',
  // Kura (levy.js): kuradan çıkarılan halklar ve halk halk şehit defteri.
  // Türetilemez: yazılmazsa yüklenen oyun kutuları ve savaşın hafızasını kaybeder.
  'levyExcluded', 'fallen',
  // Kararların bekleme süreleri (decisions.js). Yazılmazsa yüklenen oyunda
  // bekleyen her karar hemen yeniden alınabiliyordu: 1900 dünyasında SG bol
  // olduğundan kaydet-yükle üçüncü haftada dallanıyordu (ölçüldü).
  'decisions',
  // Donanma (navy.js): gemiler (sağlık, liman, yol, mürettebat), bölge
  // öncelikleri; batan gemi sayacı. Türetilemez.
  'navy', 'shipsLost',
  // Odak listesi: kabine boş odak yuvalarını doldursun mu (false = hayır).
  'focusAuto',
  // Kalkınma önceliği (econ/investment.js DEV_PRIORITIES); yazılmazsa 'balanced'.
  'devPriority',
  // Kurtarıcı geçişi (nationBirth.js): kopan devletin eski efendisinin
  // düşmanlarına verdiği askerî geçiş. Yazılmazsa yüklenen oyunda ordu cepte kalır.
  'passage',
  // Kültür politikaları (culturePolicy.js): zorla asimilasyon listesi, iskân.
  'forcedAssimilation', 'resettlement',
  // Oyuncunun kabulünü geri aldığı halklar (culture.revokeCulture). Yazılmazsa
  // yüklenen oyunda AUTO kabine oyuncunun geri aldığını yeniden kabul edebilir.
  'revoked',
  // Çıkarma (landings.js): düşman başına son deneme haftası.
  'landings',
  // Özerk halklar (redesign D1/D3): accepted'ın alt kümesi. Kuruluşta iki
  // imparatorlukta doğar, oyunda bunalımla değişir; yazılmazsa yüklenen oyun
  // özerkliği sessizce vatandaşlığa indirirdi.
  'homeRule',
  // Diplomasi (relations.js, pacts.js): ilişki defteri, elçiler, elle ilan
  // edilen rakip ve kilidi. Türetilemez; yokken (eski kayıt) boş defter ve
  // atanmış rakip — bugünkü dünya. Yüklemede derin kopyalanır (aşağıda).
  'regard', 'envoys', 'rivalChosen', 'rivalLockUntil',
  // Politika paketi (policies.js): doktrin, işgal yasası, kamp rejimi ve halkları,
  // kaynaşma, sürekli emirler. Yokken (eski kayıt) bugünkü dünya: kayıt sürümü aynı.
  'policies',
  // Tarafsızlık duruşu (TASARIM §21, statecraft.js): `{since, lockUntil}`. Yokken
  // (eski kayıt) tarafsız değil. Öteki §21 kayıtları treaties/passage içindedir.
  'neutrality',
];

export function serialize(game) {
  const world = game.world;
  const turns = game.turns;

  // Sahiplik/kültür/işgal: yalnız üretilenden **farklı** olan kareler yazılır.
  // Küme ekonomisi kare satırında DEĞİL kendi bölümünde durur (aşağıda).
  const tiles = [];
  world.forEach((tile, index) => {
    if (
      tile.owner < 0
      && (tile.controller ?? tile.owner) === tile.owner
      && !tile.heldSince
      && tile.culture === tile.baseCulture
    ) return;
    tiles.push([
      index, tile.owner, tile.culture, tile.heldSince ?? 0,
      tile.controller ?? tile.owner,
    ]);
  });

  // Küme ekonomileri. Sanayi alanları da yazılır: runFactories her hafta
  // tazeler ama yüklemeden sonraki İLK hafta gelişim baskısı bu değerleri
  // okur — sıfırla başlatmak kaydet-yükle simülasyonunu dallandırıyordu.
  // Ucuncu alan: kultur bilesimi. Asimilasyon (bkz. culture.js) bu paylari
  // yillar icinde kaydirir; uretimden yeniden turetilemez, yazilmazsa
  // yuklenen dunya bir asrin asimilasyonunu geri alir.
  const provinces = (world.provinces ?? []).map((province) => (
    province.econ ? [
      province.id,
      // `levied` (halk halk silah altındaki) iç nesnedir: sığ kopya canlı
      // dünyayla paylaşılır, kayıt sonradan değişirdi.
      { ...province.econ, ...(province.econ.levied ? { levied: { ...province.econ.levied } } : {}) },
      // Pay YUVARLANMAZ. 5 haneye kirpmak denendi ve save-audit yakaladi:
      // paylar toplami 1'den kayiyor, asimilasyon baska bir hafta cogunlugu
      // ceviriyor ve yuklenen oyun kesintisiz kosudan dallaniyordu.
      (province.cultures ?? []).map((row) => [row.id, row.share]),
      // Dorduncu alan: ANA YURT. Normalde uretimden tohumla birebir gelir ve
      // yazilmasi gerekmezdi — ama SURGUN ve TOPLAMA onu siliyor
      // (culturePolicy.js). Yazilmazsa yuklenen dunya surgunu geri alir ve
      // gitmis bir halk kendi yurdunda yeniden bagisik olur.
      province.homeland ?? -1,
      // Beşinci alan: tarihî çekirdek. Büyük X kurulunca ana yurt çekirdek
      // olur (unification.formNation); üretimden türetilemez.
      province.coreOf ?? -1,
    ] : null
  )).filter(Boolean);

  return {
    version: SAVE_VERSION,
    savedAt: new Date().toISOString(),
    seed: world.seed,
    options: world.genOptions ?? {},
    provinceChecksum: partitionChecksum(world),
    // Halk yerleşiminin üretim izi (v28): bölümleme izi kültüre kördür.
    cultureChecksum: world.cultureChecksum ?? null,
    provinces,
    turn: turns.turn,
    playerNation: turns.playerNation,
    // Saatin gun sayaci. Yazilmazsa yuklemeden sonra takvim hafta icinde geri
    // kayar (bkz. hud.js gameDate notu); tur tabani artik korusa da dogru
    // gunu geri getirmenin tek yolu bunu kaydetmektir.
    clockDay: game?.clock?.day ?? 0,
    // Tur zarinin durumu. Yazilmazsa yukleme zari basa sarar; savas ilanlari,
    // muharebe zarlari ve koalisyon kontrolleri bastan baska sonuc verir.
    rngState: turns.rng.state(),
    log: turns.log.slice(0, 20),
    market: world.market,
    // Dünya olayları takvimi (worldEvents.js) ve kurulmuş büyük uluslar
    // (unification.js). Takvim tohumdan yeniden kurulabilir ama `fired`
    // bayrakları kurulamaz: yazılmazsa başlamış olay yüklemede yeniden ateşlenir.
    worldEvents: world.worldEvents ?? null,
    formedNations: world.formedNations ?? null,
    // Sınır tarihi (replay.js): geçmiş türetilemez, yazılmazsa tekrar kaybolur.
    replay: serializeReplay(world),
    // Gazete arşivi (press.js): basılmış sayılar türetilemez. Simülasyon okumaz.
    press: world.press ?? null,
    // Oyuncunun imzası/mührü (ui/signature.js). Simülasyon okumaz; yoksa profilden gelir.
    playerMark: world.playerMark ?? null,
    // Dünya krizleri (crises.js): açık krizler, kıvılcım ısıları, bekleme ve
    // geçmiş türetilemez. Yazılmazsa yüklenen oyun krizlerden kopar.
    crises: world.crises ?? null,
    battleSystem: {
      nextId: world.battleSystem?.nextId ?? 1,
      // Aktif muharebeler ARTIK kayda girer. Eskiden bilerek dusuruluyordu
      // ("yuklemede iptal edilir") ve bu, muharebe ortasinda alinan kaydi
      // kesintisiz kosudan DALLANDIRIYORDU (save-audit bunu yakaladi: ayni
      // tohumda 100 hafta sonra hazine/fiyat farki). Muharebe nesnesi saf
      // veridir (kimlikler + sayaclar); birim kimlikleri kayittan aynen
      // dondugu icin uyelik yeniden baglanabilir (bkz. deserialize).
      battles: (world.battleSystem?.battles ?? []).map((battle) => ({ ...battle })),
    },
    commandSystem: { nextId: world.commandSystem?.nextId ?? 1 },
    // Son deniz muharebeleri (navy.js, 26 hafta): donanma panelinin geçmişi.
    // Hâkimiyet ve abluka türetilir, raporlar türetilemez.
    navyReports: world.navyState?.reports ?? [],
    // Kaçınma kayıtları (navy.js, 26 hafta): "neden muharebe olmadı" geçmişi.
    navyEvasions: world.navyState?.evasions ?? [],
    // Her gemi sınıfının dünyadaki ilk gemisi (dretnot anı): bir kez duyurulur.
    navyFirsts: world.navyFirsts ?? {},
    // Birim kimlik sayaci (bkz. units.unitIdCursor).
    unitSystem: { nextId: unitIdCursor() },
    tiles,
    nations: world.nations.map((n) => {
      const out = {
        id: n.id, economy: n.economy, politics: n.politics,
        // Arastirma: biriken puan + tamamlanan teknolojiler. Kayit disi
        // kalirsa oyuncu yuzyillik teknoloji birikimini yuklemede kaybeder.
        research: n.research ?? null,
        // Ulusal vakayiname ve olay durum makinesi. Turetilemez veri:
        // yazilmazsa yuklemeden sonra oyun ayni borcu/rejimi ikinci kez
        // duyurur ve kampanyanin tarihi silinir (bkz. chronicle.js).
        chronicle: (n.chronicle ?? []).map((entry) => ({ ...entry })),
        events: n.events
          ? {
            ...n.events,
            said: { ...(n.events.said ?? {}) },
            atWarWith: { ...(n.events.atWarWith ?? {}) },
          }
          : null,
        // Kampanya sayaclari: kapanis ekraninin savas/zirve/borc satirlari.
        tally: n.tally ? { ...n.tally } : null,
        // Acilis kesiti: kapanis ekraninin "nereden nereye" olcusu. Bir kez
        // yazilir; kayit disi kalirsa yuzyilin baslangici kaybolur.
        opening: n.opening ? { ...n.opening } : null,
        // Diplomatik kimlik: rakip + sinirli hafiza. Kayit disi kalirsa
        // yukleme sonrasi rakipler tazelenene kadar bos gorunur ve "kime
        // toprak kaybetti" tarihi silinirdi.
        rivalId: n.rivalId ?? null,
        memory: (n.memory ?? []).map((entry) => ({ ...entry })),
        // Lider: kişiliği YZ kararını okur, kayıttan aynı dönmeli.
        leader: copyLeader(n.leader),
        leaderCount: n.leaderCount ?? 0,
        leaderPast: (n.leaderPast ?? []).map((entry) => ({ ...entry })),
        rallyPoint: n.rallyPoint ?? null,
        // AUTO anahtarlari ve her alanin son otomatik eylemi. Turetilemez
        // veri: yazilmazsa yuklenen oyun butun devirleri kapali baslatir ve
        // oyuncu devrettigini sandigi bakanligi sessizce geri alir.
        delegation: ensureDelegation(n),
        // Eğitim kuyruğu: ödenmiş sipariş. Kayıt dışı kalırsa oyuncu parasını
        // ve teçhizatını yükleme ekranında kaybeder.
        training: {
          nextId: ensureTraining(n).nextId,
          queue: ensureTraining(n).queue.map((item) => ({
            ...item, equipment: { ...item.equipment }, ...copyDraws(item),
          })),
        },
        command: { ...ensureCommandOptions(n) },
        // Barış masasında imzalanan süreli şartlar. Türetilebilir veri değil:
        // yazılmazsa tazminat, vassallık ve silahsızlanma yüklemede buhar olur.
        treaties: (n.treaties ?? []).map((t) => ({ ...t })),
        // Cephe kareleri yazılmaz: sınırdan türetilen veridir, ilk haftalık
        // işleyişte kendiliğinden geri gelir.
        generals: (n.generals ?? []).map(({ front, ...g }) => ({
          ...g,
          traits: [...g.traits],
          divisions: [...(g.divisions ?? [])],
        })),
      };
      for (const f of NATION_FIELDS) out[f] = n[f];
      // Baskent uretimden gelmeyebilir: uyanan isyanci devletinki ayaklanmadan,
      // ezici zaferde baskentini yitirenin ki barisin tasimasindan
      // (peace.relocateCapital). Yazilmazsa yuklemede uretimdeki eski
      // kareye doner ve yuklenen oyun devam edenden ayrisir.
      if (n.capital) out.capitalAt = [n.capital.q, n.capital.r];
      return out;
    }),
    relations: world.relations.map((row, a) => row.map((rec, b) => (
      // Dorduncu alan savasin kayip defteri: warscore'un yipranma bileseni
      // ona bakar, kaydedilmezse yuklenen savas "hic kan dokulmemis" olur.
      // Besinci/altinci alan: tekrarlanan savas sayaci (repeatScale/ateskes
      // suresi buna bakar) ve savas-ilerleme zirveleri (stall olcumu).
      // Ikisi de dusurulunce yuklenen oyunda kazanan MASAYA BASKA HAFTA
      // oturuyordu — olculdu: +77. haftada tek seferlik £229 tazminat farki,
      // kaydet-yukle dallanmasinin son kaynagi buydu.
      // Yedinci alan: savas hedefleri (bkz. peace.js warGoalOf). Yazilmazsa
      // yuklenen savasin masasi "bu savas neydi" sorusunu cevaplayamaz.
      // Sekizinci/dokuzuncu/onuncu alan: ultimatom (savasin baslayacagi hafta),
      // ilan sebebi ve saldirgan. Yazilmazsa yuklenen ultimatom asla savasa
      // donusmez (warAt yok -> 0 -> hemen baslar) ve masa kimin actigini bilmez.
      b <= a || !rec ? null : [rec.state, rec.since, rec.truceUntil ?? 0, rec.losses ?? null,
        rec.wars ?? 0, rec.peaks ?? null, rec.goals ?? null, rec.warAt ?? 0,
        rec.reason ?? null, rec.aggressor ?? null]
    ))),
    // Müttefikleri savaşa çağırma kuyruğu: ilan haftası yazılır, ertesi
    // haftanın diplomasi evresi boşaltır (alliances.runDiplomacyAI). Kayda
    // girmezse elle ilandan hemen sonra alınan kayıtta savunanın müttefikleri
    // savaşa hiç katılmıyordu.
    pendingWarCalls: (world.pendingWarCalls ?? []).map((call) => ({ ...call })),
    // Oyuncunun masası (çağrı, teklif, talep) ve teklif kapısının sayaçları
    // (relations.ensureDiplo). Yazılmazsa yüklenen oyunda cevap bekleyen çağrı
    // kaybolur ve YZ aynı teklifi farklı haftada yeniden gönderir.
    diplo: copyDiplo(world.diplo),
    // YZ'nin barış teklifleri. Yazılmazsa yüklemede masadan düşer ve
    // ai.hasPeaceOffer YZ'ye farklı bir haftada yeniden teklif ettirirdi
    // (kaydet-yükle ayrışması).
    peaceOffers: (game.peaceOffers ?? []).map(copyPeaceOffer),
    nextPeaceOfferId: game.nextPeaceOfferId ?? 1,
    cities: world.cities.map((c) => ({
      name: c.name,
      q: c.tile.q,
      r: c.tile.r,
      nationId: c.nationId,
      level: c.level,
      pop: c.pop,
    })),
    units: world.units.map((u) => ({
      id: u.id,
      type: u.type.id,
      nationId: u.nationId,
      q: u.tile.q,
      r: u.tile.r,
      // Ayni karedeki yigin sirasi: tile.unit = yiginin ilk uyesi; savunmayi
      // ve ekranda gorunen tumeni o belirler. Yazilmazsa yukleme kimlik
      // sirasina dizer ve kesintisiz kosudan ayrilir (olculdu: 9 karede).
      stack: Math.max(0, (u.tile.units ?? []).indexOf(u)),
      hp: u.hp,
      maxHp: u.maxHp,
      path: u.path?.map((tile) => ({ q: tile.q, r: tile.r })) ?? null,
      progress: u.progress ?? 0,
      // Yeniden-yol sayaci. Turetilemez ve KAYIT DISI KALIRSA OYUNU
      // DALLANDIRIR: yuklenen birim taze bir yeniden-hesap butcesiyle
      // baslar, kapali yolu tekrar dener ve kesintisiz kosunun secmedigi
      // rotayi (orn. deniz gecisi) secer. Olculdu (tohum CO-8, 5. ulke,
      // 181. hafta): yuklenmis kosuda bir kara tumeni denize biniyor ve
      // haftalik konvoy tedariki £27 fazla yaziliyordu.
      reroutes: u.reroutes ?? 0,
      embarked: u.embarked,
      // Denize bindiği hafta (movement.stepInto): çıkarma notu "11 hafta denizde" der.
      embarkedAt: u.embarkedAt ?? null,
      order: u.order
        ? { type: u.order.type, tq: u.order.target?.q, tr: u.order.target?.r }
        : null,
      regiments: u.regiments?.map((regiment) => ({ ...regiment })) ?? null,
      organization: u.organization,
      morale: u.morale,
      retreatUntil: u.retreatUntil ?? 0,
      attackReadyAt: u.attackReadyAt ?? 0,
      entrenchment: u.entrenchment ?? 0,
      // Kuşatma bayrağı (battles.markEncircled): haftanın muharebesinden önce
      // kurulur ve o hafta YZ'nin saldırı tahmini onu okur. Yazılmazsa yüklenen
      // oyunun ilk haftası cebi görmez ve kesintisiz koşudan dallanır.
      encircled: u.encircled ? 1 : 0,
      // Cephede tuttuğu province: yüklemede tümenler yerlerinde kalsın.
      post: u.post ? { ...u.post } : null,
      // Oyuncunun bekleyen emri (movement.js directive): ültimatomda verilen
      // "savaş başlayınca oraya git" emri yazılmazsa yüklemede kayboluyordu.
      // `tries` da taşınır; sayaç sıfırlanırsa yüklenen koşu vazgeçme anını
      // kaydırıp kesintisiz koşudan ayrılır.
      directive: u.directive ? { ...u.directive } : null,
    })),
  };
}

/**
 * Ordunun province düğümüne oturması (v23 göçü; yeni kayıtta zaten düğümdedir).
 * Kendi province merkezi doluysa ya da yabancı tümen varsa graf üzerinde en
 * yakın uygun merkez seçilir. Hex karelerden oluşan eski yol bırakılır.
 */
function settleOnNode(world, unit) {
  if (unit.path?.some((step) => nodeOf(world, step) !== step)) {
    unit.path = null;
    unit.progress = 0;
  }
  const home = nodeOf(world, unit.tile);
  if (!home || home === unit.tile) return;
  const fits = (tile) => !stackFull(tile)
    && unitsOn(tile).every((other) => other.nationId === unit.nationId)
    && (unit.type.domain !== 'land' || tile.terrain.passable || tile.terrain.navigable);
  const seen = new Set([home]);
  const queue = [home];
  for (let head = 0; head < queue.length && head < 400; head++) {
    const tile = queue[head];
    if (fits(tile)) {
      placeUnit(unit, tile);
      return;
    }
    for (const near of nodeNeighbors(world, tile)) {
      if (seen.has(near) || near.terrain.water) continue;
      seen.add(near);
      queue.push(near);
    }
  }
}

/**
 * Kaydı oyuna geri yükler. Dünyayı seed'den yeniden üretip üstüne durumu yazar.
 * @returns {boolean} başarılı mı
 */
export function deserialize(game, data) {
  // Rework sirasinda dunya semasi degisti; eski surumler guvenle acilamaz.
  if (!data || (data.version !== SAVE_VERSION && !MIGRATABLE_VERSIONS.has(data.version))) {
    return false;
  }

  // 1) Aynı seed ve ayarlarla dünyayı yeniden kur (arazi, iklim, kültür aynı).
  // Province ureteci surumu kayitla gelir; alani olmayan eski kayit v1
  // bolumlemesiyle yazilmistir (bkz. provinces-gen PROVINCE_GEN_LATEST).
  // Earth bolge kurali da ayni desen: alani olmayan Earth kaydi kalibrasyondan
  // once baslamistir (bkz. world/earthRules.js EARTH_RULES_LATEST).
  // Ülke toprağı ve kültür üreteçleri aynı desende: alanı olmayan kayıt v1 sınırlarıyla ve
  // etnik mozaikten önceki halk haritasıyla başlamıştır (nations.NATION_GEN_LATEST,
  // cultures.CULTURE_GEN_LATEST).
  const options = { provinceGen: 1, nationGen: 1, cultureGen: 1, ...data.options };
  if (options.map === 'earth') options.earthRules ??= 1;

  // Bölümleme parmak izi tutmuyorsa worldgen kaymış demektir: econ satırları
  // yanlış kümelere oturacağına yükleme temiz reddedilir. Sınama CANLI oyuna
  // dokunmadan, ayrı kurulan dünyada yapılır: newWorld önce çağrılınca
  // reddedilen yükleme süren kampanyayı silip yerine boş dünya bırakıyordu.
  const fresh = generateWorld(data.seed, options);
  if (Number.isFinite(data.provinceChecksum)
    && data.provinceChecksum !== partitionChecksum(fresh)) return false;
  // Halk izi de aynı ayrı dünyada sınanır: alt halk geçişi (world/peoples.js)
  // ulus üretiminin içindedir, bölümleme izi onu görmez.
  if (Number.isFinite(data.cultureChecksum)) {
    generateNations(fresh, {
      seed: `${data.seed}-nations`, count: options.nationCount ?? null, total: options.nationTotal ?? null,
    });
    if (data.cultureChecksum !== cultureChecksum(fresh)) return false;
  }

  game.newWorld(data.seed, options);
  const world = game.world;
  const turns = game.turns;

  // 2) Üretimden gelen durumu temizle: kayıt tam durumu taşır.
  world.units.length = 0;
  world.cities.length = 0;
  world.forEach((t) => {
    t.unit = null;
    t.units = [];
    t.city = null;
    t.workedBy = null;
    t.owner = -1;
    t.controller = -1;
  });

  // 3) Kareler
  for (const [index, owner, culture, heldSince, controller = owner] of data.tiles) {
    const tile = world.tiles[index];
    if (!tile) continue;
    tile.owner = owner;
    tile.controller = Number.isInteger(controller) ? controller : owner;
    tile.culture = culture;
    tile.heldSince = heldSince;
  }

  // 3b) Küme ekonomileri: taze üretilen econ'un üzerine kayıttaki durum yazılır.
  // Paylaşılan referans korunur — üye karelerin tile.province'i aynı nesne.
  for (const [id, econ, cultures, homeland, coreOf] of data.provinces ?? []) {
    const province = world.provinces?.[id];
    if (!province?.econ || !econ) continue;
    Object.assign(province.econ, econ);
    // Kultur bilesimi kayittan gelir (asimilasyon onu degistirmis olabilir).
    // Eski kayitta alan yok: uretilmis bilesim oldugu gibi kalir.
    if (cultures?.length) {
      province.cultures = cultures.map(([cultureId, share]) => ({ id: cultureId, share }));
      province.culture = province.cultures[0]?.id ?? province.culture;
    }
    // Alan eski kayitta yoktur: o durumda uretimden gelen deger dogrudur.
    if (homeland != null) province.homeland = homeland;
    if (coreOf != null) province.coreOf = coreOf;
  }
  // Hukuki sahip üye çoğunluğundan: kayıt savaşın ortasında alınmış olabilir.
  // Taze üretilen dünyanın sahibi kayıttakinden farklıysa refresh çekirdek
  // saatini "şimdi"ye çeker; kayıttaki saat geri yazılır, yoksa yüklenen
  // oyunda fethin yaşı sıfırlanıp çekirdek kayboluyordu (audit:save).
  for (const province of world.provinces ?? []) {
    const since = province.econ?.ownedSince;
    const focus = province.econ?.focus ?? null;
    const grievance = province.econ?.grievance;
    const revoltWeeks = province.econ?.revoltWeeks;
    refreshProvinceOwner(world, province);
    if (Number.isFinite(since)) province.econ.ownedSince = since;
    // State odağı da: setProvinceOwner sahip değişince onu siler (yeni sahibin
    // yuvası). Burada sahip DEĞİŞMİYOR, üretilen dünyadan kayıttakine dönüyor;
    // silinince fethedilmiş state'lerin Integration odağı yüklemede kayboluyordu.
    if (province.econ) province.econ.focus = focus;
    // Biriken şikâyet de aynı sebeple (setProvinceOwner sıfırlar): yoksa
    // fethedilmiş state'lerin yılları yüklemede siliniyordu (audit:save).
    if (province.econ && Number.isFinite(grievance)) province.econ.grievance = grievance;
    // İsyan sayacı da (2026-11-23'ten beri setProvinceOwner sıfırlar): yoksa yüklenen oyunda
    // kaynayan state'in sayacı silinip ayaklanma haftalarca ertelenirdi (audit:save).
    if (province.econ && Number.isFinite(revoltWeeks)) province.econ.revoltWeeks = revoltWeeks;
  }

  // 4) Uluslar
  for (const saved of data.nations) {
    const nation = world.nations[saved.id];
    if (!nation) continue;
    // v20 öncesi kayıtta `accepted` yoktur: üretimin değeri kalır. undefined
    // yazılınca kuruluşta kabul edilen komşu kültürler yabancı sayılıyordu.
    for (const f of NATION_FIELDS) {
      if (f === 'accepted' && saved[f] === undefined) continue;
      nation[f] = saved[f];
    }
    if (saved.capitalAt) nation.capital = world.get(saved.capitalAt[0], saved.capitalAt[1]) ?? nation.capital;
    nation.economy = saved.economy ?? nation.economy;
    // Politics eski kayıtlarda yoktur. Başlangıçta üretilen turn-1 verisini
    // taşımak yerine null bırakılır; ensurePolitics partileri ve yasaları
    // yeniden kurar, v20 biçimini de yenisine göçürür.
    nation.politics = saved.politics ?? null;
    // Eski kayitta yok: ensureResearch bos kayitla kurar (teknoloji sifirdan
    // baslar, takvim kapisi zaten calismaya devam eder). Diziler KOPYALANIR —
    // dosyanin geri kalani da oyle yapiyor (chronicle/treaties/generals) ve
    // takma ad birakmak ayni yuku iki kez deserialize eden betiklerde
    // canli duruma sizdiriyordu.
    nation.research = saved.research
      ? {
        ...saved.research,
        done: [...(saved.research.done ?? [])],
        queue: [...(saved.research.queue ?? [])],
      }
      : null;
    // `idleNotifiedAt` KAYIT ALANI DEGIL, "bu karti en son ne zaman bastim"
    // isaretidir; bildirimler kayda girmedigi icin yuklemeden sonra kart yok
    // ama isaret dolu kaliyor ve uyari bir daha hic cikmiyordu (Astra6 R1).
    if (nation.research) {
      delete nation.research.idleNotifiedAt;
      delete nation.research.idleSince;   // 0174f86'nin eski adi
    }
    // Eski kayitta yoktur: bos tarih ve bos durum makinesiyle baslar. Durum
    // makinesi bos oldugunda ilk hafta mevcut durumu "baslangic" sayar,
    // dolayisiyla yuklemeden sonra sahte olay uretmez.
    nation.chronicle = (saved.chronicle ?? []).map((entry) => ({ ...entry }));
    nation.events = saved.events
      ? { ...saved.events, said: { ...(saved.events.said ?? {}) } }
      : null;
    nation.opening = saved.opening ? { ...saved.opening } : null;
    nation.rivalId = saved.rivalId ?? null;
    nation.memory = (saved.memory ?? []).map((entry) => ({ ...entry }));
    // Liderden önceki v28 kayıtta yok: runLeaders ilk haftada tohumdan kurar.
    nation.leader = copyLeader(saved.leader);
    nation.leaderCount = saved.leaderCount ?? 0;
    nation.leaderPast = (saved.leaderPast ?? []).map((entry) => ({ ...entry }));
    // Diplomasi: NATION_FIELDS takma adla atadı; derin kopya (aynı yükü iki
    // kez deserialize eden betiklerde canlı duruma sızmasın).
    nation.policies = saved.policies ? JSON.parse(JSON.stringify(saved.policies)) : undefined;
    nation.regard = copyRegard(saved.regard);
    nation.envoys = [...(saved.envoys ?? [])];
    nation.rivalChosen = saved.rivalChosen ?? null;
    nation.rivalLockUntil = saved.rivalLockUntil ?? 0;
    nation.tally = saved.tally ? { ...saved.tally } : null;
    nation.rallyPoint = saved.rallyPoint ?? null;
    // Eski kayitta yok: butun alanlar kapali baslar (guvenli varsayilan).
    restoreDelegation(nation, saved.delegation);
    nation.treaties = (saved.treaties ?? []).map((t) => ({ ...t }));
    nation.training = saved.training
      ? {
        nextId: saved.training.nextId ?? 1,
        queue: (saved.training.queue ?? []).map((item) => ({
          ...item, equipment: { ...(item.equipment ?? {}) }, ...copyDraws(item),
        })),
      }
      : null;
    ensureTraining(nation);
    nation.command = saved.command ? { ...saved.command } : null;
    ensureCommandOptions(nation);
    nation.generals = (saved.generals ?? []).map((g) => ({
      ...g,
      traits: [...(g.traits ?? [])],
      stance: g.stance ?? 'hold',
      target: g.target ?? null,
      planning: g.planning ?? 0,
      // Cephe kareleri kaydedilmez: ilk haftalik islemede sinirdan turetilir.
      front: [],
    }));
  }

  // 5) İlişkiler — simetrik nesne paylaşımı korunmalı.
  for (let a = 0; a < data.relations.length; a++) {
    for (let b = a + 1; b < data.relations.length; b++) {
      const entry = data.relations[a][b];
      if (!entry) continue;
      const rec = { state: entry[0], since: entry[1], truceUntil: entry[2] };
      if (entry[3]) rec.losses = { ...entry[3] };
      if (entry[4]) rec.wars = entry[4];
      if (entry[5]) rec.peaks = { ...entry[5] };
      if (entry[6]) rec.goals = { ...entry[6] };
      if (entry[7]) rec.warAt = entry[7];
      if (entry[8]) rec.reason = entry[8];
      if (entry[9] != null) rec.aggressor = entry[9];
      world.relations[a][b] = rec;
      world.relations[b][a] = rec;
    }
  }
  // Eski kayitta alan yok: kuyruk bos baslar, yani bugunku davranis.
  world.pendingWarCalls = (data.pendingWarCalls ?? []).map((call) => ({ ...call }));
  world.diplo = copyDiplo(data.diplo) ?? { nextId: 1, pending: [], cooldown: {}, lastProposal: -9999 };
  game.peaceOffers = (data.peaceOffers ?? []).map(copyPeaceOffer);
  game.nextPeaceOfferId = data.nextPeaceOfferId ?? 1;

  // 6) Şehirler
  for (const saved of data.cities) {
    const tile = world.get(saved.q, saved.r);
    if (!tile) continue;
    const city = createCity(
      world, tile, saved.nationId, englishCityName(saved.name), saved.level, saved.pop,
    );
  }

  // 7) Birimler
  const pendingOrders = [];
  const unitIds = new Map();
  for (const saved of data.units) {
    const tile = world.get(saved.q, saved.r);
    if (!tile) continue;
    // Kaldirilan birim tipleri (örn. Scout) yeni karşılıklarına çevrilir.
    const unit = createUnit(resolveTypeId(saved.type), saved.nationId, tile, world.nations[saved.nationId]);
    if (saved.maxHp) unit.maxHp = saved.maxHp;
    unit.hp = saved.hp;
    unit.path = saved.path?.map((step) => world.get(step.q, step.r)).filter(Boolean) ?? null;
    if (!unit.path?.length) unit.path = null;
    unit.progress = saved.progress ?? 0;
    unit.reroutes = saved.reroutes ?? 0;
    unit.embarked = saved.embarked;
    if (saved.embarkedAt != null) unit.embarkedAt = saved.embarkedAt;
    if (saved.regiments?.length) {
      unit.regiments = saved.regiments.map((regiment) => ({
        ...regiment,
        // Old starting armies were not deducted from province population.
        // An explicit empty draw list prevents disbanding them from creating
        // thousands of residents out of thin air.
        draws: Array.isArray(regiment.draws)
          ? regiment.draws.map((draw) => ({ ...draw })) : [],
      }));
      refreshArmy(unit);
    }
    unit.organization = saved.organization ?? saved.morale ?? unit.organization;
    unit.morale = unit.organization;
    unit.retreatUntil = saved.retreatUntil ?? 0;
    unit.encircled = Boolean(saved.encircled);
    unit.attackReadyAt = saved.attackReadyAt ?? 0;
    unit.entrenchment = Math.max(0, Math.min(0.35, saved.entrenchment ?? 0));
    unit.post = saved.post ? { ...saved.post } : null;
    unit.directive = saved.directive ? { ...saved.directive } : null;
    // Kimlik kayittan geri yazilir. Yeniden uretilen kimlikler cephe temposunu
    // kaydiriyordu: yuklenen oyun kesintisiz devam eden oyundan ayriliyordu
    // (olculdu: 100 hafta sonra nufus, birim, sehir ve savaslar farkli).
    if (saved.id != null) unit.id = saved.id;
    world.units.push(unit);
    if (saved.id != null) unitIds.set(saved.id, unit.id);
    if (saved.order) pendingOrders.push([unit, saved.order]);
  }
  // Yigin sirasi kayittan gelir: placeUnit yukleme sirasina (kimlik) dizmisti.
  const stackOf = new Map(data.units.filter((s) => s.id != null).map((s) => [s.id, s.stack ?? 0]));
  world.forEach((tile) => {
    if (!Array.isArray(tile.units) || tile.units.length < 2) return;
    tile.units.sort((a, b) => (stackOf.get(a.id) ?? 0) - (stackOf.get(b.id) ?? 0));
    tile.unit = tile.units[0] ?? null;
  });
  // Province dugumu goçu (v23): ordu yalniz province merkezinde durur.
  const legacyNodes = data.version < 23;
  for (const unit of world.units) settleOnNode(world, unit);
  // Sayac kayittaki en buyuk kimligin uzerine kurulur ki yeni alaylar
  // yuklenmis olanlarla carpismasin.
  resetUnitIds(Math.max(
    data.unitSystem?.nextId ?? 0,
    world.units.reduce((max, unit) => Math.max(max, unit.id), 0) + 1,
  ));
  // Emirler birimler yerleştikten sonra: hedef karesi çözülebilsin.
  for (const [unit, order] of pendingOrders) {
    const target = order.tq === undefined ? null : world.get(order.tq, order.tr);
    unit.order = { type: order.type, target, blocked: 0 };
  }

  // Toprak sayaci kayitta tutulmaz ve turetilebilir bir sayidir; yeniden
  // sayilmazsa dunya uretiminden gelen 1. tur degeri kalir (olculdu: gercek
  // 126 kareye karsi sayacta 61). Bu sayac YZ'nin ordu/sehir hedefini ve
  // hegemonya puanini besledigi icin sessizce oyunun kazananini degistirir.
  for (const nation of world.nations) nation.tiles = 0;
  world.forEach((tile) => {
    if (tile.owner >= 0 && world.nations[tile.owner]) world.nations[tile.owner].tiles++;
  });
  // Province sayacı da: ilk haftalık tike dek dünya üretiminin değeri kalıyor,
  // duraklatılmış oyunda vasal bırakma sınaması ve sayaç yanlış okuyordu.
  for (const nation of world.nations) nation.provinces = 0;
  for (const province of world.provinces ?? []) {
    if (province.owner >= 0 && world.nations[province.owner]) world.nations[province.owner].provinces++;
  }

  // 8) Tur durumu
  turns.turn = data.turn;
  world.turn = data.turn;
  // Saatin gun sayaci geri gelmezse takvim hafta icinde geri kayar
  // (bkz. serialize `clockDay` ve hud.js gameDate).
  if (game.clock) game.clock.day = data.clockDay ?? (data.turn - 1) * 7;
  turns.playerNation = data.playerNation;
  // Eski kayitlarda bu alan yok: o zaman zar taze baslar, yani bugunku davranis.
  if (Number.isFinite(data.rngState)) turns.rng.seedState(data.rngState);
  turns.log = data.log ?? [];
  world.worldEvents = data.worldEvents ?? null;
  world.formedNations = data.formedNations ?? null;
  world.crises = data.crises ?? null;
  ensureEconomy(world);
  for (const nation of world.nations) ensurePolitics(world, nation);
  ensureProvinces(world);
  if (data.market) {
    world.market = data.market;
    ensureEconomy(world);
  }
  ensureBattles(world);
  if (data.battleSystem) {
    world.battleSystem = data.battleSystem;
    // v22 muharebesi hex karede kurulmustu, saldiranlar komsu hextedir;
    // province dugumune tasinan ordularla surduremez (bkz. settleOnNode).
    if (legacyNodes) world.battleSystem.battles = [];
    // Muharebe uyeligini yeniden bagla: birimler kimlikleriyle dondu, ama
    // unit.battleId kayitta tasinmiyor. Kayipsiz kural: iki tarafi da hala
    // var olan muharebe surer, tek tarafi kalmayan dusurulur.
    const byId = new Map(world.units.map((unit) => [unit.id, unit]));
    // Kimlikler kayittakiyle AYNI DEGIL: createUnit surec sayacindan yeni
    // kimlik verir, `unitIds` eskiyi yeniye baglar (generaller icin asagida
    // ayni tablo kullaniliyor). Muharebe uyeligi ham kimlikle bakiyordu ve
    // dizide bosluk olunca (seferberlikle kurulup dagitilan alaylar) muharebe
    // yuklemede dusuyordu (save-audit: kayit 2, yukleme 1).
    const remap = (id) => unitIds.get(id) ?? id;
    world.battleSystem.battles = (world.battleSystem.battles ?? []).filter((battle) => {
      const attackers = (battle.attackers ?? []).map(remap);
      const defenders = (battle.defenders ?? []).map(remap);
      // Uyesi kayitta olmayan muharebe bozuktur, dusurulur. TEK TARAFI BOS
      // muharebe ise dusurulmez: canli simulasyon da onu bir hafta tasir ve
      // runBattles kapatir; yuklemede silmek kesintisiz kosudan dallandiriyordu
      // (save-audit: kayit 2 muharebe, yukleme 1).
      if (!attackers.every((id) => byId.has(id)) || !defenders.every((id) => byId.has(id))) return false;
      battle.attackers = attackers;
      battle.defenders = defenders;
      for (const id of [...battle.attackers, ...battle.defenders]) {
        byId.get(id).battleId = battle.id;
      }
      return true;
    });
  }
  if (data.commandSystem) world.commandSystem = data.commandSystem;
  else if (data.generalSystem) world.commandSystem = { ...data.generalSystem };
  ensureCommand(world);
  // createUnit kimlikleri süreç boyunca artar. Kayıttaki komuta bağlantılarını
  // yeni kimliklere taşımazsak yüklenen bütün komuta zinciri sessizce kopar.
  for (const nation of world.nations) {
    for (const general of nation.generals ?? []) {
      general.divisions = (general.divisions ?? [])
        .map((id) => unitIds.get(id))
        .filter((id) => id != null);
    }
  }
  // Deniz durumu türetilmiştir (hâkimiyet, abluka): ekran ve ilk haftanın
  // ekonomisi boş tablo okumasın.
  world.navyFirsts = data.navyFirsts && typeof data.navyFirsts === 'object' ? data.navyFirsts : {};
  // Değiştirici toplamları ve şehir boyları kayda girmez: kaynaklarından
  // kurulur. Deniz tablosundan ÖNCE: filo gücü 'naval' değiştiricisini okur,
  // yoksa yüklenen hafta düşman filosu ~%6 zayıf görünüyordu (14.7 → 13.8).
  game.recomputeEconomy();
  const navy = refreshNavyState(world);
  navy.reports = Array.isArray(data.navyReports) ? data.navyReports : [];
  navy.evasions = Array.isArray(data.navyEvasions) ? data.navyEvasions : [];
  refreshSeaLanes(world);
  // Sahipler ve uluslar yerine oturduktan sonra: eski kayıtta buradan başlar.
  restoreReplay(world, data.replay);
  game.setSpeed(0);
  // Olaylardan ÖNCE: `turn` olayı gazeteyi çağırır, arşiv yerinde olmalı.
  world.press = data.press ?? null;
  world.playerMark = data.playerMark ?? null;

  game.selected = null;
  game.activeGeneral = null;
  game.selectUnit(null);
  game.renderer.invalidateCache();
  game.emit('world', world);
  game.emit('turn', turns.turn);
  game.requestRender();
  return true;
}

/**
 * Kaydı okuyan herkesin aynı soruyu sorması için tek yer: bu yapı bu metni
 * açabilir mi? Ret nedeni oyuncuya yazılır; eskiden yükleme sessizce
 * `false` dönüyor, ekran her başarısızlığa "no compatible save" diyordu.
 */
function parseSave(text) {
  let data = null;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { reason: 'the save is damaged (not valid JSON)' };
  }
  if (!data || typeof data !== 'object' || !Number.isFinite(data.turn) || data.seed == null) {
    return { reason: 'not a save file' };
  }
  if (data.version !== SAVE_VERSION && !MIGRATABLE_VERSIONS.has(data.version)) {
    return { reason: `save version ${data.version} cannot be read by this build (needs ${SAVE_VERSION})` };
  }
  return { data };
}

function metaOf(game, data, name) {
  return {
    name: name || null,
    seed: data.seed,
    turn: data.turn,
    savedAt: data.savedAt,
    version: data.version,
    nation: game.world?.nations?.[data.playerNation]?.name ?? null,
  };
}

/**
 * Kampanyayı yuvaya yazar (saveStore: IndexedDB). Serileştirme eşzamanlıdır
 * (~20 ms); yazım arka planda biter.
 * @returns {Promise<{ok: boolean, reason?: string}>}
 */
export async function saveToSlot(game, slot = AUTO_SLOT, name = null) {
  let data;
  let text;
  try {
    data = serialize(game);
    text = JSON.stringify(data);
  } catch (err) {
    console.error('[save] serialize failed', err);
    return { ok: false, reason: 'the campaign could not be written (see the console)' };
  }
  return writeSave(slot, text, { ...metaOf(game, data, name), auto: slot === AUTO_SLOT });
}

/**
 * Yuvadaki kaydı yükler. Doğrulama dünyaya dokunmadan önce yapılır; ret
 * süren kampanyayı silmez (bkz. deserialize).
 * @returns {Promise<{ok: boolean, reason?: string}>}
 */
export async function loadFromSlot(game, slot) {
  const text = await readSave(slot);
  if (!text) return { ok: false, reason: 'the save data is missing from browser storage' };
  const parsed = parseSave(text);
  if (!parsed.data) return { ok: false, reason: parsed.reason };
  try {
    if (!deserialize(game, parsed.data)) {
      return { ok: false, reason: 'this save was made by a different world generator and cannot be rebuilt' };
    }
  } catch (err) {
    console.error('[save] load failed', err);
    return { ok: false, reason: 'loading failed (see the console)' };
  }
  return { ok: true };
}

/** En yeni kayıt (menünün "Load Game"i ve üst satır için); yoksa null. */
export function savedInfo() {
  return listSaves().find((row) => row.version === SAVE_VERSION || MIGRATABLE_VERSIONS.has(row.version)) ?? null;
}

/** Bu yapının okuyabildiği sürüm mü (liste satırını soluklaştırmak için). */
export function readableVersion(version) {
  return version === SAVE_VERSION || MIGRATABLE_VERSIONS.has(version);
}

/**
 * Kaydın ham metni — dosyaya aktarmak için. Tarayıcı deposu ADRES başınadır:
 * oyun başka bir adresten açılınca (başlatıcının penceresi, başka port)
 * önceki kayıt görünmez. Dosya, kaydın adresler arasında taşınma yoludur.
 */
export async function exportSaveText(slot = savedInfo()?.slot) {
  return slot ? readSave(slot) : null;
}

/**
 * Dosyadan gelen kaydı YENİ bir yuvaya yazar. Doğrulanmadan yazılmaz; hiçbir
 * mevcut kaydın üstüne gelmez.
 * @returns {Promise<{ ok: boolean, reason?: string, info?: object }>}
 */
export async function importSaveText(text, name = 'Imported') {
  const parsed = parseSave(text);
  if (!parsed.data) return { ok: false, reason: parsed.reason };
  const data = parsed.data;
  const slot = newSlotId();
  // Yuvanın zamanı içe alma anıdır: menünün "Load Game"i en yeni kaydı açar
  // ve oyuncu az önce aldığı dosyayı oynamak ister.
  const info = { name, seed: data.seed, turn: data.turn, savedAt: new Date().toISOString(), version: data.version, nation: null };
  const result = await writeSave(slot, text, { ...info, auto: false });
  return result.ok ? { ok: true, info: { ...info, slot } } : result;
}
