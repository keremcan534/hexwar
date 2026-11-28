// OLAY KARTI — oyuncuya gelen seçenekli olay (game/eventCards.js).
//
// Kart haritanın ortasında açılır ve saati DURDURUR: karar beklemeden akan
// zaman olayı bildirime çevirirdi. Seçenek tıklanınca oyunun kapısı
// (`resolveCard`) çağrılır; kart kapanır, saat eski hızına döner. Oyuncu
// kartı kapatamaz ama erteleyebilir ("Later"): sekiz hafta cevapsız kalırsa
// YZ'nin seçimi uygulanır, oyun kilitlenmez. Ertelenen kart sol şeritteki
// "Decision waiting" düğmesinden yeniden açılır (ui/alerts.js).

import { EVENT_TIMEOUT, pendingCards, resolveCard } from '../game/eventCards.js';
import { gameDate } from './hud.js';
import { pausePolicyOf } from '../game/notifications.js';
import { realArt } from './icons/art.js';
import { markOf, preloadMark, pressMark } from './signature.js';

/**
 * Olayın dönem fotoğrafı (assets/ui/event/, Codex; kaynak assets/incoming/arayuz/
 * olay-fotograf-*.webp). Paradox olayının gücü başlık resmindedir; menünün tabloları
 * her olayda aynı sahneyi tekrar ediyordu. Savaş olaylarının mührü koyu yeşil mumdur.
 */
const EVENT_PHOTO = {
  famine: 'harvest',
  bumper_harvest: 'harvest',
  strike: 'strike',
  depression: 'strike',
  motor_boom: 'workshop',
  great_inventor: 'workshop',
  rearmament: 'workshop',
  cholera: 'hospital',
  influenza: 'hospital',
  liberal_agitation: 'crowd',
  revolution: 'crowd',
  court_scandal: 'cabinet',
  strongman: 'cabinet',
  mobilisation: 'troop_train',
  war_weariness: 'troop_train',
  border_incident: 'troop_train',
  veterans: 'troop_train',
  emigration: 'emigrants',
};
const WAR_EVENTS = new Set(['mobilisation', 'war_weariness', 'border_incident', 'veterans', 'rearmament']);

/**
 * Seçeneğin etkileri: ayrıntı metni noktalı virgülle bölünür, her parça kendi
 * madalyonu ve işaretinin rengiyle (iyi yeşil, kötü kırmızı, parti kayması nötr).
 * Bedel sözü ("Costs", "Paid from") ve kötü yönlü ölçüler (infamy, unrest) tersine döner.
 */
