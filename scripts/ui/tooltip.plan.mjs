// Bilgi kartı sondası (2026-11-28): üst çubuk, sekme ve kaynak kartlarını açar, kartın
// içindeki ilk altı çizili terime geçip iç kartı açar ve ikisini birlikte çeker.
// Ölçü: iç kart açıldı mı, ekranda mı, üst kartla örtüşüyor mu; kart başına ikon sayısı
// ve ana fikrin kelime sayısı.
//   node scripts/ui/hx.mjs --plan scripts/ui/tooltip.plan.mjs --gpu --w 1536 --h 864 --out .shots/tooltip
export default async function (hx) {
  await hx.weeks(3);
  await hx.ev('game.requestRender && game.requestRender()');
  await hx.sleep(800);

  const rectOf = (sel) => hx.ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
  const cards = () => hx.ev(`[...document.querySelectorAll('.tip-card')].map((c) => { const r = c.getBoundingClientRect();
    const lead = c.querySelector('.tip-lead')?.textContent.trim() ?? '';
    return { depth: c.dataset.depth, cls: c.className, left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom),
      icons: c.querySelectorAll('.tip-ico').length, terms: c.querySelectorAll('.tip-term').length,
      leadWords: lead ? lead.split(/\\s+/).length : 0, lead: lead.slice(0, 160), head: c.querySelector('.tip-head')?.textContent.replace(/\\s+/g, ' ').trim() }; })`);
  const out = {};
  const vw = hx.W;
  const vh = hx.H;

  async function probe(name, sel) {
    await hx.hover(5, vh - 5);
    await hx.ev('window.__hideTips && window.__hideTips()');
    await hx.sleep(400);
    const at = await rectOf(sel);
    if (!at) { out[name] = 'no source'; return; }
    await hx.hover(at.x, at.y);
    await hx.sleep(1100);
    const first = await cards();
    await hx.shot(`${name}-${vw}`);
    // İç karta: kartın içindeki ilk terime, adım adım (gerçek imleç gibi).
    const term = await hx.ev(`(() => { const t = document.querySelector('.tip-card[data-depth="0"] .tip-term');
      if (!t) return null; const r = t.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 30), y: r.top + r.height / 2, text: t.textContent }; })()`);
    let second = null;
    if (term) {
      const steps = 6;
      for (let i = 1; i <= steps; i++) {
        await hx.hover(at.x + (term.x - at.x) * i / steps, at.y + (term.y - at.y) * i / steps);
        await hx.sleep(40);
      }
      await hx.sleep(700);
      second = await cards();
      await hx.shot(`${name}-nested-${vw}`);
    }
    const inner = second?.find((c) => c.depth === '1');
    const outer = second?.find((c) => c.depth === '0');
    out[name] = {
      first,
      term: term?.text ?? null,
      nested: inner ?? null,
      nestedOnScreen: inner ? inner.left >= 0 && inner.top >= 0 && inner.right <= vw && inner.bottom <= vh : null,
      overlap: inner && outer ? !(inner.left >= outer.right || inner.right <= outer.left || inner.top >= outer.bottom || inner.bottom <= outer.top) : null,
      outerKept: Boolean(outer),
    };
  }

  await hx.ev(`(async () => { const m = await import('/src/ui/tooltip.js'); window.__hideTips = m.hideTooltips; window.__tipHtml = m.tooltipHtml; })()`);
  await probe('stability', '[data-tip="stability"]');
  await probe('power', '[data-tip="power"]');
  await probe('output', '[data-tip="topbar-output"]');
  await probe('infamy', '[data-tip="infamy"]');
  await probe('warsupport', '[data-tip="warsupport"]');
  await probe('coal', '[data-tip="resource"][data-tip-arg="COAL"]');
  await probe('tab-budget', '[data-tip="tab"][data-tip-arg="budget"]');
  await probe('manpower', '[data-tip="manpower"]');

  // Bütün sağlayıcıların ana fikri (fare olmadan): kelime sayısı.
  out.leads = await hx.ev(`(() => { const ids = ['output','bills','fund','feed','power','warsupport','ic','stability','infamy','army','manpower',
      'control','culture'];
    const words = (html) => { const d = document.createElement('div'); d.innerHTML = html; const l = d.querySelector('.tip-lead');
      return l ? l.textContent.trim().split(/\\s+/).length : 0; };
    return Object.fromEntries(ids.map((id) => [id, words(window.__tipHtml(id))])); })()`);
  out.defs = await hx.ev(`(async () => { const { TERMS } = await import('/src/ui/tipTerms.js');
    return Object.entries(TERMS).filter(([, t]) => t.text).map(([k, t]) => [k, t.text.replace(/\\[\\[[^|\\]]*\\|?([^\\]]*)\\]\\]/g, '$1').split(/\\s+/).length]); })()`);
  return out;
}
