// Tur döngüsü: oyuncu hamlesini bitirir -> yapay zekâ oynar -> yeni tur başlar.

import { makeRng } from '../core/rng.js';
import { settle } from './treasury.js';
import {
  UNIT_TYPES, advanceEntrenchment, applyArmyLosses, createUnit, refreshArmy,
  regimentCount, removeUnit, resetUnitIds, stackFull,
} from './units.js';
import { advanceMovement, resumeDirectives } from './movement.js';
import { nationManpower, queueRecruit, recruit, releaseQueued, runTraining } from './recruitment.js';
import { START_ARMY, START_FLEET } from './era.js';
import { ARMY_POOL_SHARE, POP_UNIT } from './econ/defs.js';
import { runReinforcements } from './reinforcement.js';
import { runDelegatedAI, runNationAI } from './ai.js';
import { runDiplomacyAI } from './alliances.js';
import { runForeignPolicy } from './pacts.js';
import { runStatecraft } from './statecraft.js';
import { hasPassage } from './nationBirth.js';
import { DIP_AI } from './dipDefs.js';
import {
  PEACE, atWar, computeContacts, initRelations, relation, resolveCrises,
} from './diplomacy.js';
import { runMobilization } from './mobilization.js';
import {
  INFAMY, addInfamy, checkCoalitions, decayInfamy, tileInfamy,
} from './infamy.js';
import { checkVictory } from './hegemony.js';
import { executeOrders } from './orders.js';
import { cityName, createCity, refreshCities } from './cities.js';
import {
  beginEconomy, finishEconomy, initEconomy, runNationEconomy,
} from './economy.js';
import { runResearch } from './technology.js';
import { runAgenda } from './agenda.js';
import { runEventCards } from './eventCards.js';
import { assignGoals } from './hegemony.js';
import { computeOutput } from './econ/output.js';
import { mod, refreshModifiers } from './modifiers.js';
import { initBattles, removeFromBattles, runBattles, markEncircledSteps } from './battles.js';
import {
  beginCommand, finishCommand, initCommand, releaseArmy, runNationCommandSteps, seedGenerals,
} from './command.js';
import {
  initProvinces, provincePopulation, provinceSoldiers, refreshProvinceOwner,
  runProvinces, setProvinceOwner,
} from './provinces.js';
import { initPolitics, runPolitics } from './politics.js';
import { runProgramme } from './programme.js';
import { runLeaders, seedLeaders } from './leaders.js';
import { runNavy } from './navy.js';
import { runSeaLanes } from './seaLanes.js';
import { runResettlements } from './culturePolicy.js';
import { occupationAftermath, runPolicies } from './policies.js';
import { runMovements } from './movements.js';
import { runCrises } from './crises.js';
import { releaseCasualties } from './levy.js';
import { updatePockets } from './pockets.js';
import { supplyFactor } from './econ/bills.js';
import { controllerOf, setController } from './control.js';
import { runNationalEvents, runWorldStories } from './events.js';
import { expireTreaties, updateWarBalance } from './peace.js';
import { isAllied } from './alliances.js';
import { beginReplay, recordReplay } from './replay.js';
import { armiesHomeAfterPeace, sendHome, withdrawTrespassers } from './withdrawal.js';

const isAlliedTo = (world, a, b) => b >= 0 && isAllied(world.nations[a], b);
import { nodeNeighbors, nodeOf } from '../world/provinceGraph.js';

/** İkmal: kendi kontrolüne bu kadar hex mesafede yıpranma yok (bkz. supplyAttrition). */
const SUPPLY_FREE_HEXES = 7;


/**
 * KIRIK ISARETI SAHIBE AITTIR. `econ.brokenSince`/`brokenCulture` "bu ulus bu
 * halki tutamiyor" demektir; toprak el degistirince o cumle artik yeni sahip
 * icin kurulmamistir ve sifirdan olculmelidir.
 *
 * Yazilmadan olculdu: kume bir sahipte kirildi, sonra o halki ZATEN KABUL
 * EDEN bir ulusa gecti ve isaret uzerinde kaldi. Yeni sahip icin uc cikisin
 * ucu de kapali gorunuyordu (kabul: "zaten kabul edilmis", surgun: "kendi
 * halkimiz", birak: akraba komsu yok) — audit:homeland TEST 4 bunu duvar
 * olarak raporladi.
 */
function clearBrokenMark(econ) {
  econ.brokenSince = null;
  econ.brokenCulture = null;
}

export class TurnManager {
  constructor(game) {
    this.game = game;
    this.turn = 1;
    this.playerNation = 0;
    this.log = [];
    this.rng = makeRng('turn');
  }

  get world() {
    return this.game.world;
  }