const FX_ICON = [
  [/stability/i, 'stability'], [/war support/i, 'war-support'], [/political power/i, 'political-power'],
  [/infamy/i, 'infamy'], [/unrest/i, 'unrest'], [/research/i, 'researching'], [/industry|efficiency/i, 'industry'],
  [/output/i, 'output'], [/investment/i, 'invested'], [/development fund|money|paid from/i, 'development-fund'],
  [/growth|population|\bdie\b|leaves/i, 'population'], [/tax/i, 'bills'],
];
const BAD_UP = /infamy|unrest|exhaustion/i;
const PARTY = /socialists|conservatives|nationalists|liberals|the left|the right/i;
function effectChips(detail) {
  // "… (£120)" bedeli kendi parçasıdır.
  const parts = String(detail ?? '').replace(/\s*\(([^)]*)\)\s*$/, '; costs $1').split(/;\s*/).map((p) => p.trim()).filter(Boolean);
  return parts.map((part) => {
    const icon = FX_ICON.find(([re]) => re.test(part))?.[1] ?? null;
    const sign = /\+\s*\S|\bgains?\b/i.test(part) ? 1 : /[−-]\s*\d|\bcosts?\b|paid from|lose ground|\bcut\b/i.test(part) ? -1 : 0;
    let tone = sign;
    if (/\bcosts?\b|paid from/i.test(part)) tone = -1;
    else if (BAD_UP.test(part) && sign) tone = -sign;
    // Parti kayması (socialists gain) iyi ya da kötü değildir: nötr.
    if (PARTY.test(part) && !icon) tone = 0;
    const art = icon ? realArt(icon, 'xs') : '';
    return `<span class="ev-fx ${tone > 0 ? 'good' : tone < 0 ? 'bad' : 'flat'}">${art}<span>${esc(part)}</span></span>`;
  }).join('');
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export class EventCards {
  constructor(game) {
    this.game = game;
    this.layer = null;
    this.deferred = new Set();
    this.resumeSpeed = 0;
    /** Son bakışta oyuncunun bekleyen kartları (anahtar → başlık). */
    this.known = new Map();
    /** Oyuncunun kendi cevapladığı kartlar: kaybolan öteki kartı kabine kapattı. */
    this.answered = new Set();
    game.on('card', (info) => {
      // `sync` yalnız şeridi tazeler (bkz. changed); kartı yeniden açmaz.
      if (info?.sync || info?.nationId !== game.turns?.playerNation) return;
      // Şeritteki "Decision waiting" düğmesi ertelenenleri geri getirir.
      if (info.reopen) this.deferred.clear();
      this.show();
    });
    game.on('turn', () => {
      this.noticeTimeouts();
      this.show();
    });
    game.on('world', () => {
      this.close(false);
      this.deferred.clear();
      this.known.clear();
      this.answered.clear();
    });
    // Kampanya sonu: kart kapanış sayfasının üstüne binmez (B-13). Aynı
    // haftada dünya olayının kartı zaferden önce düşebiliyordu.
    game.on('victory', () => {
      this.resumeSpeed = 0;
      this.close(false);
    });
  }

  me() {
    return this.game.world?.nations?.[this.game.turns?.playerNation];
  }

  /** Şerit (ui/alerts.js) bekleyen kart sayısını yeniden okusun. */
  changed() {
    const me = this.me();
    if (me) this.game.emit('card', { nationId: me.id, sync: true });
  }

  /**
   * Cevapsız kalıp zaman aşımında kabinenin kapattığı kart. Eskiden sessizdi:
   * ertelenen kart bir daha görünmüyor, sekiz hafta sonra seçim kayıtsız
   * yapılıyordu (B-10). Hangi seçeneğin uygulandığını oyun katmanı söylemiyor;
   * söylenebilen kadarı söylenir.
   */
  noticeTimeouts() {
    const me = this.me();
    if (!me) return;
    const now = new Map(pendingCards(me).map((card) => [card.key, card.title]));
    for (const [key, title] of this.known) {
      if (now.has(key) || this.answered.has(key)) continue;
      this.game.notifications?.push(`${title}: unanswered for ${EVENT_TIMEOUT} weeks, the cabinet decided for you.`, {
        kind: 'POLITICS',
        key: `cabinet-card-${key}`,
        title: `The cabinet decided: ${title}`,
        body: `Unanswered for ${EVENT_TIMEOUT} weeks, the cabinet chose for you.`,
      });
      this.deferred.delete(key);
    }
    this.known = now;
    this.answered.clear();
  }

  show() {
    const me = this.me();
    if (!me) return this.close();
    // Kampanya bittiyse ya da kapanış sayfası açıksa kart açılmaz.
    if (this.game.turns?.victory || document.getElementById('epilogue')) return this.close(false);
    const pending = pendingCards(me);
    for (const card of pending) this.known.set(card.key, card.title);
    const card = pending.find((entry) => !this.deferred.has(entry.key));
    if (!card) return this.close();
    if (this.layer?.dataset.key === card.key) return;
    this.close(false);
    // Kart saati yalnız "All" ayarında durdurur (Kerem: "oyun sürekli
    // duruyor"): cevapsız kart süresi dolunca kabine karar verir.
    if (this.game.clock?.speed > 0 && pausePolicyOf(this.game) === 'all') {
      this.resumeSpeed = this.game.clock.speed;
      this.game.setSpeed(0);
    }
    const layer = document.createElement('div');
    layer.className = 'event-card-layer';
    layer.dataset.key = card.key;
    const photo = EVENT_PHOTO[card.id] ?? 'cabinet';
    const seal = WAR_EVENTS.has(card.id) ? 'seal_dark' : 'seal_red';
    const date = gameDate(card.turn ?? this.game.turns?.turn ?? 1);
    const deadline = gameDate((card.turn ?? this.game.turns?.turn ?? 1) + EVENT_TIMEOUT);
    // Gazete düzeni: fotoğraf, dateline, manşet, ilk harfi büyük metin, seçenekler daktilo
    // tuşlarıyla. Kâğıt açılarak gelir, mühür basılır; seçilen seçeneğe ikinci mühür iner.
    layer.innerHTML = `<div class="event-card ev evx${WAR_EVENTS.has(card.id) ? ' is-war' : ''}" role="dialog" aria-modal="true" aria-label="${esc(card.title)}" tabindex="-1">
      <div class="ev-photo" style="background-image:url('assets/ui/event/${photo}.webp')" aria-hidden="true"></div>
      <img class="ev-seal" src="assets/ui/event/${seal}.webp" alt="" draggable="false">
      <div class="ev-paper">
        <div class="ev-dateline"><span>${esc(me.name)}</span><i aria-hidden="true"></i><span>${esc(date ?? '')}</span></div>
        <h3 class="ev-title">${esc(card.title)}</h3>
        <p class="ev-text">${esc(card.text)}</p>
        <div class="ev-options">
          ${card.options.map((option, i) => `<button class="ev-opt" data-option="${option.index}" ${option.available ? '' : 'disabled'}>
            <i class="ev-key" aria-hidden="true">${'ABCDE'[i] ?? ''}</i>
            <span class="ev-opt-body"><b>${esc(option.label)}</b><span class="ev-fxs">${effectChips(option.detail)}</span></span></button>`).join('')}
        </div>
        <button class="ev-later" data-later="1">Decide later <small>it waits in the alert column; unanswered by ${esc(deadline)}, the cabinet decides</small></button>
      </div>
    </div>`;
    let chosen = false;
    // Oyuncunun kendi işareti (ui/signature.js): balmumu mührü seçilen seçeneğe ÇAT diye
    // basılır; imza ya da mürekkep damgası kâğıdın sağ altına yazılır/basılır.
    const mark = markOf(this.game);
    preloadMark(mark);
    layer.addEventListener('click', async (event) => {
      if (chosen) return;
      const option = event.target.closest('[data-option]');
      if (option && !option.disabled) {
        chosen = true;
        // Onay: tuş basılır, işaret basılır, kâğıt katlanır; karar ondan sonra uygulanır.
        // Hareket ayarı oyunun kendisidir (data-motion), sistemin "azalt" bayrağı değil:
        // Kerem'in Windows'u "reduce" bildiriyor, kart animasyonsuz kalıyordu.
        option.classList.add('is-chosen');
        layer.classList.add('is-choosing');
        const cardEl = layer.querySelector('.event-card');
        const paper = layer.querySelector('.ev-paper');
        const wax = mark.kind === 'seal' && mark.shape !== 'ink';
        try {
          if (wax) await pressMark(this.game, option, { place: { right: 14, top: 'calc(50% - 34px)', size: 68 }, shakeEl: cardEl, mark });
          else if (mark.kind === 'seal') await pressMark(this.game, paper, { place: { right: 22, bottom: 8, size: 84 }, shakeEl: cardEl, mark });
          else await pressMark(this.game, paper, { place: { right: 26, bottom: 4, w: 210, h: 62 }, shakeEl: cardEl, mark });
        } catch {
          // İşaret basılamasa da karar verilir: süs kararı tutmaz.
        }
        layer.classList.add('is-deciding');
        const apply = () => {
          this.answered.add(card.key);
          resolveCard(this.game, me, card.key, Number(option.dataset.option));
          this.game.emit('politics', me.id);
          this.close();
          this.show();
        };
        if (document.documentElement.dataset.motion === 'off') apply();
        else setTimeout(apply, 560);
        return;
      }
      if (event.target.closest('[data-later]')) {
        this.deferred.add(card.key);
        this.close();
        this.show();
      }
    });
    document.body.append(layer);
    this.layer = layer;
    // Modal odağı alır (B-13): klavye kartın içinde kalır (hud.modalKey).
    // Seçenek değil kartın kendisi odaklanır — Enter'a alışkın bir el kararı
    // yanlışlıkla vermesin; Tab ilk seçeneğe gider.
    layer.querySelector('.event-card')?.focus({ preventScroll: true });
    this.changed();
  }

  close(resume = true) {
    const had = Boolean(this.layer);
    this.layer?.remove();
    this.layer = null;
    if (resume && this.resumeSpeed > 0) {
      this.game.setSpeed(this.resumeSpeed);
      this.resumeSpeed = 0;
    }
    if (had) this.changed();
  }
}
