// KOD EFEKTİ SONDASI (2026-11-29, Kerem: "efektlerin kodla olması aşırı AI hissi veriyor,
// paint hissi devam ediyor, web oyunu gibi"). Görünür her öğenin HESAPLANMIŞ stiline bakar:
// CSS gradyanı, kutu gölgesi, düz renk çizgi (resimsiz kenarlık), yazı gölgesi. Bulguyu
// sınıf imzasına göre toplar ve ekranda kapladığı alana göre sıralar: önce en çok görünen.
// Resimle gelen malzeme (border-image, url() zemin) bulgu sayılmaz.
//   __codeFxProbe() → { total, rows: [{ sig, n, area, kinds }] }
(() => {
  const sigOf = (el) => {
    const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter((c) => c && !/^(on|active|sel|is-|hidden)/.test(c)).slice(0, 2).join('.') : '';
    return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${cls ? `.${cls}` : ''}`;
  };
  const visible = (el, r) => r.width >= 4 && r.height >= 4 && r.bottom > 0 && r.right > 0
    && r.top < innerHeight && r.left < innerWidth;
  window.__codeFxProbe = () => {
    const rows = new Map();
    for (const el of document.querySelectorAll('body *')) {
      if (el.closest('canvas, svg, #map-living')) continue;
      const r = el.getBoundingClientRect();
      if (!visible(el, r)) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || Number(cs.opacity) < 0.05) continue;
      const kinds = [];
      const bg = cs.backgroundImage;
      if (bg && bg.includes('gradient(') && !bg.includes('url(')) kinds.push('gradyan');
      if (cs.boxShadow && cs.boxShadow !== 'none') kinds.push('gölge');
      const hasImgBorder = cs.borderImageSource && cs.borderImageSource !== 'none';
      const bw = ['Top', 'Right', 'Bottom', 'Left'].some((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== 'none'
        && !/rgba\(\d+, \d+, \d+, 0\)|transparent/.test(cs[`border${s}Color`]));
      if (bw && !hasImgBorder) kinds.push('çizgi');
      if (cs.textShadow && cs.textShadow !== 'none' && el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) kinds.push('yazı-gölgesi');
      if (!kinds.length) continue;
      const sig = sigOf(el);
      const row = rows.get(sig) ?? { sig, n: 0, area: 0, kinds: {} };
      row.n += 1;
      row.area += Math.round(r.width * r.height);
      for (const k of kinds) row.kinds[k] = (row.kinds[k] ?? 0) + 1;
      rows.set(sig, row);
    }
    const list = [...rows.values()].sort((a, b) => b.area - a.area);
    return { total: list.reduce((s, r) => s + r.n, 0), rows: list };
  };
})();