  /** Yeni dünyada başlangıç birimlerini kurar. */
  start(world) {
    // Oyuncu, dünya kurulumunun seçtiği bitişik devlete oturur (bkz.
    // nations.pickContiguousPlayer); eski dünyalarda 0'a düşer.
    this.playerNation = world.playerNation ?? 0;
    // Kimlikler dunyaya ait olmali: sayac sifirlanmazsa ayni tohumla kurulan
    // ikinci dunya baska bir oyun olur (bkz. command.js advance faz notu).
    resetUnitIds(1);
    world.units = [];
    world.cities = [];
    world.forEach((t) => {
      t.unit = null;
      t.units = [];
      t.city = null;
      t.controller = t.owner;
      // Başlangıç sınırları işgal değildir; ilk beş haftayı sıfır üretimle açmasın.
      if (t.owner >= 0) t.heldSince = -100;
    });
    this.turn = 1;
    this.log = [];
    this.victory = null;
    // Yarim kalmis dilimli hafta onceki dunyaya aittir. Uretec eski `world`u
    // yakalamis olsa da tur sayacini ve zari bu nesneyle paylasiyor: yukleme
    // ya da yeni dunya ortasinda birakilirsa yeni oyunda kosmaya devam edip
    // sayaci bir ileri atiyor, zari tuketiyordu; ulke sayisi azalmissa
    // command.js'te TypeError ile cokuyordu (olculdu).
    this.turnJob = null;
    this.rng = makeRng(`${world.seed}-turns`);
    world.turn = 1;
    // Gemi sınıflarının dünyadaki ilkleri (navy.js commissionShip) kayda girer.
    world.navyFirsts = {};
    initRelations(world);
    // Province population must exist before the standing army is raised:
    // starting regiments are real residents too, not free abstract manpower.
    initProvinces(world);
    const usedNames = new Set();

    for (const nation of world.nations) {
      nation.alive = nation.tiles > 0;
      // Kalkınma fonu sıfırdan başlar (economy.initEconomy).
      nation.fund = 0;
      nation.prestige = 0;
      nation.infamy = 0;
      if (!nation.alive) continue;
      // Her ülke başkentinde bir şehirle başlar.
      createCity(world, nation.capital, nation.id, cityName(this.rng, usedNames), 2, 3);
      // Büyük güçler ikinci bir kent çekirdeğiyle başlar: sanayi/idare
      // asimetrisi ilk günden okunur (bkz. macro.archetypePlan extraCity).
      if (nation.extraCity) {
        const second = (world.provinces ?? [])
          .filter((p) => p.coreOf === nation.id && p.econ
            && !p.tileIdx.some((idx) => world.tiles[idx].city)
            && world.wrapDistance(p.center.q, p.center.r, nation.capital.q, nation.capital.r) >= 4)
          .sort((a, b) => b.econ.population - a.econ.population)[0];
        if (second) {
          createCity(world, second.center, nation.id, cityName(this.rng, usedNames), 1, 2);
        }
      }
    }
    // Kuruluş mirasın değiştiricileriyle kurulur (insan gücü havuzu, IC).
    for (const nation of world.nations) refreshModifiers(nation, world.turn);
    initEconomy(world);
    for (const nation of world.nations) {
      if (!nation.alive) continue;
      // BASLANGIC ORDUSU: 1900'un kitle ordusu nufusla olceklenir
      // (era.START_ARMY, kademeye gore), sinirini tutabilsin diye province
      // basina en az uc tumenlik taban vardir. Eskiden herkes 1 piyade + 1
      // suvariyle basliyordu ve yirmi dort eyaletli imparatorluk ilk savasta
      // kagit gibi yiritiliyordu.
      //
      // Tavan insan gucu havuzudur: plan havuzun %80'ini gecmez. Asagidaki
      // spawnAt yedegi havuzdan cekmez; plan havuzu asarsa baslangic
      // askerlerinin bir kismi hicbir nufusta olmazdi (olculdu, 1836: %26-30).
      // Bilesim YZ'ninkiyle ayni: her ucuncu alay topcu, her altincisi suvari.
      const own = (world.provinces ?? []).filter((p) => p.owner === nation.id && p.econ);
      const tier = Math.max(0, Math.min(2, nation.devTier ?? 0));
      const people = own.reduce((sum, p) => sum + p.econ.population, 0) / POP_UNIT;
      const manpower = nationManpower(world, nation.id);
      const pool = Math.floor(manpower * 0.8 / UNIT_TYPES.INFANTRY.manpower);
      // Barış tavanı (ai.armyPlan ile aynı: havuzun barış payı, +1 terhis
      // payı). Alt halklar doğduğundan beri (redesign D3) tebaa kuraya
      // vatandaşlık yasasının payıyla girer ve imparatorlukların havuzu küçüldü:
      // kuruluş ordusu tavanı aşıyor, YZ/AUTO onu ilk yıl ayda bir alay terhis
      // ediyordu (ölçüldü, STAT1-3: kuzey 11/12/10 → 7/8/8, bileşik 9/11/7 →
      // 6/7/5). Tavanı kuruluşta uygulamak aynı orduya terhis çalkantısı
      // olmadan varır; tavanın altındaki ulusun ordusu değişmez.
      const peaceCap = Math.floor(manpower * ARMY_POOL_SHARE.peace / UNIT_TYPES.INFANTRY.manpower) + 1;
      const regiments = Math.max(2, Math.min(pool, peaceCap,
        Math.max(Math.round(own.length / 3), Math.round(people * START_ARMY[tier]))));
      const plan = Array.from({ length: regiments }, (_, i) => (
        i % 3 === 2 ? 'ARTILLERY' : i % 6 === 4 ? 'CAVALRY' : 'INFANTRY'));
      // Donanma: kıyılı büyük ya da denizci ulus kademesine göre gemiyle başlar
      // (tersane binası yok; eski kural tersaneyi bu koşulla veriyordu).
      if (own.some((p) => p.coastal) && (people >= 10 || nation.coastal)) {
        for (let i = 0; i < START_FLEET[tier]; i++) plan.push('WARSHIP');
      }
      for (const typeId of plan) {
        // recruit() insan gucu havuzundan ceker ve havuz bitince null doner:
        // plan bir HEDEFTIR, garanti degil. Nufusu yetmeyen ulke daha az
        // tumenle baslar -- dogrusu da budur.
        const unit = recruit(this.game, nation, typeId)
          // Kurulus ordusu 1836'da ZATEN silah altindadir: depo (16 tufek,
          // 4 piyadeye yetiyor) bitince techizat dusulmeden kurulur ama adam
          // yine gercek kumelerden cekilir. Eskiden dogrudan spawnAt'a
          // dusuyordu: baslangic askerlerinin %26-30'u hicbir nufusta yoktu
          // ve savas olumlerinin %8.7-9.1'i nufustan hicbir sey
          // goturmuyordu (olculdu, 2 tohum, 260 hafta).
          ?? recruit(this.game, nation, typeId, { charge: false })
          // Gemi haritaya inmez (navy.js): kıyıda mürettebat yoksa gemi de yok.
          ?? (UNIT_TYPES[typeId].domain === 'sea' ? null
            : this.spawnAt(nation, typeId, { fallbackToCapital: true }));
        if (!unit) break;
        // Only an emergency fallback can lack province draws. Mark it
        // explicitly so disbanding can never create population from nothing.
        if (unit?.regiments?.[0] && !unit.regiments[0].draws) unit.regiments[0].draws = [];
      }
      nation.economy.population = provincePopulation(world, nation.id);
      nation.economy.soldiers = provinceSoldiers(world, nation.id);
    }
    initPolitics(world);
    seedLeaders(world);
    initBattles(world);
    initCommand(world);
    seedGenerals(world, this.rng);
    refreshCities(world);
    assignGoals(world);
    for (const nation of world.nations) {
      refreshModifiers(nation, this.turn);
      // Açılış karesi IC 0.0 göstermesin ve ilk haftanın YZ'si boş çıktı
      // okumasın: computeOutput saf okumadır. Kaynak oranları ilk haftanın
      // ticaretiyle gelir; fon tabanı ve YZ ordu hedefi ortalamayı okur.
      if (nation.alive && nation.economy) {
        nation.economy.ic = computeOutput(world, nation, this.turn);
        nation.economy.outputAvg = nation.economy.ic.output;
      }
    }
    // Tekrarın ilk karesi: kuruluş bittikten sonraki harita.
    beginReplay(world);
  }

  /**
   * Haftalık tekrar kaydı (replay.js). Yöntem, çünkü denetim kaydediciyi
   * kapatıp simülasyonun aynı kaldığını kanıtlar (audit:replay).
   */
  recordReplay() {
    recordReplay(this.world);
  }

