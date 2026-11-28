// AÇILIŞ VE YÜKLEME PERDESİ (2026-11-29). Neden: oyun açılırken modüller ve dünya
// kurulurken boş HUD iskeleti, menüden önce ham harita, "Begin Campaign"de ~2.4 sn ve
// "Play"de ~8.5 sn donuk ekran ve ani kesmeler görünüyordu (ölçüm: scripts/ui/
// boot-film.plan.mjs). Perde index.html'de ilk karede durur; bu modül bağımlılıksızdır
// ve main.js'ten ÖNCE ayrı bir <script type=module> olarak koşar (büyük modül ağacı
// inerken intro oynasın). main.js ve menü aynı örneği import edip perdeyi yönetir.
//
// Kural: ağır iş perdenin ARKASINDA yapılır, perde ancak gösterilecek ekran hazır
// olunca (yazı tipleri, resim, ilk harita kareleri, ısıtma) tek soluklaşmayla kalkar.
// Simülasyona dokunmaz: dünya üretiminin sırası ve zarı aynıdır; perde yalnız işten
// önce iki kare verir ki ekran boyansın.
//
// ?boot=fast: intro ve perdeler yok, akış eskisi gibi anlıktır (başsız test koşucusu
// hx.mjs bunu kullanır: ekran görüntüleri perdeyi yakalamasın).

const params = new URLSearchParams(location.search);
const FAST = params.get('boot') === 'fast';
const INTRO_KEY = 'hw-intro-seen';
/** İntronun kendi süresi (CSS anahtar kareleri ~2.7 sn'de oturur); erken bitmez. */
const INTRO_MS = 3100;
/** Isıtma beklemesinin tavanı: çok yavaş makinede perde sonsuza dek kalmasın. */
const WARM_CAP_MS = 6500;

const PHOTO = {
  load: 'assets/menu/harbour-dawn.jpg',
  world: 'assets/menu/coast-fort.jpg',
  enter: 'assets/menu/palace-hall.jpg',
  menu: 'assets/menu/palace-square.jpg',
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
    this.introDone = Promise.resolve();
    this.tipIndex = Math.floor((Date.now() / 1000) % TIPS.length);
    if (!el) return;
    if (this.fast) {
      this.finish();
      return;
    }
    this.graceUntil = 0;
    this.guardKeys();
    fontsReady().then(() => el.classList.add('fonts'));
    let seen = false;
    try { seen = sessionStorage.getItem(INTRO_KEY) === '1'; } catch {}
    if (!seen) {
      try { sessionStorage.setItem(INTRO_KEY, '1'); } catch {}
      this.playIntro();
    } else {
      this.load({ kicker: 'Imperial Eye', heading: 'The Age of Steel', step: 'Opening the archives…', p: 0.1, photo: PHOTO.load });
    }
  }

  /** İntro: atlanabilir (tık, Esc, Space, Enter). Bitince ya da atlanınca çözülür. */
  playIntro() {
    this.state = 'intro';
    el.dataset.state = 'intro';
    el.classList.add('is-playing');
    let skip;
    const skipped = new Promise((resolve) => { skip = resolve; });
    this.skip = skip;
    el.addEventListener('pointerdown', () => skip(), { once: true });
    this.introDone = Promise.race([wait(INTRO_MS), skipped]);
  }

  /**
   * Perde açıkken (ve kalktıktan sonraki kısa payda) Esc/Space/Enter oyuna gitmez: intro
   * atlanırken basılan Space, perde kalkar kalkmaz odaktaki "Begin Campaign"e düşüp
   * yeni dünya kuruyordu (ölçüldü). Perde yokken dinleyici hiçbir şey yapmaz.
   */
  guardKeys() {
    window.addEventListener('keydown', (event) => {
      const covered = this.state !== 'done' || performance.now() < this.graceUntil;
      if (!covered || !['Escape', ' ', 'Enter'].includes(event.key)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      this.skip?.();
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

  /** Adım yazısı ve gösterge hedefi. `creep` ms: hedefe yavaşça sürün (uzun, ölçülemeyen adım). */
  step(text, p = null, creep = 0) {
    if (!el || this.fast || this.state === 'done') return;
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
      await frames(1);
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
   * İntro sürüyorsa önce o biter; intro bitip iş sürüyorsa yükleme görünümüne geçilir.
   */
  async reveal(ready = [], { after = null } = {}) {
    if (!el || this.fast) { after?.(); return; }
    const all = Promise.all([fontsReady(), ...ready]);
    if (this.state === 'intro') {
      await this.introDone;
      // İntro bitti, iş bitmediyse boş kadrajda beklemek yerine yükleme görünümü.
      const pending = await Promise.race([all.then(() => false), wait(80).then(() => true)]);
      if (pending) this.load({ heading: 'The Age of Steel', step: 'Opening the archives…', p: 0.55, creep: 5000 });
    }
    await all;
    this.progress(1);
    await frames(2);
    after?.();
    await frames(1);
    el.classList.add('is-leaving');
    await wait(motionOff() ? 120 : 440);
    this.finish();
  }

  finish() {
    if (!el) return;
    this.graceUntil = performance.now() + 400;
    this.state = 'done';
    el.dataset.state = 'done';
    el.classList.remove('is-leaving', 'is-playing', 'is-covering', 'is-in');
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
