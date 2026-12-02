// Ana menünün ideoloji seçicisi (Kerem 2026-11-29: "coh2'de menüde faction değiştikçe arka
// planda bir şey oynardı faction bazlı. bizde de sağ üstte seçilebilir bayrak 4 ideolojiyi
// temsil eden iyi dizayn edilmiş ve hepsine özel blender videosu").
//
// Sağ üstte dört bayrak: seçili olan dalgalanır (Blender bez döngüsü, saydam VP9), diğerleri
// gölgede durgun kare; üstüne gelince ışıklı kare. Hâllerin hepsi render edilmiş resimdir
// (scripts/art/ideology/flags.py), CSS süzgeci ya da parıltı değil. Seçim arka plandaki sahneyi
// değiştirir (mainMenu.js setScene → menuScene.js çapraz geçiş) ve tarayıcıda hatırlanır.
// Sahneler: scripts/art/ideology/*.py (taht salonu, parlamento, kale avlusu, çelikhane).
//
// Katman notu: DOM'a dokunur (ui); oyun durumundan yalnız parti adlarını okur.

import { PARTIES } from '../game/politics.js';

const DIR = 'assets/menu/ideology';
const STORE = 'hexwar:menu-ideology';

/**
 * Dört ideoloji sahnesi. mainMenu.js SCENES bunlardır: `src` videonun ilk karesi (poster),
 * `video` 10 sn'lik gerçek döngü. Videosu olmayan sahne FOTOĞRAFTIR (Kerem 2026-12-02:
 * "renderlar sonra, foto olarak kalsınlar"): render edilince yalnız `video` satırı eklenir
 * (scripts/art/ideology/render_all.sh). Sahnelerin sol üçlüsü karanlık kurulmuştur: menünün yazıları
 * sahnenin kendi gölgesine düşer, CSS karartmasına değil.
 */
export const IDEOLOGY_SCENES = [
  {
    ideology: 'conservative',
    src: `${DIR}/conservative.webp`,
    video: `${DIR}/conservative.webm`,
    position: '50% 50%',
    filter: 'none',
    theme: 'ideology-conservative',
    label: 'Throne Hall',
    tagline: 'Empires are lost in quiet halls long before they are lost at sea.',
  },
  {
    ideology: 'liberal',
    src: `${DIR}/liberal.webp`,
    position: '50% 50%',
    filter: 'none',
    theme: 'ideology-liberal',
    label: 'Parliament',
    tagline: 'Every law in the land was once a speech in this room.',
  },
  {
    ideology: 'nationalist',
    src: `${DIR}/nationalist.webp`,
    position: '50% 50%',
    filter: 'none',
    theme: 'ideology-nationalist',
    label: 'Fortress Gate',
    tagline: 'A nation is a border someone is willing to stand on.',
  },
  {
    ideology: 'socialist',
    src: `${DIR}/socialist.webp`,
    position: '50% 50%',
    filter: 'none',
    theme: 'ideology-socialist',
    label: 'Steelworks',
    tagline: 'Steel is poured by many hands, whoever signs for it.',
  },
];

/** Hatırlanan ideoloji; ilk açılışta rastgele (dört sahnenin hepsi görülsün diye). */
export function storedIdeology() {
  const ids = IDEOLOGY_SCENES.map((s) => s.ideology);
  try {
    const v = localStorage.getItem(STORE);
    if (ids.includes(v)) return v;
  } catch { /* depolama kapalı */ }
  return ids[Math.floor(Math.random() * ids.length)];
}

export function storeIdeology(id) {
  try {
    localStorage.setItem(STORE, id);
  } catch { /* depolama kapalı: seçim oturumla sınırlı */ }
}

const motionOff = () => document.documentElement.dataset.motion === 'off';