  /**
   * Alayı EĞİTİM SIRASINA sokar. Teçhizat siparişte düşer, insan gücü
   * alay sahaya çıkarken toplanır (bkz. recruitment.js eğitim kuyruğu). Alay
   * artık düğmeye basılan hafta belirmez: ordu kurmak zaman ister.
   * @returns {object|null} kuyruk kaydı
   */
  buyUnit(nation, typeId) {
    if (!nation.alive) return null;
    const item = queueRecruit(this.game, nation, typeId);
    if (!item) return null;
    if (nation.id === this.playerNation) {
      this.addLog(`${UNIT_TYPES[item.typeId].name} ordered — ${item.weeks} weeks of training.`,
        { kind: 'ARMY' });
    }
    this.game.emit('units', this.game.selectedUnit);
    return item;
  }

  /**
   * Ulusun şehirlerinden birinde (ya da bitişiğinde) boş kare bulup birim yaratır.
   * Şehri kalmayan ülke birim üretemez — kurulum anı hariç (henüz şehir yok).
   */
  spawnAt(nation, typeId, { fallbackToCapital = false } = {}) {
    const world = this.world;
    const cities = world.cities.filter(
      (c) => c.nationId === nation.id && controllerOf(c.tile) === nation.id,
    );
    if (!cities.length && !fallbackToCapital) return null;
    // Doğum noktası şehrin province'inin merkez düğümüdür (bkz. world/provinceGraph).
    const spots = (cities.length ? cities.map((c) => c.tile) : [nation.capital])
      .map((tile) => nodeOf(world, tile));

    const isSea = UNIT_TYPES[typeId].domain === 'sea';
    for (const spot of spots) {
      // Tümenler birleşmez: aynı province'te ayrı ayrı dururlar. Şehir karesi
      // doluysa bitişik boş/az dolu bir kareye inilir.
      const tile = isSea
        ? nodeNeighbors(world, spot).find((n) => n.terrain.navigable && !stackFull(n))
        : (!stackFull(spot)
          ? spot
          : nodeNeighbors(world, spot).find(
            (n) => n.terrain.passable && !stackFull(n)
              && controllerOf(n) === nation.id,
          ));
      if (!tile) continue;
      const unit = createUnit(typeId, nation.id, tile, nation);
      world.units.push(unit);
      return unit;
    }
    return null;
  }

  /**
   * SAHIPSIZ TOPRAK YALNIZ SINIRDAN YERLESILIR — "border gore"un asil kaynagi.
   *
   * Bir ulke elendiginde butun topragi sahipsizlesir (checkElimination) ve
   * eski kod sahipsiz kareyi oradan GECEN herhangi bir orduya aninda
   * veriyordu. Yani bir devlet olunce topragi yagmaya aciliyor, derine dalmis
   * ordular anavatandan kopuk cepler kapiyordu.
   *
   * Olculdu (800 hafta, iki tohum): savasli dunyada ulke basina ortalama
   * parca sayisi 1.89-2.38, barisci dunyada 1.18-1.40. Once baris masasini
   * suclu sandik ve toprak talebine bitisiklik kurali koyduk; ama barista HIC
   * toprak alinmayan kontrol kosusunda parcalanma AYNI kaldi (1.79-2.56).
   * Yani suclu masa degil, bu satirdi.
   *
   * Yeni kural: sahipsiz kumeye ancak KENDI toprağina komsuysan yerlesirsin.
   * Hic topragi olmayan (surgun) ulke muaftir, yoksa asla geri donemezdi.
   * Sinira bitisik olmayan sahipsiz toprak oylece durur; komsusu genisledikce
   * sirayla dolar. Bu ayni zamanda somurgelesmenin dogru sekli: disaridan
   * iceri degil, sinirdan disari.
   */
  canSettle(tile, nationId) {
    const world = this.world;
    const nation = world.nations[nationId];
    if (!nation || nation.tiles === 0) return true;
    const province = world.provinces?.[tile.provinceId];
    if (!province) {
      // Kumesiz kare: kendi komsu karesi yeter.
      return world.neighbors(tile).some((n) => n.owner === nationId);
    }
    if ((province.neighbors ?? []).some((id) => world.provinces[id]?.owner === nationId)) {
      return true;
    }
    // Kume komsulugu tutmadiysa kare komsulugu: dar bogazlarda kume grafi
    // ile harita komsulugu ayrisabiliyor.
    for (const idx of province.tileIdx) {
      for (const near of world.neighbors(world.tiles[idx])) {
        if (near.owner === nationId) return true;
      }
    }
    return false;
  }

  /**
   * Toprak alımı KÜME bütünüyledir (CK3 kuralı): sınır hiçbir province'i
   * ikiye bölmez. Verilen kare kümenin herhangi bir üyesi olabilir; alınabilir
   * üyelerin tamamı (sahipsiz ya da savaşılan düşmanın) el değiştirir.
   */
  claim(tile, nationId) {
    const world = this.world;
    const province = world.provinces?.[tile?.provinceId];
    if (!province || !tile.terrain.passable) return false;
    const nation = world.nations[nationId];
    let taken = 0;
    const takenTiles = [];
    for (const idx of province.tileIdx) {
      const member = world.tiles[idx];
      if (member.owner === nationId) continue;
      // Barış içindeki komşunun toprağı alınamaz.
      if (member.owner >= 0 && !atWar(world, member.owner, nationId)) continue;
      // Sahipli toprağı almak şöhret bedeli ister; boş toprağa yerleşmek istemez.
      if (member.owner >= 0) {
        addInfamy(nation, tileInfamy(member, nation));
        world.nations[member.owner].tiles--;
      }
      // İşgal saati sıfırlanır: taze fetih bir süre üretmez, sonra asimile olur.
      member.heldSince = this.turn;
      member.owner = nationId;
      member.controller = nationId;
      world.nations[nationId].tiles++;
      taken++;
      takenTiles.push(member);
    }
    if (!taken) return false;
    if (province.econ) {
      province.econ.control = province.owner < 0 ? 60 : 25;
      clearBrokenMark(province.econ);
    }
    refreshProvinceOwner(world, province);
    this.game.renderer.invalidateTiles(takenTiles);
    return true;
  }

