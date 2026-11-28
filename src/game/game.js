// Oyun kabuğu: dünya + kamera + giriş + çizimi birbirine bağlar.
// Çizim yalnızca bir şey değiştiğinde yapılır (mobil pil dostu).

import { generateWorld, HEX_SIZE } from '../world/worldgen.js';
// Yan etki: LIBERATE için Özgür Devlet yedek mirasçısını peace.js'e kaydeder
// (başsız denetimler arayüzü yüklemez; kayıt oyunun çekirdeğinde olmalı).
import { hasPassage } from './nationBirth.js';
import { generateNations } from '../world/nations.js';
import { Camera } from '../render/camera.js';
import { Renderer } from '../render/renderer.js';
import { PointerController } from '../input/pointer.js';
import { pixelToHex } from '../core/hex.js';
import { findPath } from '../core/pathfind.js';
import { seaZonesOf } from '../world/seaZones.js';
import { nodeNeighbors, nodeOf, nodeStepCost, nodesAdjacent } from '../world/provinceGraph.js';
import { randomSeed } from '../core/rng.js';
import {
  armyPower, clearPath, isMilitia, organizationOf, placeUnit, stackCapacity, stackFull, unitsOn,
} from './units.js';
import { clearDirective, crossingReceipt, orderMove, setDirective } from './movement.js';
import { TurnManager } from './turn.js';
import { atWar, crisisLeft, declareWar, inCrisis } from './diplomacy.js';
import { cbOf, ensureDiplo, removeTreaty } from './relations.js';
import { pendingCallAgainst, resolvePending } from './pacts.js';
import { demobilize, isMobilized, mobilize } from './mobilization.js';
import { provinceName } from './provinces.js';
import {
  signPeace, suggestWarGoal,
} from './peace.js';
import { NotificationCenter } from './notifications.js';
import { applyDefaultDelegation } from './delegation.js';
import { PerfMonitor } from '../core/perf.js';

/** Masadaki teklif bu kadar hafta cevapsız kalırsa geri çekilir. */
const PEACE_OFFER_TTL = 6;
import { refreshCities } from './cities.js';
import { closedSeas, releaseFleets, zoneAtTile, zoneStatus } from './navy.js';
import { refreshModifiers } from './modifiers.js';
import { controllerOf } from './control.js';
import { loadFromSlot, savedInfo, saveToSlot } from './save.js';
import { AUTO_SLOT, newSlotId } from './saveStore.js';
import {
  FLEET_ORDER, FRONT_ORDER, ORDER, clearOrder, executeOrders, frontsToAuto, idleUnits, setFleetOrder,
  setFrontOrder, setOrder,
} from './orders.js';
import { emptyFronts } from './frontView.js';
import {
  BREAK_ORGANIZATION, MAX_ASSAULT_WIDTH, assaultWidth, battleAt, estimateBattle, selectAssault,
  startBattle,
} from './battles.js';
import {
  BRANCH, STANCE, aggressionInfo, applyPlayerCommandDefaults, assignDivisions, branchOf, clearLines,
  divisionsOf, facingNationAt, fallbackTilesOf, frontTilesOf, generalOfArmy, officersOf, refreshFront,
  restoreAiCommandDefaults, setFallbackLine, setFallingBack, setFrontLine, setTarget, toggleStance,
} from './command.js';

/**
 * Oyunun yayınladığı bütün olaylar. Liste tek yerde durur ki `on`/`emit`
 * yanlış bir ada karşı sessiz kalmasın.
 *
 * Neden gerekli: kayıt eskiden elle yazılmış bir nesneydi ve `on` içindeki
 * `this.listeners[event]?.push(fn)` olmayan bir olaya abone olmayı hiç hata
 * vermeden yutuyordu. Üç özellik bu yüzden ölü kalmıştı: politika ekranı hiç
 * tazelenmiyor, bildirim kartları hiç çizilmiyordu (`notify`, `notify-clear`).
 */
const EVENTS = [
  'select', 'world', 'turn', 'units', 'clock', 'economy', 'battles',
  'provinces', 'construction', 'victory', 'selection', 'command', 'peace',
  'nation', 'politics', 'notify', 'notify-clear', 'notify-dismiss',
  // AUTO devri (bkz. delegation.js).
  'delegation',
  // Sağ tık emri reddedildi: sebep haritada kısa satırla söylenir (hud.flashHint).
  'orderRefused',
  // Haritadan verilen cephe emrinin makbuzu (sınıra tık, Ctrl + tık): hud.flashHint.
  'commandHint',
  // Oyuncuya açılan olay kartı (bkz. eventCards.js).
  'card',
  // Kayit yazildi (otomatik ya da elle): ayar paneli etiketini tazeler.
  'save',
  // Oyuncu ulusu degisti (kurulus ekraninda "play as"): HUD bastan kurulur.
  'player',
  // Iliski hafta ICINDE degisti (elle savas ilani, ittifak kurma/bozma):
  // diplomasi harita kipi rengini onbellekten okur, tazelenmesi gerekir.
  'diplomacy',
  // Muharebe penceresi açılsın (ui/battlePanel.js): yük muharebe kimliği.
  'inspect',
  // İmleç bir yığının üstüne geldi/ayrıldı (ui/unitHover.js): { tile, x, y } ya da null.
  'hover',
  // Harita kipi değişti (hud.js düğmeleri): deniz haritasında donanma paneli açılır.
  'mapmode',
  // Harita karesi çizildi (kamera/dünya bu karenin): haritaya iğneli DOM
  // katmanları (ui/frontPlates.js) konumunu aynı görevde, boyamadan önce yazar.
  'frame',
  // Donanma (navy.js, ui/navyDock.js): deniz aşırı emrin makbuzu, öncelik
  // onayı ve bir deniz kaydının (muharebe/kaçınma) kartını açma isteği.
  'orderNote', 'navyOrder', 'navalReport',
  // Seçili filo değişti (haritada sayaca tık / panel): yük filo kimliği ya da
  // null. Filoya emir verildi: { fleet, zone, mode } (sağ tık ya da panel).
  'fleet', 'fleetOrder',
];

/** Muharebe sonucu yazısının ömrü (ms). */
const FLOATER_MS = 2400;

/**
 * Saat kademeleri: 0 duraklatma, gerisi gerçek zaman çarpanı. 6×, 4× ile 8×
 * arasındaki boşluğu doldurur (2026-10-14, Kerem: "hız ayarı yetersiz"):
 * 4×'te barış yılı 91 sn sürüyordu, 8×'te savaş yılında saniyede ~1.7 olay
 * kartı düşüyordu.
 */
const SPEEDS = [0, 1, 2, 4, 6, 8];

/**
 * Bir oyun günü kaç ms sürer (1x hızda) ve haftada kaç gün var.
 *
 * 120 ms yüzyılı 8x'te 10 dakikaya indiriyordu: bir asır, bir kahve molası
 * kadar sürüyordu. Grand strategy'de asıl mesele tarihin ağırlığıdır; 1000 ms
 * ile yüzyıl 1x'te 11, 2x'te 5.5, 4x'te 2.8, 8x'te 1.4 saat sürer.
 *
 * Tempoyu değiştirmek isteyen tek yeri burasıdır. Ölçüldü: haftalık tur 30 ms,
 * yani simülasyon saniyede ~235 gün kaldırabiliyor — darboğaz hesap değil,
 * bu sabit.
 *
 * Not: sekme arka plandayken tarayıcı `setInterval`i saniyede bire kısar ve
 * `elapsed` 500 ms'de sınırlı olduğu için oyun yavaşlar. Bu kasıtlıdır:
 * oyuncu bakmıyorken yüzyıl akıp gitmez.
 */
const DAY_MS = 1000;
const DAYS_PER_WEEK = 7;
/**
 * Kamera oynarken (tekerlek, sürükleme, kayma) hafta dilimi bekler. Dilimin 5 ms bütçesi
 * adımlar arasında denetlenir; tek adım (bir ulusun yürüyüş emirleri, yol bulma) 8x'te
 * 50-200 ms sürebiliyor ve zoom tam o karede donuyordu (ölçüldü: akarken zoomda kare
 * p95 57 ms, p99 130 ms). Bekleme yalnız zamanlamadır: hafta aynı adımlarla, aynı sırayla
 * kapanır; takvim zaten hafta sınırında işi bekler. Tavan: sürekli kaydırmada hafta
 * sonsuza dek ertelenmesin.
 */
const INPUT_QUIET_MS = 220;
const TURN_DEFER_MAX_MS = 1500;
/**
 * BOŞTA KARE TEMPOSU (Kerem 2026-11-25: "hiçbir şey olmasa bile akıcılık az"). Duraklatılmış
 * haritada deniz, bulut, gemi, tren ve duman yalnız su tikinde ilerler. Tik eskiden setTimeout
 * ile 30 Hz'e (uzak zoomda 15'e) kısılıydı: hem az, hem düzensiz — 33 ms'lik zamanlayıcı bir
 * sonraki vsync'i beklediği için 60 Hz ekranda aralıklar 33 ile 50 ms arasında sekiyordu, göz
 * bunu takılma okur. Tik artık rAF'tadır ve ekran tazelemesinin TAM BÖLENİNDE ~60 Hz akar
 * (60 Hz → her vsync, 120/144 → ikide bir, 165 → üçte bir, 240 → dörtte bir): aralık sabit.
 * Bedeli küçük: su karesi ~2 ms CPU, ~1-1.5 ms GPU (ölçüldü, scripts/ui/idle-smooth.plan.mjs).
 */
const IDLE_FRAME_MS = 1000 / 60;
/** Dusman province'i alindiktan sonra yeni taarruzdan once ikmal suresi. */
const CONSOLIDATION_WEEKS = 2;

/**
 * Çok sayıda ordu tek kareye gönderilirse hepsi aynı hexe tıkışır ve
 * birbirini bloklar. Hedefi merkez alıp dışa doğru genişleyen halkalardan
 * boş kareler toplayıp her orduya ayrı bir varış noktası veririz.
 */
function spreadTargets(world, center, count) {
  // Hex birden çok tümen alır: yalnız yığın tavanı aşılınca yayılınır.
  if (count <= 1 || count <= stackCapacity(center)) return [center];
  const targets = [center];
  const seen = new Set([center]);
  const queue = [center];
  for (let head = 0; head < queue.length && targets.length < count; head++) {
    for (const near of nodeNeighbors(world, queue[head])) {
      if (seen.has(near) || !near.terrain.passable) continue;
      seen.add(near);
      queue.push(near);
      targets.push(near);
      if (targets.length >= count) break;
    }
  }
  return targets;
}