export class IdeologySelector {
  /**
   * @param {HTMLElement} root #menu
   * @param {{ onSelect: (id: string) => void }} options
   */
  constructor(root, { onSelect }) {
    this.onSelect = onSelect;
    this.current = null;
    this.nav = root.querySelector('#menu-ideology');
    if (!this.nav) {
      this.nav = document.createElement('nav');
      this.nav.id = 'menu-ideology';
      root.append(this.nav);
    }
    this.nav.className = 'mm-ideology';
    this.nav.setAttribute('aria-label', 'Ideology');
    this.nav.textContent = '';
    const row = document.createElement('div');
    row.className = 'mm-flags';
    this.buttons = new Map();
    for (const scene of IDEOLOGY_SCENES) {
      const party = PARTIES[scene.ideology];
      const id = scene.ideology;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'mm-flag';
      button.dataset.ideology = id;
      button.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-label', party?.name ?? id);
      button.title = `${party?.name ?? id}: ${party?.pitch ?? ''}`;
      const dim = new Image();
      dim.className = 'mm-flag-dim';
      dim.src = `${DIR}/flag-${id}-dim.webp`;
      dim.alt = '';
      dim.draggable = false;
      const lit = new Image();
      lit.className = 'mm-flag-lit';
      lit.src = `${DIR}/flag-${id}.webp`;
      lit.alt = '';
      lit.draggable = false;
      // Video yalnız seçilince yüklenir: dört döngü birden çözülmesin.
      const wave = document.createElement('video');
      wave.className = 'mm-flag-wave';
      wave.muted = true;
      wave.loop = true;
      wave.playsInline = true;
      wave.preload = 'none';
      wave.disablePictureInPicture = true;
      wave.setAttribute('aria-hidden', 'true');
      wave.addEventListener('playing', () => wave.classList.add('is-ready'));
      wave.addEventListener('error', () => wave.classList.remove('is-ready'));
      button.append(dim, lit, wave);
      button.onclick = () => this.select(id, { user: true });
      row.append(button);
      this.buttons.set(id, { button, wave });
    }
    const caption = document.createElement('p');
    caption.className = 'mm-ideology-name';
    caption.setAttribute('aria-live', 'polite');
    this.name = document.createElement('b');
    this.pitch = document.createElement('em');
    caption.append(this.name, this.pitch);
    this.nav.append(row, caption);
    // ←/→ bayraklar arasında gezer (odak bayraktayken).
    row.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      const ids = IDEOLOGY_SCENES.map((s) => s.ideology);
      const at = ids.indexOf(this.current);
      const next = ids[(at + (event.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length];
      this.select(next, { user: true });
      this.buttons.get(next)?.button.focus();
      event.preventDefault();
    });
    // Hareket ayarı değişince dalga durur ya da sürer; menü kapanınca durur.
    new MutationObserver(() => this.syncWave()).observe(document.documentElement, { attributes: true, attributeFilter: ['data-motion'] });
    new MutationObserver(() => this.syncWave()).observe(root, { attributes: true, attributeFilter: ['class'] });
    document.addEventListener('visibilitychange', () => this.syncWave());
    this.root = root;
  }

  /** Seçimi gösterir; `user` ise sahneyi değiştirir ve hatırlar. */
  select(id, { user = false } = {}) {
    if (!this.buttons.has(id)) return;
    const changed = id !== this.current;
    this.current = id;
    for (const [key, { button, wave }] of this.buttons) {
      const on = key === id;
      button.classList.toggle('is-selected', on);
      button.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (!on && !wave.paused) wave.pause();
      if (!on) wave.classList.remove('is-ready');
    }
    const party = PARTIES[id];
    this.name.textContent = party?.name ?? id;
    this.pitch.textContent = party?.pitch ?? '';
    this.syncWave();
    if (user && changed) {
      storeIdeology(id);
      this.onSelect?.(id);
    }
  }

  /** Seçili bayrağın döngüsü yalnız menü açık, sekme görünür ve hareket açıkken oynar. */
  syncWave() {
    const entry = this.buttons.get(this.current);
    if (!entry) return;
    const { wave } = entry;
    const should = !motionOff() && !this.root.classList.contains('hidden') && document.visibilityState === 'visible';
    if (should) {
      if (!wave.getAttribute('src')) wave.src = `${DIR}/flag-${this.current}.webm`;
      if (wave.paused) wave.play().catch(() => {});
    } else if (!wave.paused) {
      wave.pause();
    }
  }
}