  /**
   * Barış masasında el değişen toprak: KÜME bütünüyle devredilir. `claim`'den
   * ayrıdır çünkü o savaş kuralına bakar; burada devir imzalanmış anlaşmanın
   * sonucudur ve şöhret bedeli barışla ödenmiştir.
   */
  claimAtPeace(tile, nationId) {
    const world = this.world;
    const province = world.provinces?.[tile?.provinceId];
    if (!province?.econ || province.owner === nationId || province.owner < 0) return false;
    const members = [];
    for (const idx of province.tileIdx) {
      const member = world.tiles[idx];
      if (member.owner >= 0) {
        world.nations[member.owner].tiles = Math.max(0, world.nations[member.owner].tiles - 1);
      }
      member.owner = nationId;
      member.controller = nationId;
      member.heldSince = this.turn;
      world.nations[nationId].tiles++;
      if (member.city) member.city.nationId = nationId;
      members.push(member);
    }
    // Ust cubuktaki "N provinces" sayaci ilhakta hemen oynasin; eskiden bir
    // sonraki tam sayima kadar eski degerde kaliyordu.
    const previousOwner = province.owner;
    if (previousOwner >= 0) {
      world.nations[previousOwner].provinces = Math.max(0, (world.nations[previousOwner].provinces ?? 0) - 1);
    }
    world.nations[nationId].provinces = (world.nations[nationId].provinces ?? 0) + 1;
    setProvinceOwner(world, province, nationId);
    // Yeni tebaa hemen sadık olmaz; kontrol düşük başlar.
    province.econ.control = 25;
    occupationAftermath(province, nationId);
    clearBrokenMark(province.econ);
    this.game.renderer.invalidateTiles(members);
    return true;
  }

  /**
   * Savas sirasinda egemenlik degismez; yalniz askeri kontrol el degistirir.
   * Sahipsiz province ise isgal degil YERLESIMDIR — ama yalnizca kendi
   * sinirina bitisikse (bkz. canSettle).
   */
  occupy(tile, nationId) {
    if (!tile?.terrain.passable) return false;
    if (tile.owner < 0) {
      return this.canSettle(tile, nationId) ? this.claim(tile, nationId) : false;
    }
    const previousController = controllerOf(tile);
    if (previousController === nationId) return false;
    if (!atWar(this.world, previousController, nationId)
      && !atWar(this.world, tile.owner, nationId)) return false;

    const occupier = this.world.nations[nationId];
    // Isgal sohreti YALNIZ SALDIRANA yazilir. Savunan da yaziliyordu:
    // olculdu, isgal sohretinin %55-57'si savunanlarindi; koalisyonun hedefi
    // kendini savunurken sohret topluyor, sohreti yeni koalisyon getiriyordu.
    if (tile.owner !== nationId && relation(this.world, nationId, tile.owner)?.aggressor === nationId) {
      addInfamy(occupier, tileInfamy(tile, occupier) + (tile.city ? INFAMY.CITY : 0));
    }
    setController(tile, nationId, this.turn);
    if (tile.province) tile.province.control = tile.owner === nationId ? 70 : 10;
    // İşgal egemenlik değil kontrol değiştirir: etiket yerleşimi kaymaz.
    this.game.renderer.invalidateTiles([tile], false);
    return true;
  }

  /**
   * Senkron hafta kapanışı: tanılama betikleri, denetimler ve kayıt öncesi
   * boşaltma bunu kullanır. Canlı oyun döngüsü ise beginTurnJob/pumpTurn ile
   * aynı adımları KARE BÜTÇESİNE bölerek işler — 60+ uluslu dünyada atomik
   * kapanış ana thread'i 70-100 ms bloklayıp kaydırmayı donduruyordu
   * (ölçüldü). Mantık ve işlem sırası iki yolda da birebir aynıdır.
   */
  endTurn() {
    // Önceki haftanın ertelenmiş arayüz olayı yeni haftadan önce teslim edilir.
    this.game.flushTurnEvent?.();
    const steps = this.turnJob ?? this.turnSteps();
    this.turnJob = null;
    this.slicing = false;
    let step = steps.next();
    while (!step.done) step = steps.next();
  }

  /** Haftayı dilimli işlemeye başlar; pumpTurn kare başına ilerletir. */
  beginTurnJob() {
    if (this.turnJob || this.victory) return;
    this.game.flushTurnEvent?.();
    this.turnJob = this.turnSteps();
  }

  /**
   * Turu en fazla `budgetMs` kadar ilerletir; iş bittiyse true döner.
   * Takvim (game.updateClock) iş sürerken yeni gün saymaz — hız, tur
   * maliyetine göre kendiliğinden ölçeklenir ama kare hızı asla düşmez.
   */
  pumpTurn(budgetMs = 5.5) {
    if (!this.turnJob) return true;
    const start = performance.now();
    // Adım süresi izlenir: bütçe aşımı hep TEK bir pahalı adımdan gelir;
    // hangi fazın böldüğü lastWorstStep'te okunur (F3 kaplaması/konsol).
    let stepStart = start;
    // Dilimli kapanışta haftanın 'turn' olayı (arayüz tazelemesi) sonraki
    // karelere ertelenir (bkz. Game.deferTurnEvent); simülasyon aynıdır.
    this.slicing = true;
    let step;
    let worst;
    let worstPhase;
    try {
      step = this.turnJob.next();
      worst = performance.now() - stepStart;
      worstPhase = this.phase;
      while (!step.done && performance.now() - start < budgetMs) {
        stepStart = performance.now();
        step = this.turnJob.next();
        const ms = performance.now() - stepStart;
        if (ms > worst) {
          worst = ms;
          worstPhase = this.phase;
        }
      }
    } finally {
      this.slicing = false;
    }
    if (!this.lastWorstStep || worst > this.lastWorstStep.ms) {
      this.lastWorstStep = { ms: worst, phase: worstPhase };
    }
    if (step.done) this.turnJob = null;
    return !this.turnJob;
  }

