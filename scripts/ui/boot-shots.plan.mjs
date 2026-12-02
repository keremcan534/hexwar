// Açılış perdesinin görünüşleri tam çözünürlükte: ilk boyamadaki perde, menü, dünya kurulumu
// yükleme ekranı, oyuna giriş ekranı; ayrıca perde açıkken Space'in yutulması ve "Back"
// geçişi sınanır. İmza masası (ui/signature.js) Esc ile varsayılan mührü basıp geçer.
//   node scripts/ui/hx.mjs --plan scripts/ui/boot-shots.plan.mjs --gpu --no-boot --w 1920 --h 1080 \
//     --server http://127.0.0.1:41971 --out .shots/acilis-film/1920
export default async function plan(hx) {
  const out = {};
  const bootState = `(document.getElementById('boot')?.dataset.state ?? 'done')`;
  const menuReady = `document.body.classList.contains('menu-open') && ${bootState} === 'done'`;
  const pickerReady = `document.body.classList.contains('picker-open') && ${bootState} === 'done'`;
  // Yükleme görünümü: perde inmiş (is-covering bitmiş) ve fotoğraf çözülmüş.
  const loadShown = `${bootState} === 'load' && !document.getElementById('boot').classList.contains('is-covering')
    && document.querySelector('#boot .boot-photo')?.complete`;
  await hx.send('Page.navigate', { url: `${hx.SERVER}/` }).catch(() => {});
  // Perde denetçisi koşup oyun nesnesi kurulurken: perde hâlâ ekranda.
  await hx.waitFor(`window.game && ${bootState} !== 'done'`, 30000);
  out.first = await hx.shot('acilis');
  out.firstState = await hx.ev(bootState);
  // Perde açıkken basılan Space, perde kalkınca odaktaki "Begin Campaign"e düşmemeli (boot.guardKeys).
  await hx.key('Space');
  await hx.waitFor(menuReady, 60000);
  await hx.sleep(2600);
  out.menu = await hx.shot('menu');
  out.spaceSwallowed = await hx.ev(`!document.body.classList.contains('picker-open')`);
  // Dünya kurulumu yükleme ekranı.
  await hx.ev(`document.getElementById('menu-cta').click(); 1`);
  await hx.waitFor(loadShown, 15000).catch(() => {});
  await hx.sleep(500);
  out.world = await hx.shot('yukleme-dunya');
  await hx.waitFor(pickerReady, 60000);
  await hx.sleep(800);
  out.picker = await hx.shot('secim');
  // Back: seçimden menüye perdeyle.
  await hx.ev(`document.querySelector('#nation-picker [data-back]')?.click(); 1`);
  await hx.sleep(250);
  out.back = await hx.shot('geri-perde');
  await hx.waitFor(menuReady, 30000);
  // Tekrar kur ve oyna: imza masası, sonra giriş ekranı.
  await hx.ev(`document.getElementById('menu-cta').click(); 1`);
  await hx.waitFor(pickerReady, 60000);
  await hx.sleep(600);
  await hx.ev(`document.querySelector('#nation-picker [data-play]').click(); 1`);
  if (await hx.waitFor(`document.querySelector('.sig-layer')`, 15000).catch(() => false)) {
    await hx.sleep(900);
    await hx.key('Escape');
  }
  await hx.waitFor(loadShown, 15000).catch(() => {});
  await hx.sleep(400);
  out.enter = await hx.shot('yukleme-giris');
  await hx.waitFor(`!document.body.classList.contains('picker-open') && ${bootState} === 'done'`, 30000);
  await hx.sleep(900);
  out.game = await hx.shot('oyun');
  return out;
}
