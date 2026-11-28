// Mühür sesinin düzeyi: tarif çevrimdışı çalınır, tepe ve RMS öteki arayüz sesleriyle kıyaslanır.
//   node scripts/ui/hx.mjs --plan scripts/ui/signature-sound.plan.mjs --no-boot
export default async function plan(hx) {
  await hx.send('Page.navigate', { url: 'http://127.0.0.1:41972/' });
  await hx.sleep(4000);
  return hx.ev(`(async () => {
    const m = await import('/src/ui/uiSound.js');
    const out = {};
    for (const name of ['click', 'confirm', 'stamp', 'deny']) {
      const d = await m.renderSound(name);
      let peak = 0; let sum = 0;
      for (const v of d) { peak = Math.max(peak, Math.abs(v)); sum += v * v; }
      out[name] = { peak: +peak.toFixed(3), rms: +Math.sqrt(sum / d.length).toFixed(4), ms: Math.round(d.length / 48) };
    }
    return out;
  })()`);
}