  * turnSteps() {
    const world = this.world;
    if (!world) return;

    // Faz profili: haftalık kapanışın nereye gittiği her turda ölçülür.
    // Donma şikayetleri "hangi faz?" sorusuna dönüşsün diye kalıcı —
    // maliyeti tur başına birkaç performance.now çağrısı.
    const profile = {};
    let markT = performance.now();
    const mark = (name) => {
      const now = performance.now();
      profile[name] = (profile[name] ?? 0) + (now - markT);
      markT = now;
    };
    // Kareler arası duvar süresi profile karışmasın diye her yield'den sonra
    // damga tazelenir.
    const stamp = () => {
      markT = performance.now();
    };
    /**
     * Dilim sınırı. `mark` + `yield` + `stamp` üçlüsünü TEK yerde birleştirir.
     *
     * Neden gerekli: eskiden dilim sınırları elle `yield; stamp();` yazılıyordu
     * ve `stamp` damgayı ilerlettiği için o dilimde YAPILAN İŞ hiçbir kovaya
     * yazılmıyordu. Yalnız süslemede değil ölçümün kendisinde hata: ulus başına
     * yield eden fazlar (ai, komuta, ekonomi) neredeyse tamamen görünmezdi —
     * profil komutayı 0.17 ms/hafta gösterirken tek bir generalin dilimi 25 ms
     * ölçülüyordu (ölçüldü). Hafta 112 ms sürerken profilin toplamı 9.6 ms'ti;
     * yani sıralama yanlış sistemi suçluyordu.
     */
    const pause = function* (name) {
      mark(name);
      yield;
      stamp();
    };

    // Temas tablosu tur başında bir kez: her ülke için ayrı taramak pahalı.
    this.phase = 'contacts';
    world.contacts = computeContacts(world);
    // Koalisyon YZ'den önce: şöhreti aşan ülke bu turda cephe bulsun.
    const joined = checkCoalitions(this.game, this.rng);
    if (joined) this.game.renderer.invalidateCache();
    yield* pause('contacts');

    // Devredilmis alanlar oyuncu icin AYNI evrede, AYNI sirada kosar: zar
    // dizisi degismesin diye ulke sirasinin basinda (oyuncu 0. ulkedir degil,
    // ama sira sabittir) — determinizm tek kurala baglidir: her hafta ayni
    // sirayla ayni sayida zar cekilir. runDelegatedAI zar cekmedigi haftalarda
    // hic dokunmaz (diplomacy kendi ic frekansini uygular).
    const delegate = world.nations[this.playerNation];
    if (delegate?.alive) runDelegatedAI(this.game, delegate, this.rng);

    for (const nation of world.nations) {
      if (nation.id === this.playerNation || !nation.alive) continue;
      this.phase = `ai:${nation.name}`;
      runNationAI(this.game, nation, this.rng);
      // ULUS BAŞINA dilim: 4'erli demet savaş haftasında 20-40 ms'lik tek adım
      // üretiyordu (ölçüldü). Sıra dizisi değişmez, determinizm korunur.
      yield* pause('ai');
    }
    // Diplomasi YZ'si savas ilanlarindan SONRA: cagri-ile-savas kuyrugu
    // bosaltilir (muttefikler saldirgana kendi savaslarini acar), ittifak
    // taramasi ve rakip tazeleme kendi ic frekanslarinda kosar.
    this.phase = 'diplomacy';
    // Suresi dolan ultimatomlar savasa doner; muttefik cagrilari (ayni
    // hafta ilan edilenler dahil) hemen ardindan islenir.
    if (resolveCrises(this.game)) this.game.renderer.invalidateCache();
    runDiplomacyAI(this.game);
    // Dış siyaset: elçiler, oyuncunun masası, vassal özerkliği, çeyreklik
    // YZ sözleri (pacts.js). Çağrılar yukarıda kuyruktan çıktı; burada
    // cevaplanmamış olanlar zaman aşımına uğrar.
    runForeignPolicy(this.game);
    // Yeni seçenekler (TASARIM §21): ticaret, sübvansiyon, silah, geçiş, gizli
    // işler, arabuluculuk; düşen antlaşmalar ve haftalık akışlar, çeyrekte YZ.
    runStatecraft(this.game);
    yield* pause('ai');

    this.turn++;
    world.turn = this.turn;
    for (const unit of world.units) {
      // Organization muharebe disinda toparlanir. Geri cekilen division da
      // duzenini yavasca kurar; strength ise asagida nufus ve ekipman harcayan
      // reinforcement sistemi olmadan bedava dolmaz.
      if (!unit.battleId) {
        // Toparlanma doktrinle hızlanır; ikmal krizindeki devletin ordusu
        // yavaş toplanır (faturalar tam ödenmiyor).
        const owner = world.nations[unit.nationId];
        const fundingFactor = Math.max(0.2, 1 + mod(owner, 'organization')) * supplyFactor(owner);
        const organizationRecovery = ((unit.retreatUntil ?? 0) > this.turn ? 6 : 10)
          * fundingFactor;
        for (const regiment of unit.regiments ?? []) {
          regiment.organization = Math.min(
            100,
            (regiment.organization ?? regiment.morale ?? 100) + organizationRecovery,
          );
          regiment.morale = regiment.organization;
        }
        refreshArmy(unit);
      }
      advanceEntrenchment(unit, this.turn);
    }
    this.supplyAttrition();
    yield* pause('units');
    this.phase = 'reinforcements';
    runReinforcements(this.game);
    yield* pause('reinforcements');
    // Eğitim kuyruğu komutadan ÖNCE: bu hafta sahaya çıkan alay aynı hafta
    // bir komutana bağlanıp mevkisine yürüsün, bir hafta boşta beklemesin.
    this.phase = 'training';
    runTraining(this.game);
    // Seferber alaylar da ayni hafta komutaya girsin (bkz. mobilization.js).
    runMobilization(this.game);
    yield* pause('training');
    // Komuta emirleri yürüyüşten *önce* işlenir ki cepheye atanan tümenler
    // aynı hafta yola çıksın; sonra yürüyüş ilerler ve temas muharebe açar.
    // Faz atomikken 12-20 ms tutup kare bütçesini aşıyordu (ölçüldü);
    // sınır taraması bir dilim, uluslar 4'erli demetlerde işlenir.
    // Ulus başına TEK dilim: savaş haftasında bir ulusun mevki dağıtımı
    // (assignPosts, cephe uzunluğunun karesi) tek başına ~8 ms tutabiliyor;
    // 3'lü demet 24 ms'lik dilim üretiyordu (lastWorstStep ile ölçüldü).
    this.phase = 'command:begin';
    const commandContext = beginCommand(this.game);
    for (const nation of world.nations) {
      this.phase = `command:${nation.name}`;
      // General başına bir dilim (bkz. command.runNationCommandSteps).
      for (const _ of runNationCommandSteps(this.game, nation, commandContext)) {
        yield* pause('command');
      }
    }
    finishCommand(this.game);
    yield* pause('command');
    // Fazlar ayrı dilimlerde: eskiden yürüyüş+province+işçi tek dilimdi ve
    // savaş haftalarında (yol bulma + sahiplik değişimi) tek başına 30-40 ms
    // tutabiliyordu (ölçüldü). Sıra aynen korunur, determinizm değişmez.
    this.phase = 'movement';
    // Yolu dusmus ama emri duran tumenler once yeniden yola cikar.
    resumeDirectives(this.game);
    advanceMovement(this.game);
    yield* pause('movement');
    // Donanma yürüyüşten SONRA (denizdeki ordu bu haftanın yerini okur),
    // ekonomiden ÖNCE (abluka bu haftanın ticaretine girer). Kendi zar akışı.
    this.phase = 'navy';
    runNavy(this.game);
    yield* pause('navy');
    // Denizaltı akını ve ticaret yolları: hâkimiyetten sonra, ekonomiden önce
    // (bu haftanın ticareti yol katsayısını okur).
    this.phase = 'lanes';
    runSeaLanes(this.game);
    yield* pause('lanes');
    this.phase = 'provinces';
    decayInfamy(world);
    // Sıra önemli: sahiplik savaşta değişmiş olabilir, önce işçiler yeniden dağıtılır.
    runProvinces(this.game);
    // İskân göçü (culturePolicy): boşalmış province'ler kendi halkımızla dolar.
    runResettlements(this.game);
    // Politika paketi: vassal duruşları, işgal yasaları, ceza kampları, kaynaşma.
    runPolicies(this.game);
    // Ulusal hareketler kumelerin bu haftaki huzursuzlugunu okur; kopus
    // sahiplik degistirdigi icin isciler bundan SONRA dagitilir.
    runMovements(this.game);
    // Dünya krizleri (TASARIM §19): hareketin bu haftaki hâlini okur; çözümün
    // sahiplik değişimi de işçiler dağıtılmadan önce olur. Kendi zar akışı.
    runCrises(this.game);
    yield* pause('provinces');
    // Şehir boyu province nüfusundan okunur (çizim ve prestij).
    refreshCities(world);
    // Araştırma ekonomi kapanışından ÖNCE: biten teknolojinin değiştiricisi
    // bu haftanın IC'sine girsin.
    this.phase = 'research';
    runResearch(this.game);
    mark('research');
    // Ekonomi: kaynak → IC → tüketim malı → hatlar → vergi; ulus başına
    // dilimlenir, sonra dünya ticareti ve defter kapanışı.
    const economyContext = beginEconomy(this.game);
    for (const nation of world.nations) {
      this.phase = `economy:${nation.name}`;
      runNationEconomy(this.game, nation, economyContext);
      // ULUS BAŞINA dilim. Eskiden üçerli demetlerdi ve tek demet 8.9 ms
      // tutabiliyordu (ölçüldü): 5 ms'lik kare bütçesi BÖLÜNEMEYEN bir adımı
      // bölemez, dolayısıyla demet ne kadar büyükse takılma o kadar kesindir.
      // Sıra ve işlem dizisi aynı — determinizm etkilenmez.
      mark('economy');
      yield;
      stamp();
    }
    this.phase = 'economy:finish';
    finishEconomy(this.game, economyContext);
    this.payTreaties();
    yield* pause('economy');
    this.phase = 'politics';
    // Savaş dengesi siyasetten ÖNCE (dört haftada bir): irade/yorgunluk onu
    // okur ama politics.js peace.js'i içe almaz (redesign D5, §3 #14).
    updateWarBalance(world);
    // Siyaset ekonomiden SONRA: istikrar ve parti desteği bu haftanın
    // tüketim malını, gıdasını ve savaşını okur.
    runPolitics(this.game);
    // Parti programı: bu haftanın seçiminden sonraki hükûmet yetki yazar (TASARIM §20).
    runProgramme(this.game);
    // Seçim ve hükûmet değişimi bu hafta yazıldı: lider onlardan okur.
    runLeaders(this.game);
    runAgenda(this.game);
    runEventCards(this.game);
    yield* pause('politics');
    // Haritadaki ordular çarpıştıkları province üzerinde haftalık muharebe çözer.
    // Kuşatma taraması her tümen için kaçış yolu arar: savaş haftasında tek
    // başına 10-30 ms; tümen demetleriyle dilimlenir (saf okuma, sıra aynı).
    this.phase = 'battles';
    for (const _ of markEncircledSteps(this.world)) yield* pause('battles');
    runBattles(this.game);
    yield* pause('battles');
    // Cepler ve teslimler: yalnız okur ve duyurur (pockets.js).
    updatePockets(this.game);
    yield* pause('battles');
    this.checkElimination();
    yield* pause('battles');
    // Oyuncunun sürekli emirleri yeni turun hakkıyla işlensin: tur açıldığında
    // otomatik ve yol emirli birimler hamlelerini yapmış olur.
    this.phase = 'orders+tail';
    executeOrders(this.game, this.playerNation, this.rng);
    // HAFTANIN SONUNDA: baris bu hafta nerede imzalandiysa (diplomasi YZ'si,
    // baris masasi, ateskes) tarama ondan SONRA kosar. Diplomasi fazina
    // konuldugunda olculdu: masada imzalanan barislarin birlikleri bir hafta
    // gecikiyordu (yabanci toprakta ortalama 1.35 tumen kaliyordu).
    this.withdrawTrespassers();
    yield* pause('orders');
    this.lastProfile = profile;
    // Ulusal donum noktalari HAFTANIN SONUNDA taranir: borc kapanmis, savas
    // cozulmus, sinirlar oturmus olur. Yalnizca oyuncunun ulkesi — YZ'nin ic
    // gecisleri oyuncunun ekranini bolmez (bkz. events.js).
    const player = world.nations[this.playerNation];
    if (player) runNationalEvents(this.game, player);
    // Dunya haberleri: buyuk guc giris/cikisi, sanayi liderligi, cokus.
    // Gecis tetikler; ic frekansi 13 hafta (bkz. events.runWorldStories).
    runWorldStories(this.game);
    yield* pause('stories');
    // Sınırlar haftanın son hâlinde: barışlar imzalandı, elenenler devredildi.
    this.phase = 'replay';
    this.recordReplay();
    yield* pause('replay');
    this.phase = 'victory';
    // Bundan sonrası atomik kuyruk (zafer, autosave). İş kaydı burada
    // bırakılır ki kuyruktaki autosave → endTurn zinciri hâlâ çalışan
    // üretece yeniden girmeye kalkmasın (TypeError: already running).
    this.turnJob = null;

    if (!this.victory) {
      const result = checkVictory(world, this.turn);
      if (result) {
        this.victory = result;
        this.addLog(`${result.nation.name} established hegemony (${result.score} points).`,
          { kind: 'HEGEMONY' });
        this.game.emit('victory', result);
      }
    }

    // Arayüz tazelemesi (bütün 'turn' dinleyicileri) 8x'te tek başına 50-200 ms
    // tutuyordu (ölçüldü). Dilimli kapanışta dinleyiciler sonraki karelere
    // yayılır; senkron endTurn (betikler, denetimler) eskisi gibi hemen yayar.
    if (!(this.slicing && this.game.deferTurnEvent?.(this.turn))) this.game.emit('turn', this.turn);
    this.game.requestRender();
    if (this.turn % 10 === 0) this.game.autosave();
  }

