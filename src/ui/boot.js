// AÇILIŞ VE YÜKLEME PERDESİ (2026-11-29). Neden: oyun açılırken modüller ve dünya
// kurulurken boş HUD iskeleti, menüden önce ham harita, "Begin Campaign"de ~2.4 sn ve
// "Play"de ~8.5 sn donuk ekran ve ani kesmeler görünüyordu (ölçüm: scripts/ui/
// boot-film.plan.mjs). Perde index.html'de ilk karede durur; bu modül bağımlılıksızdır
// ve main.js'ten ÖNCE ayrı bir <script type=module> olarak koşar (tuş bekçisi ve
// ?boot=fast büyük modül ağacı inmeden geçerli olsun). main.js ve menü aynı örneği
// import edip perdeyi yönetir.
//
// İntro YOK (Kerem 2026-11-29: "giriş animasyonu iyi değil, resim görüyoz, kesikli
// efektler var; giriş menü animasyonu iyi"): açılışta perde koyu ve boştur, hazır olunca
// soluklaşır ve menünün kendi giriş sahnesi oynar. Boş perdede adım yazısı da yazılmaz.
// Yükleme ekranı (fotoğraf, başlık, gösterge) yalnız dünya kurulurken, oyuna girerken,
// kayıt okunurken ve menüyle oyun arasında; hareketi yalnız opaklık ve gösterge şeridi.
//
// Kural: ağır iş perdenin ARKASINDA yapılır, perde ancak gösterilecek ekran hazır
// olunca (yazı tipleri, resim, ilk harita kareleri, ısıtma) tek soluklaşmayla kalkar.
// Simülasyona dokunmaz: dünya üretiminin sırası ve zarı aynıdır; perde yalnız işten
// önce iki kare verir ki ekran boyansın.
//
// ?boot=fast: perdeler yok, akış eskisi gibi anlıktır (başsız test koşucusu hx.mjs bunu
// kullanır: ekran görüntüleri perdeyi yakalamasın).

const params = new URLSearchParams(location.search);
const FAST = params.get('boot') === 'fast';
/** Isıtma beklemesinin tavanı: çok yavaş makinede perde sonsuza dek kalmasın. */
const WARM_CAP_MS = 6500;
/** Fotoğraf çözülmeden perde inmez; tavan: bozuk ya da yavaş dosya geçişi kilitlemesin. */
const PHOTO_CAP_MS = 700;

// Fotoğrafın tonu dosyaya pişmiştir (scripts/art/bake-boot-photos.py): CSS filtresi yok.
const PHOTO = {
  load: 'assets/ui/boot/harbour-dawn.jpg',
  world: 'assets/ui/boot/coast-fort.jpg',
  enter: 'assets/ui/boot/palace-hall.jpg',
  menu: 'assets/ui/boot/palace-square.jpg',
};

const TIPS = [
  '<b>Space</b> stops and starts the clock; <b>1</b>–<b>5</b> set its speed.',
  '<b>Right-click</b> a foreign state to open its dossier.',
  '<b>F2</b>–<b>F10</b> open the ministries; <b>P</b> opens the diplomatic desk.',
  'A peace treaty never erases a state: their capital stays theirs.',
  'Peoples you do not accept grow restless; accept them, or keep them quiet.',
  'Generals hold a front line; draw one with <b>Z</b> and order the attack with <b>X</b>.',
];

const el = typeof document !== 'undefined' ? document.getElementById('boot') : null;
const part = (sel) => el?.querySelector(sel) ?? null;

/** n kare bekle: ekran gerçekten boyandı (perde göründü / yeni ekran çizildi). */
export function frames(n = 2) {
  return new Promise((resolve) => {
    let left = n;
    const tick = () => (--left <= 0 ? resolve() : requestAnimationFrame(tick));
    requestAnimationFrame(tick);
  });
}

/**
 * Saati taze bir kare. Uzun bir görevden sonraki ilk karenin zamanı görevden ÖNCEki
 * andır; o karede başlayan animasyon geçmişte başlamış sayılır: menünün giriş sahnesi
 * 1.1 sn'lik görevin ardından ilk karesinde bitmiş görünüyordu (ölçüldü, açılışta deniz
 * ve yaşayan dünya kurulurken). Tavan: sürekli meşgul iş parçacığında beklemez.
 */