export class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.camera = new Camera();
    // Ölçüm çekirdeği kare döngüsünden ÖNCE kurulur; renderer bölüm
    // işaretlerini buraya yazar (bkz. core/perf.js).
    this.perf = new PerfMonitor();
    this.renderer = new Renderer(canvas, this.camera);
    // Birim künyeleri geç yüklenir; geldiklerinde tek kare istenir.
    this.renderer.onPlatesReady = () => this.requestRender();
    // Dilimli statik pişirme kendi karelerini ister; yoksa iş yarım kalır.
    this.renderer.requestFrame = () => this.requestRender();
    this.renderer.perf = this.perf;
    // Hibrit su katmanı: varsa haritanın altındaki WebGL tuvaline bağlanır.
    // Yoksa (WebGL2 desteklenmiyor) renderer Canvas2D suyunu kullanmaya
    // devam eder; çağrı başarısız olursa hiçbir şey değişmez.
    this.renderer.attachWaterCanvas(document.getElementById('map-water'));
    this.world = null;
    this.selected = null;
    this.hovered = null;
    this.selectedUnit = null;
    this.marquee = null;     // sürüklenirken oluşan seçim kutusu
    this.activeGeneral = null;  // komuta arayüzünde seçili general
    this.selected_ = [];     // seçili ordular (bkz. selectUnits)
    this.selectedFleet = null;  // seçili filo kimliği (0 = sanal Home Fleet; bkz. selectFleet)
    this.turns = new TurnManager(this);
    this.listeners = Object.fromEntries(EVENTS.map((name) => [name, []]));
    this.listeners.battles.push((battle) => this.addBattleFloater(battle));
    // Bildirim merkezi: günlüğe düşen olayı karta çevirir (bkz. notifications.js).
    this.notifications = new NotificationCenter(this);
    // YZ'den gelip oyuncunun cevabını bekleyen barış teklifleri.
    this.peaceOffers = [];
    this.nextPeaceOfferId = 1;
    this.dirty = false;
    this.frameHandle = 0;
    this.waterTimer = 0;     // örtülü (menü/gizli sekme) su yoklaması
    this.vsyncMs = 1000 / 60; // ekranın vsync aralığı: art arda rAF'lardan, en küçüğe hızlı iner
    this.lastRafTs = 0;
    this.autosaveEnabled = true;
    // Saat gün gün akar; oyunun sistemleri (ekonomi, muharebe, cephe) haftalık
    // çözülür. Böylece tarih akıcı ilerlerken denge haftalık kalır.
    this.clock = { speed: 0, accumulator: 0, lastTime: performance.now(), day: 0 };
    // Saat tiki rAF dışında koşar: pahalıya kaçarsa kare istatistiği görmez,
    // olay günlüğü görür (paused takılma avı bunun üzerinden yürür).
    this.clockTimer = setInterval(() => {
      const t0 = performance.now();
      this.updateClock();
      this.perf?.event('clock-tick', performance.now() - t0);
    }, 100);

    this.input = new PointerController(canvas, this.camera, {
      onTap: (x, y, mods) => this.handleTap(x, y, mods),
      onDoubleTap: (x, y) => this.handleDoubleTap(x, y),
      onHover: (x, y) => this.handleHover(x, y),
      onChange: () => {
        this.lastInputAt = performance.now();
        this.requestRender();
      },
      // Ctrl + sağ tık bir cepheye: o planın bütün tümenleri seçilir (HOI4).
      onRightTap: (x, y, mods) => (mods?.ctrl && this.selectFrontAt(x, y)) || this.handleRightTap(x, y),
      // Sağ sürükleme de yürüyüş emridir: bırakılan yer hedeftir. Cephe artık
      // elle çizilmiyor (bkz. command.js), sürüklemenin başka bir işi yok.
      onRightDragEnd: (points) => {
        const last = points?.[points.length - 1];
        if (last) this.handleRightTap(last.x, last.y);
      },
      // Hat çizimi (Front / Fallback aracı açıkken sol sürükleme).
      isDrawMode: () => Boolean(this.drawTool && this.activeGeneral),
      onDrawStart: (x, y) => this.extendStroke(x, y, true),
      onDrawMove: (x, y) => this.extendStroke(x, y),
      onDrawEnd: () => this.finishStroke(),
      // Araç açıkken sürüklemeden tık: o ülkeyle bütün ortak sınır (HOI4).
      onDrawTap: (x, y) => this.drawTap(x, y),
      onDrawCancel: () => this.setDrawTool(null),
      onMarqueeStart: (x, y) => this.beginMarquee(x, y),
      onMarqueeMove: (rect) => this.updateMarquee(rect),
      onMarqueeEnd: (rect, mods) => this.finishMarquee(rect, mods),
    });

    this.onResize = () => {
      this.renderer.resize();
      this.camera.setBounds(
        this.world?.bounds ?? this.camera.bounds ?? { minX: 0, minY: 0, maxX: 1, maxY: 1 },
        this.world?.wrapWidth ?? null,
      );
      this.requestRender();
    };
    window.addEventListener('resize', this.onResize);
    window.addEventListener('orientationchange', this.onResize);
    // Kurucu düzen oturmadan çalışabilir: tuvaller o anda 0x0 ölçülür. Bu
    // görev bittiğinde bir kez daha ölçülür. requestAnimationFrame DEĞİL:
    // sekme/pencere gizliyken rAF duraklatılır ve ölçüm hiç yapılmazdı.
    setTimeout(() => this.onResize(), 0);
  }

  /**
   * Bilinmeyen ad programlama hatasıdır ve açılışta patlamalı. Sessizce
   * yutulduğunda özellik hiç çalışmaz ama kimse fark etmez — bu dosyanın
   * EVENTS notuna bakınız.
   */
  on(event, fn) {
    if (!this.listeners[event]) throw new Error(`Bilinmeyen olay: ${event}`);
    this.listeners[event].push(fn);
    return this;
  }

  emit(event, payload) {
    const list = this.listeners[event];
    if (!list) throw new Error(`Bilinmeyen olay: ${event}`);
    // Tam bir 'turn' yayını yarım kalan ertelenmiş yayının yerini alır: bütün
    // dinleyiciler daha yeni durumla zaten çağrılıyor.
    if (event === 'turn') this.pendingTurnEvent = null;
    for (const fn of list) fn(payload);
  }

  /**
   * Dilimli hafta kapanışının 'turn' olayı. Dinleyiciler (savaş rıhtımı, HUD,
   * bildirimler, sekmeler) birlikte 8x'te 50-200 ms tutuyor ve kapanışın son
   * adımına biniyordu (ölçüldü). Artık sonraki karelerde kare bütçesiyle sırayla
   * çağrılırlar; arayüz bir-iki kare gecikir, simülasyon gecikmez: yeni hafta
   * başlamadan (TurnManager.beginTurnJob/endTurn) kalanı teslim edilir.
   * Dinleyiciler yalnız arayüzdür (dünyaya yazmaz), sıraları aynıdır.
   */
  deferTurnEvent(turn) {
    this.flushTurnEvent();
    this.pendingTurnEvent = { turn, index: 0 };
    this.requestRender();
    return true;
  }

  /** Ertelenmiş 'turn' olayının kalan dinleyicilerini hemen çağırır. */
  flushTurnEvent() {
    this.drainTurnEvent(Infinity);
  }

  /** Bütçe dolana dek sıradaki dinleyiciler; her çağrıda en az biri. Bittiyse true. */
  drainTurnEvent(budgetMs) {
    const pending = this.pendingTurnEvent;
    if (!pending) return true;
    const list = this.listeners.turn;
    const start = performance.now();
    while (pending.index < list.length) {
      // Sayaç çağrıdan ÖNCE ilerler: dinleyici iç içe boşaltma tetiklerse
      // (endTurn, kayıt) aynı dinleyici iki kez çağrılmaz.
      const fn = list[pending.index++];
      fn(pending.turn);
      if (performance.now() - start >= budgetMs) break;
    }
    if (pending.index < list.length) return false;
    if (this.pendingTurnEvent === pending) this.pendingTurnEvent = null;
    return true;
  }

  /** Yeni dünya üret. seed verilmezse rastgele. */
  newWorld(seed = randomSeed(), options = {}) {
    this.setSpeed(0);
    // Gun sayaci sifirlanir: yeni dunya eski oturumun takviminden baslamasin
    // (olculdu: 1. turdaki yeni kampanya "8 JUL 1836" gosteriyordu, cunku
    // gameDate gun ile turun buyugunu alir ve gun eski oyundan kalmisti).
    this.clock.day = 0;
    this.clock.accumulator = 0;
    this.clock.haltedBy = null;
    const t0 = performance.now();
    this.world = generateWorld(seed, options);
    generateNations(this.world, {
      seed: `${seed}-nations`, count: options.nationCount ?? null, total: options.nationTotal ?? null,
    });
    this.world.genTime = performance.now() - t0;

    this.selected = null;
    this.hovered = null;
    this.selectedUnit = null;
    this.selected_ = [];
    this.selectedFleet = null;
    if (this.renderer?.sea) this.renderer.sea.selectedFleet = null;
    this.marquee = null;
    this.activeGeneral = null;
    // Barış teklifleri kayda girmez ve eski dünyanın savaşlarına aittir.
    // Kalırsa yüklenen zaman çizelgesinde hiç yapılmamış bir teklif masada
    // durup imzalanabiliyor, yaşı negatif olduğu için de hiç düşmüyordu
    // (expirePeaceOffers) ve YZ'nin yeni tekliflerini kapatıyordu.
    this.peaceOffers = [];
    this.turns.start(this.world);
    // Yeni kampanya üst şeridin bütün portföyleri AUTO açık başlar
    // (bkz. delegation.DEFAULT_AUTO_AREAS). Betik koşuları buradan geçmez.
    applyDefaultDelegation(this.world.nations[this.turns.playerNation], this.world.turn ?? 1);
    // Kadro ve atama ise elde başlar (command.applyPlayerCommandDefaults).
    const starter = this.world.nations[this.turns.playerNation];
    if (starter) applyPlayerCommandDefaults(starter);
    this.renderer.invalidateCache();
    this.renderer.resize();
    this.camera.setBounds(this.world.bounds, this.world.wrapWidth);
    this.camera.fit();
    this.emit('world', this.world);
    this.emit('turn', this.turns.turn);
    this.requestRender();
    return this.world;
  }

  tileAtScreen(sx, sy) {
    if (!this.world) return null;
    const w = this.camera.screenToWorld(sx, sy);
    // Hücreler organik (bkz. borderMesh.cellEdge): tıklama, ekranda çizilen
    // hücreye düşmeli, geometrik hexe değil.
    if (this.renderer?.tileAtWorld) return this.renderer.tileAtWorld(this.world, w.x, w.y);
    const { q, r } = pixelToHex(w.x, w.y, HEX_SIZE);
    return this.world.get(q, r) ?? null;
  }

  /**
   * Ekrandaki muharebe künyesi (renderer.drawBattles ile aynı yer ve boy:
   * karenin 0.8 hex üstü, yakında 74×22 px, uzakta 7 px'lik nişan).
   */
  battleAtScreen(sx, sy) {
    const battles = this.world?.battleSystem?.battles;
    if (!battles?.length || !this.camera?.worldToScreenNear) return null;
    const far = this.camera.zoom < 0.34;
    for (const battle of battles) {
      const tile = this.world.get(battle.q, battle.r);
      if (!tile) continue;
      // İğne saldırı yönüne göre kayar: yerini son karede çizen renderer bilir.
      const pin = this.renderer.battlePins?.get(battle.id) ?? { x: tile.x, y: tile.y - HEX_SIZE * 0.8 };
      const p = this.camera.worldToScreenNear(pin.x, pin.y, sx);
      // İğnenin oyuğu kadar: sınıra yaslanan saldıran sayacın tıklamasını çalmasın.
      if (Math.hypot(p.x - sx, p.y - sy) <= (far ? 10 : 13)) return battle;
    }
    return null;
  }

  /** Gorunen amblemin kenari komsu province sayilmasin. */
  unitAtScreen(sx, sy) {
    if (!this.world || !this.camera?.worldToScreenNear) return null;
    // Yarıçap çizilen sayaçtan gelir: sayaç ekranda tavanlıdır (bkz.
    // renderer.counterZoom); çizilmeyen sayaç (uzakta üçüncü taraf) tıklanmaz.
    const renderer = this.renderer;
    // Yakın zoomda birimin levhası ve figürleri de tıklanır.
    const at = this.camera.screenToWorld(sx, sy);
    const mini = renderer.minis?.unitAt(at.x, at.y);
    if (mini) return mini;
    // Son karede ÇİZİLEN kutu (sayaç, yığın etiketi, figür + levha): sayaç muharebede sınıra
    // yaslanır ve yürürken kayar, kare merkezine bakan yarıçap onu ıskalıyordu.
    const drawn = renderer.unitHitAt?.(sx, sy);
    if (drawn) return drawn;
    const hitRadius = Math.max(9, HEX_SIZE * 0.92 * renderer.counterZoom());
    const player = this.turns.playerNation;
    // Taraf yalnız üçüncü taraf gizliyken sorulur (her fare hareketinde koşar).
    const hideOthers = !renderer.counterVisible('other');
    let best = null;
    let bestDistance = Infinity;
    for (const unit of this.world.units) {
      if (!unit?.tile || unit.hp <= 0) continue;
      if (hideOthers && renderer.sideOf(this.world, unit.nationId, player) === 'other') continue;
      const y = unit.tile.y + (unit.tile.city ? HEX_SIZE * 0.22 : 0);
      // Sarmal temsilci İMLECE göre: dikişin öbür yanındaki ve dar dünyada
      // tekrarlanan bantta çizilen kopya da tıklanabilsin.
      const point = this.camera.worldToScreenNear(unit.tile.x, y, sx);
      const distance = Math.hypot(point.x - sx, point.y - sy);
      if (distance <= hitRadius && distance < bestDistance) {
        best = unit;
        bestDistance = distance;
      }
    }
    return best;
  }

  /**
   * Sol tık = seçim (HOI4). Üstünde ordu varsa onu seçer, yoksa seçimi bırakır.
   * Yürütme sağ tuşa taşındı; sol tık artık asla emir vermez.
   */
  handleTap(sx, sy, mods = {}) {
    // Muharebe künyesine tık muharebe penceresini açar; seçim değişmez.
    const battle = this.battleAtScreen(sx, sy);
    if (battle) {
      // Basma hissi: iğne kısa bir an çöker (renderer.drawBattleBalloon) ve tık sesi.
      this.renderer.pressBattle = { id: battle.id, t: performance.now() };
      this.uiSound?.play?.('click');
      this.requestRender();
      this.emit('inspect', battle.id);
      return;
    }
    // Filo sayacı (seaLayer çizer, yerini o bilir): filo seçilir, kare değil.
    const fleet = mods.shift || mods.ctrl ? null : this.renderer.sea?.fleetAt?.(this.world, this.turns.playerNation, sx, sy);
    if (fleet != null) {
      this.selectFleet(fleet);
      return;
    }
    if (this.selectedFleet != null) this.selectFleet(null);
    const hitUnit = this.unitAtScreen(sx, sy);
    const tile = hitUnit?.tile ?? this.tileAtScreen(sx, sy);
    // SHIFT EKLER, CTRL ÇIKARIR (HOI4/RTS). Eyalet seçimi değişmez: oyuncu
    // ordu topluyordur, altındaki province paneli araya girmesin.
    if (mods.ctrl && this.assignSelectionAt(tile)) return;
    if (mods.shift || mods.ctrl) {
      const own = unitsOn(tile).filter((u) => u.nationId === this.turns.playerNation);
      if (own.length) {
        const set = new Set(this.selection);
        for (const unit of own) {
          if (mods.ctrl) set.delete(unit);
          else set.add(unit);
        }
        this.selectUnits([...set]);
        this.requestRender();
        return;
      }
    }
    const previous = this.selected;
    this.selected = tile;

    // ORDU SECMEK ILE EYALET SECMEK AYRI ISLERDIR. Eskiden ordulu bir kareye
    // tiklamak ikisini BIRDEN yapiyordu ve oyuncu "askere tikliyorum, province
    // de seciliyor" diye yazdi. Ayirmak icin isaretleme kullanilamaz: birim
    // rozetinin tiklama yaricapi neredeyse butun hexi kapliyor
    // (`unitAtScreen` hitRadius), yani "rozete mi zemine mi bastin" ayrimi
    // guvenilir degil. Bunun yerine AYNI KAREYE ikinci tik kipi cevirir:
    //   1. tik  -> ordu secili (emirler orduya gider)
    //   2. tik  -> ordu birakilir, yalniz eyalet secili kalir
    // Kare degistiginde her zaman ordu kipiyle baslanir; bos kare zaten
    // yalnizca eyalet secer.
    // 2026-11-23 (Kerem: "üniteleri pek seçemiyorum"): artık sayaç çizildiği yerden tıklanır
    // (renderer.unitHitAt), yani "sayaca mı zemine mi" ayrımı güvenilir. Sayacın KENDİSİNE
    // tık her zaman orduyu seçer; ikinci tıkla bırakma yalnız aynı karenin ZEMİNİNDE geçerli.
    // Eskiden aynı sayaca iki kez tıklayan oyuncu seçimini kaybediyordu.
    const own = unitsOn(tile).filter((u) => u.nationId === this.turns.playerNation);
    const onCounter = Boolean(this.renderer.unitHitAt?.(sx, sy) || this.renderer.minis?.unitAt?.(
      this.camera.screenToWorld(sx, sy).x, this.camera.screenToWorld(sx, sy).y));
    const sameTile = previous === tile && tile != null;
    const armyActive = sameTile && !onCounter && own.length > 0
      && own.some((unit) => this.selection.includes(unit));
    this.selectUnits(armyActive ? [] : own);
    this.emit('select', tile);
    this.requestRender();
  }

  /**
   * Çift tık: tümenin generalinin bütün ordusu (HOI4). Generali yoksa ekranda
   * görünen aynı koldan (kara/deniz) bütün kendi tümenlerimiz.
   */
  handleDoubleTap(sx, sy) {
    const hit = this.unitAtScreen(sx, sy);
    if (!hit || hit.nationId !== this.turns.playerNation) return [];
    const nation = this.world.nations[this.turns.playerNation];
    const general = generalOfArmy(nation, hit);
    if (general) return this.selectGeneral(general);
    const domain = hit.type.domain;
    const w = this.camera.viewWidth;
    const h = this.camera.viewHeight;
    const visible = this.world.units.filter((unit) => {
      if (unit.nationId !== nation.id || unit.hp <= 0 || unit.type.domain !== domain) return false;
      const p = this.camera.worldToScreenNear(unit.tile.x, unit.tile.y, sx);
      return p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
    });
    this.selectUnits(visible);
    this.requestRender();
    return visible;
  }

  /**
   * DUR: seçili tümenlerin yürüyüşü, sağ tık emri ve AUTO/HOLD düşer. Seçim
   * değişmez. Generalin tümeni ertesi hafta cephedeki yerine döner.
   */
  stopSelection() {
    let stopped = 0;
    for (const unit of this.selection) {
      if (!unit || unit.hp <= 0 || unit.battleId) continue;
      clearOrder(unit);
      clearDirective(unit);
      clearPath(unit);
      stopped++;
    }
    this.emit('units', this.selectedUnit);
    this.emit('selection', this.selection);
    this.requestRender();
    return stopped;
  }

  /** Bekle (HOLD) aç/kapa: seçimin hepsi bekliyorsa kalkar, yoksa hepsi bekler. */
  toggleHoldSelection() {
    const units = this.selection.filter((unit) => unit && unit.hp > 0);
    if (!units.length) return null;
    const allHold = units.every((unit) => unit.order?.type === ORDER.HOLD);
    for (const unit of units) {
      if (allHold) this.clearUnitOrder(unit);
      else this.setUnitOrder(unit, ORDER.HOLD);
    }
    this.emit('selection', this.selection);
    return !allHold;
  }

  /** Kontrol grubu (Ctrl+1..9): seçimi numaraya yazar. */
  assignControlGroup(slot) {
    this.controlGroups ??= {};
    this.controlGroups[slot] = this.selection.map((unit) => unit.id);
    return this.controlGroups[slot].length;
  }

  /** Grubu geri çağırır; ikinci basış kamerayı oraya götürür. */
  recallControlGroup(slot, { focus = false } = {}) {
    const ids = new Set(this.controlGroups?.[slot] ?? []);
    if (!ids.size) return [];
    const units = this.world.units.filter((unit) => ids.has(unit.id) && unit.hp > 0);
    this.selectUnits(units);
    if (focus && units[0]) {
      this.camera.centerOn(units[0].tile.x, units[0].tile.y);
      this.camera.zoom = Math.max(this.camera.zoom, 0.6);
    }
    this.requestRender();
    return units;
  }

  /**
   * Sağ tık = seçili bütün ordulara yürüyüş emri. Bitişikteki düşmana denk
   * gelirse saldırıya döner; birden çok ordu aynı hedefe gönderildiğinde
   * hedefler yayılır, yoksa hepsi tek kareye tıkışıp birbirini bloklar.
   */
  handleRightTap(sx, sy) {
    // Seçili filo: sağ tıklanan deniz (kıyıda o kıyının denizi) filonun yeni
    // nöbet yeridir. Ordu seçimiyle karışmaz (selectUnits filoyu bırakır).
    if (this.selectedFleet != null) {
      const zone = zoneAtTile(this.world, this.tileAtScreen(sx, sy));
      if (zone < 0) {
        this.emit('orderRefused', { tile: null, text: 'Right-click a sea (or a coast) to send the fleet there.' });
        return false;
      }
      return this.orderFleet(this.selectedFleet, FLEET_ORDER.SEA, zone) != null;
    }
    const hitUnit = this.unitAtScreen(sx, sy);
    // Hedef province'tir: tıklanan kare bağlı olduğu province'in merkezine
    // (hareket düğümüne) çekilir; denizde kare kendisidir.
    const tile = nodeOf(this.world, hitUnit?.tile ?? this.tileAtScreen(sx, sy));
    if (!tile) return false;
    // Seçili birim yokken sağ tık boştaydı. Yabancı toprakta o ülkenin
    // panelini açar: diplomasi ekranı menüde aranmak yerine haritadan gelir.
    // Katman kuralı gereği ekranı buradan açmayız, olayı duyururuz (ui dinler).
    if (!this.selection.length) {
      const owner = tile.owner;
      if (owner >= 0 && owner !== this.turns.playerNation) {
        this.emit('nation', owner);
        return true;
      }
      return false;
    }

    const selected = [...this.selection];
    const controller = controllerOf(tile);
    const foreignOwner = controller >= 0 && controller !== this.turns.playerNation;
    const player = this.turns.playerNation;
    const hostileUnits = unitsOn(tile).filter((unit) => (
      unit.nationId !== player && (atWar(this.world, unit.nationId, player)
        || inCrisis(this.world, unit.nationId, player))
    ));
    // Ültimatomdaki düşman da hedeftir: emir kaydedilir, sınır açılınca
    // yürür (bkz. movement.resumeDirectives). Sessizce yutulan tık yok.
    const hostileTarget = hostileUnits.length > 0 || (
      foreignOwner && (atWar(this.world, controller, player) || inCrisis(this.world, controller, player))
    );
    if (hostileTarget) {
      const defenders = hostileUnits;
      let issued = 0;
      let waiting = 0;
      const reasons = new Map();
      if (defenders.length) {
        // Tek sag tik tek province operasyonudur. Bitişik secili tumenler ayni
        // muharebeye katilir; battles.js combat width fazlasini reddeder.
        const able = selected.filter((unit) => (
          unit && unit.hp > 0 && !unit.battleId && !unit.embarked
        ));
        const near = (unit) => nodesAdjacent(this.world, unit.tile, tile);
        // Bitisik tumenler kusatma genisligine gore secilir (birden cok yon
        // daha genis paket); uzaktakiler yuruyup katilir, toplam tavan genislik.
        const adjacentPick = selectAssault(able.filter(near));
        const farPick = able.filter((unit) => !near(unit)).sort((a, b) => (
          this.world.wrapDistance(a.tile.q, a.tile.r, tile.q, tile.r)
          - this.world.wrapDistance(b.tile.q, b.tile.r, tile.q, tile.r)
          || armyPower(b) - armyPower(a) || a.id - b.id
        )).slice(0, Math.max(0, MAX_ASSAULT_WIDTH - adjacentPick.length));
        const participants = adjacentPick.concat(farPick);
        for (const unit of participants) {
          const adjacent = nodesAdjacent(this.world, unit.tile, tile);
          // Emir tumenin ustunde kalir: yol duserse general onu geri cagirmak
          // yerine hedefe yeniden yollar (bkz. movement.resumeDirectives).
          // EMIR HER DURUMDA KAYDEDILIR. Eskiden saldiri o hafta acilamiyorsa
          // (tempo, toparlanma, ultimatom) tik hicbir iz birakmiyordu; oyuncu
          // "5-10 kere tiklayinca bazen oluyor" diye yaziyordu — olan sey
          // tiklar arasinda zamanin gecmesiydi.
          const blockers = adjacent ? this.attackBlockers(unit, tile, { manual: true }) : [];
          const hopeless = blockers.some((b) => !b.wait);
          if (hopeless) {
            for (const b of blockers) if (!b.wait) reasons.set(b.id, b.text);
            continue;
          }
          const ok = adjacent
            ? this.attack(unit, tile, { manual: true })
            : orderMove(this, unit, tile, { auto: false });
          setDirective(unit, tile);
          if (ok) { issued++; continue; }
          waiting++;
          for (const b of blockers) reasons.set(b.id, b.text);
          if (!adjacent && !blockers.length) reasons.set('path', this.noRoadReason(unit, tile, 'no open road yet'));
        }
        this.reportOrder(tile, issued, waiting, reasons);
      } else {
        // Bos dusman province'i bir tikla yalniz bir tumen alir; toplu secim
        // cevredeki birden cok province'i ayni anda yutamaz.
        const candidates = selected.filter((unit) => (
          unit && unit.hp > 0 && !unit.battleId && unit.type.domain === 'land'
        )).sort((a, b) => (
          this.world.wrapDistance(a.tile.q, a.tile.r, tile.q, tile.r)
          - this.world.wrapDistance(b.tile.q, b.tile.r, tile.q, tile.r)
          || armyPower(b) - armyPower(a) || a.id - b.id
        ));
        const lead = candidates[0];
        if (lead) {
          const left = crisisLeft(this.world, controller, player, this.turns.turn);
          // Ültimatomda yol yok ama emir var: sınır açılınca yürür.
          setDirective(lead, tile);
          if (left) {
            waiting = 1;
            reasons.set('ultimatum', `ultimatum: the border opens in ${left} week(s)`);
          } else if (orderMove(this, lead, tile, { auto: false })) {
            issued = 1;
          } else {
            waiting = 1;
            reasons.set('path', this.noRoadReason(lead, tile, 'no open road yet'));
          }
        }
        this.reportOrder(tile, issued, waiting, reasons);
      }
      // Emir SECIMI DEGISTIRMEZ: hedef kare secili eyalet olursa panel ve
      // vurgu hedefe atliyor, oyuncu "asker seciliyken state seciliyor"
      // goruyordu. Ordu secili kalir, panel yalniz tazelenir.
      this.noteCrossing(selected, tile);
      this.emit('units', this.selectedUnit);
      this.requestRender();
      return issued + waiting > 0;
    }

    const spread = spreadTargets(this.world, tile, this.selection.length);
    let issued = 0;
    this.selection.forEach((unit, index) => {
      if (!unit || unit.hp <= 0 || unit.battleId) return;
      const choices = [spread[index], tile, ...spread].filter(Boolean);
      const tried = new Set();
      for (const target of choices) {
        if (tried.has(target) || target === unit.tile) continue;
        tried.add(target);
        const enemy = unitsOn(target).find((other) => (
          other.nationId !== unit.nationId
          && atWar(this.world, other.nationId, unit.nationId)
        ));
        if (enemy && nodesAdjacent(this.world, unit.tile, target)) {
          if (this.attack(unit, target)) { setDirective(unit, target); issued++; }
          break;
        }
        if (this.canEnterFor(unit)(target) && orderMove(this, unit, target, { auto: false })) {
          setDirective(unit, target);
          issued++;
          break;
        }
      }
    });
    // Sessiz tık yok: hiçbir tümen yola çıkamadıysa sebebi yazılır.
    if (!issued) {
      const owner = controllerOf(tile);
      const why = owner >= 0 && owner !== player && !atWar(this.world, owner, player)
        ? `${this.world.nations[owner]?.name ?? 'a foreign nation'} is not at war with us — no passage`
        : this.noRoadReason(this.selection.find((unit) => unit?.hp > 0 && !unit.battleId), tile, 'no road leads there');
      this.reportOrder(tile, 0, 0, new Map([['path', why]]));
    }
    this.noteCrossing(this.selection, tile);

    this.emit('units', this.selectedUnit);
    this.requestRender();
    return issued > 0;
  }

  /**
   * Deniz aşırı emrin makbuzu: yolu suya değen ilk tümenin binişi, denizleri
   * (hâkimiyetiyle), çıkışı ve süresi tek cümlede (ui/hud dört saniye
   * gösterir). Emir haritada çizilir ama "neden bu yoldan, ne kadar sürer,
   * hangi deniz kapalı" görünmüyordu.
   */
  noteCrossing(units, tile) {
    const moving = (units ?? []).filter((unit) => unit?.hp > 0 && unit.type?.domain === 'land' && unit.path?.length
      && (unit.embarked || unit.path.some((step) => step.terrain?.water)));
    if (!moving.length) return;
    const text = crossingReceipt(this, moving[0], tile, moving.length);
    if (text) this.emit('orderNote', { text });
  }

  /**
   * Yol yoksa sebep: deniz hâkimiyeti mi? Hâkimiyetsiz yol varsa onun ilk
   * kapalı denizi söylenir; oyuncu "yol yok"u haritada göremezdi.
   */
  noRoadReason(unit, tile, fallback) {
    if (!unit || unit.type?.domain !== 'land') return fallback;
    const closed = closedSeas(this.world, unit.nationId);
    if (!closed.size) return fallback;
    const path = findPath(this.world, unit.tile, nodeOf(this.world, tile), {
      canEnter: this.canEnterFor(unit, { seaControl: false }),
      costOf: this.costForUnit(unit),
      neighbors: (near) => nodeNeighbors(this.world, near),
    });
    const here = unit.tile?.terrain?.water ? unit.tile.seaZone : -1;
    const blocked = path?.find((step) => step.terrain.water && step.seaZone !== here && closed.has(step.seaZone));
    if (!blocked) return fallback;
    const zone = seaZonesOf(this.world).zones[blocked.seaZone];
    const status = zoneStatus(this.world, unit.nationId, blocked.seaZone);
    const holders = status.holders.map((id) => this.world.nations[id]?.name).filter(Boolean).join(', ');
    return `the enemy navy holds ${zone?.name ?? 'the sea'} (${holders ? `${holders}, ` : ''}${Math.round(status.share * 100)}%); win it first (Seas map, M)`;
  }

  /** Seçili ordular. `selectedUnit` ilk seçilendir; tekil kullanan kod bozulmasın. */
  get selection() {
    return this.selected_ ?? [];
  }

  /**
   * Seçimi değiştirir. Yalnız oyuncunun, sağ ve muharebede olmayan orduları
   * seçilebilir. Tek kaynak burasıdır; `selectedUnit` buradan türetilir.
   */
  selectUnits(units) {
    const mine = (units ?? []).filter(
      (unit) => unit && unit.hp > 0 && unit.nationId === this.turns.playerNation,
    );
    // Ordu ile filo aynı anda seçili olmaz: sağ tık tek bir şeye emir verir.
    if (mine.length && this.selectedFleet != null) this.selectFleet(null);
    this.selected_ = mine;
    this.selectedUnit = mine[0] ?? null;
    this.syncActiveGeneral(mine);
    this.emit('units', this.selectedUnit);
    this.emit('selection', mine);
    return mine;
  }

  /**
   * Seçim tek bir kara generalinin tümenleriyse o general etkin olur: cephesi
   * çizilir, alt şeridin hedef/taarruz/duruş araçları açılır. Eskiden haritada
   * orduya tıklamak generali değiştirmiyordu; başka generalin cephesi çizili
   * kalıyor, araçlar yanlış generale gidiyordu.
   */
  syncActiveGeneral(units) {
    const nation = this.world?.nations[this.turns.playerNation];
    if (!nation) return;
    let general = null;
    for (const unit of units) {
      const own = generalOfArmy(nation, unit);
      if (!own || branchOf(own) !== BRANCH.ARMY || (general && own !== general)) {
        general = null;
        break;
      }
      general = own;
    }
    if (general === this.activeGeneral) return;
    this.activeGeneral = general;
    if (general) refreshFront(this.world, general);
    this.emit('command', general);
  }

  /**
   * Filo seçimi (haritadaki sayaç ya da donanma paneli). Seçili filo varken
   * sağ tık bir denize (ya da kıyıya) o filonun emridir. null: seçimi bırakır.
   */
  selectFleet(fleetId) {
    const next = fleetId ?? null;
    if (next != null && this.selected_.length) this.selectUnits([]);
    if (next === this.selectedFleet) return;
    this.selectedFleet = next;
    // Sayacın seçili çerçevesi ve emir yolu çizimde (render/seaLayer).
    if (this.renderer.sea) this.renderer.sea.selectedFleet = next;
    this.emit('fleet', next);
    this.requestRender();
  }

  /** Filo emri (sağ tık, panel): emri orders.js yazar; makbuz 'fleetOrder' olayıyla. */
  orderFleet(fleetId, mode, zoneId = null) {
    const nation = this.world?.nations[this.turns.playerNation];
    if (!nation?.alive) return null;
    const id = setFleetOrder(nation, fleetId, mode, zoneId);
    if (id == null) return null;
    if (this.selectedFleet === 0 && fleetId === 0) {
      this.selectedFleet = id;
      if (this.renderer.sea) this.renderer.sea.selectedFleet = id;
    }
    this.renderer.sea?.touchFleets?.();
    this.emit('fleetOrder', { fleet: id, zone: zoneId, mode });
    this.requestRender();
    return id;
  }

  /** Tek birim seçimi: eski çağrı yerleri bozulmasın diye korunuyor. */
  selectUnit(unit) {
    return this.selectUnits(unit ? [unit] : []);
  }

  // --- Kutu (marquee) seçimi: masaüstünde klasör seçer gibi ---

  beginMarquee(sx, sy) {
    this.marquee = { x: sx, y: sy, w: 0, h: 0 };
  }

  updateMarquee(rect) {
    this.marquee = rect;
    this.requestRender();
  }

  /** Kutunun içinde kalan kendi ordularımızı seçer. */
  finishMarquee(rect, mods = {}) {
    this.marquee = null;
    if (!this.world || !rect) {
      this.requestRender();
      return [];
    }
    const picked = [];
    // Kutunun ORTASINA en yakın kopya: kutunun içine bir kopya düşüyorsa o
    // odur (kutu periyottan darsa içinde en fazla bir kopya olur, genişse
    // ortaya en yakını zaten içindedir). Kameraya en yakın kopyaya bakınca
    // dar dünyada tekrarlanan banttaki ordular seçilemiyordu.
    const midX = rect.x + rect.w / 2;
    // Yakın zoomda kutu, birimin göründüğü yere (figür ve levha) de değerse seçer.
    const from = this.camera.screenToWorld(rect.x, rect.y);
    const to = this.camera.screenToWorld(rect.x + rect.w, rect.y + rect.h);
    const shown = this.renderer.minis?.stacksInBox(from.x, from.y, to.x, to.y);
    // Kutu, sayacın çizildiği yere değerse de seçer (kayan ve sınıra yaslanan sayaç).
    const drawn = this.renderer.unitsInScreenBox?.(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h);
    for (const unit of this.world.units) {
      if (unit.nationId !== this.turns.playerNation || unit.hp <= 0) continue;
      const p = this.camera.worldToScreenNear(unit.tile.x, unit.tile.y, midX);
      if (shown?.has(unit) || drawn?.has(unit) || (p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h)) {
        picked.push(unit);
      }
    }
    // Kutu seçimi *yalnızca* tümen seçer. Seçili province'i değiştirmez:
    // değiştirince altındaki province paneli (bina yerleştirme dahil) açılıyor,
    // oyuncu sadece birlik seçmek isterken şehir ekranıyla karşılaşıyordu.
    // Shift kutusu ekler, Ctrl kutusu çıkarır.
    let next = picked;
    if (mods.shift) next = [...new Set([...this.selection, ...picked])];
    else if (mods.ctrl) {
      const drop = new Set(picked);
      next = this.selection.filter((unit) => !drop.has(unit));
    }
    this.selectUnits(next);
    this.requestRender();
    return next;
  }

  /**
   * Sağ tık emrinin tek satırlık karşılığı. Emir ya yürüdü, ya kaydedilip
   * bekliyor, ya anlamsız — üçü de yazılır; sessiz tık yok.
   */
  reportOrder(tile, issued, waiting, reasons) {
    // Emrin sonraki notları (bekliyor, bırakıldı, karaya çıktı) state adını
    // yazar; tık anında başka ad (Ostermark ↔ Elmgau) aynı emri iki yer sandırıyordu.
    const where = this.world.provinces?.[tile.provinceId]?.name ?? provinceName(tile);
    const why = [...reasons.values()].join('; ');
    let text;
    if (issued && waiting) {
      text = `${issued} division(s) move on ${where}; ${waiting} hold the order (${why}).`;
    } else if (issued) {
      text = null; // yürüyen emir haritada görünür, satır gerekmez
    } else if (waiting) {
      text = `Order recorded for ${where}: ${why}. The division(s) will act when they can.`;
    } else if (why) {
      text = `No order for ${where}: ${why}.`;
    }
    if (text) this.turns.addLog(text, { kind: 'ARMY', tile, key: `order:${tile.q}:${tile.r}` });
    // Reddedilen emrin sebebi yalnız bildirim sayacına gidiyordu: oyuncu sağ
    // tıkladığı yerde hiçbir şey olmadığını görüyor, nedenini bilmiyordu.
    if (!issued && !waiting && why) this.emit('orderRefused', { tile, text: `No order: ${why}` });
    // Bekleyen emir de görünür olmalı: yalnız bildirim sayacına düşüyordu,
    // oyuncu sağ tıkın "hiçbir şey yapmadığını" görüyordu (kapalı deniz).
    else if (!issued && waiting && text) this.emit('orderNote', { text });
  }

  /**
   * Birimin girebileceği kareler. Kara birimi denize girebilir ("bindirilmiş"),
   * gemi karaya çıkamaz.
   */
  canEnterFor(unit, { seaControl = true } = {}) {
    const world = this.world;
    // Barış içindeki ülkenin toprağına girilmez: sınırlar ancak savaşla aşılır.
    const allowed = (tile) => {
      const controller = controllerOf(tile);
      return controller < 0 || controller === unit.nationId
        || atWar(world, controller, unit.nationId)
        // Kurtarıcı geçişi (nationBirth.js): kopan devletin toprağından geçilir.
        || hasPassage(world, controller, unit.nationId);
    };

    // Dost tümenler aynı province'te yan yana durabilir (birleşmezler).
    // Muharebe varsa gelen dost takviye hareket katmanında o savaşa yazılır.
    const openOrFriendly = (tile) => !tile.unit || (
      tile.unit.nationId === unit.nationId
      && tile.unit.type.domain === unit.type.domain
      && !stackFull(tile)
    );

    if (unit.type.domain === 'sea') {
      return (tile) => tile.terrain.navigable && openOrFriendly(tile);
    }
    // MİLİS (levée, TASARIM D6) kendi toprağını tutar ve terk edilmiş kendi
    // toprağını geri alır; yabancı toprağa ve düşman tümenine girmez (saldırmaz).
    if (isMilitia(unit)) {
      return (tile) => tile.terrain.passable && tile.owner === unit.nationId && openOrFriendly(tile);
    }
    // Düşmanın tuttuğu deniz kapalıdır (navy.closedSeas); o denizde zaten
    // olan ordu içinde yürüyüp kıyıya çıkabilir, yoksa kurtulamazdı.
    const closed = seaControl ? closedSeas(world, unit.nationId) : null;
    const here = unit.tile?.terrain?.water ? unit.tile.seaZone : -1;
    const open = (tile) => !closed?.size || !tile.terrain.water
      || !closed.has(tile.seaZone) || tile.seaZone === here;
    return (tile) => (tile.terrain.passable || tile.terrain.navigable)
      && openOrFriendly(tile) && allowed(tile) && open(tile);
  }

  /**
   * Adım maliyeti: hedef hexin arazisi; gemiye binme/inmede ek bedel
   * (bkz. provinceGraph.nodeStepCost).
   */
  costForUnit() {
    const world = this.world;
    return (tile, from) => (from
      ? nodeStepCost(world, from, tile)
      : (tile.terrain.water ? tile.terrain.seaCost : tile.terrain.moveCost));
  }

  /**
   * Bir birimin hexe girişi: yerleş, hexi işgal et, şehri varsa ele geçir.
   * Hex modelinde işgal girilen HEXE yazılır; kümenin (state) sahipliği
   * barış masasında değişir (bkz. world/provinceGraph).
   */
  enterTile(unit, tile) {
    const previousController = controllerOf(tile);
    placeUnit(unit, tile);
    const occupied = this.turns.occupy(tile, unit.nationId);
    const conquered = occupied && previousController >= 0
      && previousController !== unit.nationId;
    if (conquered) {
      unit.attackReadyAt = Math.max(
        unit.attackReadyAt ?? 0, this.turns.turn + CONSOLIDATION_WEEKS,
      );
    }
    const cities = conquered && tile.city ? [tile.city] : [];
    for (const city of cities) {
      if (city.nationId === unit.nationId) continue;
      // Sehir hukuken eski ulkede kalir; baris antlasmasi devri kesinlestirir.
      // Haber aktorunu soyler ve kart yalniz oyuncunun savasinda acilir:
      // baristaki oyuncu "Bluehill occupied" kartini kendi sehri dusmus gibi
      // okuyordu (Open Beta 4, B-11). Muharebe kartlariyla ayni kural.
      const nations = this.world.nations;
      const player = this.turns.playerNation;
      const mine = unit.nationId === player || city.nationId === player;
      this.turns.addLog(
        `${nations[unit.nationId]?.name ?? '?'} occupies ${city.name} (${nations[city.nationId]?.name ?? '?'}); sovereignty will be decided at peace.`,
        { kind: 'CONQUEST', tile: city.tile, silent: !mine },
      );
    }
    return conquered;
  }

  /**
   * Bu tümen şu an bu kareye NEDEN saldıramaz? Boş dizi = saldırabilir.
   * `attack` ile aynı kapılar; ekran ve emir katmanı sebebi buradan okur.
   * Her satır {id, text, wait} — `wait` true ise engel geçicidir (hafta
   * beklenir), false ise emir anlamsızdır (denizde, barışta).
   */
  attackBlockers(unit, tile, { manual = false } = {}) {
    const out = [];
    const defender = unitsOn(tile).find((other) => other.nationId !== unit.nationId);
    if (!defender) return [{ id: 'empty', text: 'no enemy there', wait: false }];
    // Denizdeki birliğe karadan saldırılmaz; ona ancak donanma ulaşır (navy.js
    // geçiş kaybı). Eskiden kıyıdaki ordu bindirilmiş birliğe saldırıp
    // kazanınca denize "biniyordu", gemi de kara hexine yerleşebiliyordu.
    if (tile.terrain?.water) return [{ id: 'sea', text: 'at sea; only a navy can reach them', wait: false }];
    if (!nodesAdjacent(this.world, unit.tile, tile)) {
      out.push({ id: 'far', text: 'not adjacent', wait: true });
    }
    if (unit.embarked) out.push({ id: 'sea', text: 'at sea; land first', wait: false });
    if ((unit.attackReadyAt ?? 0) > this.turns.turn) {
      out.push({
        id: 'consolidating', wait: true,
        text: `consolidating ${unit.attackReadyAt - this.turns.turn} more week(s)`,
      });
    }
    if (!atWar(this.world, unit.nationId, defender.nationId)) {
      const left = crisisLeft(this.world, unit.nationId, defender.nationId, this.turns.turn);
      out.push(left
        ? { id: 'ultimatum', text: `ultimatum: war begins in ${left} week(s)`, wait: true }
        : { id: 'peace', text: 'not at war with them', wait: false });
    }
    if (organizationOf(unit) <= BREAK_ORGANIZATION) {
      out.push({ id: 'broken', text: 'organization too low to attack', wait: true });
    }
    // Generalin temposu yalniz KENDI operasyonlarini baglar. Oyuncunun sag
    // tiki bir karardir, generalin plan takvimi degil: eskiden bu kapi el
    // emrini de sessizce reddediyor ve "5-10 tikta bir saldiriyor" hissini
    // veriyordu (her taarruz nextAssaultAt'i 3-7 hafta ileri atar).
    const existing = battleAt(this.world, tile);
    const general = generalOfArmy(this.world.nations[unit.nationId], unit);
    if (!manual && !existing && general && this.turns.turn < (general.nextAssaultAt ?? 0)) {
      out.push({
        id: 'cadence', wait: true,
        text: `${general.name}'s next assault in ${general.nextAssaultAt - this.turns.turn} week(s)`,
      });
    }
    if (existing && unit.nationId === existing.attackerNation) {
      const origins = new Set(existing.attackers
        .map((id) => this.world.units.find((other) => other.id === id))
        .filter(Boolean).map((other) => `${other.tile.q}:${other.tile.r}`));
      origins.add(`${unit.tile.q}:${unit.tile.r}`);
      if ((existing.attackerCommitted ?? existing.attackers.length) >= assaultWidth(origins.size)) {
        out.push({ id: 'width', text: 'the battle is at full width; attack from another side to widen it', wait: true });
      }
    }
    return out;
  }

  attack(unit, tile, { manual = false } = {}) {
    if (this.attackBlockers(unit, tile, { manual }).length) return false;

    // Muharebe kareye aittir: o province'teki bütün savunanlar aynı savaşa girer.
    if (!startBattle(this, unit, tile)) return false;
    if (unit === this.selectedUnit) this.selectUnit(unit);
    this.emit('units', this.selectedUnit);
    this.requestRender();
    return true;
  }

  // --- Komuta duruşu ve çizilen hatlar ---

  /**
   * Taarruz aç/kapa: seçili generalin ordu grubu ya hattını tutar ya da
   * önündeki province'lere yürür (bkz. command.js). Taarruz, geri çekilmiş
   * grubu cephesine döndürür.
   */
  toggleOffensive() {
    const general = this.activeGeneral;
    if (!general) return null;
    const stance = toggleStance(this.world, general);
    this.emit('command', general);
    this.requestRender();
    return stance;
  }

  /**
   * Hat çizim aracı: 'front' | 'fallback' | null. Seçili generale uygulanır;
   * bir çizimden sonra kapanır (HOI4'te de araç tek çizgiliktir).
   */
  setDrawTool(kind) {
    const next = kind && this.activeGeneral ? kind : null;
    if (next === (this.drawTool ?? null) && !this.drawStroke) return;
    this.drawTool = next;
    this.drawStroke = null;
    this.canvas?.classList?.toggle('is-drawing', Boolean(next));
    this.emit('command', this.activeGeneral);
    this.requestRender();
  }

  /** Çizilen çizgiye ekran noktası ekler (dünya koordinatında saklanır). */
  extendStroke(sx, sy, start = false) {
    if (!this.drawTool) return;
    const p = this.camera.screenToWorld(sx, sy);
    if (start || !this.drawStroke) this.drawStroke = [];
    this.drawStroke.push({ x: p.x, y: p.y });
    this.requestRender();
  }

  /** Çizgiyi karelere çevirip generale yazar; olmazsa sebebi söylenir. */
  finishStroke() {
    const kind = this.drawTool;
    const general = this.activeGeneral;
    const points = this.drawStroke ?? [];
    this.drawStroke = null;
    if (!kind || !general) return;
    // Hızlı sürüklemede olaylar seyrek gelir: noktalar arası yarım hexte bir
    // örneklenir ki çizgi kare atlamasın.
    const tiles = [];
    const step = HEX_SIZE * 0.5;
    const add = (x, y) => {
      const tile = this.renderer?.tileAtWorld
        ? this.renderer.tileAtWorld(this.world, x, y)
        : (() => { const h = pixelToHex(x, y, HEX_SIZE); return this.world.get(h.q, h.r); })();
      if (tile && tiles[tiles.length - 1] !== tile) tiles.push(tile);
    };
    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[i + 1];
      add(a.x, a.y);
      if (!b) break;
      const n = Math.floor(Math.hypot(b.x - a.x, b.y - a.y) / step);
      for (let k = 1; k < n; k++) add(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n);
    }
    const result = kind === 'front'
      ? setFrontLine(this.world, general, tiles)
      : setFallbackLine(this.world, general, tiles);
    this.drawTool = null;
    this.canvas?.classList?.toggle('is-drawing', false);
    if (!result.ok) this.emit('orderRefused', { tile: null, text: result.error });
    else this.emit('commandHint', `${general.name}: ${kind === 'front' ? 'front drawn' : 'fallback line drawn'}`);
    this.gapStamp = (this.gapStamp ?? 0) + 1;
    this.emit('command', general);
    this.requestRender();
  }

  /**
   * Front aracıyla tık (sürüklemesiz): tıklanan sınırın karşısındaki ulusla
   * bütün temas hattı seçili generalin cephesi olur. Geri çekilme hattı
   * tıkla kurulmaz (kendi toprağımızda çizilir), araç açık kalır.
   */
  drawTap(sx, sy) {
    const kind = this.drawTool;
    const general = this.activeGeneral;
    this.drawStroke = null;
    if (!kind || !general) return;
    if (kind !== 'front') {
      this.emit('orderRefused', { tile: null, text: 'Drag inside your territory to draw the fallback line.' });
      this.requestRender();
      return;
    }
    const me = this.turns.playerNation;
    const nationId = facingNationAt(this.world, me, this.tileAtScreen(sx, sy));
    this.assignFront(general, nationId);
  }

  /** Generale bir ulusla bütün ortak cepheyi verir (araç, boş cephe kartı). */
  assignFront(general, nationId) {
    if (!general) return false;
    const result = nationId == null
      ? { ok: false, error: 'Click the border of a neighbouring country.' }
      : setFrontOrder(this.world, general, FRONT_ORDER.NATION, nationId);
    // Iska tık aracı kapatmaz: oyuncu sınırı yeniden dener.
    if (result.ok) {
      this.drawTool = null;
      this.canvas?.classList?.toggle('is-drawing', false);
    }
    if (!result.ok) this.emit('orderRefused', { tile: null, text: result.error });
    else this.emit('commandHint', `${general.name}: front with ${this.world.nations[nationId]?.name ?? 'them'}`);
    this.gapStamp = (this.gapStamp ?? 0) + 1;
    this.emit('command', general);
    this.requestRender();
    return result.ok;
  }

  /** Görevden al: cephe boşalır, tümenler generalde kalır. */
  releaseFront(general = this.activeGeneral) {
    if (!general) return false;
    const ok = setFrontOrder(this.world, general, FRONT_ORDER.NONE).ok;
    if (ok) this.emit('commandHint', `${general.name}: relieved of the front`);
    this.gapStamp = (this.gapStamp ?? 0) + 1;
    this.emit('command', general);
    this.requestRender();
    return ok;
  }

  /** Bütün planları sil: her general otomatik cepheye, taarruzlar durur. */
  clearAllPlans() {
    const nation = this.world?.nations[this.turns.playerNation];
    if (!nation) return 0;
    const changed = frontsToAuto(this.world, nation);
    this.drawTool = null;
    this.canvas?.classList?.toggle('is-drawing', false);
    this.gapStamp = (this.gapStamp ?? 0) + 1;
    this.emit('commandHint', changed ? `All plans deleted (${changed} ${changed === 1 ? 'commander' : 'commanders'})` : 'No plans to delete');
    this.emit('command', this.activeGeneral);
    this.requestRender();
    return changed;
  }

  /** Generali olmayan cepheler, ulus başına (komuta şeridi kartları). */
  emptyFronts() {
    const world = this.world;
    const me = this.turns?.playerNation;
    if (!world || me == null || me < 0) return [];
    const key = `${world.turn}:${this.gapStamp ?? 0}`;
    if (this.emptyCache?.key === key) return this.emptyCache.rows;
    const rows = emptyFronts(world, me);
    this.emptyCache = { key, rows };
    return rows;
  }

  /**
   * Boş cepheye general: seçili general varsa o, yoksa cephesi olmayan
   * (görevden alınmış ya da tümensiz değil, en az yüklü) ilk general.
   */
  staffEmptyFront(nationId) {
    const nation = this.world?.nations[this.turns.playerNation];
    if (!nation) return null;
    let general = this.activeGeneral;
    if (!general) {
      const pool = officersOf(nation, BRANCH.ARMY).filter((g) => g.divisions?.length);
      general = pool.find((g) => g.released) ?? pool.find((g) => g.target == null && !g.line) ?? null;
    }
    if (!general) {
      this.emit('orderRefused', { tile: null, text: 'Select a commander first, then click the empty front.' });
      return null;
    }
    return this.assignFront(general, nationId) ? general : null;
  }

  /** Karenin bulunduğu cephe kimin? (oyuncunun tümenli generalleri) */
  generalAtFront(tile) {
    if (!tile) return null;
    for (const { general, tiles } of this.playerFronts()) {
      if (tiles.includes(tile)) return general;
    }
    return null;
  }

  /**
   * Ctrl + sol tık bir cepheye: seçili tümenler o generale geçer (HOI4: Ctrl +
   * tık plana atar). Kare seçili bir tümeni taşıyorsa eski anlam (seçimden
   * çıkar) kalır.
   */
  assignSelectionAt(tile) {
    if (!this.selection.length || !tile) return false;
    if (unitsOn(tile).some((u) => this.selection.includes(u))) return false;
    const general = this.generalAtFront(tile);
    if (!general) return false;
    const moved = this.transferSelection(general);
    if (moved) this.emit('commandHint', `${moved} ${moved === 1 ? 'division' : 'divisions'} assigned to ${general.name}`);
    return moved > 0;
  }

  /** Ctrl + sağ tık bir cepheye: o generalin bütün tümenleri seçilir. */
  selectFrontAt(sx, sy) {
    const general = this.generalAtFront(this.tileAtScreen(sx, sy));
    if (!general) return false;
    this.selectGeneral(general);
    return true;
  }

  /** Geri çekil / cepheye dön (seçili general). */
  toggleFallBack() {
    const general = this.activeGeneral;
    if (!general?.fallback?.length) return null;
    const on = setFallingBack(general, !general.fallingBack);
    this.emit('command', general);
    this.requestRender();
    return on;
  }

  /**
   * Seçili generalin planını siler (HOI4 Delete): çizgiler, hedef ve görevden
   * alma düşer, cephe otomatiğe döner. `which` yalnız bir hattı silmek içindir.
   */
  clearCommandLines(which = 'all') {
    const general = this.activeGeneral;
    if (!general) return;
    if (which === 'all') setFrontOrder(this.world, general, FRONT_ORDER.AUTO);
    clearLines(this.world, general, which);
    this.gapStamp = (this.gapStamp ?? 0) + 1;
    this.emit('command', general);
    this.requestRender();
  }

  /** Oyuncunun generallerinin geri çekilme hatları (çizim için). */
  playerFallbacks() {
    const nation = this.world?.nations[this.turns.playerNation];
    if (!nation) return [];
    const out = [];
    for (const general of officersOf(nation, BRANCH.ARMY)) {
      if (!general.fallback?.length) continue;
      const tiles = fallbackTilesOf(this.world, general);
      if (tiles.length) out.push({ general, tiles });
    }
    return out;
  }

  /** Seçili generalin taarruzu yürüyor mu? */
  offensiveActive() {
    return this.activeGeneral?.stance === STANCE.ADVANCE;
  }

  /** Ordu grubunun izleyeceği düşman; null = savaşta olduğumuz herkes. */
  setCommandTarget(nationId) {
    const general = this.activeGeneral;
    if (!general) return null;
    const target = setTarget(this.world, general, nationId);
    this.gapStamp = (this.gapStamp ?? 0) + 1;
    this.emit('command', general);
    this.requestRender();
    return target;
  }

  /** Seçili generalin cephe kareleri (çizim ve panel için). */
  frontTiles(general = this.activeGeneral) {
    return general ? frontTilesOf(this.world, general) : [];
  }

  // --- Komuta: general seçimi ve tümen devri ---

  /** Generali seçer ve komuta ettiği bütün tümenleri seçili yapar. */
  selectGeneral(general) {
    // Araç generale bağlıdır: başka generale geçince çizim bırakılır.
    if (this.drawTool && general !== this.activeGeneral) {
      this.drawTool = null;
      this.drawStroke = null;
      this.canvas?.classList?.toggle('is-drawing', false);
    }
    this.activeGeneral = general ?? null;
    if (!general) {
      this.emit('command', null);
      this.requestRender();
      return [];
    }
    // Cephesi çizim için tazelenir: hedefi ya da sınırı değişmiş olabilir.
    refreshFront(this.world, general);
    const divisions = divisionsOf(this.world, general);
    this.selectUnits(divisions);
    // Tümensiz general de seçilebilir (araçları ve cephesi görünsün).
    this.activeGeneral = general;
    if (divisions.length) {
      this.selected = divisions[0].tile;
      this.emit('select', this.selected);
    }
    this.emit('command', general);
    this.requestRender();
    return divisions;
  }

  /** Seçili tümenleri bu generalin komutasına devreder. */
  transferSelection(general) {
    const nation = this.world.nations[this.turns.playerNation];
    if (!general || !nation || !this.selection.length) return 0;
    const moved = assignDivisions(nation, general.id, this.selection);
    refreshFront(this.world, general);
    this.gapStamp = (this.gapStamp ?? 0) + 1;
    this.activeGeneral = general;
    this.emit('command', general);
    this.emit('selection', this.selection);
    this.requestRender();
    return moved;
  }

  // --- Sürekli emirler: mikro yönetimi azaltan katman ---

  setUnitOrder(unit, type) {
    if (!unit) return;
    setOrder(unit, type);
    if (type === ORDER.AUTO) executeOrders(this, unit.nationId, this.turns.rng);
    if (type === ORDER.HOLD) clearPath(unit);
    this.emit('units', this.selectedUnit);
    this.requestRender();
  }

  clearUnitOrder(unit) {
    if (!unit) return;
    clearOrder(unit);
    clearPath(unit);
    // Seçim DEĞİŞMEZ: döngüde çağrıldığında selectUnit çoklu seçimi son
    // tümene indiriyordu.
    this.emit('units', this.selectedUnit);
    this.requestRender();
  }

  /**
   * Her turun sonunda otomatik kayıt. Mobilde uygulama arka planda kapanabilir;
   * oyuncunun 200. turda her şeyi kaybetmesi kabul edilemez.
   * Simülasyon ölçümlerinde kapatılabilsin diye anahtarlı.
   */
  autosave() {
    if (!this.autosaveEnabled || !this.world) return;
    // Anında yazılmaz: tüm dünyayı serileştirmek 100+ ms sürüyor ve turun
    // kuyruğunda çağrıldığı için 10 haftada bir kaydırmayı donduruyordu.
    // Bayrak bırakılır; oyuncu ~yarım saniye dinlenince yazılır
    // (bkz. flushAutosave).
    if (!this.pendingAutosave) this.pendingAutosaveAt = performance.now();
    this.pendingAutosave = true;
  }

  /** Bekleyen otomatik kaydı oyuncu boştayken diske yazar. */
  flushAutosave() {
    if (!this.pendingAutosave || !this.world || this.turns.turnJob) return;
    // Zaman akarken yazmak 16-21 ms'lik tekrar eden takılmaydı (ölçüldü).
    // Kayıt duraklamaya, sekmenin gizlenmesine ya da 60 sn'lik tavana
    // ertelenir — hızlı oynatma sırasında dakikada en fazla bir yazım.
    const pendingFor = performance.now() - (this.pendingAutosaveAt ?? 0);
    if (this.clock.speed && document.visibilityState !== 'hidden'
      && pendingFor < 60000) return;
    const r = this.renderer;
    const idleFor = performance.now()
      - Math.max(r.zoomStamp?.at ?? 0, r.moveStamp?.at ?? 0);
    if (idleFor < 600) return;
    this.pendingAutosave = false;
    const t0 = performance.now();
    // Otomatik kayıt kendi yuvasına yazar: elle alınan kayıtları artık ezmez.
    // Ret sessiz kalmaz — eskiden kota dolunca kampanya kaydedilmeden akıyordu.
    const pending = saveToSlot(this, AUTO_SLOT);
    this.perf?.event('autosave', performance.now() - t0);
    pending.then((result) => {
      if (result.ok) this.emit('save', { auto: true });
      else this.emit('save', { auto: true, error: result.reason });
    });
  }

  /**
   * Elle kayıt. `slot` verilmezse yeni yuva açılır; verilirse üstüne yazılır.
   * @returns {Promise<{ok: boolean, reason?: string}>}
   */
  async save(name = null, slot = null) {
    if (this.turns.turnJob) this.turns.endTurn();
    const result = await saveToSlot(this, slot ?? newSlotId(), name);
    if (result.ok) this.emit('save', { auto: false });
    return result;
  }

  /**
   * Yuvadaki kaydı yükler; yuva verilmezse en yenisi.
   * @returns {Promise<{ok: boolean, reason?: string}>}
   */
  async load(slot = null) {
    const target = slot ?? savedInfo()?.slot;
    if (!target) return { ok: false, reason: 'there is no saved campaign in this browser' };
    return loadFromSlot(this, target);
  }

  /**
   * Türetilmiş durumu baştan kurar (kayıt yüklendikten sonra): değiştirici
   * toplamları ve şehir boyları. Kayıt bunları taşımaz; kaynakları taşır.
   */
  recomputeEconomy() {
    if (!this.world) return;
    for (const nation of this.world.nations) refreshModifiers(nation, this.world.turn ?? 0);
    refreshCities(this.world);
  }

  idleUnits() {
    return idleUnits(this.world, this.turns.playerNation);
  }

  /**
   * Hareket hakkı olan bir sonraki emirsiz birime geçer ve kamerayı oraya taşır.
   * Turu bitirmeden önce "unuttuğum birim var mı?" derdini ortadan kaldırır.
   */
  selectNextIdle() {
    const idle = this.idleUnits();
    if (!idle.length) return null;
    const current = idle.indexOf(this.selectedUnit);
    const next = idle[(current + 1) % idle.length];
    this.camera.zoom = Math.max(this.camera.zoom, 0.8);
    this.camera.centerOn(next.tile.x, next.tile.y);
    this.selected = next.tile;
    this.selectUnit(next);
    this.emit('select', next.tile);
    this.requestRender();
    return next;
  }

  /**
   * OYUNCU ULUSUNU DEGISTIR — kurulus ekranindaki "Play as".
   *
   * Her ulus kurulusta ayni sekilde kurulur (turn.start), o yuzden gecis
   * ucuzdur: bayrak tasinir, secim/bildirim/masa temizlenir ve butun HUD
   * 'world' olayiyla bastan kurulur. Ilk haftalik tikten sonra da calisir
   * ama tasarim yeri kurulus anidir.
   */
  setPlayerNation(nationId) {
    const nation = this.world?.nations[nationId];
    if (!nation?.alive) return false;
    const previous = this.turns.playerNation;
    this.turns.playerNation = nationId;
    this.world.playerNation = nationId;
    // Eski oyuncunun devir bayraklari YZ'ye kalmasin; yeni ulus kuruluştaki
    // gibi AUTO açık başlar.
    if (previous >= 0 && previous !== nationId && this.world.nations[previous]) {
      delete this.world.nations[previous].delegation;
      // Bırakılan ulus YZ'ye geçer: subay kadrosunu yine kendisi kurar.
      restoreAiCommandDefaults(this.world.nations[previous]);
      // Filo emirleri oyuncunundur: YZ'nin donanması yine tek havuz (Auto).
      releaseFleets(this.world.nations[previous]);
      this.selectedFleet = null;
    }
    if (previous !== nationId) applyPlayerCommandDefaults(nation);
    applyDefaultDelegation(nation, this.world.turn ?? 1);
    this.activeGeneral = null;
    this.selectUnits([]);
    this.selected = null;
    this.hovered = null;
    this.notifications?.clear?.();
    this.peaceOffers = [];
    // Eski oyuncuya yazılmış masa kayıtları yeni ulusa geçmez; teklif kapısının
    // gönderen bekleme süreleri de yeni oyuncu için sıfırdan başlar.
    const diplo = ensureDiplo(this.world);
    diplo.pending = diplo.pending.filter((rec) => rec.to !== previous);
    diplo.cooldown = {};
    this.renderer.invalidateCache();
    this.emit('player', nationId);
    this.emit('world', this.world);
    this.emit('turn', this.turns.turn);
    this.focusNation(nation);
    return true;
  }

  declareWarOn(nationId, goalProvinceId = undefined) {
    const me = this.turns.playerNation;
    const world = this.world;
    // Bu düşmana karşı bekleyen bir çağrı varsa Savaş düğmesi ÇAĞRIYA KATILIR:
    // bedava, savunma, asıl saldırganla aynı takvim (DIP-01).
    const call = pendingCallAgainst(world, me, nationId);
    if (call) {
      const result = resolvePending(this, call.id, 'join');
      if (result.ok) {
        this.emit('units', this.selectedUnit);
        this.emit('diplomacy');
        this.requestRender();
      }
      return result.ok;
    }
    // Reddedilen talebin gerekçesi: savaş bedava, hedef talep edilen province.
    const cb = cbOf(world.nations[me], nationId, this.turns.turn);
    // Oyuncunun kendi karari: merkezi kapi bunu istemsiz ilandan ayirir.
    // Hedef verilmezse makul bir tane onerilir (sinira komsu, en degerli
    // kume) -- boylece hicbir savas hedefsiz baslamaz ve baris masasi her
    // zaman "bu savas neydi" sorusunu cevaplayabilir.
    const goal = goalProvinceId !== undefined
      ? goalProvinceId
      : cb ? cb.province : suggestWarGoal(world, me, nationId)?.id ?? null;
    // `allowBreach`: oyuncunun iki tıkla onayladığı Savaş, pakt ortağına
    // karşıysa fiyatlı bir ihlaldir (diplomacy.breakPactOnDeclaration).
    const ok = declareWar(this, me, nationId, {
      manual: true, goal, allowBreach: true, ...(cb ? { reason: 'demand' } : {}),
    });
    if (ok && cb) removeTreaty(world.nations[me], 'CB', nationId);
    if (ok) {
      this.selectUnit(this.selectedUnit);
      this.emit('units', this.selectedUnit);
      // Diplomasi kipi rengini ILISKIDEN okur ve onbellege alir; hafta icinde
      // degisen iliski (duraklatilmis oyunda elle ilan) haftalik tike kadar
      // haritada gorunmuyordu — kare notr gri kalirken ulke ultimatomdaydi.
      this.emit('diplomacy');
      this.requestRender();
    }
    return ok;
  }

  /**
   * Seferberlik anahtarı: tek ulusal karar, YZ ile aynı kapı (mobilization.js).
   * Açık ise kapatır; kapalı ise açmayı dener (ültimatom/savaş şartı orada).
   */
  toggleMobilization() {
    const me = this.world.nations[this.turns.playerNation];
    if (!me?.alive) return false;
    const ok = isMobilized(me) ? demobilize(this, me) : mobilize(this, me);
    if (ok) {
      this.emit('units', this.selectedUnit);
      this.requestRender();
    }
    return ok;
  }

  /**
   * Bekleyen teklif kuyruğu. Tembel kurulur: tanılama betikleri Game'i
   * kurucusuz örnekliyor (`Object.create(Game.prototype)`), orada alan yok.
   */
  pendingPeace() {
    this.peaceOffers ??= [];
    return this.peaceOffers;
  }

  /** Bu savaş için oyuncunun önünde bekleyen bir teklif var mı? */
  hasPeaceOffer(a, b) {
    return this.pendingPeace().some(
      (item) => (item.from === a && item.to === b) || (item.from === b && item.to === a),
    );
  }

  /**
   * YZ'den gelen barış teklifi. Otomatik uygulanmaz: masaya düşer, kararı
   * oyuncu verir. Eskiden YZ tarafında barış tek yönlüydü ve işgalleri
   * kendiliğinden devrediyordu (bkz. peace.js başlığı).
   */
  receivePeaceOffer(fromId, toId, offer) {
    if (!atWar(this.world, fromId, toId) || this.hasPeaceOffer(fromId, toId)) return null;
    this.nextPeaceOfferId ??= 1;
    const entry = {
      id: this.nextPeaceOfferId++, from: fromId, to: toId, offer, turn: this.turns.turn,
    };
    this.pendingPeace().push(entry);
    this.turns.addLog(`${this.world.nations[fromId].name} proposes terms of peace.`,
      { kind: 'DIPLOMACY', key: `peace-offer-${fromId}` });
    this.emit('peace', this.peaceOffers);
    return entry;
  }

  /**
   * Oyuncunun cevabı. Kabul edilirse anlaşma oyuncunun kendi masasıyla aynı
   * yoldan (`signPeace`) uygulanır; reddedilirse savaş sürer.
   */
  resolvePeaceOffer(offerId, accept, { byPlayer = false } = {}) {
    const index = this.pendingPeace().findIndex((item) => item.id === offerId);
    if (index < 0) return false;
    const [entry] = this.peaceOffers.splice(index, 1);
    const from = this.world.nations[entry.from];
    // Oyuncunun kendi tıkı RIZADIR (peace.offerRefusal consent): teklif
    // geldikten sonra cephe oyuncu lehine kayınca "kabul" kendi beklentisine
    // takılıp imzalanmıyordu. Hükûmetin (AUTO) cevabı eski kapıdan geçer.
    const done = accept
      ? signPeace(this, entry.from, entry.to, entry.offer, { consent: byPlayer })
      : false;
    // Kabul edilip imzalanamayan teklif "reddettik" diye yazılmaz: oyuncu
    // Accept'e bastı. Savaş o arada bittiyse ya da şartlar artık
    // uygulanamıyorsa günlük bunu söylemeli.
    let message = `We rejected ${from.name}'s terms; the war goes on.`;
    if (done) message = `Treaty signed with ${from.name}.`;
    else if (accept) {
      message = atWar(this.world, entry.from, entry.to)
        ? `${from.name}'s terms could not be signed; the war goes on.`
        : `${from.name}'s terms no longer apply; we are not at war.`;
    }
    this.turns.addLog(message, { kind: done ? 'PEACE' : 'DIPLOMACY' });
    this.emit('peace', this.peaceOffers);
    this.emit('units', this.selectedUnit);
    this.requestRender();
    return done;
  }

  /** Savaş bittiyse ya da teklif bayatladıysa masadan kalkar. */
  expirePeaceOffers() {
    const before = this.pendingPeace().length;
    this.peaceOffers = this.peaceOffers.filter((item) => (
      atWar(this.world, item.from, item.to)
      && this.turns.turn - item.turn <= PEACE_OFFER_TTL
    ));
    if (this.peaceOffers.length !== before) this.emit('peace', this.peaceOffers);
  }

  endTurn() {
    this.turns.endTurn();
    // Seçim haftalık olarak *silinmez*: saat gerçek zamanlı akıyor, silinseydi
    // oyuncunun seçimi saniyede birkaç kez uçardı. Yalnız ölenler ayıklanır.
    this.pruneSelection();
  }

  /** Artık var olmayan orduları seçimden düşürür. */
  pruneSelection() {
    if (!this.selection.length) return;
    const alive = this.selection.filter(
      (unit) => unit.hp > 0 && this.world.units.includes(unit),
    );
    if (alive.length !== this.selection.length) this.selectUnits(alive);
    else this.emit('selection', alive);
  }

  /** 0 = duraklat, 1/2/4 = gerçek zaman hızları. Bir simülasyon adımı bir haftadır. */
  setSpeed(speed) {
    const next = SPEEDS.includes(Number(speed)) ? Number(speed) : 0;
    // Duraklatmadan önceki hız hatırlanır: boşluk tuşu oyuncuyu 1x'e düşürmesin.
    if (this.clock.speed) this.clock.lastSpeed = this.clock.speed;
    // Saat yeniden akinca kartin duraklatma sebebi de duser (bkz.
    // notifications.push: `clock.haltedBy`).
    if (next > 0) this.clock.haltedBy = null;
    this.clock.speed = next;
    this.clock.accumulator = 0;
    this.clock.lastTime = performance.now();
    this.emit('clock', this.clock);
    return this.clock.speed;
  }

  togglePause() {
    return this.setSpeed(this.clock.speed ? 0 : (this.clock.lastSpeed ?? 1));
  }

  /** Hız kademesini bir basamak kaydırır (+ / − tuşları). */
  stepSpeed(delta) {
    const index = SPEEDS.indexOf(this.clock.speed);
    const next = Math.max(0, Math.min(SPEEDS.length - 1, index + delta));
    return this.setSpeed(SPEEDS[next]);
  }

  updateClock() {
    const now = performance.now();
    const elapsed = Math.min(500, now - this.clock.lastTime);
    this.clock.lastTime = now;
    // Bekleyen otomatik kayıt duraklatılmış oyunda da yazılabilsin diye
    // hız kontrolünden önce denenir.
    this.flushAutosave();
    if (!this.world || !this.clock.speed || this.turns.victory) return;
    // Bir gün bu kadar sürer; hafta yedi günde bir kapanır.
    const stepMs = DAY_MS / this.clock.speed;
    // BİRİKİM TAVANI. Hafta dilim dilim işlenirken geçen süre birikiyor, iş
    // bitince takvim o borcu tek tikte ödüyordu (14 adıma kadar): dünya
    // büyüyüp kapanış uzadıkça tarih "5 gün 5 gün" atlıyordu. Takvim borç
    // tutmaz; en fazla iki günlük birikim taşınır, tik başına iki gün.
    this.clock.accumulator = Math.min(this.clock.accumulator + elapsed, stepMs * 2);
    // Sekme gizliyken rAF donar; dilimler burada boşaltılır ki oyun zamanı
    // (kısılmış tempoda) akmaya devam etsin. Görünürken pompayı YALNIZ kare
    // zinciri yapar — setInterval içinde pompalamak kare zamanlamasından
    // bağımsız 7-20 ms'lik stall üretiyordu (ölçüldü).
    if (document.visibilityState === 'hidden') {
      if (this.turns.turnJob) this.pumpTurnFrame();
      this.flushTurnEvent();
    }
    let steps = 0;
    while (this.clock.accumulator >= stepMs && steps < 2) {
      // TAKVİM HAFTAYI BEKLEMEZ, HAFTA SINIRI BEKLER. Eskiden iş sürdükçe
      // bütün günler dururdu: 1842 kaydında kapanış 110-220 ms, 8x'te gün
      // 125 ms — haftanın üçte biri duruşla geçiyor, oyun "sürekli duruyor"
      // görünüyordu (Kerem). Artık kapanış yeni haftanın ilk günleri akarken
      // biter; yalnız SONRAKİ hafta sınırına iş bitmeden varılırsa takvim
      // durur ki turlar üst üste binmesin. Tarih gün sayacından okunur
      // (hud.gameDate), tur sayacının iş ortasında artması onu oynatmaz.
      const boundary = (this.clock.day + 1) % DAYS_PER_WEEK === 0;
      if (boundary && this.turns.turnJob) {
        // Bekleme süresi biriken güne dönüşmez: iş bitince tek gün akar.
        this.clock.accumulator = Math.min(this.clock.accumulator, stepMs);
        break;
      }
      this.clock.accumulator -= stepMs;
      this.clock.day++;
      if (this.clock.day % DAYS_PER_WEEK === 0) {
        // Atomik endTurn ana thread'i 70-100 ms kilitliyordu; kapanış artık
        // kare bütçeli dilimlerle işlenir (bkz. TurnManager.pumpTurn) ve
        // dilimler bir sonraki rAF karesinde başlar.
        this.turns.beginTurnJob();
        this.requestRender();
      } else this.emit('clock', this.clock);
      steps++;
    }
  }

  /** Tur işini kare zincirine bağlar: her rAF karesi bir dilim işler. */
  pumpTurnFrame() {
    if (!this.turns.turnJob) {
      // Haftanın arayüz olayı kare kare (bkz. deferTurnEvent).
      if (!this.pendingTurnEvent) return;
      const t0 = performance.now();
      const done = this.drainTurnEvent(5);
      this.perf?.add('turnUi', performance.now() - t0);
      if (!done) this.requestRender();
      return;
    }
    const t0 = performance.now();
    // 5 ms: 144 Hz'te kare bütçesi ~7 ms; 7 ms'lik dilim + çizim kareyi
    // aşırıyordu (ölçüldü: sim dilimi p99 16.5 ms). Tur biraz daha çok
    // kareye yayılır, hiçbir kare bütçeyi aşmaz.
    const done = this.turns.pumpTurn(5);
    this.perf?.add('sim', performance.now() - t0);
    // Dilim dünya durumunu değiştirmiş olabilir; kare taze çizilsin ve
    // zincir iş bitene dek sürsün.
    this.dirty = true;
    this.requestRender();
    if (done) {
      // Canlı döngüde de ölen/dağıtılan ordular seçimden ayıklanır (endTurn
      // yalnız betiklerde koşar); yoksa ölü birlik seçili kalıp emir alıyordu.
      this.pruneSelection();
      this.emit('clock', this.clock);
    }
  }

  handleHover(sx, sy) {
    // Muharebe iğnesi: imleç üstündeyse iğne büyür ve imleç el olur.
    const battle = this.battleAtScreen(sx, sy);
    const hoverId = battle?.id ?? null;
    // Filo sayacı da tıklanır: imleç el olur (seçilebildiği görünsün).
    const overFleet = hoverId == null && this.renderer.sea?.fleetAt?.(this.world, this.turns.playerNation, sx, sy) != null;
    if (hoverId !== this.renderer.hoverBattleId || overFleet !== this.hoverFleetCounter) {
      this.renderer.hoverBattleId = hoverId;
      this.hoverFleetCounter = overFleet;
      const canvas = document.getElementById('map');
      if (canvas) canvas.style.cursor = hoverId != null || overFleet ? 'var(--cur-pointer, pointer)' : '';
      this.requestRender();
    }
    // Birim künyesi: imleç bir yığının üstündeyse onu, değilse boşu duyurur
    // (yalnız değişince; künye imleci kendi izler).
    const hit = this.unitAtScreen(sx, sy);
    const hoverTile = hit?.tile ?? null;
    if (hoverTile !== this.hoverUnitTile) {
      this.hoverUnitTile = hoverTile;
      this.emit('hover', hoverTile ? { tile: hoverTile, x: sx, y: sy } : null);
    }
    const tile = this.tileAtScreen(sx, sy);
    // Seçili filo: imlecin altındaki deniz (kıyıda o kıyının denizi) haritada
    // "buraya" halkası alır — sağ tık emrinin hedefi tıklamadan görünür.
    if (this.selectedFleet != null && this.renderer.sea) {
      const zone = tile ? zoneAtTile(this.world, tile) : -1;
      const next = zone >= 0 ? zone : null;
      if (next !== this.renderer.sea.hoverZone) {
        this.renderer.sea.hoverZone = next;
        this.requestRender();
      }
    }
    if (tile === this.hovered) return;
    this.hovered = tile;
    this.hoverOdds = this.assaultOdds(tile);
    this.requestRender();
  }

  /**
   * SALDIRI ÖNİZLEMESİ: seçili ve hedefe bitişik tümenlerin gücü / savunanın
   * gücü, muharebenin kendi terazisiyle (estimateBattle — arazi, nehir, kale,
   * siper, general dahil). Oyuncu sağ tıklamadan önce oranı görür; eskiden
   * savaş kör tıklamaydı. Bitişik tümen yoksa önizleme yok.
   */
  assaultOdds(tile) {
    if (!tile || !this.selection.length || !this.world) return null;
    const player = this.turns.playerNation;
    const node = nodeOf(this.world, tile);
    const defenders = unitsOn(node).filter((unit) => unit.nationId !== player
      && atWar(this.world, unit.nationId, player));
    if (!defenders.length) return null;
    const attackers = this.selection.filter((unit) => unit.hp > 0 && !unit.embarked
      && unit.type.domain === defenders[0].type.domain
      && nodesAdjacent(this.world, unit.tile, node));
    if (!attackers.length) return { tile: node, ratio: null, count: 0 };
    const { attack, defense } = estimateBattle(this.world, attackers, defenders);
    const general = this.activeGeneral;
    return {
      tile: node,
      ratio: attack / Math.max(1e-6, defense),
      count: Math.min(attackers.length, MAX_ASSAULT_WIDTH),
      needs: aggressionInfo(general?.aggression ?? 2)?.risk ?? 1.5,
    };
  }

  /**
   * Muharebe sonucu haritada bir an yazar ("VICTORY", kayıp). Yalnız oyuncunun
   * muharebeleri. Animasyon sınırlıdır: yazılar sönünce kare isteği de biter
   * (sürekli rAF döngüsü yok).
   */
  addBattleFloater(battle) {
    const me = this.turns.playerNation;
    if (!battle?.result || (battle.attackerNation !== me && battle.defenderNation !== me)) return;
    const tile = this.world?.get(battle.q, battle.r);
    if (!tile) return;
    const mineAttacking = battle.attackerNation === me;
    const won = (battle.result === 'attacker') === mineAttacking;
    this.floaters = (this.floaters ?? []).filter((f) => performance.now() - f.t0 < FLOATER_MS);
    this.floaters.push({ tile, text: won ? 'VICTORY' : 'DEFEAT', won, t0: performance.now() });
    this.pumpFloaters();
  }

  pumpFloaters() {
    if (this.floaterTimer) return;
    const tick = () => {
      this.floaterTimer = 0;
      this.floaters = (this.floaters ?? []).filter((f) => performance.now() - f.t0 < FLOATER_MS);
      this.requestRender();
      if (this.floaters.length) this.floaterTimer = setTimeout(tick, 33);
    };
    this.floaterTimer = setTimeout(tick, 33);
  }

  /**
   * Düşmana bakan ama hiçbir generalin sektöründe olmayan kendi karelerimiz.
   * Haftada bir kurulur (cephe ve denetim haftalık değişir), kare başına
   * değil: bütün haritayı her karede taramak çizim bütçesini yerdi.
   */
  frontGaps() {
    const world = this.world;
    const me = this.turns?.playerNation;
    if (!world || me == null || me < 0) return [];
    const key = `${world.turn}:${this.gapStamp ?? 0}`;
    if (this.gapCache?.key === key) return this.gapCache.tiles;
    const held = new Set();
    for (const { tiles } of this.playerFronts()) for (const tile of tiles) held.add(tile);
    const tiles = [];
    const atWarWith = new Set(world.nations.filter((n) => n.alive && n.id !== me
      && (atWar(world, n.id, me) || inCrisis(world, n.id, me))).map((n) => n.id));
    if (atWarWith.size) {
      for (const tile of world.tiles) {
        if (tile.terrain.water || controllerOf(tile) !== me || held.has(tile)) continue;
        if (nodeNeighbors(world, tile).some((near) => atWarWith.has(controllerOf(near)))) tiles.push(tile);
      }
    }
    this.gapCache = { key, tiles };
    return tiles;
  }

  /** Oyuncunun bütün kara generallerinin cepheleri (çizim için). */
  playerFronts() {
    const nation = this.world?.nations[this.turns.playerNation];
    if (!nation) return [];
    const out = [];
    for (const general of officersOf(nation, BRANCH.ARMY)) {
      if (!general.divisions?.length) continue;
      const tiles = frontTilesOf(this.world, general);
      if (tiles.length) out.push({ general, tiles });
    }
    return out;
  }

  /**
   * Bildirim kartına tıklayınca olayın geçtiği yere gider (bkz.
   * ui/notifications.js). Kart bir kareyi işaret ediyorsa kamerayı oraya alır.
   */
  focusTile(tile) {
    if (!tile) return;
    this.camera.zoom = Math.max(this.camera.zoom, 1);
    this.camera.centerOn(tile.x, tile.y);
    this.selected = tile;
    this.emit('select', tile);
    this.requestRender();
  }

  focusNation(nation) {
    if (!nation) return;
    this.camera.zoom = Math.max(this.camera.zoom, 1);
    this.camera.centerOn(nation.capital.x, nation.capital.y);
    this.selected = nation.capital;
    this.emit('select', nation.capital);
    this.requestRender();
  }

  /**
   * Kaybolan kamerayı oyuncunun başkentine döndürür (Home, minimap düğmesi).
   * Seçim değişmez: açık panel ve kültür ısı haritası yerinde kalır.
   */
  focusCapital() {
    const capital = this.world?.nations?.[this.turns.playerNation]?.capital;
    if (!capital) return;
    this.camera.zoom = Math.min(this.camera.maxZoom, Math.max(this.camera.zoom, 0.9));
    this.camera.centerOn(capital.x, capital.y);
    this.requestRender();
  }

  requestRender() {
    this.dirty = true;
    if (this.frameHandle) return;
    this.frameHandle = requestAnimationFrame(this.frame);
  }

  frame = (ts = performance.now()) => {
    this.frameHandle = 0;
    this.noteVsync(ts);
    this.perf?.beginFrame(ts);
    const moving = this.input.update();
    // Yalnız su tiki: 2B harita değişmediyse GL deniz tek başına çizilir
    // (bkz. renderer.canDrawWaterOnly). Kapı kapalıysa eski yol: tam kare.
    const waterOnly = this.waterPending && !this.dirty && !moving && this.world
      && this.renderer.canDrawWaterOnly();
    if (this.waterPending && !waterOnly) this.dirty = true;
    this.waterPending = false;
    if (waterOnly) {
      const t0 = performance.now();
      this.renderer.drawWaterOnly();
      this.perf?.add('render.water', performance.now() - t0);
    } else if (this.dirty || moving) {
      this.dirty = false;
      if (this.world) {
        const t0 = performance.now();
        this.renderer.render(this.world, {
          selected: this.selected,
          hovered: this.hovered,
          selectedUnit: this.selectedUnit,
          playerNation: this.turns.playerNation,
          paused: !this.clock?.speed,
          activeGeneral: this.activeGeneral,
          front: this.frontTiles(),
          fronts: this.playerFronts(),
          frontGaps: this.frontGaps(),
          fallbacks: this.playerFallbacks(),
          drawTool: this.drawTool ?? null,
          drawStroke: this.drawStroke ?? null,
          hoverOdds: this.hoverOdds,
          floaters: this.floaters,
          selection: this.selection,
          marquee: this.marquee,
        });
        this.perf?.add('render', performance.now() - t0);
        this.emit('frame');
      }
    }
    // Bekleyen hafta dilimi bu karenin bütçesinden payını alır; zincir iş
    // bitene dek tam kare hızında sürer. Kamera oynarken dilim bekler (bkz.
    // INPUT_QUIET_MS): etkileşim durunca zamanlayıcı zinciri yeniden kurar.
    if (this.turns?.turnJob || this.pendingTurnEvent) {
      const now = performance.now();
      const active = moving || now - (this.lastInputAt ?? -Infinity) < INPUT_QUIET_MS;
      if (!active) this.turnDeferredAt = 0;
      else this.turnDeferredAt ||= now;
      if (!active || now - this.turnDeferredAt > TURN_DEFER_MAX_MS) this.pumpTurnFrame();
      else if (!this.turnResumeTimer) {
        this.turnResumeTimer = setTimeout(() => {
          this.turnResumeTimer = 0;
          this.requestRender();
        }, INPUT_QUIET_MS);
      }
    }
    this.perf?.endFrame();
    // Kayma sürüyorsa TEK bekleyen kare: pumpTurnFrame ya da dilimli iş bu
    // karede zaten bir kare istemiş olabilir. Koşulsuz ikinci rAF, her karede
    // çağrı sayısını ikiye katlıyordu — bırakılan sürüklemeyle tur işi üst
    // üste gelince 1, 2, 4, 8, 16 çağrı/kare (ölçüldü), her biri tam çizim +
    // 5 ms'lik simülasyon dilimi.
    if (moving) {
      if (!this.frameHandle) this.frameHandle = requestAnimationFrame(this.frame);
    }
    // Dilimli arka plan işi (statik katman, uzak önbellek) kaldıysa zincir
    // sürsün: iş birkaç karede biter, yoksa bir sonraki etkileşime dek yarım
    // kalıp kenarlarda boşluk bırakıyordu.
    else if (this.renderer.hasPendingJobs()) this.requestRender();
    else if (this.renderer.waterActive()) this.scheduleWaterFrame();
  };

  /**
   * Deniz ve yaşayan dünya tiki (bkz. IDLE_FRAME_MS). Zincir YALNIZ su canlıyken sürer:
   * su çizmeyen kiplerde (inşaat/barış) waterActive false döner ve zincir kendiliğinden
   * durur, ilk requestRender'da yeniden kurulur. Tik rAF'tadır ama her vsync'te çizmez:
   * `idleTick` ekranın tam bölenine düşen vsync'te bir su karesi ister, aradakilerde
   * yalnız sırasını bekler (boş geri çağrı, çizim ve DOM yazımı yok).
   */
  scheduleWaterFrame(minDelay = 0) {
    if (this.waterTimer || this.frameHandle) return;
    // Sekme gizliyken ya da ana menü haritayı örterken çizim boşa gider: yoklama SEYREK
    // ve sabit bir zamanlayıcıdır (menü açıkken 2 sn'de 408 uyanma ölçülmüştü). Perde
    // kalkınca menü zaten bir kare ister, yoklama yalnız sekme dönüşünü yakalar.
    const covered = document.visibilityState === 'hidden'
      || document.body.classList.contains('menu-open');
    if (covered || minDelay) {
      this.waterTimer = setTimeout(() => {
        this.waterTimer = 0;
        this.scheduleWaterFrame();
      }, Math.max(minDelay, 250));
      return;
    }
    this.frameHandle = requestAnimationFrame(this.idleTick);
  }

  idleTick = (ts = performance.now()) => {
    this.frameHandle = 0;
    // Bekleyen iş varsa (requestRender, kamera, dilim) beklemeden tam kare.
    if (this.dirty) {
      this.frame(ts);
      return;
    }
    this.noteVsync(ts);
    // Yarım vsync payı: zamanlama gürültüsü bir kareyi bir sonraki vsync'e itmesin.
    if (ts - (this.lastWaterAt ?? 0) >= IDLE_FRAME_MS - this.vsyncMs * 0.5) {
      this.lastWaterAt = ts;
      // Kirli işareti KOYMAZ: su tiki haritayı değiştirmez; kare yalnız GL denizini ve
      // yaşayan dünyayı çizebilir (frame → canDrawWaterOnly).
      this.waterPending = true;
      this.frame(ts);
      return;
    }
    if (!this.renderer.waterActive()) return;
    this.frameHandle = requestAnimationFrame(this.idleTick);
  };

  /**
   * Ekranın vsync aralığı. rAF zaman damgaları vsync'e oturur; art arda iki geri çağrının
   * farkı en küçük hâliyle bir vsync'tir. Kare atlanınca fark büyür: tahmin küçüğe HEMEN,
   * büyüğe yavaş gider (monitör değişirse birkaç saniyede yetişir).
   */
  noteVsync(ts) {
    const d = ts - this.lastRafTs;
    this.lastRafTs = ts;
    if (d < 3 || d > 50) return;
    this.vsyncMs = d < this.vsyncMs ? d : this.vsyncMs + (d - this.vsyncMs) * 0.01;
  }

  destroy() {
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    this.input.destroy();
    if (this.frameHandle) cancelAnimationFrame(this.frameHandle);
    if (this.waterTimer) clearTimeout(this.waterTimer);
    if (this.turnResumeTimer) clearTimeout(this.turnResumeTimer);
    if (this.clockTimer) clearInterval(this.clockTimer);
  }
}