  /**
   * Anlaşma yükümlülükleri. Tazminat ve vassal haracı ÇIKTININ bir payıdır
   * (kalkınma fonundan fona): sabit bir rakam olsaydı zengin ülke için
   * anlamsız, fakir için yıkıcı olurdu.
   */
  payTreaties() {
    const world = this.world;
    expireTreaties(world, this.turn);
    // Masada bekleyen teklifler de bayatlar: savaş bitmişse ya da oyuncu haftalarca
    // cevap vermediyse geri çekilir.
    this.game.expirePeaceOffers();
    // Ödenen ve alınan haraç bütçe ekranında görünsün: barış masasında
    // imzalanan tazminat hazineden çıkıyor ama hiçbir kalemde yazmıyordu,
    // "öngörülen bakiye" de bu yüzden gerçeğin üstünde kalıyordu.
    //
    // Sıfırlama ayrı geçiştir: alacaklı ülkeye yazılan geliri, ana döngü ona
    // sıra gelince silerdi.
    // Ödeyen payını faturalarında ödedi (econ/bills.js TREATY_SHARE: çıktının
    // %10'u tazminat, %7.5'i haraç; eskiden altın gelirinin %20'si ve %15'iydi,
    // çıktı eski verginin ~1.5 katı). İkmal krizindeyse ödenen pay kadar.
    // Alan ülkenin fonuna burada yazılır (gelecek haftanın defterine düşer).
    for (const nation of world.nations) {
      if (!nation.alive) continue;
      const bills = nation.economy?.bills;
      for (const row of bills?.treaties ?? []) {
        const holder = world.nations[row.partner];
        if (!holder?.alive) continue;
        const paid = row.owed * (bills.s ?? 1);
        if (paid > 0) settle(holder, 'treaty', paid);
      }
    }
  }