function freshFrame(cap = 30) {
  return new Promise((resolve) => {
    let left = cap;
    const tick = (ts) => (performance.now() - ts < 40 || --left <= 0 ? resolve() : requestAnimationFrame(tick));
    requestAnimationFrame(tick);
  });
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const capped = (promise, ms) => Promise.race([promise, wait(ms)]);

/** Resim çözülene dek (ya da tavan); hata yutulur, eksik resim perdeyi kilitlemez. */
export function decoded(img, cap = 2500) {
  if (!img) return Promise.resolve();
  if (img.complete && img.naturalWidth) return img.decode?.().catch(() => {}) ?? Promise.resolve();
  return capped(new Promise((resolve) => {
    img.addEventListener('load', () => resolve(img.decode?.().catch(() => {})), { once: true });
    img.addEventListener('error', resolve, { once: true });
  }), cap);
}

/** Başlık yazı tipi inene dek: başlık yedek yazı tipiyle çizilip sonra zıplamasın. */
function fontsReady(cap = 3000) {
  if (!document.fonts?.load) return Promise.resolve();
  return capped(Promise.all([
    document.fonts.load('500 64px "HW Display"'),
    document.fonts.load('600 14px "HW UI"'),
  ]).catch(() => {}), cap);
}

/**
 * Renderer ısıtmasını perde arkasında HIZLI sürer (main.js'in boşta 40 ms aralıklı
 * zinciri bunun yanında yavaş kalır: arazi pişirmesi ~1.7 sn CPU, boşta ~7 sn duvar).
 * Her makro görevde ~24 ms iş, arada kare: birleştiricideki ilerleme şeridi oynar.
 */
export function warmFor(game, world = game?.world, cap = WARM_CAP_MS) {
  const renderer = game?.renderer;
  if (!renderer?.warmup || !world) return Promise.resolve();
  const until = performance.now() + cap;
  return new Promise((resolve) => {
    const step = () => {
      if (game.world !== world || performance.now() > until) { resolve(); return; }
      const t0 = performance.now();
      let more = true;
      while (more && performance.now() - t0 < 24) more = renderer.warmup(world);
      if (!more) { resolve(); return; }
      setTimeout(step, 0);
    };
    step();
  });
}

class Boot {
  constructor() {
    this.fast = FAST || !el;
    this.state = 'done';
    this.tipIndex = Math.floor((Date.now() / 1000) % TIPS.length);
    if (!el) return;
    if (this.fast) {
      this.finish();
      return;
    }
    this.graceUntil = 0;
    this.state = 'blank';
    el.dataset.state = 'blank';
    this.guardKeys();
  }

  /**
   * Perde açıkken (ve kalktıktan sonraki kısa payda) Esc/Space/Enter oyuna gitmez: menü
   * perdenin arkasında açılıp "Begin Campaign"i odaklar; perde açıkken basılan Space o
   * düğmeye düşüp yeni dünya kuruyordu (ölçüldü). Perde yokken dinleyici hiçbir şey yapmaz.
   */
  guardKeys() {
    window.addEventListener('keydown', (event) => {
      const covered = this.state !== 'done' || performance.now() < this.graceUntil;
      if (!covered || !['Escape', ' ', 'Enter'].includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }

  /** Yükleme görünümü: fotoğraf, başlık, adım, gösterge, ipucu. */
  load({ kicker = 'Imperial Eye', heading = '', step = '', p = null, photo = PHOTO.load, creep = 0 } = {}) {
    if (!el || this.fast) return;
    this.state = 'load';
    el.dataset.state = 'load';
    el.classList.remove('is-leaving');
    const img = part('.boot-photo');
    if (img && photo && !img.src.endsWith(photo)) img.src = photo;
    part('.boot-kicker').textContent = kicker;
    part('.boot-heading').textContent = heading;
    part('.boot-step').textContent = step;
    part('.boot-tip').innerHTML = TIPS[this.tipIndex++ % TIPS.length];
    if (p != null) this.progress(p, creep);
  }

  /**
   * Adım yazısı ve gösterge hedefi. `creep` ms: hedefe yavaşça sürün (uzun, ölçülemeyen
   * adım). Yalnız yükleme görünümünde: açılıştaki boş perdeye yazı düşmez.
   */
  step(text, p = null, creep = 0) {
    if (!el || this.fast || this.state !== 'load') return;
    if (text != null) part('.boot-step').textContent = text;
    if (p != null) this.progress(p, creep);
  }

  progress(p, creep = 0) {
    const gauge = part('.boot-gauge');
    if (!gauge) return;
    gauge.classList.toggle('is-creeping', creep > 0);
    if (creep > 0) gauge.style.setProperty('--creep', `${creep}ms`);
    gauge.style.setProperty('--p', String(Math.max(0.02, Math.min(1, p))));
  }

  /**
   * Perdeyi indir ve yükleme görünümüne geç; perde gerçekten boyanınca çözülür.
   * Ardından yapılacak senkron ağır iş donsa da ekran perdeyi gösterir.
   */
  async cover(view) {
    if (!el || this.fast) return;
    if (this.state === 'done') {
      el.dataset.state = 'load';
      el.classList.add('is-covering');
      this.load(view);
      // Fotoğraf çözülmeden perde inmez: oyuna girişte perde fotoğrafsız indi, resim
      // sonradan kesmeyle geldi (ölçüldü, boot-film).
      await decoded(part('.boot-photo'), PHOTO_CAP_MS);
      // Görünmez hâli bir kez hesaplanmalı: display:none'dan çıkan öğe aynı karede
      // opak olursa geçiş oynamaz, perde ani belirir (Play'de ölçüldü).
      void el.offsetWidth;
      el.classList.add('is-in');
      await wait(motionOff() ? 60 : 300);
      el.classList.remove('is-covering', 'is-in');
    } else {
      this.load(view);
    }
    await frames(2);
  }

  /**
   * Hazır olunca perdeyi kaldır. `ready`: beklenecek sözler (yazı tipi, resim, ısıtma).
   * `after` (menünün giriş sahnesi) soluklaşmayla AYNI karede başlar: ikisi de
   * birleştiricide oynar, ardından gelen uzun görev (deniz kurulumu) birini perdenin
   * arkasında bitirip ötekini bekletemez.
   */
  async reveal(ready = [], { after = null } = {}) {
    if (!el || this.fast) { after?.(); return; }
    await Promise.all([fontsReady(), ...ready]);
    if (this.state === 'load') this.progress(1);
    await frames(2);
    await freshFrame();
    after?.();
    el.classList.add('is-leaving');
    await wait(motionOff() ? 120 : 440);
    this.finish();
  }

  finish() {
    if (!el) return;
    this.graceUntil = performance.now() + 400;
    this.state = 'done';
    el.dataset.state = 'done';
    el.classList.remove('is-leaving', 'is-covering', 'is-in');
  }

  /** Kısa geçiş: perde in, iş, perde kalk (menü ↔ seçim gibi hafif adımlar). */
  async transition(work, view = {}, ready = []) {
    if (this.fast || !el) { work(); return; }
    await this.cover({ heading: 'The Ministries', step: 'Returning to the desk…', p: 0.6, photo: PHOTO.menu, ...view });
    work();
    await this.reveal(ready);
  }
}

function motionOff() {
  return document.documentElement.dataset.motion === 'off';
}

export const boot = new Boot();
export const BOOT_PHOTO = PHOTO;

/**
 * Ülke seçiminden oyuna giriş: imza töreni (ui/signature.js, varsa), perde, seçimin
 * işlenmesi (commit), harita ısıtması ve ilk kareler; sonra perde kalkar.
 */
export async function enterGame(game, commit, nation) {
  try {
    await enterSteps(game, commit, nation);
  } catch (error) {
    // Perde hiçbir hatada ekranda asılı kalmaz; seçim işlenmediyse çağıran işler.
    boot.finish();
    throw error;
  }
}

async function enterSteps(game, commit, nation) {
  if (!boot.fast) {
    try {
      const m = await import('./signature.js');
      await m.signatureCeremony?.(game);
    } catch { /* tören modülü yoksa doğrudan girilir */ }
  }
  await boot.cover({
    kicker: 'Taking office',
    heading: nation?.fullName ?? nation?.name ?? 'Your nation',
    step: 'Swearing in the cabinet…',
    p: 0.35,
    photo: PHOTO.enter,
  });
  commit();
  boot.step('Raising the colours…', 0.8, 4000);
  await frames(2);
  await boot.reveal([warmFor(game), frames(3)]);
}
