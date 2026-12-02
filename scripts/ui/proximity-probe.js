// Yakınlık sondası: bir adın sayısı adın yanında mı, yoksa satırın öbür ucunda mı?
// Kerem 2026-12-02: "bir sayı direkt ismin yanında yazması gerekirken ekranın diğer tarafında".
//   __proximityProbe({ min: 72 }) → { pairs, worst, count }
// Aynı görsel satırda, aynı küçük atada yan yana duran iki metin arasındaki EN GENİŞ BOŞ
// aralık ölçülür. Aradaki resim, çubuk, çerçeveli kutu ve başka metin boşluk sayılmaz: göz
// onları izleyerek karşıya geçer. Sabit sütunlu tabloda değer başlığının altındadır; o çift
// "table" işaretlenir, sayılır ama hata yazılmaz.
(() => {
  const VISUAL = 'img,svg,canvas,video,meter,progress,input,button,.k-meter,.k-pips,.ec-bbar,.ec-flow-bar,.chron-bar,[role="img"],[role="progressbar"]';
  // Grafiğin kendi yazısı (çubuğun içindeki dilim adı, eksen ucu) bir ad-sayı çifti değildir.
  const CHART = '.ec-bar,.ec-marks,.ec-hero .k-body,.pl-bar,.pl-allot,.ec-ftrack-scale,.tech-tree,.ec-chainrow,.k-kpis,.top-stats,.tq-legend,.chron-scrub';

  const shown = (el) => {
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none' || Number(cs.opacity) < 0.05) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  };

  const onTop = (r, el) => {
    const hit = document.elementFromPoint(Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
    return !hit || hit === el || el.contains(hit) || hit.contains(el);
  };

  function texts(root) {
    const out = [];
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const text = n.nodeValue.trim();
      const el = n.parentElement;
      if (!text || !el || /^(SCRIPT|STYLE)$/.test(el.tagName)) continue;
      if (!shown(el)) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      if (r.width < 2 || r.height < 4 || r.left < -2 || r.right > innerWidth + 2 || r.top < 0 || r.bottom > innerHeight) continue;
      if (!onTop(r, el) || el.closest(CHART)) continue;
      out.push({ text, el, l: r.left, r: r.right, t: r.top, b: r.bottom, cy: (r.top + r.bottom) / 2, size: parseFloat(getComputedStyle(el).fontSize) });
    }
    return out;
  }

  const ancestor = (a, b) => { let p = a; while (p && !p.contains(b)) p = p.parentElement; return p; };
  /** Metnin, ortak atanın ALTINDAKİ en geniş çerçeveli kutusu: göz kutunun kenarında durur. */
  function boxEdge(el, row) {
    let box = null;
    for (let p = el; p && p !== row; p = p.parentElement) {
      if (p.tagName === 'BUTTON' || p.getAttribute?.('role') === 'button') { box = p; continue; }
      const cs = getComputedStyle(p);
      if (parseFloat(cs.borderLeftWidth) > 0 && (cs.borderImageSource !== 'none' || (cs.borderLeftStyle !== 'none' && !/, 0\)$|transparent/.test(cs.borderLeftColor)))) box = p;
    }
    return box?.getBoundingClientRect() ?? null;
  }
  const name = (el) => (el.id ? `#${el.id}` : el.tagName.toLowerCase() + [...el.classList].slice(0, 2).map((c) => `.${c}`).join(''));

  /** Satır, kardeşleriyle aynı sütun sayısını tekrarlayan bir tablo satırı mı? */
  /** Yan yana aynı türden kutular (ölçü, başlık sütunu): her birinin kendi adı ve sayısı içindedir. */
  function twinCells(a, b, row) {
    const under = (el) => { let p = el; while (p && p.parentElement !== row) p = p.parentElement; return p; };
    const x = under(a); const y = under(b);
    return !!x && !!y && x !== y && x.tagName === y.tagName && x.className === y.className
      && (/^H[1-6]$/.test(x.tagName) || (x.children.length > 1 && x.children.length === y.children.length));
  }

  function tableLike(row) {
    const p = row.parentElement;
    if (!p) return false;
    if (row.tagName === 'TR' || row.closest('table')) return true;
    const kids = [...p.children].filter((c) => c.classList[0] === row.classList[0] && Math.abs(c.children.length - row.children.length) <= 1);
    return row.children.length >= 3 && kids.length >= 3;
  }

  function probe({ min = 72, root = document.body } = {}) {
    const all = texts(root);
    const visuals = [...root.querySelectorAll(VISUAL)].filter(shown).map((el) => ({ el, r: el.getBoundingClientRect() }));
    const pairs = [];
    for (const a of all) {
      // Sağdaki en yakın metin, aynı çizgide.
      let best = null;
      for (const b of all) {
        if (b === a || b.l < a.r || Math.abs(b.cy - a.cy) > 7) continue;
        if (!best || b.l < best.l) best = b;
      }
      if (!best || best.l - a.r < min) continue;
      const row = ancestor(a.el, best.el);
      if (!row) continue;
      const rr = row.getBoundingClientRect();
      // Ortak ata küçük bir satır olmalı: iki ayrı panelin metinleri çift sayılmaz.
      if (rr.height > 64 || twinCells(a.el, best.el, row)) continue;
      const left = Math.max(a.r, boxEdge(a.el, row)?.right ?? a.r);
      const right = Math.min(best.l, boxEdge(best.el, row)?.left ?? best.l);
      if (right - left < min) continue;
      // Aradaki görseller boşluğu böler; en geniş boş parça ölçülür.
      const blocks = visuals.filter((v) => v.r.right > left && v.r.left < right && v.r.top < a.b && v.r.bottom > a.t
        && !v.el.contains(a.el) && !v.el.contains(best.el) && v.r.width < (right - left) + 4)
        .map((v) => [Math.max(left, v.r.left), Math.min(right, v.r.right)]).sort((x, y) => x[0] - y[0]);
      let cursor = left;
      let gap = 0;
      for (const [s, e] of blocks) { gap = Math.max(gap, s - cursor); cursor = Math.max(cursor, e); }
      gap = Math.max(gap, right - cursor);
      if (gap < min) continue;
      const number = /\d|[+−–-]$|none|—/.test(best.text);
      pairs.push({
        gap: Math.round(gap), left: a.text.slice(0, 34), right: best.text.slice(0, 26), number,
        row: name(row), parent: row.parentElement ? name(row.parentElement) : '', w: Math.round(rr.width),
        table: tableLike(row), at: [Math.round(a.l), Math.round(a.t)], rect: [left, Math.min(a.t, best.t), right, Math.max(a.b, best.b)],
      });
    }
    pairs.sort((x, y) => y.gap - x.gap);
    const bad = pairs.filter((p) => !p.table);
    // Yazı boyu: 12 px altı metin (etiket dışı) okunmaz; ekran başına en küçükler.
    const small = {};
    for (const t of all) if (t.size < 11) { const k = `${name(t.el)} ${t.size}px`; small[k] = (small[k] ?? 0) + 1; }
    return { count: bad.length, tables: pairs.length - bad.length, worst: bad[0]?.gap ?? 0, pairs: bad.slice(0, 40), tableWorst: pairs.filter((p) => p.table).slice(0, 6), small: Object.entries(small).sort((a, b) => b[1] - a[1]).slice(0, 6) };
  }

  window.__proximityProbe = probe;
  window.__proximityMark = (report) => {
    for (const p of report.pairs) {
      const d = document.createElement('div');
      d.className = '__prox';
      const [l, t, r, b] = p.rect;
      Object.assign(d.style, { position: 'fixed', left: `${l}px`, top: `${t}px`, width: `${r - l}px`, height: `${b - t}px`, background: 'rgba(255,0,80,.28)', zIndex: 99999, pointerEvents: 'none', font: '700 11px sans-serif', color: '#fff', textAlign: 'center' });
      d.textContent = `${p.gap}`;
      document.body.append(d);
    }
  };
  window.__proximityUnmark = () => document.querySelectorAll('.__prox').forEach((e) => e.remove());
})();