  /**
   * Şehri ve birimi kalmayan ülke elenir. Sadece toprağa bakmak yetmiyordu:
   * şehirsiz ülke birim üretemediği için haritada ölü ağırlık olarak kalıyordu.
   */
  checkElimination() {
    const world = this.world;
    for (const nation of world.nations) {
      if (!nation.alive) continue;
      const hasUnits = world.units.some((u) => u.nationId === nation.id);
      const hasCities = world.cities.some((c) => c.nationId === nation.id);
      if (hasUnits || hasCities) continue;

      nation.alive = false;
      // Kışladaki adamlar evine döner: sipariş insanı tutar (recruitment.js),
      // bırakılmazsa province'ler varise "silah altında" geçerdi.
      for (const item of nation.training?.queue ?? []) releaseQueued(world, nation, item);
      if (nation.training) nation.training.queue = [];
      // ILISKILER DE OLUR. Elenen ulusun savas kayitlari eskiden oldugu gibi
      // kaliyordu: dunyada artik var olmayan bir ulke sonsuza kadar "savasta"
      // gorunuyor ve `atWar` sorgusu yapan her tuketici onu sayabiliyordu.
      // Olculdu: `audit:war-pressure` cullanma tavanini bu yuzden 6 olarak
      // raporluyordu — oysa canli ulke filtreleyen sayim azami 3 veriyor,
      // yani tavan (MAX_ATTACKERS_ON_TARGET) hic delinmemisti. Bayat durum
      // birakmak, onu okuyan her yerde bir hata uretir.
      for (const other of world.nations) {
        if (other.id === nation.id) continue;
        const rec = relation(world, nation.id, other.id);
        if (rec) rec.state = PEACE;
      }
      // TOPRAK SAHİPSİZ KALMAZ. Eskiden kalan kareler -1'e düşüyor, komşular
      // onlara şöhretsiz yerleşiyordu ve haritada kimsenin olmayan toprak
      // kalıyordu (Kerem: "kimsenin kontrol etmediği toprak istemiyorum").
      // Her küme bütün olarak varise geçer (bkz. heirOfProvince).
      for (const province of world.provinces ?? []) {
        if (province.owner !== nation.id || !province.econ || !province.center) continue;
        const heir = this.heirOfProvince(province, nation.id);
        if (heir >= 0) this.claimAtPeace(province.center, heir);
      }
      // Kümeye bağlı olmayan artık kare (eski kayıt) yine düşer.
      world.forEach((t) => {
        if (t.owner === nation.id) {
          t.owner = -1;
          t.controller = -1;
        } else if (controllerOf(t) === nation.id) {
          t.controller = t.owner;
        }
      });
      nation.tiles = 0;
      nation.provinces = 0;
      for (const province of world.provinces ?? []) {
        if (province.owner === nation.id) refreshProvinceOwner(world, province);
      }
      this.game.renderer.invalidateCache();
      this.addLog(`${nation.name} has been eliminated.`, { kind: 'NATION' });
    }
  }

