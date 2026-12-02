// Parti programı ekranı (F1, TASARIM §20): gerçek arayüzde açılır, bir kademe alınır,
// yerleşim sondası çalışır, ekran görüntüsü alınır.
//   PORT=41977 node scripts/dev-server.mjs
//   node scripts/ui/hx.mjs --plan scripts/ui/programme.plan.mjs --server http://localhost:41977 --w 1366 --h 768 --out .shots/program
import { join } from 'node:path';

export default async function plan(hx) {
  await hx.sleep(2500);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  // Biraz tarih: ağaçta alınmış, uyuyan ve yasalaşmış düğüm görünsün.
  await hx.weeks(Number(process.env.PRG_WEEKS ?? 2));
  const setup = await hx.ev(`(async () => {
    const p = await import('/src/game/programme.js');
    const me = game.world.nations[game.turns.playerNation];
    const scene = '${process.env.PRG_SCENE ?? 'fresh'}';
    if (scene === 'history') {
      // Liberaller bir dönem yönetmiş, sonra muhafazakârlar dönmüş.
      const prog = me.politics.programme ??= { bank: {}, ranks: {} };
      Object.assign(prog.ranks, { joint_stock: 3, free_press: 2, stock_exchange: 1, free_ports: 2,
        royal_chancery: 3, established_church: 2, officer_caste: 1, gendarmerie: 3, old_families: 2, imperial_schools: 2, crown_council: 1 });
      prog.bank.conservative = 2.4; prog.bank.liberal = 0.6;
    }
    return { ruling: me.politics.ruling, view: p.programmeView(game.world, me).sections.map((s) => [s.id, s.spent, s.bank.toFixed(2)]) };
  })()`);
  // Oyuncunun yolu: F1.
  await hx.key('F1');
  await hx.sleep(900);
  const before = await hx.ev(`[...document.querySelectorAll('.prg-node.is-open')].map((b) => b.dataset.prgNode)`);
  // Gerçek tık: ilk alınabilir düğümü seç, incelemedeki Adopt'a bas (tık yalnız seçer).
  let adopted = null;
  if (before.length) {
    const rect = await hx.ev(`(() => { const r = document.querySelector('.prg-node.is-open .prg-ico').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    await hx.click(rect[0], rect[1]);
    await hx.sleep(300);
    const adopt = await hx.ev(`(() => { const b = document.querySelector('[data-prg-adopt="${before[0]}"]'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
    if (adopt) { await hx.click(adopt[0], adopt[1]); await hx.sleep(400); }
    adopted = await hx.ev(`(() => { const b = document.querySelector('.prg-node[data-prg-node="${before[0]}"]'); return b ? b.querySelector('.prg-rank').textContent : null; })()`);
  }
  // İnceleme: kilitli bir düğümü seç (üstüne gelmek incelemeyi değiştirmez).
  const locked = await hx.ev(`(() => { const b = document.querySelector('.prg-sec.is-governing .prg-node.is-locked .prg-ico'); if (!b) return null; const r = b.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  if (locked) { await hx.click(locked[0], locked[1]); await hx.sleep(300); }
  const inspector = await hx.ev(`document.querySelector('[data-prg-inspector] h3')?.textContent`);
  const layout = await hx.ev('typeof __layoutProbe === "function" ? __layoutProbe() : null');
  const metrics = await hx.ev(`(() => {
    const body = document.querySelector('#screen-body');
    const tree = document.querySelector('.prg-tree')?.getBoundingClientRect();
    const scr = document.querySelector('#screen')?.getBoundingClientRect();
    const broken = [...document.querySelectorAll('.prg-screen img')].filter((i) => i.complete && !i.naturalWidth).map((i) => i.getAttribute('src'));
    return { treeW: tree?.width, treeH: tree?.height, screenH: scr?.height, bodyScroll: body ? [body.scrollHeight, body.clientHeight] : null,
      viewport: [innerWidth, innerHeight], broken: [...new Set(broken)].slice(0, 8), brokenCount: broken.length };
  })()`);
  await hx.shot(`programme-${hx.W}`);
  return { setup, before: before.length, adopted, inspector, metrics, layout };
}
