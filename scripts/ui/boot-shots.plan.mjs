// Açılış perdesinin üç görünüşü tam çözünürlükte: intro, dünya kurulumu yükleme ekranı,
// oyuna giriş ekranı; ayrıca perde açıkken Space'in yutulması ve "Back" geçişi sınanır.
//   node scripts/ui/hx.mjs --plan scripts/ui/boot-shots.plan.mjs --gpu --no-boot --w 1920 --h 1080 \
//     --server http://127.0.0.1:41971 --out .shots/acilis-film/1920
export default async function plan(hx) {
  const out = {};
  await hx.send('Page.navigate', { url: `${hx.SERVER}/` }).catch(() => {});
  await hx.waitFor(`document.getElementById('boot')?.classList.contains('is-playing') && document.getElementById('boot').classList.contains('fonts')`, 30000);
  await hx.sleep(2700);
  out.intro = await hx.shot('intro');
  // Intro bitip perde kalkarken basılan Space oyuna geçmemeli (boot.guardKeys).
  await hx.key('Space');
  await hx.waitFor(`document.body.classList.contains('menu-open') && document.getElementById('boot').dataset.state === 'done'`, 60000);
  await hx.sleep(2600);
  out.menu = await hx.shot('menu');
  // Dünya kurulumu yükleme ekranı: perde inince, üretim başlamadan önce çekilir.
  await hx.ev(`(() => { const b = document.getElementById('boot'); window.__shotWorld = new Promise((r) => new MutationObserver((m, o) => { if (!b.classList.contains('is-covering') && b.dataset.state === 'load') { o.disconnect(); r(); } }).observe(b, { attributes: true })); document.getElementById('menu-cta').click(); return 1; })()`);
  await hx.sleep(1200);
  out.world = await hx.shot('yukleme-dunya');
  await hx.waitFor(`document.body.classList.contains('picker-open') && document.getElementById('boot').dataset.state === 'done'`, 60000);
  await hx.sleep(800);
  out.picker = await hx.shot('secim');
  // Back: seçimden menüye perdeyle.
  await hx.ev(`document.querySelector('#nation-picker [data-back]')?.click(); 1`);
  await hx.sleep(250);
  out.back = await hx.shot('geri-perde');
  await hx.waitFor(`document.body.classList.contains('menu-open') && document.getElementById('boot').dataset.state === 'done'`, 30000);
  // Tekrar kur ve oyna: giriş ekranı.
  await hx.ev(`document.getElementById('menu-cta').click(); 1`);
  await hx.waitFor(`document.body.classList.contains('picker-open') && document.getElementById('boot').dataset.state === 'done'`, 60000);
  await hx.sleep(600);
  await hx.ev(`document.querySelector('#nation-picker [data-play]').click(); 1`);
  await hx.sleep(700);
  out.enter = await hx.shot('yukleme-giris');
  await hx.waitFor(`!document.body.classList.contains('picker-open') && document.getElementById('boot').dataset.state === 'done'`, 30000);
  await hx.sleep(900);
  out.game = await hx.shot('oyun');
  return out;
}
