/* Perfil longitudinal del cauce principal (recorrido de flujo más largo, desde la divisoria hasta la salida),
   como el perfil de recorrido de Global Watersheds: distancia contra cota, pendientes por tramo, pendiente media
   y pendiente equivalente de Taylor y Schwarz (1952). Al pasar el cursor por el gráfico se marca el punto en el mapa. */
'use strict';
(function (S) {
  const P = S.Perfil = {};
  const $ = S.$, G = S.G, FT = 'font-family="Inter,Arial,sans-serif"';
  const BIB = 'Taylor, A. B., & Schwarz, H. E. (1952). Unit-hydrograph lag and peak flow related to basin characteristics. <i>Transactions, American Geophysical Union, 33</i>(2), 235–246. https://doi.org/10.1029/TR033i002p00235';
  P.BIB = BIB;

  // puntos del perfil: de la naciente (divisoria) a la salida
  P.data = (st) => {
    const w = st.whole, g = st.grid; if (!w || !w.path || w.path.length < 3 || !g) return null;
    const path = w.path, sc = G.rowScale(g), pts = []; let d = 0;
    for (let k = 0; k < path.length; k++) {
      const i = path[k]; if (k) { const j = path[k - 1], r = (j / g.nx) | 0, diag = (i - j !== 1 && i - j !== -1 && i - j !== g.nx && i - j !== -g.nx); d += (diag ? Math.SQRT2 : 1) * g.res * sc[r]; }
      const z = g.z[i]; pts.push({ d, z: z === z ? z : NaN, i });
    }
    // cota "de cauce": el DEM tiene ruido; el lecho no puede subir aguas abajo → envolvente decreciente desde la naciente
    let zm = Infinity; pts.forEach(p => { if (p.z === p.z) zm = Math.min(zm, p.z); p.zb = zm === Infinity ? p.z : zm; });
    const L = d, z0 = pts[0].zb, z1 = pts[pts.length - 1].zb, Smed = (z0 - z1) / L;
    // pendiente equivalente de Taylor y Schwarz con 20 tramos de igual longitud
    const n = 20, seg = [];
    for (let s = 0; s < n; s++) {
      const a = L * s / n, b = L * (s + 1) / n, za = at(pts, a), zb = at(pts, b), Si = Math.max((za - zb) / (b - a), 1e-5);
      seg.push({ a, b, za, zb, S: Si });
    }
    const Seq = (L / seg.reduce((t, x) => t + (x.b - x.a) / Math.sqrt(x.S), 0)) ** 2;
    // pendiente del tramo final (últimos 2 km o el 5 % del cauce, lo que sea mayor), en la captación
    const lf = Math.min(L, Math.max(2000, 0.05 * L)), Sfin = Math.max(0, (at(pts, L - lf) - z1) / lf);
    return { pts, L, z0, z1, Smed, Seq, seg, lf, Sfin };
  };
  function at(pts, d) { // cota de cauce interpolada a la distancia d
    let lo = 0, hi = pts.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].d <= d) lo = m; else hi = m; }
    const a = pts[lo], b = pts[hi], t = b.d > a.d ? (d - a.d) / (b.d - a.d) : 0; return a.zb + (b.zb - a.zb) * Math.max(0, Math.min(1, t));
  }

  P.chart = (el, D, o = {}) => {
    const W = el.clientWidth || 640, H = o.h || 290, m = { l: 58, r: 14, t: 16, b: 40 };
    const zs = D.pts.map(p => p.z).filter(v => v === v), zmin = Math.min(...zs), zmax = Math.max(...zs);
    const lo = zmin - (zmax - zmin) * 0.04, hi = zmax + (zmax - zmin) * 0.04, yt = S.niceTicks(lo, hi, 6), dy = yt.length > 1 ? yt[1] - yt[0] : 100; while (yt[0] > lo) yt.unshift(yt[0] - dy); while (yt[yt.length - 1] < hi) yt.push(yt[yt.length - 1] + dy); const y0 = yt[0], y1 = yt[yt.length - 1];
    const xt = S.niceTicks(0, D.L / 1000, 8), xmax = Math.max(xt[xt.length - 1], D.L / 1000);
    const X = d => m.l + d / 1000 / xmax * (W - m.l - m.r), Y = z => H - m.b - (z - y0) / (y1 - y0) * (H - m.t - m.b), id = 'pf' + Math.random().toString(36).slice(2, 7);
    const step = Math.max(1, Math.floor(D.pts.length / 900)), sp = D.pts.filter((_, k) => k % step === 0 || k === D.pts.length - 1);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b8875a"/><stop offset=".55" stop-color="#d9c08f"/><stop offset="1" stop-color="#eee2c6"/></linearGradient></defs><rect width="${W}" height="${H}" fill="#fff"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" rx="6" fill="#fbf6f7"/>`;
    yt.forEach(v => s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eadcdf" stroke-dasharray="2 3"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#7a6a6d" font-size="11" ${FT}>${S.fmtInt(v)}</text>`);
    xt.forEach(v => s += `<line x1="${X(v * 1000)}" x2="${X(v * 1000)}" y1="${m.t}" y2="${H - m.b}" stroke="#f0e6e8"/><text x="${X(v * 1000)}" y="${H - m.b + 15}" text-anchor="middle" fill="#7a6a6d" font-size="11" ${FT}>${v}</text>`);
    s += `<path d="M${X(0)},${Y(y0)} ${sp.map(p => `L${X(p.d).toFixed(1)},${Y(p.z === p.z ? p.z : p.zb).toFixed(1)}`).join(' ')} L${X(D.L)},${Y(y0)} Z" fill="url(#${id})" opacity=".9"/>`;
    s += `<polyline points="${sp.map(p => `${X(p.d).toFixed(1)},${Y(p.z === p.z ? p.z : p.zb).toFixed(1)}`).join(' ')}" fill="none" stroke="#7a5230" stroke-width="1.2"/>`;
    s += `<polyline points="${sp.map(p => `${X(p.d).toFixed(1)},${Y(p.zb).toFixed(1)}`).join(' ')}" fill="none" stroke="#1d6fb8" stroke-width="2.2"/>`;
    s += `<line x1="${X(0)}" y1="${Y(D.z0)}" x2="${X(D.L)}" y2="${Y(D.z1)}" stroke="#8f2236" stroke-width="1.4" stroke-dasharray="6 4"/>`;
    s += `<circle cx="${X(D.L)}" cy="${Y(D.z1)}" r="5" fill="#f2b134" stroke="#5c1323" stroke-width="1.5"/><text x="${X(D.L) - 8}" y="${Y(D.z1) - 12}" text-anchor="end" fill="#5c1323" font-size="11" font-weight="700" ${FT} paint-order="stroke" stroke="#fff" stroke-width="3">Salida · ${S.fmtInt(D.z1)} m</text>`;
    s += `<text x="${m.l + 16}" y="${Y(D.z0) + 4}" fill="#5c1323" font-size="11" font-weight="700" ${FT} paint-order="stroke" stroke="#fff" stroke-width="3">Naciente · ${S.fmtInt(D.z0)} m</text>`;
    s += `<text x="${(m.l + W - m.r) / 2}" y="${H - 6}" text-anchor="middle" fill="#7a6a6d" font-size="11" ${FT}>Distancia desde la naciente (km)</text><text x="14" y="${(m.t + H - m.b) / 2}" text-anchor="middle" fill="#7a6a6d" font-size="11" ${FT} transform="rotate(-90 14 ${(m.t + H - m.b) / 2})">Cota (m s. n. m.)</text>`;
    s += `<line class="pfcur" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" stroke="#2a1a1d" stroke-width="1" visibility="hidden"/><rect class="pfhit" x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" fill="transparent"/>`;
    el.innerHTML = s + `</svg><div class="legend"><span><i style="background:#1d6fb8;height:3px;vertical-align:4px"></i>Lecho (cota decreciente)</span><span><i style="background:#7a5230;height:2px;vertical-align:4px"></i>Cota del DEM</span><span><i style="background:#8f2236;height:2px;vertical-align:4px"></i>Pendiente media</span></div><div class="small pfinfo" style="min-height:18px;color:#5c1323"></div>`;
    if (!o.interactive) return;
    const svg = el.querySelector('svg'), cur = el.querySelector('.pfcur'), info = el.querySelector('.pfinfo');
    const move = ev => {
      const r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width * W, d = Math.max(0, Math.min(D.L, (x - m.l) / (W - m.l - m.r) * xmax * 1000));
      let k = 0; while (k < D.pts.length - 1 && D.pts[k + 1].d < d) k++; const p = D.pts[k];
      cur.setAttribute('x1', X(p.d)); cur.setAttribute('x2', X(p.d)); cur.setAttribute('visibility', 'visible');
      const [lat, lon] = G.cellLL(S.st.grid, p.i), sg = D.seg.find(t => p.d >= t.a && p.d <= t.b);
      info.textContent = `Km ${S.fmt(p.d / 1000, 2)} desde la naciente · faltan ${S.fmt((D.L - p.d) / 1000, 2)} km a la salida · cota ${S.fmtInt(p.z === p.z ? p.z : p.zb)} m · pendiente del tramo ${S.fmt(sg ? sg.S * 100 : NaN, 2)} %`;
      const map = S.app.map(); if (!P.mk) P.mk = L.circleMarker([lat, lon], { radius: 7, color: '#5c1323', weight: 2, fillColor: '#f2b134', fillOpacity: 1, interactive: false }); P.mk.setLatLng([lat, lon]); if (!map.hasLayer(P.mk)) P.mk.addTo(map);
    };
    svg.querySelector('.pfhit').addEventListener('mousemove', move);
    svg.querySelector('.pfhit').addEventListener('mouseleave', () => { cur.setAttribute('visibility', 'hidden'); if (P.mk) S.app.map().removeLayer(P.mk); });
  };

  P.render = (st) => {
    const box = $('perfilBox'); if (!box) return;
    const D = P.data(st); if (!D) { box.innerHTML = ''; return; }
    box.innerHTML = `<h3>Perfil longitudinal del cauce principal</h3>
      <div class="kpis"><div class="kpi"><b>${S.fmt(D.L / 1000, 2)} km</b><span>Longitud (naciente a salida)</span></div><div class="kpi"><b>${S.fmtInt(D.z0 - D.z1)} m</b><span>Desnivel</span></div><div class="kpi"><b>${S.fmt(D.Smed * 100, 2)} %</b><span>Pendiente media</span></div><div class="kpi"><b>${S.fmt(D.Seq * 100, 2)} %</b><span>Pendiente equivalente (Taylor y Schwarz)</span></div><div class="kpi"><b>${S.fmt(D.Sfin, 4)}</b><span>Pendiente en los últimos ${S.fmt(D.lf / 1000, 1)} km (m/m)</span></div></div>
      <div id="chPerfil" class="chartbox"></div>
      <p class="fsrc"><b>Fuente:</b> elaboración propia con el DEM ${S.esc(st.grid.name || '')}; recorrido de flujo más largo (D8). La pendiente equivalente usa 20 tramos de igual longitud (Taylor y Schwarz, 1952).</p>
      <p class="small muted">Pasa el cursor por el gráfico para ver el punto en el mapa. La línea azul es el lecho sin los altibajos del DEM (la cota no puede subir aguas abajo); el plano de la bocatoma indica una pendiente de 0.0035 en la zona de captación.</p>
      <div class="row"><button class="btn" id="pfCsv">Perfil CSV</button></div>`;
    P.chart($('chPerfil'), D, { interactive: true });
    $('pfCsv').onclick = () => S.download('perfil_cauce_principal.csv', ['DIST_NACIENTE_M;COTA_DEM_M;COTA_LECHO_M;LAT;LON', ...D.pts.map(p => { const [la, lo] = G.cellLL(st.grid, p.i); return `${p.d.toFixed(1)};${isFinite(p.z) ? p.z.toFixed(2) : ''};${p.zb.toFixed(2)};${la.toFixed(6)};${lo.toFixed(6)}`; }), '', `LONGITUD_KM;${(D.L / 1000).toFixed(3)}`, `PENDIENTE_MEDIA;${D.Smed.toFixed(5)}`, `PENDIENTE_TAYLOR_SCHWARZ;${D.Seq.toFixed(5)}`, `PENDIENTE_TRAMO_FINAL_${(D.lf / 1000).toFixed(1)}KM;${D.Sfin.toFixed(5)}`].join('\n') + `\n\nFuente: elaboración propia con el DEM ${st.grid.name || ''}.`, 'text/csv');
  };
})(window.SED);
