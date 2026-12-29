/* Núcleo: utilidades, proyecciones, colores, gráficos y descargas */
'use strict';
window.SED = window.SED || {};
(function (S) {
  const R = 6378137;
  S.R = R;

  /* ---------- utilidades ---------- */
  S.$ = id => document.getElementById(id);
  S.esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  S.fmt = (v, d = 2) => (v == null || !isFinite(v)) ? '—' : Number(v).toLocaleString('es-PE', { minimumFractionDigits: d, maximumFractionDigits: d });
  S.fmtInt = v => (v == null || !isFinite(v)) ? '—' : Math.round(v).toLocaleString('es-PE');
  S.sleep = ms => new Promise(r => setTimeout(r, ms));
  S.clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  S.num = (v, def = NaN) => { if (v === '' || v == null) return def; const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : def; };
  S.today = () => { const d = new Date(); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`; };

  /* ---------- carga diferida de librerías ---------- */
  const loaded = {};
  S.need = (...files) => Promise.all(files.map(f => loaded[f] || (loaded[f] = new Promise((res, rej) => {
    const sc = document.createElement('script'); sc.src = 'vendor/' + f; sc.onload = res; sc.onerror = () => { delete loaded[f]; rej(new Error('No se pudo cargar ' + f)); }; document.head.appendChild(sc);
  }))));

  /* ---------- avisos ---------- */
  S.toast = (msg, kind = 'info', ms = 4500) => {
    const box = S.$('toasts'); if (!box) return;
    const el = document.createElement('div');
    el.className = 'toast ' + kind; el.textContent = msg;
    box.appendChild(el);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 400); }, ms);
  };
  S.busy = (msg, frac) => {
    const b = S.$('busy');
    if (msg == null) { b.hidden = true; return; }
    b.hidden = false;
    S.$('busyMsg').textContent = msg;
    const bar = S.$('busyBar');
    if (frac == null) { bar.style.width = '100%'; bar.classList.add('indet'); }
    else { bar.classList.remove('indet'); bar.style.width = (S.clamp(frac, 0, 1) * 100).toFixed(1) + '%'; }
  };

  /* ---------- diálogo ---------- */
  S.dialog = (title, html, buttons = [{ label: 'Cerrar' }]) => new Promise(res => {
    const d = S.$('dlg');
    S.$('dlgTitle').textContent = title;
    S.$('dlgBody').innerHTML = html;
    const foot = S.$('dlgFoot'); foot.innerHTML = '';
    buttons.forEach((b, i) => {
      const bt = document.createElement('button');
      bt.className = b.primary ? 'btn primary' : 'btn';
      bt.textContent = b.label;
      bt.onclick = () => { const v = b.value !== undefined ? b.value : i; if (b.onClick && b.onClick() === false) return; d.hidden = true; res(v); };
      foot.appendChild(bt);
    });
    S.$('dlgClose').onclick = () => { d.hidden = true; res(null); };
    d.hidden = false;
  });

  /* ---------- descargas (sitio propio o dentro de Claude) ---------- */
  let dl = null, dlTried = false;
  async function claudeDownloads() {
    if (dlTried) return dl; dlTried = true;
    try { if (window.claude && window.claude.use) dl = await Promise.race([window.claude.use('downloads'), S.sleep(4000).then(() => null)]); } catch (e) { dl = null; }
    return dl;
  }
  S.download = async (filename, data, mime = 'application/octet-stream') => {
    const blob = data instanceof Blob ? data : new Blob([data], { type: mime });
    const d = window.claude ? await claudeDownloads() : null;
    if (d) {
      try { await d.save({ filename, data: blob }); S.toast('Archivo listo: ' + filename, 'ok'); return; }
      catch (e) {
        if (e && e.code === 'rejected_extension') {
          const alt = filename.replace(/\.[^.]+$/, '') + '.zip';
          try { await d.save({ filename: alt, data: blob }); S.toast('Guardado como ' + alt + ' (renómbralo a .kmz para Google Earth)', 'ok', 8000); return; } catch (e2) { }
        }
        if (e && e.code === 'declined') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = filename;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    S.toast('Descarga iniciada: ' + filename, 'ok');
  };

  /* ---------- proyecciones ---------- */
  S.merc = {
    fromLL: (lat, lon) => [R * lon * Math.PI / 180, R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360))],
    toLL: (x, y) => [(2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI, x / R * 180 / Math.PI]
  };
  // Sistemas de referencia frecuentes en el Perú
  S.CRS = {
    'WGS84-17S': '+proj=utm +zone=17 +south +datum=WGS84 +units=m +no_defs',
    'WGS84-18S': '+proj=utm +zone=18 +south +datum=WGS84 +units=m +no_defs',
    'WGS84-19S': '+proj=utm +zone=19 +south +datum=WGS84 +units=m +no_defs',
    'PSAD56-17S': '+proj=utm +zone=17 +south +ellps=intl +towgs84=-288,175,-376,0,0,0,0 +units=m +no_defs',
    'PSAD56-18S': '+proj=utm +zone=18 +south +ellps=intl +towgs84=-288,175,-376,0,0,0,0 +units=m +no_defs',
    'PSAD56-19S': '+proj=utm +zone=19 +south +ellps=intl +towgs84=-288,175,-376,0,0,0,0 +units=m +no_defs',
    'GEO': '+proj=longlat +datum=WGS84 +no_defs'
  };
  S.CRS_NAMES = {
    'WGS84-17S': 'WGS 84 / UTM 17S (EPSG 32717)', 'WGS84-18S': 'WGS 84 / UTM 18S (EPSG 32718)', 'WGS84-19S': 'WGS 84 / UTM 19S (EPSG 32719)',
    'PSAD56-17S': 'PSAD 56 / UTM 17S (EPSG 24877)', 'PSAD56-18S': 'PSAD 56 / UTM 18S (EPSG 24878)', 'PSAD56-19S': 'PSAD 56 / UTM 19S (EPSG 24879)',
    'GEO': 'Geográficas WGS 84 (EPSG 4326)'
  };
  S.epsgToProj = code => {
    code = +code;
    if (code === 4326) return S.CRS.GEO;
    if (code >= 32601 && code <= 32660) return `+proj=utm +zone=${code - 32600} +datum=WGS84 +units=m +no_defs`;
    if (code >= 32701 && code <= 32760) return `+proj=utm +zone=${code - 32700} +south +datum=WGS84 +units=m +no_defs`;
    if (code >= 24877 && code <= 24882) return `+proj=utm +zone=${code - 24860} +south +ellps=intl +towgs84=-288,175,-376,0,0,0,0 +units=m +no_defs`;
    if (code >= 24817 && code <= 24822) return `+proj=utm +zone=${code - 24800} +ellps=intl +towgs84=-288,175,-376,0,0,0,0 +units=m +no_defs`;
    if (code === 3857 || code === 900913) return '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs';
    return null;
  };
  S.utmZone = lon => Math.floor((lon + 180) / 6) + 1;
  S.utmProj = (lat, lon) => `+proj=utm +zone=${S.utmZone(lon)}${lat < 0 ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;
  S.toUTM = (lat, lon) => {
    const p = S.utmProj(lat, lon);
    const [e, n] = proj4(S.CRS.GEO, p, [lon, lat]);
    return { e, n, zone: S.utmZone(lon) + (lat < 0 ? 'S' : 'N') };
  };

  /* ---------- colores ---------- */
  const lerp = (a, b, t) => a + (b - a) * t;
  S.ramp = stops => t => {
    t = S.clamp(t, 0, 1);
    for (let i = 1; i < stops.length; i++) {
      if (t <= stops[i][0]) {
        const [t0, c0] = stops[i - 1], [t1, c1] = stops[i];
        const u = (t - t0) / (t1 - t0 || 1);
        return [lerp(c0[0], c1[0], u), lerp(c0[1], c1[1], u), lerp(c0[2], c1[2], u)];
      }
    }
    return stops[stops.length - 1][1];
  };
  S.ramps = {
    terrain: S.ramp([[0, [46, 110, 84]], [0.25, [126, 160, 92]], [0.45, [214, 197, 126]], [0.65, [176, 122, 78]], [0.85, [140, 112, 102]], [1, [250, 250, 252]]]),
    depth: S.ramp([[0, [205, 236, 247]], [0.3, [94, 180, 222]], [0.65, [24, 102, 179]], [1, [10, 33, 92]]]),
    vel: S.ramp([[0, [0, 0, 160]], [0.12, [0, 40, 255]], [0.35, [0, 220, 255]], [0.5, [60, 255, 160]], [0.65, [240, 255, 0]], [0.85, [255, 90, 0]], [1, [170, 0, 0]]]), // escala arcoíris de los visores CFD
    div: S.ramp([[0, [178, 24, 43]], [0.25, [239, 138, 98]], [0.5, [247, 247, 247]], [0.75, [194, 165, 107]], [1, [120, 72, 20]]]),
    erosion: S.ramp([[0, [255, 255, 212]], [0.25, [254, 217, 142]], [0.5, [254, 153, 41]], [0.75, [217, 95, 14]], [1, [153, 52, 4]]])
  };
  S.palette = ['#c0392b', '#2e86c1', '#d4a017', '#27ae60', '#8e44ad', '#e67e22', '#16a085', '#7f8c8d', '#e84393', '#2c3e50', '#a04000', '#1abc9c'];

  /* ---------- gráficos SVG simples ---------- */
  const svgNS = 'http://www.w3.org/2000/svg';
  function niceTicks(min, max, n = 5) {
    if (!isFinite(min) || !isFinite(max)) return [0, 1];
    if (min === max) { min -= 1; max += 1; }
    const span = max - min, step0 = span / n, mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => span / s <= n) || 10 * mag;
    const t = []; for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) t.push(+v.toPrecision(12));
    return t;
  }
  S.niceTicks = niceTicks;
  const tf = v => Math.abs(v) >= 1e5 ? v.toExponential(1) : (+v.toPrecision(6)).toLocaleString('es-PE');

  // series: [{name, color, pts:[[x,y]...], dash}]
  S.lineChart = (el, series, o = {}) => {
    const W = el.clientWidth || 420, H = o.h || 230, m = { l: 58, r: 14, t: 14, b: 40 };
    let xs = [], ys = [];
    series.forEach(s => s.pts.forEach(p => { if (isFinite(p[0]) && isFinite(p[1])) { xs.push(p[0]); ys.push(p[1]); } }));
    if (!xs.length) { el.innerHTML = '<p class="muted small">Sin datos para graficar.</p>'; return; }
    let x0 = o.xmin ?? Math.min(...xs), x1 = o.xmax ?? Math.max(...xs), y0 = o.ymin ?? Math.min(...ys), y1 = o.ymax ?? Math.max(...ys);
    if (o.y0zero) y0 = Math.min(0, y0);
    const xt = niceTicks(x0, x1, o.xticks || 6), yt = niceTicks(y0, y1, 5);
    x0 = Math.min(x0, xt[0]); x1 = Math.max(x1, xt[xt.length - 1]); y0 = Math.min(y0, yt[0]); y1 = Math.max(y1, yt[yt.length - 1]);
    const X = v => m.l + (v - x0) / (x1 - x0 || 1) * (W - m.l - m.r), Y = v => H - m.b - (v - y0) / (y1 - y0 || 1) * (H - m.t - m.b);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" class="chart" role="img">`;
    yt.forEach(v => s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="grid" stroke="#efe6e7"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#6f5e61" font-size="11" font-family="Inter,Arial,sans-serif">${tf(v)}</text>`);
    xt.forEach(v => s += `<text x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle" fill="#6f5e61" font-size="11" font-family="Inter,Arial,sans-serif">${o.xfmt ? o.xfmt(v) : tf(v)}</text>`);
    if (o.xlab) s += `<text x="${(W + m.l) / 2}" y="${H - 6}" text-anchor="middle" class="lab" fill="#2a1a1d" font-size="12" font-family="Inter,Arial,sans-serif">${S.esc(o.xlab)}</text>`;
    if (o.ylab) s += `<text transform="translate(13 ${(H - m.b + m.t) / 2}) rotate(-90)" text-anchor="middle" class="lab" fill="#2a1a1d" font-size="12" font-family="Inter,Arial,sans-serif">${S.esc(o.ylab)}</text>`;
    if (o.vline != null) s += `<line x1="${X(o.vline)}" x2="${X(o.vline)}" y1="${m.t}" y2="${H - m.b}" class="vline" stroke="#8f2236" stroke-dasharray="4 3"/>`;
    series.forEach(se => {
      const d = se.pts.filter(p => isFinite(p[1])).map((p, i) => (i ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join('');
      s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="${se.w || 2.2}" ${se.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
      if (se.dots) se.pts.forEach(p => s += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="3.2" fill="${se.color}"/>`);
    });
    s += '</svg>';
    if (series.length > 1 || o.legend) s += '<div class="legend">' + series.map(se => `<span><i style="background:${se.color}"></i>${S.esc(se.name)}</span>`).join('') + '</div>';
    el.innerHTML = s;
  };

  // corte (sección) con rellenos: terreno, sedimento depositado, concreto y agua. D = {d, nat, bed, bed0, eta, cTop, cBot}
  S.sectionChart = (el, D, o = {}) => {
    const W = el.clientWidth || 420, H = o.h || 230, m = { l: 58, r: 14, t: 12, b: 40 }, n = D.d.length;
    if (n < 2) { el.innerHTML = '<p class="muted small">Sin datos.</p>'; return; }
    let y0 = Infinity, y1 = -Infinity; for (let k = 0; k < n; k++) for (const v of [D.bed[k], D.bed0[k], D.eta[k], D.cTop[k]]) if (isFinite(v)) { y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    const pad = Math.max(0.5, (y1 - y0) * 0.12); y0 -= pad; y1 += pad * 0.6;
    const x0 = D.d[0], x1 = D.d[n - 1], xt = niceTicks(x0, x1, 6), yt = niceTicks(y0, y1, 5);
    const X = v => m.l + (v - x0) / (x1 - x0 || 1) * (W - m.l - m.r), Y = v => H - m.b - (S.clamp(v, y0, y1) - y0) / (y1 - y0 || 1) * (H - m.t - m.b), yb = H - m.b;
    const poly = (top, bot, ok) => { let out = '', seg = []; const flush = () => { if (seg.length > 1) out += 'M' + seg.map(k => X(D.d[k]).toFixed(1) + ' ' + Y(top[k]).toFixed(1)).join('L') + 'L' + seg.slice().reverse().map(k => X(D.d[k]).toFixed(1) + ' ' + (bot ? Y(bot[k]) : yb).toFixed(1)).join('L') + 'Z'; seg = []; };
      for (let k = 0; k < n; k++) { if (ok(k)) seg.push(k); else flush(); } flush(); return out; };
    const id = 'sc' + Math.random().toString(36).slice(2, 7);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" class="chart" role="img"><defs>
      <linearGradient id="${id}e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#a27a52"/><stop offset="1" stop-color="#5d4330"/></linearGradient>
      <linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fb4e6" stop-opacity=".85"/><stop offset="1" stop-color="#1c6aa6" stop-opacity=".9"/></linearGradient>
      <pattern id="${id}c" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="6" fill="#c9ccd1"/><line x1="0" y1="0" x2="0" y2="6" stroke="#9aa0a8" stroke-width="1.2"/></pattern></defs>`;
    yt.forEach(v => s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#efe6e7"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#6f5e61" font-size="11" font-family="Inter,Arial,sans-serif">${tf(v)}</text>`);
    xt.forEach(v => s += `<text x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle" fill="#6f5e61" font-size="11" font-family="Inter,Arial,sans-serif">${tf(v)}</text>`);
    s += `<path d="${poly(D.bed, null, k => isFinite(D.bed[k]))}" fill="url(#${id}e)"/>`;
    s += `<path d="${poly(D.bed, D.bed0, k => isFinite(D.bed[k]) && D.bed[k] > D.bed0[k] + 0.005)}" fill="#e3c27a"/>`; // sedimento depositado
    s += `<path d="${poly(D.cTop, D.cBot, k => isFinite(D.cTop[k]))}" fill="url(#${id}c)" stroke="#7d838b" stroke-width=".8"/>`;
    s += `<path d="${poly(D.eta, D.bed, k => isFinite(D.eta[k]) && D.eta[k] > D.bed[k])}" fill="url(#${id}w)"/>`;
    const ln = (arr, col, w, dash) => { let d = '', pen = false; for (let k = 0; k < n; k++) { if (!isFinite(arr[k])) { pen = false; continue; } d += (pen ? 'L' : 'M') + X(D.d[k]).toFixed(1) + ' ' + Y(arr[k]).toFixed(1); pen = true; } return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" ${dash ? 'stroke-dasharray="5 4"' : ''}/>`; };
    s += ln(D.bed0, '#3b2a1e', 1.3, true) + ln(D.eta.map((v, k) => v > D.bed[k] ? v : NaN), '#0e4f86', 1.6);
    s += `<text x="${(W + m.l) / 2}" y="${H - 6}" text-anchor="middle" fill="#2a1a1d" font-size="12" font-family="Inter,Arial,sans-serif">${S.esc(o.xlab || 'distancia (m)')}</text><text transform="translate(13 ${(H - m.b + m.t) / 2}) rotate(-90)" text-anchor="middle" fill="#2a1a1d" font-size="12" font-family="Inter,Arial,sans-serif">cota (m)</text>`;
    s += '</svg><div class="legend"><span><i style="background:#1f9ed1"></i>agua</span><span><i style="background:#c9ccd1"></i>concreto</span><span><i style="background:#e3c27a"></i>sedimento depositado</span><span><i style="background:#8a6542"></i>terreno</span><span><i style="background:none;border-top:2px dashed #3b2a1e;height:0"></i>lecho inicial</span></div>';
    el.innerHTML = s;
  };

  // barras horizontales: items [{label, value, color}]
  S.barChart = (el, items, o = {}) => {
    if (!items.length) { el.innerHTML = '<p class="muted small">Sin datos.</p>'; return; }
    const max = Math.max(...items.map(i => Math.abs(i.value)), 1e-12);
    el.innerHTML = '<div class="bars">' + items.map(i => `<div class="bar"><span class="bl">${S.esc(i.label)}</span><span class="bt"><b style="width:${(Math.abs(i.value) / max * 100).toFixed(1)}%;background:${i.color || 'var(--c1)'}"></b></span><span class="bv">${o.fmt ? o.fmt(i.value) : S.fmt(i.value)}</span></div>`).join('') + '</div>';
  };

  // tornado: items [{label, lo, hi}] en %
  S.tornado = (el, items, o = {}) => {
    if (!items.length) { el.innerHTML = ''; return; }
    const max = Math.max(...items.flatMap(i => [Math.abs(i.lo), Math.abs(i.hi)]), 1e-9);
    el.innerHTML = '<div class="tornado">' + items.map(i => {
      const wl = Math.abs(Math.min(i.lo, i.hi, 0)) / max * 50, wr = Math.max(i.lo, i.hi, 0) / max * 50;
      return `<div class="trow"><span class="tl">${S.esc(i.label)}</span><span class="tt"><b class="neg" style="width:${wl}%;right:50%"></b><b class="pos" style="width:${wr}%;left:50%"></b><i></i></span><span class="tv">${S.fmt(Math.min(i.lo, i.hi), 1)} % / +${S.fmt(Math.max(i.lo, i.hi), 1)} %</span></div>`;
    }).join('') + `<div class="tcap">${S.esc(o.cap || '')}</div></div>`;
  };

  /* ---------- estadística ---------- */
  S.rank = arr => {
    const idx = arr.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
    const r = new Array(arr.length);
    for (let i = 0; i < idx.length;) {
      let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
      const avg = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = avg; i = j + 1;
    }
    return r;
  };
  S.pearson = (a, b) => {
    const n = a.length, ma = a.reduce((s, v) => s + v, 0) / n, mb = b.reduce((s, v) => s + v, 0) / n;
    let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < n; i++) { sab += (a[i] - ma) * (b[i] - mb); saa += (a[i] - ma) ** 2; sbb += (b[i] - mb) ** 2; }
    return saa && sbb ? sab / Math.sqrt(saa * sbb) : NaN;
  };
  S.spearman = (a, b) => S.pearson(S.rank(a), S.rank(b));
  // función beta incompleta regularizada (Numerical Recipes) para valor p de t de Student
  function betacf(a, b, x) {
    let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-30) d = 1e-30; d = 1 / d; let h = d;
    for (let m = 1; m <= 200; m++) {
      const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2));
      d = 1 + aa * d; if (Math.abs(d) < 1e-30) d = 1e-30; c = 1 + aa / c; if (Math.abs(c) < 1e-30) c = 1e-30; d = 1 / d; const del = d * c; h *= del;
      if (Math.abs(del - 1) < 3e-12) break;
    }
    return h;
  }
  function gammaln(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, tmp = x + 5.5; tmp -= (x + 0.5) * Math.log(tmp); let ser = 1.000000000190015; for (const cj of c) ser += cj / ++y;
    return -tmp + Math.log(2.5066282746310005 * ser / x);
  }
  function ibeta(a, b, x) {
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(gammaln(a + b) - gammaln(a) - gammaln(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  S.pSpearman = (r, n) => {
    if (!isFinite(r) || n < 3) return NaN; if (Math.abs(r) >= 1) return 0;
    const df = n - 2, t = r * Math.sqrt(df / (1 - r * r));
    return ibeta(df / 2, 0.5, df / (df + t * t));
  };
})(window.SED);
