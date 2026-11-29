// Ana menünün Blender sahnesi: harita masası (scripts/art/menu_scene.py, 2026-11-29).
//
// Kerem: "ana menüde blenderla bir sahne yapabilir miyiz ultra realistik?". Sahne
// render edilmiş bir döngü videosudur; mainMenu.js SCENES kaydı `video` taşır, resmi
// (`src`) videonun ilk karesidir. Önce resim görünür; video oynamaya başlayınca üstüne
// yavaşça erir, oynayamazsa (codec, otomatik oynatma yasağı) resim kalır. Hareket
// ayarı kapalıyken video hiç oynamaz (Kerem 11-15: "animasyonlu arka plan istemiyorum"
// diyen oyuncu durgun kareyi görür). Sekme gizliyken ve menü kapalıyken durur: oyun
// açıkken arkada çözülen bir video kare bütçesinden yemesin.
//
// Katman notu: DOM'a dokunur (ui), oyun durumuna dokunmaz.

let video = null;
let current = null;
let watching = false;

const motionOff = () => document.documentElement.dataset.motion === 'off';
const menuHidden = (menu) => !menu || menu.classList.contains('hidden');

function ensureVideo(art) {
  if (video?.isConnected) return video;
  video = document.createElement('video');
  video.className = 'menu-art menu-video';
  video.muted = true;
  video.loop = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.setAttribute('aria-hidden', 'true');
  video.disablePictureInPicture = true;
  // Resmin hemen üstünde: sütunun levhası ve sahne seçici yine üstte kalır.
  art.after(video);
  // 'playing' bazen kaynak ön bellekten gelince kaçıyor: kare ilerlediğinde de erit.
  const ready = () => { if (video.currentTime > 0.02) video.classList.add('is-ready'); };
  video.addEventListener('playing', () => video.classList.add('is-ready'));
  video.addEventListener('timeupdate', ready);
  // Oynatma düşerse (codec yok, kaynak bozuk) resim yerinde kalır, hata yükselmez.
  video.addEventListener('error', () => video.classList.remove('is-ready'));
  return video;
}

/** Görünür mü, oynamalı mı: menü açık, sekme görünür, hareket açık. */
function sync() {
  if (!video || !current) return;
  const menu = video.closest('.menu');
  const should = !motionOff() && !menuHidden(menu) && document.visibilityState === 'visible';
  if (should) {
    if (video.paused) video.play().catch(() => {});
  } else if (!video.paused) {
    video.pause();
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
 * sürdürür; videosuz sahnede videoyu durdurup gizler (kaynağı bırakılır, bellek dolmasın).
 * Ton süzgeci uygulanmaz (Kerem 2026-11-29, kod efekti yok): video tonunu render'dan alır.
 * @param {HTMLImageElement} art #menu-art
 * @param {{video?: string, position?: string}} scene
 */
export function syncSceneVideo(art, scene) {
  if (!art) return;
  if (!scene?.video) {
    current = null;
    if (video) {
      video.pause();
      video.classList.remove('is-ready');
      video.removeAttribute('src');
      video.load();
    }
    return;
  }
  const v = ensureVideo(art);
  watch(art);
  current = scene;
  v.style.objectPosition = scene.position ?? '';
  if (!v.getAttribute('src')?.endsWith(scene.video)) {
    v.classList.remove('is-ready');
    v.src = scene.video;
  }
  sync();
}
