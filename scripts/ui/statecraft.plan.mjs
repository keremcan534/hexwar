// §21 diplomasi seçenekleri gerçek arayüzde (TASARIM §21).
//   PORT=41907 node scripts/dev-server.mjs
//   node scripts/ui/hx.mjs --plan scripts/ui/statecraft.plan.mjs --server http://localhost:41907 --w 1366 --h 768 --out .shots/statecraft
// Oyuncu bir komşusunun dosyasını açar (yeni kat: Trade & aid / Intrigue & land),
// ticaret antlaşması ve silah ödüncü tıklar, masanın taahhüt listesini açar.
// Ölçülen: layout-probe bulguları, dosyanın ve şeridin yüksekliği, kutu sayısı.
import { join } from 'node:path';

export default async function plan(hx) {
  await hx.sleep(3000);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  const setup = await hx.ev(`(async () => {
    const d = await import('/src/game/diplomacy.js');
    const t = await import('/src/game/treasury.js');
    const w = game.world; const me = w.nations[game.turns.playerNation];
    me.power = 400;
    t.settle(me, 'grant', 3000);
    const contacts = w.contacts ?? d.computeContacts(w);
    const near = w.nations.filter((n) => n.alive && n.id !== me.id && (contacts[me.id]?.[n.id] ?? 0) > 0)
      .sort((a, b) => (contacts[me.id][b.id] - contacts[me.id][a.id]) || a.id - b.id);
    // İkinci komşu üçüncü biriyle savaşta: arabuluculuk ve silah kutusu görünsün.
    const target = near[0];
    const other = near[1] ?? near[0];
    const third = w.nations.find((n) => n.alive && n.id !== me.id && n.id !== other.id && (contacts[other.id]?.[n.id] ?? 0) > 0 && !d.atWar(w, other.id, n.id));
    if (third) { third.power = 300; d.declareWarNow(game, third.id, other.id, {}); const rec = d.relation(w, third.id, other.id); if (rec) rec.since = game.turns.turn - 60; }
    return { me: me.id, target: target.id, other: other.id, third: third?.id ?? null, war: third ? d.atWar(w, third.id, other.id) : false };
  })()`);
  const measure = () => hx.ev(`(() => {
    const dsr = document.querySelector('.screen[data-screen="dossier"]') ?? document.querySelector('.dsr')?.closest('.screen');
    const acts = [...document.querySelectorAll('.dsr-dip .dsr-act')];
    const body = dsr?.querySelector('.screen-body, .k-body, .body') ?? dsr;
    return {
      tiles: acts.length,
      second: !!document.querySelector('.dsr-acts-h2'),
      labels: acts.map((b) => b.querySelector('.dsr-txt b span')?.textContent.trim()).filter(Boolean),
      screenH: dsr ? Math.round(dsr.getBoundingClientRect().height) : null,
      scrollH: body ? body.scrollHeight : null, clientH: body ? body.clientHeight : null,
      brokenImg: [...document.querySelectorAll('.dsr img')].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.alt),
      probe: typeof __layoutProbe === 'function' ? __layoutProbe() : null,
    };
  })()`);
  const out = { setup };
  // 1) Dosya: hedef komşu.
  await hx.ev(`game.emit('nation', ${setup.target})`);
  await hx.sleep(900);
  out.dossier = await measure();
  await hx.shot('dossier-target');
  // 2) Savaştaki komşunun dosyası: arabuluculuk, silah.
  await hx.ev(`game.emit('nation', ${setup.other})`);
  await hx.sleep(900);
  out.dossierWar = await measure();
  await hx.shot('dossier-war');
  // 3) Tıklama: ticaret antlaşması (hedefte) ve silah ödüncü (savaştakine).
  const click = async (act) => {
    const ok = await hx.ev(`(() => { const b = document.querySelector('[data-dip-act="${act}"]:not([disabled])'); if (!b) return false; b.click(); return true; })()`);
    await hx.sleep(500);
    return ok;
  };
  out.clickArms = await click('arms-lend');
  await hx.ev(`game.emit('nation', ${setup.target})`);
  await hx.sleep(700);
  out.clickTrade = await click('trade');
  out.afterTrade = await measure();
  await hx.shot('dossier-after');
  // 4) Masa (P): seçili şerit ve taahhüt listesi.
  await hx.key('Escape');
  await hx.sleep(300);
  await hx.key('p');
  await hx.sleep(900);
  out.desk = await hx.ev(`(() => {
    const strip = document.querySelector('.dip-strip');
    return { strip: strip ? Math.round(strip.getBoundingClientRect().height) : null,
      tiles: strip ? strip.querySelectorAll('.dsr-act').length : 0,
      probe: typeof __layoutProbe === 'function' ? __layoutProbe() : null };
  })()`);
  await hx.shot('desk');
  await hx.ev(`(() => { const b = document.querySelector('[data-dip-expand="commit"]'); b?.click(); return !!b; })()`);
  await hx.sleep(700);
  out.commit = await hx.ev(`(() => ({
    sections: [...document.querySelectorAll('.dip-commit .dip-csec h4')].map((h) => h.textContent.trim()),
    probe: typeof __layoutProbe === 'function' ? __layoutProbe() : null,
  }))()`);
  await hx.shot('desk-commitments');
  // 5) Masadaki §21 kayıtları: ticaret teklifi, satın alma teklifi, boyun eğme talebi.
  out.requests = await hx.ev(`(async () => {
    const r = await import('/src/game/relations.js');
    const w = game.world; const me = game.turns.playerNation; const T = game.turns.turn;
    const others = w.nations.filter((n) => n.alive && n.id !== me).map((n) => n.id);
    const prov = w.provinces.find((p) => p.owner === me && p.econ && p.center && p.id !== w.nations[me].capital?.provinceId);
    r.pushProposal(w, { treaty: 'TRADE', from: others[0], to: me }, T);
    r.pushProposal(w, { treaty: 'PURCHASE', from: others[1], to: me, province: prov.id, price: 420 }, T);
    r.pushPending(w, { kind: 'submission', from: others[2], to: me, turn: T, expires: T + 4, answer: null });
    game.emit('diplomacy');
    return (w.diplo.pending ?? []).length;
  })()`);
  await hx.ev(`(() => { const b = document.querySelector('[data-dip-expand=""]'); b?.click(); })()`);
  await hx.sleep(900);
  out.desk2 = await hx.ev(`(() => ({
    requests: [...document.querySelectorAll('.dip-req b')].map((b) => b.textContent.trim()),
    buttons: [...document.querySelectorAll('.dip-req-acts button')].map((b) => b.textContent.trim()),
    probe: typeof __layoutProbe === 'function' ? __layoutProbe() : null,
  }))()`);
  await hx.shot('desk-requests');
  return out;
}
