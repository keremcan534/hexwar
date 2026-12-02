// Ana menünün Blender sahneleri: ideolojiye göre dört döngü videosu (2026-11-29).
//
// Kerem: "ana menüde blenderla bir sahne yapabilir miyiz ultra realistik?" ve "coh2'de menüde
// faction değiştikçe arka planda bir şey oynardı". Sahne render edilmiş bir döngü videosudur;
// mainMenu.js SCENES kaydı `video` taşır, resmi (`src`) videonun ilk karesidir. Önce resim
// görünür; video oynamaya başlayınca üstüne yavaşça erir, oynayamazsa (codec, otomatik oynatma
// yasağı) resim kalır. Videosu olmayan sahne yalnız resimdir. İdeoloji değişince yeni video ESKİSİNİN ÜSTÜNDE erir (iki oynatıcı nöbetle
// çalışır), eski video ancak yenisi tam görününce durur: arada kararan bir kare olmaz.
//
// Hareket ayarı kapalıyken video hiç oynamaz (Kerem 11-15: "animasyonlu arka plan istemiyorum"
// diyen oyuncu durgun kareyi görür). Sekme gizliyken ve menü kapalıyken durur: oyun açıkken
// arkada çözülen bir video kare bütçesinden yemesin.
//
// Katman notu: DOM'a dokunur (ui), oyun durumuna dokunmaz.

const players = [];
let front = null;      // görünen (ya da görünmeye çalışan) oynatıcı
let current = null;
let watching = false;
const FADE_MS = 1400;  // menu.css .menu-video geçişiyle aynı

const motionOff = () => document.documentElement.dataset.motion === 'off';
const menuHidden = (menu) => !menu || menu.classList.contains('hidden');

function makePlayer(art) {
  const v = document.createElement('video');
  v.className = 'menu-art menu-video';
  v.muted = true;
  v.loop = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.setAttribute('aria-hidden', 'true');
  v.disablePictureInPicture = true;
  // İlk kare çözülünce erir; oynama erime bitince başlar (reveal).
  v.addEventListener('loadeddata', () => { if (v === front) reveal(v); });
  // Oynatma düşerse (codec yok, kaynak bozuk) resim yerinde kalır, hata yükselmez. Öndeki
  // oynatıcı düştüyse eski sahnenin videosu da çekilir: yoksa yeni posterin üstünde ESKİ
  // ideolojinin videosu oynamaya devam ederdi.
  v.addEventListener('error', () => {
    v.classList.remove('is-ready');
    if (v !== front) return;
    for (const p of players) {
      if (p === v) continue;
      p.pause();
      p.classList.remove('is-ready');
    }
  });
  art.after(v);
  return v;
}

function ensurePlayers(art) {
  if (players.length && players[0].isConnected) return;
  players.length = 0;
  players.push(makePlayer(art), makePlayer(art));
}

/**
 * Öndeki oynatıcı görünür olur; erime bitince arkadaki durur. Erime sırasında video İLK KAREDE
 * bekler: poster o karenin aynısıdır. Hemen oynayınca kamera ilerliyor, yarı saydam videoyla
 * altındaki poster 1,4 sn çift görüntü veriyordu (ölçüldü).
 */
function reveal(v) {
  if (!v.classList.contains('is-ready')) {
    v.hold = true;
    clearTimeout(v.release);
    v.release = setTimeout(() => { v.hold = false; sync(); }, FADE_MS);
  }
  v.classList.add('is-ready');
  const other = players.find((p) => p !== v);
  if (!other) return;
  clearTimeout(other.retire);
  other.retire = setTimeout(() => {
    if (other === front) return;
    other.pause();
    other.classList.remove('is-ready');
  }, FADE_MS + 100);
}

/** Görünür mü, oynamalı mı: menü açık, sekme görünür, hareket açık. */
function sync() {
  if (!front || !current) return;
  const menu = front.closest('.menu');
  const should = !motionOff() && !menuHidden(menu) && document.visibilityState === 'visible';
  for (const v of players) {
    const active = v === front || v.classList.contains('is-ready');
    if (should && active && !v.hold) {
      if (v.paused) v.play().catch(() => {});
    } else if (!v.paused) {
      v.pause();
    }
  }
}

function watch(art) {
  if (watching) return;
  watching = true;
  document.addEventListener('visibilitychange', sync);
  const menu = art.closest('.menu');
  const observer = new MutationObserver(sync);
  if (menu) observer.observe(menu, { attributes: true, attributeFilter: ['class'] });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
}

/**
 * Sahne değişince çağrılır (mainMenu.setScene). Videolu sahnede videoyu kurar ya da
 * sürdürür; yeni video öncekinin üstünde erir. Videosuz sahnede videolar durur ve gizlenir.
 * Ton süzgeci uygulanmaz (Kerem 2026-11-29, kod efekti yok): video tonunu render'dan alır.
 * @param {HTMLImageElement} art #menu-art
 * @param {{video?: string, position?: string}} scene
 */
export function syncSceneVideo(art, scene) {
  if (!art) return;
  if (!scene?.video) {
    // Fotoğraflı sahne: video söner, altından yeni resim çıkar; kaynak sönme bitince bırakılır.
    current = null;
    front = null;
    for (const v of players) {
      clearTimeout(v.release);
      clearTimeout(v.retire);
      v.classList.remove('is-ready');
      v.retire = setTimeout(() => {
        v.pause();
        v.removeAttribute('src');
        v.load();
      }, FADE_MS + 100);
    }
    return;
  }
  ensurePlayers(art);
  watch(art);
  current = scene;
  if (front?.getAttribute('src')?.endsWith(scene.video)) {
    sync();
    return;
  }
  // Boştaki oynatıcı yeni sahneyi alır ve DOM'da öbürünün ÜSTÜNE geçer.
  const next = players.find((p) => p !== front) ?? players[0];
  const prev = front;
  if (prev && prev.isConnected) prev.after(next);
  clearTimeout(next.retire);
  next.style.objectPosition = scene.position ?? '';
  front = next;
  if (next.getAttribute('src')?.endsWith(scene.video)) {
    // Hızlı geri dönüş (A→B→A): A hâlâ yüklü; yeniden yüklemeden öne alınır.
    if (next.readyState >= 2) reveal(next);
  } else {
    next.classList.remove('is-ready');
    // Oynama, yüklenme anında da beklemeli: sync() ilk kare gelmeden play() çağırıyordu.
    next.hold = true;
    next.src = scene.video;
  }
  sync();
}
