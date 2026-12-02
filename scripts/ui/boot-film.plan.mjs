// AÇILIŞ FİLMİ (2026-11-29, Kerem: "oyun açılırken arayüz buglu geliyor, dandik bir oyun gibi
// açılıyor"). Soğuk profil (hx her koşuda yeni profil açar), CDP screencast ile her kare:
// sayfa açılışı → menü → yeni kampanya → ülke seçimi → imza masası → oyun. Kareler zaman
// damgasıyla yazılır, kontakt sayfasını scripts/ui/film-sheet.py çıkarır (python, PIL).
//   node scripts/ui/hx.mjs --plan scripts/ui/boot-film.plan.mjs --gpu --no-boot --w 1536 --h 864 \
//     --server http://127.0.0.1:41971 --out .shots/acilis-film/once
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export default async function plan(hx) {
  const dir = join(hx.OUT, 'kare');
  mkdirSync(dir, { recursive: true });
  const t0 = Date.now();
  let phase = '0-yukleme';
  const frames = [];
  hx.listeners.push((msg) => {
    if (msg.method !== 'Page.screencastFrame') return;
    const { data, sessionId } = msg.params;
    hx.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    const ms = Date.now() - t0;
    const name = `${phase}-${String(ms).padStart(6, '0')}.jpg`;
    writeFileSync(join(dir, name), Buffer.from(data, 'base64'));
    frames.push({ phase, ms });
  });
  await hx.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth: 960, maxHeight: 540, everyNthFrame: 1 });
  const marks = [];
  const mark = (what) => marks.push({ what, ms: Date.now() - t0 });
  // Q: sorgu eki (ör. Q='?deniz=0'), boot-timing.plan.mjs gibi.
  await hx.send('Page.navigate', { url: `${hx.SERVER}/${process.env.Q ?? ''}` }).catch(() => {});
  mark('navigate');
  // Menü görününceye dek (ya da 25 sn) bekle; arada kareler akar.
  const until = async (expr, ms) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      try { if (await hx.ev(`!!(${expr})`)) return true; } catch {}
      await hx.sleep(80);
    }
    return false;
  };
  const bootDone = `(document.getElementById('boot')?.dataset.state ?? 'done') === 'done'`;
  const menuShown = await until(`document.body.classList.contains('menu-open') && !document.querySelector('#menu.hidden') && ${bootDone}`, 40000);
  mark(`menu ${menuShown}`);
  await hx.sleep(2500);
  phase = '1-menu';
  await hx.sleep(1500);
  // Yeni kampanya: menünün birincil düğmesi (Begin Campaign) dünyayı kurar ve seçimi açar.
  phase = '2-kurulum';
  mark('cta');
  await hx.ev(`(() => { document.getElementById('menu-cta')?.click(); return 1; })()`).catch(() => {});
  const pickerOpen = await until(`document.body.classList.contains('picker-open') && ${bootDone}`, 40000);
  mark(`picker ${pickerOpen}`);
  phase = '3-secim';
  await hx.sleep(2500);
  phase = '4-imza';
  mark('play');
  await hx.ev(`(() => { document.querySelector('#nation-picker [data-play]')?.click(); return 1; })()`).catch(() => {});
  // İmza masası (ui/signature.js) oyuncuyu bekler; Esc varsayılan mührü basıp geçer.
  if (await until(`document.querySelector('.sig-layer')`, 15000)) {
    mark('imza');
    await hx.sleep(1500);
    await hx.key('Escape');
    await until(`!document.querySelector('.sig-layer')`, 8000);
  }
  phase = '5-giris';
  mark('imza-bitti');
  await until(`!document.body.classList.contains('picker-open') && ${bootDone}`, 30000);
  mark('in-game');
  await hx.sleep(4000);
  await hx.send('Page.stopScreencast').catch(() => {});
  await hx.sleep(300);
  writeFileSync(join(hx.OUT, 'marks.json'), JSON.stringify({ marks, frames: frames.length }, null, 1));
  return { marks, frames: frames.length, byPhase: frames.reduce((a, f) => { a[f.phase] = (a[f.phase] ?? 0) + 1; return a; }, {}) };
}
