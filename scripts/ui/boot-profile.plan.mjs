// "Play"e basıldıktan sonraki donmanın profili (2026-11-29): CPU profili + uzun görevler.
// Soğuk profil; seçim perdesi açılınca profil başlar, oyuncu ülkesiyle oynanır, perde
// kalkıp 3 sn geçince durur. Öz süreye göre en pahalı 25 işlev yazılır.
//   node scripts/ui/hx.mjs --plan scripts/ui/boot-profile.plan.mjs --gpu --no-boot --server http://127.0.0.1:41971
export default async function plan(hx) {
  await hx.send('Page.navigate', { url: `${hx.SERVER}/?seed=${process.env.SEED ?? 'TUR1'}` }).catch(() => {});
  await hx.waitFor('document.body.classList.contains("picker-open") && document.querySelector("#nation-picker [data-play]")', 90000);
  await hx.sleep(1500);
  await hx.ev(`window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) __lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: false }); 1`);
  await hx.send('Profiler.enable');
  await hx.send('Profiler.setSamplingInterval', { interval: 500 });
  await hx.send('Profiler.start');
  const t0 = await hx.ev('performance.now()');
  await hx.ev(`document.querySelector('#nation-picker [data-play]').click(); 1`);
  await hx.waitFor('!document.body.classList.contains("picker-open")', 60000);
  const tClosed = await hx.ev('performance.now()');
  await hx.sleep(3000);
  const { profile } = await hx.send('Profiler.stop');
  const longTasks = await hx.ev('__lt');
  // Öz süre: örnek sayısı × aralık; düğüm kimliği → işlev.
  const byId = new Map(profile.nodes.map((n) => [n.id, n]));
  const self = new Map();
  const dt = profile.timeDeltas ?? [];
  profile.samples.forEach((id, i) => {
    const n = byId.get(id);
    const f = n.callFrame;
    const key = `${f.functionName || '(anon)'} ${f.url.split('/').slice(-2).join('/')}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
  });
  const top = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, ms]) => `${ms.toFixed(0).padStart(6)} ms  ${k}`);
  return { clickToClose: Math.round(tClosed - t0), longTasks: longTasks.filter((x) => x[0] >= t0 - 50).slice(0, 15), top };
}
