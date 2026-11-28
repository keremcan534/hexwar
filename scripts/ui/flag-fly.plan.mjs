// Künye bayrağı (flagWave 'fly'): sol üst yakın çekim iki ayrı anda, savaşta, ayrıca
// farklı desenli ulus bayraklarından bir galeri (düz, çizgili, armalı) koyu künye zemininde.
//   node scripts/ui/hx.mjs --plan scripts/ui/flag-fly.plan.mjs --gpu --w 1920 --h 1080 --seed VITRIN7 --out .shots/bayrak
import { join } from 'node:path';

export default async function plan(hx) {
  const out = { shots: [] };
  const W = hx.W;
  await hx.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await hx.sleep(5500);
  await hx.inject(join(hx.probes, 'layout-probe.js'));
  await hx.ev(`(() => { for (let i = 0; i < 8; i++) document.querySelector('.event-card [data-later]')?.click(); game.living?.setTimeOfDay?.('day'); return 1; })()`);
  out.state = await hx.ev(`(() => { const c = document.querySelector('#top-flag canvas'); const f = c && c.__flag; return { style: f?.style, w: c?.width, h: c?.height, cssW: c?.style.width, cssH: c?.style.height, mt: c?.style.marginTop }; })()`);
  const corner = { x: 0, y: 0, width: Math.min(560, W / 3), height: 200 };
  await hx.sleep(1200);
  out.shots.push(await hx.shot(`${W}-kunye-a`, corner, 2));
  await hx.sleep(1100);
  out.shots.push(await hx.shot(`${W}-kunye-b`, corner, 2));
  out.layout = await hx.ev('(() => { const r = __layoutProbe(); return { unreachable: r.unreachable.length, offscreen: r.offscreen.length }; })()');

  // Galeri: desen çeşitliliği için bayrak tarifine göre seçilen ulusların künye bayrağı.
  out.gallery = await hx.ev(`(async () => {
    const m = await import('/src/render/flagWave.js');
    const nations = game.world.nations.filter((n) => n.alive && n.flag);
    const pick = [];
    const seen = new Set();
    for (const n of nations) {
      const key = n.flag.pattern + (n.flag.emblem ? '+e' : '') + (n.flag.shield ? '+s' : '');
      if (seen.has(key)) continue;
      seen.add(key); pick.push(n);
      if (pick.length >= 6) break;
    }
    const wrap = document.createElement('div');
    wrap.id = 'fly-gallery';
    wrap.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#141b20;display:grid;grid-template-columns:repeat(3,1fr);gap:20px;padding:40px 30px;align-content:start;';
    document.body.appendChild(wrap);
    for (const n of pick) {
      const cell = document.createElement('div');
      cell.style.cssText = 'position:relative;height:260px;';
      const host = document.createElement('span');
      host.style.cssText = 'position:absolute;left:30px;top:40px;width:176px;height:116px;display:block;filter:drop-shadow(4px 6px 6px rgba(0,0,0,.55));';
      cell.appendChild(host);
      const label = document.createElement('small');
      label.textContent = n.name + ' · ' + n.flag.pattern;
      label.style.cssText = 'position:absolute;left:30px;top:4px;color:#ccc;font:12px sans-serif';
      cell.appendChild(label);
      wrap.appendChild(cell);
      m.mountFlag(host, n, 176, 116, 'fly', { war: pick.indexOf(n) >= 4 });
    }
    return pick.map((n) => n.name + ':' + n.flag.pattern);
  })()`);
  await hx.sleep(2500);
  out.shots.push(await hx.shot(`${W}-galeri`, { x: 0, y: 0, width: Math.min(W, 1400), height: 620 }, 1));
  await hx.ev(`document.getElementById('fly-gallery')?.remove(); 1`);

  // Savaş: komşuya savaş, künye savaş biçimine geçer.
  out.war = await hx.ev(`(async () => {
    const d = await import('/src/game/diplomacy.js');
    const v = await import('/src/game/diplomacyView.js');
    const me = game.world.nations[game.turns.playerNation];
    me.power = 999;
    const row = v.diplomacyView(game.world, me).rows.find((r) => r.neighbour);
    return d.declareWarNow(game, me.id, row.id, { manual: true });
  })()`).catch((e) => String(e));
  await hx.weeks(1);
  await hx.ev(`(() => { for (let i = 0; i < 8; i++) document.querySelector('.event-card [data-later]')?.click(); return 1; })()`);
  await hx.sleep(1500);
  out.shots.push(await hx.shot(`${W}-kunye-savas`, corner, 2));
  out.console = hx.consoleLog.slice(0, 8);
  return out;
}