  /**
   * Elenen ulusun kümesini kim devralır: önce karelerini tutan işgalci
   * (kare başına 3 oy), sonra kümeye sınır komşusu kümelerin sahipleri (küme
   * başına 1 oy); eşitlikte küçük id. Deniz ardındaki yalnız küme en yakın
   * başkentin ulusuna gider. Belirleyici: yineleme sırası sabittir.
   */
  heirOfProvince(province, deadId) {
    const world = this.world;
    const living = (id) => id >= 0 && id !== deadId && world.nations[id]?.alive;
    const votes = new Map();
    for (const idx of province.tileIdx) {
      const holder = controllerOf(world.tiles[idx]);
      if (living(holder)) votes.set(holder, (votes.get(holder) ?? 0) + 3);
    }
    for (const neighborId of province.neighbors ?? []) {
      const owner = world.provinces?.[neighborId]?.owner;
      if (living(owner)) votes.set(owner, (votes.get(owner) ?? 0) + 1);
    }
    let best = -1;
    let bestVotes = 0;
    for (const [id, count] of votes) {
      if (count > bestVotes || (count === bestVotes && id < best)) {
        best = id;
        bestVotes = count;
      }
    }
    if (best >= 0) return best;
    let nearest = -1;
    let nearestDistance = Infinity;
    for (const other of world.nations) {
      if (!living(other.id) || !other.capital) continue;
      const distance = world.wrapDistance(
        other.capital.q, other.capital.r, province.center.q, province.center.r,
      );
      if (distance < nearestDistance) {
        nearest = other.id;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  /**
   * Günlüğe yazar ve olayı bildirim merkezine iletir.
   *
   * `meta` verilmezse kart türü INFO olur; yani her çağrı yeri güncellenmeden
   * de bildirim akar. Anlamlı olaylar (savaş, barış, fetih, kriz) kendi
   * türünü geçer — tür ikonu, tonu ve ekranda kalma süresini belirler
   * (bkz. game/notifications.js NOTIFY tablosu).
   *
   * `meta.silent` ile yalnız günlüğe yazılır: arka planda akan YZ olayları
   * oyuncunun ekranını doldurmasın.
   */
  addLog(text, meta = {}) {
    this.log.unshift(`T${this.turn}: ${text}`);
    if (this.log.length > 30) this.log.pop();
    this.game.notifications?.push(text, meta);
  }

  /**
   * Barista yabanci toprakta tumen duramaz (withdrawal.js). Haftalik
   * DEGISMEZ olarak kalir: ucuncu bir tarafin altimizdaki topragi almasi,
   * gecisin bitmesi ayni kapidan gecer. Barisin kendisi tumenleri IMZA
   * ANINDA eve koyar (armiesHomeAfterPeace); eskiden bu tarama tek cikisti
   * ve once yuruyus denedigi icin yola cikan tumen hafta sonunda hala
   * yabanci topraktaydi (olculdu: 2 yilda 8 tumen-hafta, 160x96).
   */
  withdrawTrespassers() {
    return this.reportWithdrawal(withdrawTrespassers(this.game));
  }

  /** diplomacy.makePeace çağırır: muharebe dağılır, ordular aynı anda eve. */
  armiesHomeAfterPeace() {
    return this.reportWithdrawal(armiesHomeAfterPeace(this.game));
  }

  /** Geçişi biten tümen (nationBirth.runPassages) aynı kuralla eve konur. */
  sendUnitHome(unit) {
    const result = sendHome(this.game, unit);
    this.game.requestRender?.();
    return result;
  }

  /**
   * Oyuncunun tümeni eve konduysa tek satır: tümenin haritada "ışınlandığını"
   * görüp nedenini bilmemesi, eski kilitlenmenin sessiz bir karşılığı olurdu.
   */
  reportWithdrawal(moved) {
    if (!moved.length) return moved;
    this.game.requestRender?.();
    const mine = moved.filter((entry) => entry.unit.nationId === this.playerNation);
    if (!mine.length) return moved;
    const placed = mine.filter((entry) => entry.result === 'placed').length;
    const sailing = mine.filter((entry) => entry.result === 'sailing').length;
    const disbanded = mine.filter((entry) => entry.result === 'disbanded').length;
    const from = [...new Set(mine.map((entry) => this.world.nations[entry.holder]?.name).filter(Boolean))];
    const where = from.length ? ` from ${from.join(', ')}` : '';
    const parts = [];
    if (placed) parts.push(`${placed} division${placed === 1 ? '' : 's'} returned home${where}`);
    if (sailing) parts.push(`${sailing} at sea turned for home`);
    if (disbanded) parts.push(`${disbanded} disbanded with no home soil left`);
    this.addLog(`${parts.join('; ')}: peace closes foreign borders.`, {
      kind: 'ARMY', tier: 1, key: `withdraw:${this.turn}`, tile: mine[0].unit.tile,
    });
    this.game.emit?.('units', this.game.selectedUnit);
    return moved;
  }

  /**
   * İKMAL YIPRANMASI. Düşman topraklarında, kendi (ya da müttefik) kontrolündeki
   * en yakın hexten SUPPLY_FREE_HEXES adımdan uzak kara tümeni haftada güç
   * kaybeder: fazla hex başına %1, tavan %3 (küme adımıyla 3'tü; bir küme ~7
   * hex boyundadır). Derin akın bedavaya değil; demiryolu ve
   * lojistik teknolojileri (modifiers 'supply') kaybı azaltır. Ölen adam
   * nüfustan düşer (applyArmyLosses).
   */
  supplyAttrition() {
    const world = this.world;
    for (const unit of [...world.units]) {
      if (unit.type?.domain !== 'land' || unit.embarked || !unit.tile) continue;
      const owner = unit.nationId;
      const friendly = (tile) => {
        const holder = controllerOf(tile);
        return holder === owner || isAlliedTo(world, owner, holder)
          || (DIP_AI.passage && holder >= 0 && hasPassage(world, holder, owner));
      };
      if (friendly(unit.tile)) continue;
      // BFS hex grafında: kendi/müttefik kontrolüne en yakın adım.
      let distance = 0;
      let frontier = [unit.tile];
      const seen = new Set(frontier);
      let found = false;
      while (frontier.length && distance < SUPPLY_FREE_HEXES + 3 && !found) {
        distance++;
        const next = [];
        for (const node of frontier) {
          for (const near of nodeNeighbors(world, node)) {
            if (seen.has(near) || near.terrain.water) continue;
            if (friendly(near)) { found = true; break; }
            seen.add(near);
            next.push(near);
          }
          if (found) break;
        }
        frontier = next;
      }
      if (found && distance <= SUPPLY_FREE_HEXES) continue;
      const nation = world.nations[owner];
      const rate = Math.min(0.03, 0.01 * (distance - SUPPLY_FREE_HEXES)) * Math.max(0, 1 - mod(nation, 'supply'));
      if (rate <= 0) continue;
      const casualties = unit.regiments.reduce((sum, r) => sum + r.strength, 0) * rate;
      applyArmyLosses(unit, casualties, 0, world);
      refreshArmy(unit);
    }
  }

  killUnit(unit) {
    // GERCEK KAYIP SAYACI. Haftalik olay taramasi (events.js) alay sayisindaki
    // HER azalmayi "yok edildi" sayiyordu; terhis ve oyuncunun kendi dagitma
    // dugmesi de oradan geciyor ve hic catisma olmadan "The army is broken"
    // karti cikiyordu (Astra6 B4, T7'de 5/13 terhisle dogrulandi). Yok etme
    // ile birakma zaten ayri yollar: killUnit oldurur, disband birakir.
    // Sayac kayda girmez; olay taramasi her hafta okuyup sifirlar.
    const owner = this.world.nations[unit.nationId];
    if (owner) owner.regimentsKilled = (owner.regimentsKilled ?? 0) + regimentCount(unit);
    // Yok edilen (ya da teslim olan) tumende hala tutulan adamlar KAYIPTIR:
    // payi olur, kalani esir/yarali olarak eve doner (levy.DEATH_SHARE).
    // Kalan tutma birakilmazsa o insanlar sonsuza dek
    // "askerde" gorunur ve province bir daha onlari asker olarak veremezdi.
    for (const regiment of unit.regiments ?? []) {
      for (const draw of regiment.draws ?? []) {
        releaseCasualties(this.world, unit.nationId, draw, draw.men ?? 0, regiment.militia === true);
      }
      regiment.draws = [];
    }
    // Muharebe kare anahtarlıdır: ölen tümen taraf listelerinden düşer, muharebe
    // kendisi sürer. Tarafı boşalırsa bir sonraki raund onu kapatır.
    removeFromBattles(this.world, unit);
    // Komutası boşalır; mevkisi de gider.
    releaseArmy(this.world.nations[unit.nationId], unit.id);
    unit.post = null;
    removeUnit(this.world, unit);
  }
}
