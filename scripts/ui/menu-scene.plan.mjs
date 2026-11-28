// Ana menünün Blender sahnesi: resim önce, video oynayınca üstüne erer; menü yazıları okunur.
//   MENU_URL=http://127.0.0.1:41973 node scripts/ui/hx.mjs --plan scripts/ui/menu-scene.plan.mjs \
//     --gpu --no-boot --w 1920 --h 1080 --server http://127.0.0.1:41973 --out .shots/menu
export default async function plan(hx) {
  // Başsız Chrome "hareketi azalt" diye açılabiliyor; menü hareket ayarını oradan okur.
  await hx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] }).catch(() => {});
  const url = process.env.MENU_URL ?? 'http://127.0.0.1:41973';
  await hx.send('Page.navigate', { url: `${url}/` });
  // Menü dünya kurulduktan sonra açılır (main.js): görünene dek bekle.
  await hx.waitFor('document.querySelector("#menu") && !document.querySelector("#menu").classList.contains("hidden")', 90000);
  await hx.sleep(4000);
  const state = await hx.ev(`(() => {
    const v = document.querySelector('#menu .menu-video');
    const art = document.querySelector('#menu-art');
    return {
      theme: document.querySelector('#menu')?.dataset.theme,
      art: art?.getAttribute('src'),
      label: document.querySelector('#menu-scene-label')?.textContent,
      video: v ? { src: v.getAttribute('src'), ready: v.classList.contains('is-ready'), paused: v.paused, t: v.currentTime, w: v.videoWidth, h: v.videoHeight, err: v.error?.code ?? null } : null,
      motion: document.documentElement.dataset.motion,
    };
  })()`);
  await hx.sleep(1500);
  const t2 = await hx.ev(`document.querySelector('#menu .menu-video')?.currentTime ?? null`);
  const shot = await hx.shot(`menu-${hx.W}`);
  // Sonraki sahneye geçince video durur ve gizlenir.
  await hx.ev(`document.querySelector('#menu-scene')?.click(); 1`);
  await hx.sleep(1200);
  const after = await hx.ev(`(() => { const v = document.querySelector('#menu .menu-video'); return { theme: document.querySelector('#menu')?.dataset.theme, video: v ? { ready: v.classList.contains('is-ready'), paused: v.paused, src: v.getAttribute('src') } : null }; })()`);
  return { state, advanced: t2 != null && state.video != null && t2 > state.video.t, t2, after, shot };
}
