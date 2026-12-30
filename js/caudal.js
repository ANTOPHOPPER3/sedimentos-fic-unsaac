/* Caudal del río en el punto de salida (bocatoma), con el Sistema Global de Alerta de Inundaciones GloFAS v4
   (Copernicus / ECMWF) servido por la Flood API de Open-Meteo: serie diaria desde 1984, pronóstico de hasta 7 meses.
   Calcula hidrograma, caudales medios mensuales, curva de duración, máximos anuales con Gumbel, compara con
   caudales de referencia del estudio y permite corregir el sesgo y usar los caudales en la simulación. */
'use strict';
(function (S) {
  const Q = S.Caudal = {};
  const $ = S.$, MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  const API = 'https://flood-api.open-meteo.com/v1/flood';
  const FT = 'font-family="Inter,Arial,sans-serif"';
  // caudales de referencia por defecto: transposición desde La Angostura (Agua y Agro Asesores Asociados, 2005, Cuadro 3)
  const REF_DEF = { name: 'Estudio ANA 2005 (transposición desde La Angostura × 1.478)', q: [34.13, 46.49, 50.09, 17.05, 8.18, 5.95, 5.33, 5.27, 5.05, 4.85, 5.69, 8.13] };
  const DESIGN_DEF = { q100: 170, est: 3.83 }; // cuadro de datos del plano C-01-02 (Plan MERISS)
  const mean = a => { const v = a.filter(Number.isFinite); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN; };
  const sd = a => { const v = a.filter(Number.isFinite), m = mean(v); return v.length > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)) : NaN; };
  const qtl = (sorted, p) => { if (!sorted.length) return NaN; const i = (sorted.length - 1) * p, a = Math.floor(i), b = Math.ceil(i); return sorted[a] + (sorted[b] - sorted[a]) * (i - a); };
  const iso = d => d.toISOString().slice(0, 10);
  let gid = 0; const uid = () => 'q' + (++gid);

  /* ---------- punto ---------- */
  function point(st) {
    if (st.grid && st.outlet != null) { const [lat, lon] = S.G.cellLL(st.grid, st.outlet); return { lat, lon, src: 'salida de la cuenca delimitada' }; }
    const c = S.app.map().getCenter(); return { lat: c.lat, lon: c.lng, src: 'centro del mapa' };
  }

  /* ---------- descarga ---------- */
  async function getJSON(url) {
    let err = null;
    for (let k = 0; k < 4; k++) {
      try { const r = await fetch(url); if (r.status === 429 || r.status >= 500) { err = new Error('HTTP ' + r.status); await S.sleep(3000 * (k + 1)); continue; } if (!r.ok) throw new Error('HTTP ' + r.status); return await r.json(); }
      catch (e) { err = e; await S.sleep(2000 * (k + 1)); }
    }
    if (err) throw err;
    throw new Error('límite de consultas, intenta en un minuto');
  }
  // GloFAS tiene celdas de 0.05° (≈ 5 km): el punto puede caer en una celda de una quebrada vecina. Se revisan las 3 × 3 celdas
  // alrededor y se toma la más cercana entre las que llevan el río principal (caudal medio ≥ 50 % del mayor)
  Q.fetch = async (st, forceCell) => {
    const P = point(st), d = 0.05, end = iso(new Date(Date.now() - 86400e3));
    S.busy('Descargando caudales GloFAS (1984 a hoy)…', 0.15);
    try {
      const cand = [];
      if (forceCell) cand.push(forceCell);
      else for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) cand.push([P.lat + i * d, P.lon + j * d]);
      const url = `${API}?latitude=${cand.map(c => c[0].toFixed(4)).join(',')}&longitude=${cand.map(c => c[1].toFixed(4)).join(',')}&daily=river_discharge&start_date=1984-01-01&end_date=${end}`;
      let js = await getJSON(url); if (!Array.isArray(js)) js = [js];
      S.busy('Procesando la serie diaria…', 0.6);
      const cells = js.map((o, k) => { const q = o.daily.river_discharge; return { lat: o.latitude, lon: o.longitude, time: o.daily.time, q, mean: mean(q.filter(v => v != null)), dist: Math.hypot(o.latitude - P.lat, (o.longitude - P.lon) * Math.cos(P.lat * Math.PI / 180)) * 111.2 }; });
      // celdas repetidas (el servicio devuelve la misma celda para puntos cercanos)
      const uniq = []; cells.forEach(c => { if (!uniq.some(u => Math.abs(u.lat - c.lat) < 1e-4 && Math.abs(u.lon - c.lon) < 1e-4)) uniq.push(c); });
      const mx = Math.max(...uniq.map(c => c.mean || 0));
      const main = forceCell ? uniq[0] : uniq.filter(c => c.mean >= 0.5 * mx).sort((a, b) => a.dist - b.dist)[0];
      S.busy('Descargando el pronóstico (7 meses)…', 0.8); await S.sleep(1200);
      let fc = null;
      try {
        const f = await getJSON(`${API}?latitude=${main.lat}&longitude=${main.lon}&daily=river_discharge,river_discharge_p25,river_discharge_p75,river_discharge_min,river_discharge_max&forecast_days=210`);
        fc = { time: f.daily.time, q: f.daily.river_discharge, p25: f.daily.river_discharge_p25, p75: f.daily.river_discharge_p75, min: f.daily.river_discharge_min, max: f.daily.river_discharge_max };
      } catch (e) { console.warn('pronóstico GloFAS', e); }
      const res = analyze(main, fc);
      res.point = P; res.cells = uniq.map(c => ({ lat: c.lat, lon: c.lon, mean: c.mean, dist: c.dist })); res.chosen = { lat: main.lat, lon: main.lon };
      res.fecha = S.today(); res.ref = (st.caudal && st.caudal.ref) || { ...REF_DEF, q: REF_DEF.q.slice() }; res.design = (st.caudal && st.caudal.design) || { ...DESIGN_DEF };
      res.corr = st.caudal ? !!st.caudal.corr : false;
      st.caudal = res;
      S.busy(null); Q.render(st);
      S.toast(`Caudales GloFAS: ${res.n} días (${res.y0}–${res.y1}), Q medio ${S.fmt(res.qMean, 2)} m³/s.`, 'ok');
    } catch (e) { S.busy(null); console.error(e); S.toast('No se pudo descargar GloFAS: ' + e.message, 'err', 8000); }
  };

  /* ---------- análisis ---------- */
  // cuantil de la normal estándar (Acklam, 2003; error < 1.2e-9)
  function zq(p) {
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239], b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572], c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const pl = 0.02425; let q, r;
    if (p < pl) { q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - pl) { q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    q = p - 0.5; r = q * q; return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  }
  // caudales mínimos de n días con período de retorno T: Log-Pearson III sobre los mínimos anuales (como StreamStats, p. ej. 7Q10;
  // Riggs, 1972), factor de frecuencia de Wilson–Hilferty con probabilidad de no excedencia 1/T
  function lowFlows(days, full, nd) {
    const byY = {}; days.forEach(dd => (byY[dd.y] = byY[dd.y] || []).push(dd.q));
    const mins = full.map(y => { const v = byY[y]; let s = 0, mn = Infinity; for (let i = 0; i < v.length; i++) { s += v[i]; if (i >= nd) s -= v[i - nd]; if (i >= nd - 1) mn = Math.min(mn, s / nd); } return { y, q: mn }; }).filter(o => isFinite(o.q) && o.q > 0);
    if (mins.length < 10) return { mins, T: [] };
    const x = mins.map(o => Math.log10(o.q)), n = x.length, mu = mean(x), sg = sd(x), g = n * x.reduce((t, v) => t + (v - mu) ** 3, 0) / ((n - 1) * (n - 2) * sg ** 3);
    const K = p => { const z = zq(p); return Math.abs(g) < 1e-3 ? z : (2 / g) * ((1 + g * z / 6 - g * g / 36) ** 3 - 1); };
    return { mins, g, T: [2, 5, 10, 20].map(T => ({ T, q: 10 ** (mu + K(1 / T) * sg) })) };
  }
  function analyze(c, fc) {
    const days = []; c.time.forEach((t, i) => { const v = c.q[i]; if (v != null && isFinite(v)) days.push({ t, y: +t.slice(0, 4), m: +t.slice(5, 7) - 1, q: v }); });
    const years = {}; days.forEach(d => (years[d.y] = years[d.y] || []).push(d));
    const full = Object.keys(years).map(Number).filter(y => years[y].length >= 330).sort((a, b) => a - b); // años con al menos 330 días
    const inFull = d => years[d.y].length >= 330;
    const mon = MES.map((_, m) => mean(days.filter(d => d.m === m && inFull(d)).map(d => d.q)));
    const monSd = MES.map((_, m) => { const ys = full.map(y => mean(years[y].filter(d => d.m === m).map(d => d.q))); return sd(ys); });
    const annual = full.map(y => { const v = years[y].map(d => d.q), mxd = years[y].reduce((a, b) => b.q > a.q ? b : a); return { y, mean: mean(v), max: mxd.q, maxT: mxd.t, min: Math.min(...v) }; });
    const sorted = days.filter(inFull).map(d => d.q).sort((a, b) => b - a), N = sorted.length;
    const fdc = []; for (let k = 0; k <= 200; k++) { const p = k / 200; fdc.push([p * 100, sorted[Math.min(N - 1, Math.round(p * (N - 1)))]]); }
    const exc = p => sorted[Math.min(N - 1, Math.round(p / 100 * (N - 1)))];
    // Gumbel (método de momentos) sobre los máximos diarios anuales
    const mx = annual.map(a => a.max), mu = mean(mx), sg = sd(mx), KT = T => -(Math.sqrt(6) / Math.PI) * (0.5772 + Math.log(Math.log(T / (T - 1))));
    const gumbel = [2, 5, 10, 25, 50, 100].map(T => ({ T, q: mu + KT(T) * sg }));
    const rec = days.reduce((a, b) => b.q > a.q ? b : a, days[0]);
    const low7 = lowFlows(days, full, 7), low30 = lowFlows(days, full, 30);
    return { days, years: full, y0: full[0], y1: full[full.length - 1], n: days.length, mon, monSd, annual, fdc, Q95: exc(95), Q90: exc(90), Q50: exc(50), Q10: exc(10), Q25: exc(25), Q75: exc(75), qMean: mean(sorted), rec, gumbel, low7, low30, qMinD: Math.min(...days.filter(inFull).map(d => d.q)), fc };
  }
  // factores de corrección mes a mes (referencia / GloFAS)
  const factors = c => c.mon.map((g, m) => { const r = c.ref.q[m]; return isFinite(r) && g > 0 ? r / g : NaN; });
  // con la corrección activa, todas las estadísticas (duración, crecidas, máximos) se recalculan con la serie diaria corregida
  Q.view = c => {
    if (!c.corr) return c;
    const f = factors(c), key = f.join(',');
    if (c._v && c._vk === key) return c._v;
    const v = analyze({ time: c.days.map(d => d.t), q: c.days.map(d => d.q * (isFinite(f[d.m]) ? f[d.m] : 1)) }, c.fc);
    c._v = Object.assign({}, c, { days: v.days, mon: v.mon, monSd: v.monSd, annual: v.annual, fdc: v.fdc, Q95: v.Q95, Q90: v.Q90, Q50: v.Q50, Q10: v.Q10, Q25: v.Q25, Q75: v.Q75, qMean: v.qMean, rec: v.rec, gumbel: v.gumbel, low7: v.low7, low30: v.low30, qMinD: v.qMinD }); c._vk = key;
    return c._v;
  };
  Q.monthly = c => { const f = factors(c); return c.mon.map((g, m) => c.corr && isFinite(f[m]) ? g * f[m] : g); };

  /* ---------- gráficos ---------- */
  const tx = (x, y, t, o = '') => `<text x="${x}" y="${y}" fill="#7a6a6d" font-size="11" ${FT} ${o}>${t}</text>`;
  const tf = v => Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('es-PE') : (+(+v).toPrecision(3)).toLocaleString('es-PE');
  function frame(W, H, m, yt, Y, ylab) {
    let s = `<rect width="${W}" height="${H}" fill="#fff"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" rx="6" fill="#fbf6f7"/>`;
    yt.forEach(v => s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eadcdf" stroke-dasharray="2 3"/>` + tx(m.l - 6, Y(v) + 4, tf(v), 'text-anchor="end"'));
    if (ylab) s += `<text transform="translate(12 ${(H - m.b + m.t) / 2}) rotate(-90)" text-anchor="middle" fill="#5c1323" font-size="11.5" font-weight="600" ${FT}>${S.esc(ylab)}</text>`;
    return s;
  }
  const leg = items => '<div class="legend">' + items.map(([c, t, k]) => `<span><i style="background:${c};${k || ''}"></i>${t}</span>`).join('') + '</div>';
  const axis = (lo, hi, n) => { const t = S.niceTicks(lo, hi, n); if (t.length < 2) return [lo, hi]; const s = t[1] - t[0]; while (t[t.length - 1] < hi - 1e-9) t.push(+(t[t.length - 1] + s).toPrecision(12)); while (t[0] > lo + 1e-9) t.unshift(+(t[0] - s).toPrecision(12)); return t; };
  // hidrograma de todo el registro + pronóstico; el registro se resume en máximos y mínimos por intervalo para que el gráfico sea liviano
  Q.hydroChart = (el, c, o = {}) => {
    const W = el.clientWidth || 460, H = o.h || 260, m = { l: 52, r: 14, t: 14, b: 34 };
    const t0 = Date.parse(o.from || c.days[0].t), fcOk = c.fc && c.fc.q && c.fc.q.some(v => v != null);
    const tEnd = fcOk ? Date.parse(c.fc.time[c.fc.time.length - 1]) : Date.parse(c.days[c.days.length - 1].t);
    const ds = c.days.filter(d => Date.parse(d.t) >= t0), corrF = c.corr ? factors(c) : null, cq = d => corrF && isFinite(corrF[d.m]) ? d.q * corrF[d.m] : d.q;
    const all = ds.map(cq); if (fcOk) c.fc.time.forEach((t, i) => { const v = c.fc.max[i] ?? c.fc.q[i]; if (v != null) { const f = corrF && isFinite(corrF[+t.slice(5, 7) - 1]) ? corrF[+t.slice(5, 7) - 1] : 1; all.push(v * f); } });
    const yt = axis(0, Math.max(...all, 1), 5), ymax = yt[yt.length - 1];
    const X = t => m.l + (t - t0) / (tEnd - t0 || 1) * (W - m.l - m.r), Y = v => H - m.b - v / ymax * (H - m.t - m.b);
    const nb = Math.min(ds.length, Math.round((W - m.l - m.r) * 1.5)), bins = [];
    for (let k = 0; k < nb; k++) { const a = Math.floor(k * ds.length / nb), b = Math.max(a + 1, Math.floor((k + 1) * ds.length / nb)); let lo = Infinity, hi = -Infinity; for (let i = a; i < b; i++) { const v = cq(ds[i]); if (v < lo) lo = v; if (v > hi) hi = v; } bins.push([Date.parse(ds[a].t), lo, hi]); }
    const gA = uid();
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img"><defs><linearGradient id="${gA}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1f6fb4" stop-opacity=".85"/><stop offset="1" stop-color="#7cc3ec" stop-opacity=".35"/></linearGradient></defs>` + frame(W, H, m, yt, Y, 'Q (m³/s)');
    s += `<path d="M${X(bins[0][0])} ${Y(0)}${bins.map(b => `L${X(b[0]).toFixed(1)} ${Y(b[2]).toFixed(1)}`).join('')}L${X(bins[bins.length - 1][0])} ${Y(0)}Z" fill="url(#${gA})"/>`;
    s += `<path d="${bins.map((b, i) => (i ? 'L' : 'M') + X(b[0]).toFixed(1) + ' ' + Y(b[2]).toFixed(1)).join('')}" fill="none" stroke="#174f86" stroke-width="1"/>`;
    if (fcOk) {
      const f = c.fc, fx = i => X(Date.parse(f.time[i])), fk = i => corrF && isFinite(corrF[+f.time[i].slice(5, 7) - 1]) ? corrF[+f.time[i].slice(5, 7) - 1] : 1, idx = f.time.map((_, i) => i).filter(i => f.q[i] != null);
      if (idx.length) {
        const band = (A, B, col, op) => `<path d="M${idx.map(i => fx(i).toFixed(1) + ' ' + Y((A[i] ?? f.q[i]) * fk(i)).toFixed(1)).join('L')}L${idx.slice().reverse().map(i => fx(i).toFixed(1) + ' ' + Y((B[i] ?? f.q[i]) * fk(i)).toFixed(1)).join('L')}Z" fill="${col}" opacity="${op}"/>`;
        s += band(f.max, f.min, '#f2a13a', 0.22) + band(f.p75, f.p25, '#e8862a', 0.38);
        s += `<path d="${idx.map((i, k) => (k ? 'L' : 'M') + fx(i).toFixed(1) + ' ' + Y(f.q[i] * fk(i)).toFixed(1)).join('')}" fill="none" stroke="#c2462a" stroke-width="1.8"/>`;
        const xn = fx(idx[0]); s += `<line x1="${xn}" x2="${xn}" y1="${m.t}" y2="${H - m.b}" stroke="#8f2236" stroke-dasharray="4 3"/><text x="${xn + 4}" y="${m.t + 12}" fill="#8f2236" font-size="10.5" font-weight="700" ${FT}>hoy · pronóstico →</text>`;
      }
    }
    // aforos de campo sobre el hidrograma
    const af = (S.Campo && S.Campo.data.aforos || []).filter(a => { const t = Date.parse(a.fecha); return t >= t0 && t <= tEnd && isFinite(a.q); });
    af.forEach(a => { const x = X(Date.parse(a.fecha)), y = Y(Math.min(a.q, ymax)); s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5" fill="#8f2236" stroke="#fff" stroke-width="1.6"><title>Aforo ${a.fecha}: ${S.fmt(a.q, 3)} m³/s</title></circle>`; });
    if (o.lines) o.lines.forEach(([v, col, lab]) => { if (!isFinite(v) || v > ymax) return; s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${col}" stroke-width="1.4" stroke-dasharray="6 4"/><text x="${W - m.r - 4}" y="${Y(v) - 4}" text-anchor="end" fill="${col}" font-size="10.5" font-weight="700" ${FT}>${lab}</text>`; });
    const ya = new Date(t0).getUTCFullYear(), yb = new Date(tEnd).getUTCFullYear(), span = yb - ya, step = [1, 2, 5, 10].find(k => (W - m.l - m.r) / (span / k) >= 38) || 10;
    if (span >= 2) for (let y = ya + 1; y <= yb; y++) { if (y % step) continue; const x = X(Date.UTC(y, 0, 1)); s += `<line x1="${x}" x2="${x}" y1="${H - m.b}" y2="${H - m.b + 4}" stroke="#b9a9ac"/>` + tx(x, H - m.b + 16, y, 'text-anchor="middle"'); }
    else { for (let t = t0; t <= tEnd; t += 86400e3) { const d = new Date(t); if (d.getUTCDate() !== 1) continue; const x = X(t); s += tx(x, H - m.b + 16, MES[d.getUTCMonth()] + (d.getUTCMonth() === 0 ? ' ' + d.getUTCFullYear() : ''), 'text-anchor="middle"'); } }
    el.innerHTML = s + '</svg>' + leg([['linear-gradient(#1f6fb4,#7cc3ec)', 'Registro diario (reanálisis GloFAS)'], ...(fcOk ? [['#c2462a', 'Pronóstico (media del conjunto)', 'height:3px;vertical-align:3px'], ['#e8862a66', 'Rango p25–p75'], ['#f2a13a38', 'Rango mín–máx del conjunto']] : []), ...(o.lines || []).filter(l => isFinite(l[0]) && l[0] <= ymax).map(([v, col, lab]) => [col, lab, 'height:2px;vertical-align:4px']), ...(af.length ? [['#8f2236', 'Aforos de campo', 'border-radius:50%']] : [])]);
  };
  // caudales medios mensuales: barras GloFAS (± σ entre años), referencia del estudio y GloFAS corregido
  Q.monthChart = (el, c) => {
    const W = el.clientWidth || 460, H = 250, m = { l: 48, r: 12, t: 14, b: 30 }, f = factors(c), corr = c.mon.map((g, i) => isFinite(f[i]) ? g * f[i] : NaN);
    const vmax = Math.max(...c.mon.map((v, i) => v + (c.monSd[i] || 0)), ...c.ref.q.filter(isFinite), 1), yt = axis(0, vmax, 5), ymax = yt[yt.length - 1];
    const bw = (W - m.l - m.r) / 12, cx = i => m.l + i * bw + bw / 2, Y = v => H - m.b - v / ymax * (H - m.t - m.b), gB = uid();
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img"><defs><linearGradient id="${gB}" gradientUnits="userSpaceOnUse" x1="0" y1="${Y(0)}" x2="0" y2="${Y(ymax)}"><stop offset="0" stop-color="#bfe3f5"/><stop offset=".45" stop-color="#3d97d6"/><stop offset="1" stop-color="#2b3f9c"/></linearGradient></defs>` + frame(W, H, m, yt, Y, 'Q medio (m³/s)');
    c.mon.forEach((v, i) => {
      const x = m.l + i * bw + bw * 0.2, w = bw * 0.6, e = c.monSd[i];
      s += `<rect x="${x.toFixed(1)}" y="${Y(v).toFixed(1)}" width="${w.toFixed(1)}" height="${(Y(0) - Y(v)).toFixed(1)}" rx="3" fill="url(#${gB})"><title>${MES[i]}: GloFAS ${S.fmt(v, 2)} m³/s (σ entre años ${S.fmt(e, 2)})</title></rect>`;
      if (isFinite(e)) s += `<line x1="${cx(i)}" x2="${cx(i)}" y1="${Y(v + e)}" y2="${Y(Math.max(0, v - e))}" stroke="#2a1a1d" stroke-width="1" opacity=".55"/><line x1="${cx(i) - 3}" x2="${cx(i) + 3}" y1="${Y(v + e)}" y2="${Y(v + e)}" stroke="#2a1a1d" opacity=".55"/>`;
      s += tx(cx(i), H - m.b + 15, MES[i], 'text-anchor="middle"');
    });
    const line = (arr, col, dash) => { const p = arr.map((v, i) => isFinite(v) ? [cx(i), Y(v)] : null).filter(Boolean); return p.length > 1 ? `<path d="${p.map((q, k) => (k ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1)).join('')}" fill="none" stroke="${col}" stroke-width="2.2" ${dash ? 'stroke-dasharray="5 4"' : ''}/>` + p.map(q => `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="3.2" fill="#fff" stroke="${col}" stroke-width="1.8"/>`).join('') : ''; };
    s += line(c.ref.q, '#8f2236') + (c.corr ? line(corr, '#e08a1e', true) : '');
    el.innerHTML = s + '</svg>' + leg([['linear-gradient(#3d97d6,#2b3f9c)', `GloFAS ${c.y0}–${c.y1} (barra: ±1 σ entre años)`], ['#8f2236', 'Referencia: ' + S.esc(c.ref.name), 'height:3px;vertical-align:3px'], ...(c.corr ? [['#e08a1e', 'GloFAS corregido con la referencia', 'height:3px;vertical-align:3px']] : [])]);
  };
  // curva de duración de caudales (eje vertical logarítmico)
  Q.fdcChart = (el, c0) => {
    const c = Q.view(c0), W = el.clientWidth || 460, H = 240, m = { l: 52, r: 14, t: 14, b: 38 }, k = 1;
    const pts = c.fdc.map(([p, v]) => [p, v * k]).filter(q => q[1] > 0), lo = Math.max(0.01, Math.min(...pts.map(q => q[1]))), hi = Math.max(...pts.map(q => q[1]));
    const l0 = Math.floor(Math.log10(lo)), l1 = Math.ceil(Math.log10(hi)), X = p => m.l + p / 100 * (W - m.l - m.r), Y = v => H - m.b - (Math.log10(v) - l0) / (l1 - l0 || 1) * (H - m.t - m.b), gA = uid();
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img"><defs><linearGradient id="${gA}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2b3f9c"/><stop offset=".5" stop-color="#3d97d6"/><stop offset="1" stop-color="#e8862a"/></linearGradient></defs><rect width="${W}" height="${H}" fill="#fff"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" rx="6" fill="#fbf6f7"/>`;
    for (let e = l0; e <= l1; e++) { s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(10 ** e)}" y2="${Y(10 ** e)}" stroke="#eadcdf"/>` + tx(m.l - 6, Y(10 ** e) + 4, tf(10 ** e), 'text-anchor="end"'); [2, 5].forEach(f => { const v = f * 10 ** e; if (v < 10 ** l1) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#f1e6e8" stroke-dasharray="2 3"/>`; }); }
    [0, 20, 40, 60, 80, 100].forEach(p => s += tx(X(p), H - m.b + 15, p + ' %', 'text-anchor="middle"'));
    s += `<path d="${pts.map((q, i) => (i ? 'L' : 'M') + X(q[0]).toFixed(1) + ' ' + Y(q[1]).toFixed(1)).join('')}" fill="none" stroke="url(#${gA})" stroke-width="3"/>`;
    [[10, c.Q10, 'Q10', -1], [50, c.Q50, 'Q50', -1], [90, c.Q90, 'Q90', -1], [95, c.Q95, 'Q95', 1]].forEach(([p, v, l, up]) => { if (v > 0) s += `<circle cx="${X(p)}" cy="${Y(v)}" r="4" fill="#fff" stroke="#8f2236" stroke-width="2"/><text x="${X(p) + (up > 0 ? -2 : -6)}" y="${Y(v) + (up > 0 ? 18 : -8)}" text-anchor="end" fill="#8f2236" font-size="10.5" font-weight="700" ${FT}>${l} = ${S.fmt(v, 2)}</text>`; });
    s += `<text x="${(W + m.l) / 2}" y="${H - 4}" text-anchor="middle" fill="#2a1a1d" font-size="11.5" ${FT}>porcentaje del tiempo en que el caudal es igualado o superado</text><text transform="translate(12 ${(H - m.b + m.t) / 2}) rotate(-90)" text-anchor="middle" fill="#5c1323" font-size="11.5" font-weight="600" ${FT}>Q (m³/s, escala log)</text>`;
    el.innerHTML = s + '</svg>';
  };
  // máximos diarios anuales con los caudales de Gumbel y el caudal de diseño del plano
  Q.maxChart = (el, c0) => {
    const c = Q.view(c0), W = el.clientWidth || 460, H = 250, m = { l: 52, r: 12, t: 14, b: 44 }, an = c.annual, k = 1;
    const g100 = c.gumbel.find(g => g.T === 100).q * k, vmax = Math.max(...an.map(a => a.max * k), g100, c.design.q100 || 0), yt = axis(0, vmax, 5), ymax = yt[yt.length - 1];
    const bw = (W - m.l - m.r) / an.length, Y = v => H - m.b - v / ymax * (H - m.t - m.b), gB = uid();
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img"><defs><linearGradient id="${gB}" gradientUnits="userSpaceOnUse" x1="0" y1="${Y(0)}" x2="0" y2="${Y(ymax)}"><stop offset="0" stop-color="#fde9a8"/><stop offset=".4" stop-color="#f6a64e"/><stop offset=".75" stop-color="#d9503c"/><stop offset="1" stop-color="#7a1f4a"/></linearGradient></defs>` + frame(W, H, m, yt, Y, 'Q máximo diario (m³/s)');
    an.forEach((a, i) => { const v = a.max * k, x = m.l + i * bw + bw * 0.14; s += `<rect x="${x.toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw * 0.72).toFixed(1)}" height="${(Y(0) - Y(v)).toFixed(1)}" rx="${Math.min(3, bw * 0.2).toFixed(1)}" fill="url(#${gB})"><title>${a.y}: ${S.fmt(v, 1)} m³/s el ${a.maxT}</title></rect>`; const xt = m.l + i * bw + bw / 2 + 3.5; if (bw >= 9 || i % 2 === 0 || i === an.length - 1) s += `<text x="${xt.toFixed(1)}" y="${H - m.b + 6}" fill="#7a6a6d" font-size="${Math.min(10.5, Math.max(8, bw * 0.95)).toFixed(1)}" ${FT} text-anchor="end" transform="rotate(-90 ${xt.toFixed(1)} ${H - m.b + 6})">${a.y}</text>`; });
    const hl = (v, col, lab) => { if (!isFinite(v) || v > ymax) return ''; return `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="${col}" stroke-width="1.6" stroke-dasharray="6 4"/><text x="${m.l + 6}" y="${Y(v) - 4}" fill="${col}" font-size="10.5" font-weight="700" ${FT}>${lab}</text>`; };
    s += hl(c.gumbel.find(g => g.T === 10).q * k, '#3d6fb4', `Gumbel T = 10 años: ${S.fmt(c.gumbel.find(g => g.T === 10).q * k, 1)}`) + hl(g100, '#8f2236', `Gumbel T = 100 años: ${S.fmt(g100, 1)}`) + hl(c.design.q100, '#2a7a3a', `Plano (Q100 de diseño): ${S.fmt(c.design.q100, 0)}`);
    el.innerHTML = s + '</svg>' + leg([['linear-gradient(#fde9a8,#d9503c)', 'Máximo diario de cada año'], ['#3d6fb4', 'Gumbel 10 años', 'height:2px;vertical-align:4px'], ['#8f2236', 'Gumbel 100 años', 'height:2px;vertical-align:4px'], ['#2a7a3a', 'Q100 del plano de la bocatoma', 'height:2px;vertical-align:4px']]);
  };

  /* ---------- fuentes ---------- */
  const BIB = [
    'Harrigan, S., Zsoter, E., Cloke, H., Salamon, P., & Prudhomme, C. (2023). Daily ensemble river discharge reforecasts and real-time forecasts from the operational Global Flood Awareness System. <i>Hydrology and Earth System Sciences, 27</i>(1), 1–19. https://doi.org/10.5194/hess-27-1-2023',
    'Alfieri, L., Burek, P., Dutra, E., Krzeminski, B., Muraro, D., Thielen, J., & Pappenberger, F. (2013). GloFAS – global ensemble streamflow forecasting and flood early warning. <i>Hydrology and Earth System Sciences, 17</i>(3), 1161–1175. https://doi.org/10.5194/hess-17-1161-2013',
    'Zippenfenig, P. (2023). <i>Open-Meteo.com Weather API</i> [Software]. Zenodo. https://doi.org/10.5281/ZENODO.7970649',
    'Chow, V. T., Maidment, D. R., & Mays, L. W. (1988). <i>Applied hydrology</i>. McGraw-Hill.',
    'Riggs, H. C. (1972). Low-flow investigations. En <i>Techniques of Water-Resources Investigations of the United States Geological Survey</i> (Libro 4, Cap. B1). U.S. Geological Survey. https://doi.org/10.3133/twri04B1',
    'Ries, K. G., III, Newson, J. K., Smith, M. J., Guthrie, J. D., Steeves, P. A., Haluska, T. L., Kolb, K. R., Thompson, R. F., Santoro, R. D., & Vraga, H. W. (2017). <i>StreamStats, version 4</i> (Fact Sheet 2017–3046). U.S. Geological Survey. https://doi.org/10.3133/fs20173046',
    'Agua y Agro Asesores Asociados S.A.C. (2005). <i>Confrontación de oferta y demanda de la cuenca del Apurímac al río Salado. Resumen ejecutivo</i>. Gobierno Regional de Arequipa, Gobierno Regional de Cusco y Autoridad Nacional del Agua. https://repositorio.ana.gob.pe/handle/20.500.12543/2398'
  ];
  const fsrc = (c, extra) => `<p class="fsrc"><b>Fuente:</b> elaboración propia con el reanálisis y pronóstico de caudales de GloFAS v4 (Harrigan et al., 2023; Alfieri et al., 2013), obtenidos mediante Open-Meteo (Zippenfenig, 2023), celda ${S.fmt(c.chosen.lat, 3)}, ${S.fmt(c.chosen.lon, 3)}${extra ? '. ' + extra : ''}.</p>`;

  /* ---------- interfaz ---------- */
  Q.render = (st) => {
    const box = $('caudalPane'); if (!box) return;
    const P = point(st);
    if (st.caudal && st.caudal.point && Math.hypot(st.caudal.point.lat - P.lat, st.caudal.point.lon - P.lon) > 0.01) st.caudal = { ref: st.caudal.ref, design: st.caudal.design, corr: st.caudal.corr, stale: true }; // cambió el punto de salida
    const c = st.caudal && st.caudal.days ? st.caudal : null;
    let h = `<h3><span class="step">3</span>Caudal del río (GloFAS)</h3>
      <p class="small muted">Caudal diario simulado por el Sistema Global de Alerta de Inundaciones de Copernicus (GloFAS v4, celdas de ≈ 5 km), desde el inicio del registro en la celda hasta ayer, más el pronóstico de los próximos 7 meses. Punto: <b>${S.esc(P.src)}</b> (${S.fmt(P.lat, 4)}, ${S.fmt(P.lon, 4)}). En cuencas andinas GloFAS puede tener sesgo: compáralo con aforos o estudios y corrígelo abajo.</p>
      <button class="btn primary" id="qGet" style="width:100%">${c ? 'Volver a descargar' : 'Descargar caudales GloFAS del río'}</button>`;
    if (c) {
      const f = factors(c), mon = Q.monthly(c), qm = mon.reduce((a, b) => a + b, 0) / 12, fA = c.ref.q.every(isFinite) ? c.ref.q.reduce((a, b) => a + b, 0) / c.mon.reduce((a, b) => a + b, 0) : NaN;
      const v = Q.view(c), k = 1;
      h += `<div class="kpis" style="margin-top:12px">
        <div class="kpi big"><b>${S.fmt(qm, 2)} m³/s</b><span>Caudal medio anual ${c.corr ? '(GloFAS corregido)' : 'GloFAS'} · ${c.y0}–${c.y1}</span></div>
        <div class="kpi"><b>${S.fmt(v.Q95, 2)}</b><span>Q95 estiaje (m³/s)</span></div><div class="kpi"><b>${S.fmt(v.Q50, 2)}</b><span>Q50 mediano</span></div>
        <div class="kpi"><b>${S.fmt(v.rec.q, 1)}</b><span>Máximo diario (${v.rec.t})</span></div><div class="kpi"><b>${S.fmt(v.gumbel.find(g => g.T === 100).q, 1)}</b><span>Q100 Gumbel (m³/s)</span></div>
      </div>
      <p class="small">Celda GloFAS usada: <b>${S.fmt(c.chosen.lat, 3)}, ${S.fmt(c.chosen.lon, 3)}</b>. Se revisaron las celdas vecinas y se eligió la más cercana que lleva el río principal:</p>
      <div class="scroll"><table><thead><tr><th></th><th>Celda</th><th>Q medio GloFAS</th><th>Distancia</th></tr></thead><tbody>${c.cells.slice().sort((a, b) => b.mean - a.mean).map(x => { const on = Math.abs(x.lat - c.chosen.lat) < 1e-4 && Math.abs(x.lon - c.chosen.lon) < 1e-4; return `<tr${on ? ' style="background:#f6e9eb;font-weight:600"' : ''}><td><input type="radio" name="qCell" value="${x.lat},${x.lon}" ${on ? 'checked' : ''}></td><td>${S.fmt(x.lat, 3)}, ${S.fmt(x.lon, 3)}</td><td>${S.fmt(x.mean, 2)} m³/s</td><td>${S.fmt(x.dist, 1)} km</td></tr>`; }).join('')}</tbody></table></div>
      <h3>Hidrograma diario ${c.y0}–hoy y pronóstico</h3><div id="qHyd" class="chartbox"></div>${fsrc(c, 'Pronóstico: conjunto de 51 miembros del ECMWF')}
      <h3>Último año y pronóstico de 7 meses</h3><div id="qHyd2" class="chartbox"></div>${fsrc(c)}
      <h3>Caudales medios mensuales</h3><div id="qMon" class="chartbox"></div>${fsrc(c, 'Referencia: ' + S.esc(c.ref.name))}
      <details class="card" ${c.corr ? 'open' : ''}><summary>Comparar y corregir con caudales de referencia</summary>
        <p class="small">Caudales de referencia (m³/s), editables. Por defecto, la transposición desde la estación La Angostura (Agua y Agro Asesores Asociados, 2005, Cuadro 3; cifras leídas de un escaneo: verifícalas) — reemplázalos por tu aforo o por otro estudio.</p>
        <label class="fld"><span>Nombre de la referencia</span><input id="qRefN" value="${S.esc(c.ref.name)}"></label>
        <div class="grid3">${MES.map((n, i) => `<label class="fld"><span>${n}</span><input id="qRef${i}" inputmode="decimal" value="${isFinite(c.ref.q[i]) ? c.ref.q[i] : ''}"></label>`).join('')}</div>
        <div class="scroll"><table><thead><tr><th>Mes</th><th>GloFAS</th><th>Referencia</th><th>Factor</th></tr></thead><tbody>${MES.map((n, i) => `<tr><td>${n}</td><td>${S.fmt(c.mon[i], 2)}</td><td>${S.fmt(c.ref.q[i], 2)}</td><td>${S.fmt(f[i], 3)}</td></tr>`).join('')}<tr style="font-weight:700"><td>Año</td><td>${S.fmt(mean(c.mon), 2)}</td><td>${S.fmt(mean(c.ref.q), 2)}</td><td>${S.fmt(fA, 3)}</td></tr></tbody></table></div>
        <p class="small">${isFinite(fA) ? `GloFAS da en promedio <b>${S.fmt((1 / fA - 1) * 100, 0)} %</b> ${fA < 1 ? 'más' : 'menos'} caudal que la referencia.` : ''} La corrección multiplica cada día por el factor de su mes (corrección de sesgo por cuantil medio mensual).</p>
        <label class="wxr" style="justify-content:flex-start;gap:10px"><input type="checkbox" id="qCorr" ${c.corr ? 'checked' : ''}><span>Usar GloFAS corregido en gráficos, simulación y reportes</span></label>
        <div class="grid2"><label class="fld"><span>Q100 de diseño (plano, m³/s)</span><input id="qD100" inputmode="decimal" value="${c.design.q100 ?? ''}"></label><label class="fld"><span>Caudal de estiaje (plano, m³/s)</span><input id="qDest" inputmode="decimal" value="${c.design.est ?? ''}"></label></div>
        <button class="btn" id="qRefApply">Actualizar comparación</button>
      </details>
      <h3>Curva de duración de caudales</h3><div id="qFdc" class="chartbox"></div>${fsrc(c, 'Días de los años completos')}
      <p class="small">Q95 = ${S.fmt(v.Q95, 2)} m³/s (caudal de estiaje garantizado el 95 % del tiempo)${isFinite(c.design.est) ? `; el plano indica un estiaje de ${S.fmt(c.design.est, 2)} m³/s` : ''}. La captación de 2.5 m³/s queda asegurada el <b>${S.fmt(pctAbove(c, 2.5), 0)} %</b> del tiempo.</p>
      <h3>Máximos anuales y crecidas (Gumbel)</h3><div id="qMax" class="chartbox"></div>${fsrc(c, 'Distribución de Gumbel por el método de momentos (Chow et al., 1988)')}
      <div class="scroll"><table><thead><tr><th>Período de retorno T (años)</th>${c.gumbel.map(g => `<th>${g.T}</th>`).join('')}</tr></thead><tbody><tr><td>Q máximo diario (m³/s)</td>${v.gumbel.map(g => `<td>${S.fmt(g.q, 1)}</td>`).join('')}</tr></tbody></table></div>
      <h3>Estadísticas de caudal en el punto (como StreamStats)</h3>
      <div class="scroll"><table><thead><tr><th style="text-align:left">Estadística</th><th>m³/s</th><th style="text-align:left">Significado</th></tr></thead><tbody>
        ${[['Caudal medio (Qmed)', v.qMean, 'promedio de todos los días'], ['Q10', v.Q10, 'superado el 10 % del tiempo (aguas altas)'], ['Q25', v.Q25, 'superado el 25 % del tiempo'], ['Q50 (mediana)', v.Q50, 'superado la mitad del tiempo'], ['Q75', v.Q75, 'superado el 75 % del tiempo'], ['Q90', v.Q90, 'superado el 90 % del tiempo'], ['Q95', v.Q95, 'superado el 95 % del tiempo (estiaje)'],
          ...v.low7.T.map(t => [`7Q${t.T}`, t.q, `mínimo medio de 7 días con período de retorno de ${t.T} años`]), ...v.low30.T.filter(t => t.T === 2 || t.T === 5 || t.T === 10).map(t => [`30Q${t.T}`, t.q, `mínimo medio de 30 días, T = ${t.T} años`]),
          ['Mínimo diario registrado', v.qMinD, `${c.y0}–${c.y1}`], ...v.gumbel.filter(g => [2, 10, 50, 100].includes(g.T)).map(g => [`Qmáx diario T = ${g.T} años`, g.q, 'Gumbel, máximos anuales'])]
          .map(([a, b, t]) => `<tr><td style="text-align:left">${a}</td><td><b>${S.fmt(b, b < 10 ? 3 : 2)}</b></td><td style="text-align:left;white-space:normal" class="small">${t}</td></tr>`).join('')}
      </tbody></table></div>
      ${fsrc(c, 'Mínimos de 7 y 30 días con la distribución Log-Pearson tipo III sobre los mínimos anuales (Riggs, 1972), como StreamStats del USGS (Ries et al., 2017)' + (isFinite(v.low7.g) ? `; coeficiente de asimetría de los logaritmos g = ${S.fmt(v.low7.g, 2)}` : '') + (c.corr ? '. Con la corrección, el nivel medio de cada mes viene de la referencia, pero la variación entre años sigue siendo la de GloFAS: contrasta los mínimos con tus aforos' : ''))}
      <p class="small">${(() => { const rmin = Math.min(...c.ref.q.filter(isFinite)), bias = !c.corr && isFinite(rmin) && (v.Q95 / rmin > 1.5 || v.Q95 / rmin < 0.67); return bias ? `<b class="err">Atención:</b> la serie GloFAS sin corregir da un estiaje (Q95 = ${S.fmt(v.Q95, 2)} m³/s) muy distinto del mes más seco de la referencia (${S.fmt(rmin, 2)} m³/s). Activa la corrección con caudales de referencia (arriba) antes de interpretar los caudales mínimos. ` : (isFinite(c.design.est) && v.low7.T.length ? estTxt(c.design.est, v.low7.T) : ''); })()}${v.low7.T.length && v.low7.T[2] && (c.corr || !(Math.min(...c.ref.q.filter(isFinite)) > 0) || (v.Q95 / Math.min(...c.ref.q.filter(isFinite)) <= 1.5 && v.Q95 / Math.min(...c.ref.q.filter(isFinite)) >= 0.67)) ? `En un año seco de cada diez, el caudal medio de 7 días baja a <b>${S.fmt(v.low7.T[2].q, 2)} m³/s</b>${v.low7.T[2].q < 2.5 ? ', por debajo de la captación de 2.5 m³/s' : ', por encima de la captación de 2.5 m³/s'}.` : ''}</p>
      <p class="small muted">${c.corr ? 'Con la corrección activa, cada máximo se multiplica por el factor de su mes: es una aproximación, porque el factor se calculó con caudales medios y no con crecidas. ' : ''}Son máximos de caudal medio diario; el pico instantáneo es mayor (en cuencas de este tamaño suele ser 1.2 a 1.6 veces). ${isFinite(c.design.q100) ? `El plano usa Q100 = ${S.fmt(c.design.q100, 0)} m³/s.` : ''}</p>
      <div class="row" style="margin-top:10px"><button class="btn primary" id="qToSim">Usar estos caudales mensuales en la simulación</button><button class="btn" id="qCsv">Serie diaria CSV</button><button class="btn" id="qCsvM">Mensual y crecidas CSV</button></div>
      <div class="biblio"><h4>Referencias bibliográficas</h4><ol>${BIB.slice().sort((a, b) => a.localeCompare(b, 'es')).map(r => `<li>${r.replace(/(https:\/\/\S+)$/, '<a href="$1" target="_blank" rel="noopener">$1</a>')}</li>`).join('')}</ol></div>
      <p class="small muted">Consultado el ${c.fecha}. GloFAS es un modelo hidrológico global (LISFLOOD forzado con ERA5) con celdas de ≈ 5 km; no reemplaza un aforo.</p>`;
    }
    box.innerHTML = h;
    $('qGet').onclick = () => Q.fetch(st);
    if (!c) return;
    const yAgo = new Date(Date.now() - 365 * 86400e3);
    Q.hydroChart($('qHyd'), c, { lines: [[c.design.q100, '#2a7a3a', 'Q100 plano']] });
    Q.hydroChart($('qHyd2'), c, { from: iso(new Date(Date.UTC(yAgo.getUTCFullYear(), yAgo.getUTCMonth(), 1))), h: 230 });
    Q.monthChart($('qMon'), c); Q.fdcChart($('qFdc'), c); Q.maxChart($('qMax'), c);
    box.querySelectorAll('input[name=qCell]').forEach(r => r.onchange = () => { const [a, b] = r.value.split(',').map(Number); Q.fetch(st, [a, b]); });
    const readRef = () => { c.ref = { name: $('qRefN').value.trim() || 'Referencia', q: MES.map((_, i) => S.num($(`qRef${i}`).value)) }; c.design = { q100: S.num($('qD100').value), est: S.num($('qDest').value) }; };
    $('qRefApply').onclick = () => { readRef(); Q.render(st); };
    $('qCorr').onchange = e => { readRef(); c.corr = e.target.checked; Q.render(st); };
    $('qToSim').onclick = () => {
      const mon = Q.monthly(c); mon.forEach((v, i) => { const el = $('qm' + i); if (el) el.value = (+v.toFixed(2)); });
      const n = $('qNote'); if (n) n.textContent = `Caudales medios mensuales de GloFAS v4 ${c.corr ? 'corregidos con «' + c.ref.name + '»' : '(sin corregir)'}, ${c.y0}–${c.y1}, celda ${S.fmt(c.chosen.lat, 3)}, ${S.fmt(c.chosen.lon, 3)}.`;
      S.toast('Caudales copiados a la simulación (pestaña Simulación → Caudales).', 'ok');
    };
    const vv = Q.view(c), ff = factors(c);
    $('qCsv').onclick = () => S.download(`caudal_glofas_diario_${c.y0}-${c.y1}.csv`, 'FECHA;Q_GLOFAS_m3s' + (c.corr ? ';Q_CORREGIDO_m3s' : '') + '\n' + c.days.map(d => `${d.t};${d.q.toFixed(3)}${c.corr ? ';' + (d.q * (isFinite(ff[d.m]) ? ff[d.m] : 1)).toFixed(3) : ''}`).join('\n') + `\n\nFuente: GloFAS v4 (Copernicus/ECMWF) vía Open-Meteo, celda ${c.chosen.lat}, ${c.chosen.lon}, consultado el ${c.fecha}.`, 'text/csv');
    $('qCsvM').onclick = () => S.download(`caudal_glofas_mensual_crecidas.csv`, ['MES;Q_GLOFAS;Q_REFERENCIA;FACTOR;Q_USADO', ...MES.map((n, i) => `${n};${c.mon[i].toFixed(3)};${isFinite(c.ref.q[i]) ? c.ref.q[i] : ''};${isFinite(ff[i]) ? ff[i].toFixed(4) : ''};${Q.monthly(c)[i].toFixed(3)}`), '', 'T_ANIOS;Q_GUMBEL_m3s', ...vv.gumbel.map(g => `${g.T};${g.q.toFixed(2)}`), '', 'ESTADISTICA;Q_m3s', `QMED;${vv.qMean.toFixed(3)}`, ...['Q10', 'Q25', 'Q50', 'Q75', 'Q90', 'Q95'].map(k => `${k};${vv[k].toFixed(3)}`), ...vv.low7.T.map(t => `7Q${t.T};${t.q.toFixed(3)}`), ...vv.low30.T.map(t => `30Q${t.T};${t.q.toFixed(3)}`), `QMIN_DIARIO;${vv.qMinD.toFixed(3)}`, '', 'ANIO;Q_MEDIO;Q_MAX_DIARIO;FECHA_MAX;Q_MIN', ...vv.annual.map(a => `${a.y};${a.mean.toFixed(3)};${a.max.toFixed(2)};${a.maxT};${a.min.toFixed(3)}`)].join('\n') + `\n\nFuente: GloFAS v4 vía Open-Meteo; referencia: ${c.ref.name}.`, 'text/csv');
  };
  // ubica el estiaje del plano entre los 7Qx de la serie
  const estTxt = (e, T) => { const hi = T.filter(t => t.q >= e), lo = T.filter(t => t.q < e); const f = t => `7Q${t.T} = ${S.fmt(t.q, 2)}`;
    return `El caudal de estiaje del plano (${S.fmt(e, 2)} m³/s) ${!hi.length ? `es mayor que el ${f(T[0])} m³/s: es un estiaje frecuente (más de un año de cada dos)` : !lo.length ? `es menor que el ${f(T[T.length - 1])} m³/s: corresponde a un estiaje más raro que uno cada ${T[T.length - 1].T} años` : `está entre el ${f(hi[hi.length - 1])} y el ${f(lo[0])} m³/s`}. `; };
  const pctAbove = (c, q) => { const f = c.corr ? factors(c) : null; let n = 0, t = 0; c.days.forEach(d => { t++; if (d.q * (f && isFinite(f[d.m]) ? f[d.m] : 1) >= q) n++; }); return t ? n / t * 100 : NaN; };
  Q.BIB = BIB; Q.MES = MES;
})(window.SED);
