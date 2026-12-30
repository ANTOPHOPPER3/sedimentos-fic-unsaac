/* Reportes: libro Excel e informe PDF */
'use strict';
(function (S) {
  const R = S.Report = {};
  const G = S.G, $ = S.$;
  const meta = st => ({ nombre: $('projName').value || 'Mi cuenca', autor: $('projAuthor').value || '', fecha: S.today() });

  /* ---------- mapa estático de la cuenca (sin teselas externas) ---------- */
  R.mapImage = (st, W = 1500) => {
    const g = st.grid, lab = st.labels, nx = g.nx;
    let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1;
    for (let i = 0; i < lab.length; i++) if (lab[i]) { const r = (i / nx) | 0, c = i - r * nx; if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c; }
    const pad = Math.round(Math.max(r1 - r0, c1 - c0) * 0.06) + 2;
    r0 = Math.max(0, r0 - pad); c0 = Math.max(0, c0 - pad); r1 = Math.min(g.ny - 1, r1 + pad); c1 = Math.min(nx - 1, c1 + pad);
    const wc = c1 - c0 + 1, hc = r1 - r0 + 1, s = W / wc, H = Math.round(hc * s);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
    const im = ctx.createImageData(W, H), px = im.data, hs = G.hillshadeFn(g, { gray: true });
    const cols = st.units.map(u => { const h = u.color.replace('#', ''); return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]; });
    const wmap = st.dist && st.wRange ? st.dist.wSpec : null, l0 = wmap ? Math.log(st.wRange[0]) : 0, l1 = wmap ? Math.log(st.wRange[1]) : 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const r = r0 + Math.floor(y / s), c = c0 + Math.floor(x / s), i = r * nx + c, o = (y * W + x) * 4;
      let col = hs(i) || [235, 235, 235]; col = [col[0] * 0.55 + 110, col[1] * 0.55 + 110, col[2] * 0.55 + 110];
      const L = lab[i];
      if (L) {
        if (wmap && wmap[i] === wmap[i]) { const e = S.ramps.erosion((Math.log(Math.max(wmap[i], 1e-6)) - l0) / (l1 - l0 || 1)); col = [col[0] * 0.25 + e[0] * 0.75, col[1] * 0.25 + e[1] * 0.75, col[2] * 0.25 + e[2] * 0.75]; }
        else { const k = cols[L - 1]; const a = st.units.length > 1 ? 0.42 : 0.22; col = [col[0] * (1 - a) + k[0] * a, col[1] * (1 - a) + k[1] * a, col[2] * (1 - a) + k[2] * a]; }
        // bordes entre unidades
        const xr = r0 + Math.floor(y / s), xc = c0 + Math.floor((x + 1) / s), yr = r0 + Math.floor((y + 1) / s);
        if ((xc !== c && lab[xr * nx + xc] !== L) || (yr !== r && lab[yr * nx + c] !== L)) col = [255, 255, 255];
      }
      px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
    // contorno exterior engrosado
    ctx.lineJoin = 'round';
    const outline = (rings, color, w) => { ctx.strokeStyle = color; ctx.lineWidth = w; rings.forEach(rg => { ctx.beginPath(); B.smooth(rg).forEach((p, k) => { const X = (p[1] - c0) * s, Y = (p[0] - r0) * s; k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.closePath(); ctx.stroke(); }); };
    const B = S.B;
    outline(st.whole.rings.filter(r => r.area > 0).slice(0, 5), '#7a1b2f', Math.max(3, W / 400));
    // ríos
    const mo = st.streams.maxOrder || 1;
    ctx.strokeStyle = '#1f78b4'; ctx.lineCap = 'round';
    (st.streams.segs || []).forEach(sg => { ctx.lineWidth = 0.6 + 3 * sg.order / mo; ctx.beginPath(); sg.cells.forEach((i, k) => { const r = (i / nx) | 0, c = i - r * nx, X = (c - c0 + 0.5) * s, Y = (r - r0 + 0.5) * s; k ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); ctx.stroke(); });
    // salidas y etiquetas
    ctx.font = `600 ${Math.round(W / 70)}px Inter, Arial, sans-serif`; ctx.textAlign = 'center';
    st.units.forEach(u => { const r = (u.cell / nx) | 0, c = u.cell - r * nx, X = (c - c0 + 0.5) * s, Y = (r - r0 + 0.5) * s; ctx.fillStyle = '#f2b134'; ctx.beginPath(); ctx.arc(X, Y, W / 160, 0, 7); ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.stroke(); if (st.units.length > 1) { ctx.fillStyle = '#5c1323'; ctx.fillText(u.code, X, Y - W / 110); } });
    // norte y escala
    const cs = G.cellSizeM(g), mPerPx = cs / s;
    const nice = [100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000].find(v => v / mPerPx > W * 0.12) || 50000;
    const bw = nice / mPerPx, bx = W * 0.04, by = H - H * 0.05;
    ctx.fillStyle = '#ffffffd9'; ctx.fillRect(bx - 10, by - 30, bw + 20, 44);
    ctx.fillStyle = '#2a1a1d'; ctx.fillRect(bx, by - 6, bw / 2, 6); ctx.strokeStyle = '#2a1a1d'; ctx.lineWidth = 1.5; ctx.strokeRect(bx, by - 6, bw, 6);
    ctx.textAlign = 'center'; ctx.font = `600 ${Math.round(W / 80)}px Inter, Arial, sans-serif`; ctx.fillText(nice >= 1000 ? (nice / 1000) + ' km' : nice + ' m', bx + bw / 2, by - 12);
    const nxp = W - W * 0.06, nyp = H * 0.08; ctx.fillStyle = '#ffffffd9'; ctx.beginPath(); ctx.arc(nxp, nyp + W * 0.008, W * 0.03, 0, 7); ctx.fill();
    ctx.fillStyle = '#2a1a1d'; ctx.beginPath(); ctx.moveTo(nxp, nyp - W * 0.015); ctx.lineTo(nxp + W * 0.01, nyp + W * 0.015); ctx.lineTo(nxp, nyp + W * 0.008); ctx.lineTo(nxp - W * 0.01, nyp + W * 0.015); ctx.closePath(); ctx.fill();
    ctx.fillText('N', nxp, nyp + W * 0.03);
    return { url: cv.toDataURL('image/jpeg', 0.9), w: W, h: H };
  };

  const svgToPng = (el, w = 900) => new Promise(res => {
    const svg = el && el.querySelector('svg'); if (!svg) return res(null);
    const c = svg.cloneNode(true), vb = svg.viewBox.baseVal; c.setAttribute('width', vb.width); c.setAttribute('height', vb.height); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(c));
    const img = new Image(); img.onload = () => { const k = w / vb.width, cv = document.createElement('canvas'); cv.width = w; cv.height = vb.height * k; const x = cv.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); x.drawImage(img, 0, 0, cv.width, cv.height); res({ url: cv.toDataURL('image/jpeg', 0.92), w: cv.width, h: cv.height }); };
    img.onerror = () => res(null); img.src = url;
  });
  const imgData = (src) => new Promise(res => { const i = new Image(); i.onload = () => { const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); res(c.toDataURL('image/png')); }; i.onerror = () => res(null); i.src = src; });

  /* ---------- Excel ---------- */
  R.excel = async (st) => {
    if (!st.units.length) { S.toast('Primero delimita la cuenca.', 'warn'); return; }
    try { await S.need('xlsx.full.min.js'); } catch (e) { S.toast(e.message, 'err'); return; }
    const m = meta(st), wb = XLSX.utils.book_new();
    const add = (name, rows, widths) => { rows = rows.map(r => r.map(v => typeof v === 'number' ? (isFinite(v) ? v : '') : (v ?? ''))); const ws = XLSX.utils.aoa_to_sheet(rows); if (widths) ws['!cols'] = widths.map(w => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name); };
    const ll = st.outletLL || {}, u0 = ll.lat ? S.toUTM(ll.lat, ll.lon) : {};
    const tot = st.epmTot;
    add('Resumen', [[st.cfg.titulo], [st.cfg.subtitulo], [], ['Proyecto', m.nombre], ['Autor(es)', m.autor], ['Fecha', m.fecha], [],
      ['Punto de salida (lat, lon)', ll.lat, ll.lon], ['UTM WGS 84', u0.zone, u0.e, u0.n], ['Terreno (DEM)', st.grid.name], ['Tamaño de celda (m)', +G.cellSizeM(st.grid).toFixed(2)], [],
      ['Área F (km²)', st.whole.F], ['Perímetro O (km)', st.whole.O], ['Longitud del cauce principal Lv (km)', st.whole.Lv], ['Altitud media (m)', st.whole.Hsr], ['Pendiente media (m/m)', st.whole.Isr], ['Número de unidades', st.units.length], [],
      ['Erosión bruta W (m³/año)', tot ? tot.W : ''], ['Producción de sedimentos G (m³/año)', tot ? tot.G : ''], ['G específica (m³/km²/año)', tot ? tot.G / tot.F : ''], [], [st.cfg.pie]], [44, 22, 16, 16]);
    add('Parámetros', [['Unidad', 'Código', 'F (km²)', 'O (km)', 'Lv (km)', 'Hmín (m)', 'Hmáx (m)', 'Hmed (m)', 'D (m)', 'Isr (m/m)', 'Kc', 'Dd (km/km²)', 'Salida lat', 'Salida lon'],
      ...st.units.map(u => { const [la, lo] = G.cellLL(st.grid, u.cell); return [u.name, u.code, u.p.F, u.p.O, u.p.Lv, u.p.Hmin, u.p.Hmax, u.p.Hsr, u.p.D, u.p.Isr, u.p.Kc, u.p.Dd, la, lo]; })], [16, 8, 10, 10, 10, 10, 10, 10, 10, 10, 8, 10, 12, 12]);
    add('Gavrilović', [['Unidad', 't0 (°C)', 'H (mm)', 'Y', 'Xa', 'φ', 'Isr', 'T', 'Z', 'Categoría', 'W (m³/año)', 'Ru', 'G (m³/año)', 'G/km² (m³/km²/año)'],
      ...st.units.map(u => [u.name, u.inp.t0, u.inp.H, u.inp.Y, u.inp.Xa, u.inp.phi, u.p.Isr, u.r?.T, u.r?.Z, u.r ? u.r.cat.join(' ') : 'sin datos', u.r?.W, u.r?.Ru, u.r?.G, u.r?.Gk])], [16, 8, 8, 6, 6, 6, 8, 8, 8, 14, 14, 8, 14, 14]);
    if (st.clima) {
      const c = st.clima, M = S.Clima.MES, mo = c.monthly, sx = c.stats;
      add('Clima', [['Fuente', c.fuente], ['Período', c.y0 + '–' + c.y1], ['Gradiente de temperatura (°C/km)', c.grad], ['Consulta', c.fecha], ['ET₀', 'FAO-56 Penman-Monteith (Allen et al., 1998)'], [],
        ['Resumen anual de la cuenca', 'Media', 'Desv. estándar', 'Mínimo', 'Año', 'Máximo', 'Año', 'Tendencia de Sen (por década)', 'p Mann-Kendall'],
        ...[['P', 'Precipitación (mm/año)'], ['Pmax', 'Lluvia máxima diaria (mm)'], ['T', 'Temperatura media (°C)'], ['Tx', 'Temperatura máxima (°C)'], ['Tn', 'Temperatura mínima (°C)'], ['V2', 'Viento a 2 m (m/s)'], ['V10', 'Viento a 10 m (m/s)'], ['Rs', 'Radiación solar (MJ/m²/día)'], ['RH', 'Humedad relativa (%)'], ['ET0', 'ET₀ (mm/año)']].filter(([k]) => sx[k]).map(([k, n]) => { const q = sx[k]; return [n, q.mean, q.sd, q.min, q.yMin, q.max, q.yMax, q.tr ? q.tr.sen * 10 : '', q.tr ? q.tr.p : '']; }),
        ...(c.pmax ? [['hb para IntErO (mm)', c.pmax.hb]] : []), [],
        ['REGISTRO ANUAL'], ['Año', 'P (mm)', 'Pmáx diaria (mm)', 'T (°C)', 'Tmáx (°C)', 'Tmín (°C)', 'V2 (m/s)', 'V10 (m/s)', 'Dirección 10 m (°)', 'Rs (MJ/m²/día)', 'HR (%)', 'ET₀ (mm)'],
        ...c.annual.map(a => [a.y, a.P, a.Pmax, a.T, a.Tx, a.Tn, a.V2, a.V10, a.D10, a.Rs, a.RH, a.ET0]), [],
        ['CLIMA MEDIO MENSUAL'], ['Mes', 'P (mm)', 'T (°C)', 'Tmáx (°C)', 'Tmín (°C)', 'V2 (m/s)', 'V10 (m/s)', 'Rs (MJ/m²/día)', 'HR (%)', 'ET₀ (mm)'],
        ...M.map((m, i) => [m, mo.P[i], mo.T[i], mo.Tx[i], mo.Tn[i], mo.V2[i], mo.V10[i], mo.Rs[i], mo.RH[i], mo.ET0[i]]), [],
        ...(c.units.length ? [['POR SUBCUENCA'], ['Unidad', 't₀ corregido (°C)', 'H (mm/año)', 'ET₀ (mm/año)', 'V10 (m/s)', 'Rs (MJ/m²/día)', 'HR (%)', 'Altitud media (m)', 'Altitud de la celda de datos (m)', 'Puntos'], ...st.units.map((u, k) => { const x = c.units[k] || {}; return [u.name, x.t0, x.H, x.ET0, x.V10, x.Rs, x.RH, u.p.Hsr, x.elev, x.n]; }), []] : []),
        ...(c.rose ? [['ROSA DE VIENTOS (% de días, viento a 10 m)'], ['Dirección', '0–1 m/s', '1–2', '2–3', '3–4', '4–6', '6+ m/s', 'Total'], ...['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'].map((d, i) => [d, ...c.rose.f[i], c.rose.f[i].reduce((s, x) => s + x, 0)]), ['Calmas (< 0.5 m/s)', c.rose.calm], []] : []),
        ['Puntos de datos'], ['Punto', 'Unidad', 'Lat', 'Lon', 'Altitud (m)', 'P anual (mm)', 'T anual (°C)'], ...c.pts.map((p, i) => [i + 1, p.unit >= 0 ? st.units[p.unit].name : 'Cuenca', p.lat, p.lon, p.elev, p.P, p.T])],
        [34, 14, 14, 12, 10, 12, 10, 14, 14, 14, 10, 12]);
    }
    { const pf = S.Perfil && S.Perfil.data(st); if (pf) { const stp = Math.max(1, Math.floor(pf.pts.length / 2000)); add('Perfil del cauce', [['Longitud (km)', +(pf.L / 1000).toFixed(3)], ['Cota naciente (m)', +pf.z0.toFixed(1)], ['Cota salida (m)', +pf.z1.toFixed(1)], ['Pendiente media (m/m)', +pf.Smed.toFixed(5)], ['Pendiente equivalente Taylor y Schwarz (m/m)', +pf.Seq.toFixed(5)], [`Pendiente últimos ${(pf.lf / 1000).toFixed(1)} km (m/m)`, +pf.Sfin.toFixed(5)], [], ['Distancia desde la naciente (m)', 'Cota DEM (m)', 'Cota lecho (m)'], ...pf.pts.filter((_, k) => k % stp === 0 || k === pf.pts.length - 1).map(p => [+p.d.toFixed(1), isFinite(p.z) ? +p.z.toFixed(2) : '', +p.zb.toFixed(2)])], [40, 14, 14]); } }
    if (st.caudal && st.caudal.days) {
      const c = st.caudal, v = S.Caudal.view(c), mon = S.Caudal.monthly(c), M = S.Caudal.MES;
      add('Caudal GloFAS', [['Fuente', 'GloFAS v4 (Copernicus/ECMWF) vía Open-Meteo Flood API'], ['Celda', c.chosen.lat + ', ' + c.chosen.lon], ['Período', c.y0 + '–' + c.y1], ['Consulta', c.fecha], ['Corrección', c.corr ? 'Sí, con ' + c.ref.name : 'No'], [],
        ['Mes', 'Q GloFAS (m³/s)', 'σ entre años', 'Q referencia', 'Factor', 'Q usado'], ...M.map((m, i) => [m, c.mon[i], c.monSd[i], c.ref.q[i], isFinite(c.ref.q[i]) && c.mon[i] > 0 ? c.ref.q[i] / c.mon[i] : '', mon[i]]), [],
        ['Q medio', v.qMean], ['Q10', v.Q10], ['Q25', v.Q25], ['Q50', v.Q50], ['Q75', v.Q75], ['Q90', v.Q90], ['Q95', v.Q95], ...v.low7.T.map(t => ['7Q' + t.T + ' (Log-Pearson III)', t.q]), ...v.low30.T.map(t => ['30Q' + t.T + ' (Log-Pearson III)', t.q]), ['Mínimo diario', v.qMinD], ['Máximo diario', v.rec.q, v.rec.t], [],
        ['T (años)', 'Q Gumbel (m³/s)'], ...v.gumbel.map(g => [g.T, g.q]), [], ['Año', 'Q medio', 'Q máx. diario', 'Fecha', 'Q mín.'], ...v.annual.map(a => [a.y, a.mean, a.max, a.maxT, a.min])], [22, 16, 14, 14, 10, 12]);
      add('Caudal diario', [['Fecha', 'Q GloFAS (m³/s)', ...(c.corr ? ['Q corregido'] : [])], ...c.days.map((d, k) => [d.t, d.q, ...(c.corr ? [v.days[k] ? v.days[k].q : ''] : [])])], [12, 14, 14]);
    }
    if (st.pisco) { const p = st.pisco; add('Lluvia PISCO', [['Fuente', `PISCOp v2.1 ${p.ver || 'unstable'} (Aybar et al., 2020)${p.T ? ' y PISCOt v1.1 stable (SENAMHI)' : ''}, IRI Climate Data Library`], ['Celdas', p.cells.length], ['Consulta', p.fecha], ...(p.T ? [['t₀ media de la cuenca (°C)', +p.T.mean.toFixed(2)]] : []), [], ['Año', 'P (mm)'], ...p.annual.map(a => [a.y, +a.P.toFixed(1)]), [], ['Mes', 'P (mm)', 'T (°C)'], ...S.Caudal.MES.map((m, i) => [m, +p.monthly[i].toFixed(1), p.T ? +p.T.monthly[i].toFixed(2) : '']), [], ...(st.units && p.unitsH.length ? [['Unidad', 'H PISCO (mm/año)', 't₀ PISCOt (°C)'], ...st.units.map((u, k) => [u.name, +p.unitsH[k].toFixed(1), p.T ? +p.T.units[k].toFixed(2) : ''])] : [])], [26, 16, 14]); }
    if (S.Campo && (S.Campo.data.pts.length || S.Campo.data.aforos.length || S.Campo.data.fotos.length)) { const D = S.Campo.data, cmp = S.Campo.compare(); add('Datos de campo', [['PUNTOS'], ['Nombre', 'Latitud', 'Longitud', 'Cota (m)', 'Nota'], ...D.pts.map(p => [p.name, p.lat, p.lon, p.z, p.note]), [], ['FOTOS'], ['Archivo', 'Latitud', 'Longitud', 'Fecha'], ...D.fotos.map(f => [f.name, f.lat, f.lon, f.date]), [], ['AFOROS'], ['Fecha', 'Q medido (m³/s)', 'Método', 'Lugar', 'Q GloFAS ese día'], ...(cmp || D.aforos).map(a => [a.fecha, a.q, a.metodo, a.lugar, a.g ?? ''])], [18, 12, 12, 12, 30]); }
    if (st.mapas && Object.keys(st.mapas).length) {
      const rows = [['MAPAS TEMÁTICOS DE LA CUENCA (elaboración propia; fuentes en la pestaña Método)'], []];
      Object.entries(st.mapas).forEach(([k, m]) => { const D = S.Suelos.DEFS[k]; rows.push([D.t + ' · ' + D.s]);
        if (m.A.cat) { const geo = m.L.classes.some(c => c.code); rows.push(geo ? ['Símbolo', 'Unidad', 'Descripción', 'Área (km²)', '%'] : ['Clase', 'Descripción', 'Área (km²)', '%']); m.L.classes.map((c, i) => [c, m.A.cnt[i]]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).forEach(([c, a]) => rows.push(geo ? [c.code || '', c.name, c.desc || '', +a.toFixed(3), +(a / m.A.total * 100).toFixed(2)] : [c.name, c.desc || '', +a.toFixed(3), +(a / m.A.total * 100).toFixed(2)])); }
        else { rows.push(['Unidad', D.unit]); rows.push(['Cuenca (media)', +m.A.mean.toFixed(4)]); if (st.units.length > 1) st.units.forEach((u, j) => rows.push([u.name, +m.A.meanU[j].toFixed(4)])); }
        rows.push([]); });
      add('Mapas temáticos', rows, [16, 40, 50, 12, 10]);
    }
    if (st.dist) add('Celda por celda', [['Unidad', 'W (m³/año)', 'Ru', 'G (m³/año)', 'G/km²', 'Área sin datos (km²)'], ...st.units.map((u, k) => [u.name, st.dist.res[k].W, st.dist.res[k].Ru, st.dist.res[k].G, st.dist.res[k].Gk, st.dist.res[k].missing]), [], ['Capas usadas', st.dist.used.join(', ') || 'solo pendiente por celda']], [16, 14, 8, 14, 12, 16]);
    if (st.sens) {
      const s = st.sens;
      add('Sensibilidad', [['Parámetro', 'Variación (%)', 'G total (m³/año)', 'ΔG (%)', 'IS', 'Clase (Lenhart et al., 2002)', ...st.units.map(u => 'IS ' + u.name)],
        ...s.rows.map(r => [r.name, r.pc, r.tot, r.dTot, r.IS, S.Sens.classify(r.IS), ...r.units.map(x => x.IS)]), [], ['G base (m³/año)', s.baseTot], ['Modo', s.mode === 'dist' ? 'celda por celda' : 'por subcuenca']], [30, 12, 16, 10, 10, 26]);
    }
    if (st.spear) add('Spearman', [['Variable', 'rs', 'p', 'n', 'Interpretación'], ...st.spear.rows.map(r => [r.name, r.rs, r.p, r.n, S.Sens.strength(r.rs)]), [], ['Variable respuesta', { Gk: 'G/km²', G: 'G total', Wk: 'W/km²' }[st.spear.target]]], [30, 10, 10, 6, 30]);
    if (st.simRes) {
      const r = st.simRes, p = r.prm;
      add('Simulación 2D', [['Zona', r.name], ['Celdas', r.nx + ' × ' + r.ny], ['Tamaño de celda (m)', r.dx], ['Modo', p.mode === 'evento' ? 'Evento constante' : 'Año completo'], ['n lecho', p.nBed], ['n estructura', p.nStr], ['d50 (mm)', p.d50], ['Porosidad', p.por], ['θc', p.thc], ['α MPM', p.alpha], ['MORFAC', p.morfac], ['Aporte de sedimento', p.sedIn === 'gavrilovic' ? 'Gavrilović G = ' + p.Gyear + ' m³/año' : 'Equilibrio'], [],
        ['Depósito (m³)', r.vol.dep], ['Erosión (m³)', r.vol.ero], ['Cambio neto (m³)', r.vol.net], [], ['Tiempo (días)', 'Q (m³/s)', 'Depósito (m³)', 'Erosión (m³)', 'Neto (m³)', 'Sedimento entrante (m³)'], ...r.series.map(x => [x.t, x.Q, x.dep, x.ero, x.net, x.sin])], [22, 14, 14, 14, 14, 18]);
    }
    add('Fuentes y créditos', [['Fuente', 'Descripción', 'Enlace'], ...S.Method.CREDITS, [], ['Referencias'], ...S.Method.REFS.map(r => [r]), [], [st.cfg.autores || ''], [st.cfg.pie_ingenieros || ''], [st.cfg.pie_autores || ''], [st.cfg.pie]], [34, 70, 50]);
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
    S.download(m.nombre.replace(/[\\/:*?"<>|]/g, '') + ' - sedimentos.xlsx', new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  };

  /* ---------- PDF ---------- */
  R.pdf = async (st) => {
    if (!st.units.length) { S.toast('Primero delimita la cuenca.', 'warn'); return; }
    S.busy('Armando el informe PDF…');
    try {
      await S.need('jspdf.umd.min.js'); await S.need('jspdf.plugin.autotable.min.js');
      const { jsPDF } = window.jspdf, doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true }), m = meta(st);
      const PW = 210, PH = 297, ML = 16, CW = PW - 2 * ML;
      const deep = [92, 19, 35], acc = [217, 162, 58];
      const [lu, lf] = await Promise.all([imgData('img/unsaac.png'), imgData('img/fic.png')]);
      let FONT = 'helvetica';
      try {
        const b64 = async u => { const b = new Uint8Array(await (await fetch(u)).arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000)); return btoa(s); };
        const [r, bd] = await Promise.all([b64('fonts/pdf.ttf'), b64('fonts/pdf-Bold.ttf')]);
        doc.addFileToVFS('pdf.ttf', r); doc.addFont('pdf.ttf', 'dejavu', 'normal'); doc.addFileToVFS('pdf-Bold.ttf', bd); doc.addFont('pdf-Bold.ttf', 'dejavu', 'bold'); FONT = 'dejavu';
      } catch (e) { console.warn('Fuente PDF no disponible', e); }
      let y = 0; const withHead = new Set();
      const header = () => { withHead.add(doc.getNumberOfPages()); doc.setFillColor(...deep); doc.rect(0, 0, PW, 26, 'F'); if (lu) doc.addImage(lu, 'PNG', ML, 4, 17, 18); if (lf) doc.addImage(lf, 'PNG', ML + 20, 4, 18, 18); doc.setTextColor(255); doc.setFont(FONT, 'bold'); doc.setFontSize(10.5); doc.text(doc.splitTextToSize(st.cfg.titulo.toUpperCase(), PW - ML - 44 - ML), ML + 42, 11.5); doc.setFont(FONT, 'normal'); doc.setFontSize(9.5); doc.text(st.cfg.subtitulo, ML + 42, 20.5); y = 34; doc.setTextColor(20, 38, 44); };
      const need = h => { if (y + h > PH - 18) { doc.addPage(); header(); } };
      const h2 = t => { need(34); doc.setFont(FONT, 'bold'); doc.setFontSize(13); doc.setTextColor(...deep); doc.text(t, ML, y); y += 2; doc.setDrawColor(...acc); doc.setLineWidth(0.6); doc.line(ML, y, ML + 22, y); y += 6; doc.setTextColor(20, 38, 44); doc.setFont(FONT, 'normal'); doc.setFontSize(10); };
      const para = t => { const l = doc.splitTextToSize(t, CW); need(l.length * 4.6); doc.text(l, ML, y); y += l.length * 4.6 + 2; };
      const table = (head, body, opt = {}) => { need(22); doc.autoTable({ rowPageBreak: 'avoid', startY: y, head: [head], body, margin: { left: ML, right: ML, top: 32 }, styles: { font: FONT, fontSize: opt.fs || 8.5, cellPadding: 1.4, halign: 'right' }, headStyles: { fillColor: deep, halign: 'center', font: FONT, fontStyle: 'bold' }, columnStyles: { 0: { halign: 'left' } }, alternateRowStyles: { fillColor: [244, 248, 249] }, didDrawPage: d => { if (d.pageNumber > 1 && d.cursor) { } } }); y = doc.lastAutoTable.finalY + 6; };
      const image = (im, wmm, maxH = 150) => { if (!im) return; let h = wmm * im.h / im.w; if (h > maxH) { wmm = wmm * maxH / h; h = maxH; } need(h + 4); doc.addImage(im.url, im.url.startsWith('data:image/png') ? 'PNG' : 'JPEG', ML + (CW - wmm) / 2, y, wmm, h); y += h + 5; };
      const f = (v, d = 2) => S.fmt(v, d), fi = v => S.fmtInt(v);

      header();
      doc.setFont(FONT, 'bold'); doc.setFontSize(18); doc.setTextColor(...deep); doc.text(m.nombre, ML, y + 2); y += 9;
      doc.setFont(FONT, 'normal'); doc.setFontSize(10); doc.setTextColor(93, 114, 121);
      doc.text(`${m.autor ? m.autor + ' · ' : ''}${m.fecha} · Terreno: ${st.grid.name}`, ML, y); y += 8; doc.setTextColor(20, 38, 44);
      const ll = st.outletLL, uu = S.toUTM(ll.lat, ll.lon);
      const tot = st.epmTot;
      if (tot) { doc.setFillColor(...deep); doc.roundedRect(ML, y, CW, 20, 2, 2, 'F'); doc.setTextColor(255); doc.setFont(FONT, 'bold'); doc.setFontSize(20); doc.text(`${fi(tot.G)} m³/año`, ML + 6, y + 10); doc.setFontSize(9.5); doc.setFont(FONT, 'normal'); doc.text(`Producción de sedimentos en la salida (G, Gavrilović) · ${f(tot.G / tot.F, 1)} m³/km²/año · W = ${fi(tot.W)} m³/año`, ML + 6, y + 16); doc.setTextColor(20, 38, 44); y += 26; }
      h2('1. Cuenca delimitada');
      para(`Punto de salida: ${ll.lat.toFixed(5)}, ${ll.lon.toFixed(5)} (UTM ${uu.zone} ${fi(uu.e)} E, ${fi(uu.n)} N). Área ${f(st.whole.F, 2)} km², perímetro ${f(st.whole.O, 2)} km, cauce principal ${f(st.whole.Lv, 2)} km, cotas de ${fi(st.whole.Hmin)} a ${fi(st.whole.Hmax)} m s. n. m., pendiente media ${f(st.whole.Isr * 100, 1)} %, ${st.units.length} unidad(es).`);
      image(R.mapImage(st, 1500), CW);
      doc.setFontSize(8); doc.setTextColor(93, 114, 121); para(`Figura 1. Cuenca${st.units.length > 1 ? ' y unidades' : ''}, red de drenaje (umbral ${f(st.thrKm2, 2)} km²) y punto de salida${st.dist ? '; colores: erosión bruta específica W' : ''}. Relieve: ${st.grid.name}.`); doc.setFontSize(10); doc.setTextColor(20, 38, 44);
      h2('2. Parámetros morfométricos');
      table(['Unidad', 'F km²', 'O km', 'Lv km', 'Hmín', 'Hmáx', 'Hmed', 'D m', 'Isr', 'Kc'], st.units.map(u => [u.name, f(u.p.F, 3), f(u.p.O), f(u.p.Lv), fi(u.p.Hmin), fi(u.p.Hmax), fi(u.p.Hsr), fi(u.p.D), f(u.p.Isr, 3), f(u.p.Kc)]));
      const hy = await svgToPng($('chHyps'), 1000); if (hy) { image(hy, CW * 0.8); }
      const pf = S.Perfil && S.Perfil.data(st); if (pf) { para(`Perfil longitudinal del cauce principal: ${f(pf.L / 1000, 2)} km desde la naciente (${fi(pf.z0)} m) hasta la salida (${fi(pf.z1)} m); pendiente media ${f(pf.Smed * 100, 2)} %, pendiente equivalente de Taylor y Schwarz (1952) ${f(pf.Seq * 100, 2)} %, pendiente en los últimos ${f(pf.lf / 1000, 1)} km ${pf.Sfin.toFixed(4)} m/m.`); const pi = $('chPerfil') && await svgToPng($('chPerfil'), 1100); if (pi) image(pi, CW * 0.9); }
      if (st.clima) {
        const c = st.clima, sx = c.stats; h2('Clima e hidrología de la cuenca');
        para(`Fuente: ${c.fuente}. Período ${c.y0}–${c.y1}. Precipitación media anual ${fi(sx.P && sx.P.mean)} mm (desviación estándar ${fi(sx.P && sx.P.sd)} mm; año más lluvioso ${sx.P ? sx.P.yMax : '—'}, más seco ${sx.P ? sx.P.yMin : '—'}); temperatura media ${f(sx.T && sx.T.mean, 1)} °C; viento medio ${f(sx.V10 && sx.V10.mean, 2)} m/s a 10 m y ${f(sx.V2 && sx.V2.mean, 2)} m/s a 2 m; radiación ${f(sx.Rs && sx.Rs.mean, 1)} MJ/m²/día; humedad relativa ${f(sx.RH && sx.RH.mean, 0)} %; ET₀ (FAO-56 Penman-Monteith) ${fi(sx.ET0 && sx.ET0.mean)} mm/año.`);
        const a1 = await svgToPng($('clAnnP'), 1100); if (a1) { image(a1, CW); doc.setFontSize(8); doc.setTextColor(93, 114, 121); para('Registro anual de precipitación: media (línea discontinua), ±1 desviación estándar (banda) y tendencia de Sen.'); doc.setFontSize(10); doc.setTextColor(20, 38, 44); }
        const a2 = await svgToPng($('clMon'), 1100); if (a2) image(a2, CW * 0.9);
        const a3 = await svgToPng($('clAnnV'), 1100); if (a3) image(a3, CW * 0.9);
        const a4 = await svgToPng($('clRose'), 800); if (a4) image(a4, CW * 0.55);
        table(['Año', 'P mm', 'T °C', 'Tmáx', 'Tmín', 'V2 m/s', 'V10 m/s', 'HR %', 'ET₀ mm'], c.annual.map(a => [a.y, fi(a.P), f(a.T, 1), f(a.Tx, 1), f(a.Tn, 1), f(a.V2), f(a.V10), f(a.RH, 0), fi(a.ET0)]), { fs: 7.5 });
      }
      if (st.caudal && st.caudal.days) {
        const c = st.caudal, v = S.Caudal.view(c); h2('Caudal del río (GloFAS)');
        para(`Serie diaria de GloFAS v4 en la celda ${c.chosen.lat.toFixed(3)}, ${c.chosen.lon.toFixed(3)}, ${c.y0}–${c.y1}${c.corr ? ', corregida con ' + c.ref.name : ''}. Q medio ${f(v.qMean)} m³/s; Q95 ${f(v.Q95)} m³/s; Q50 ${f(v.Q50)} m³/s; Q100 (Gumbel) ${f(v.gumbel.find(g => g.T === 100).q, 1)} m³/s.${v.low7.T.length ? ` Caudales mínimos (Log-Pearson III, Riggs, 1972): 7Q2 ${f(v.low7.T[0].q, 2)}, 7Q10 ${f(v.low7.T[2].q, 2)} m³/s.` : ''}`);
        for (const id of ['qHyd', 'qMon', 'qFdc', 'qMax']) { const im = $(id) && await svgToPng($(id), 1100); if (im) image(im, CW * 0.9); }
      }
      if (st.pisco) { const p = st.pisco; h2('Lluvia PISCO (SENAMHI)'); para(`PISCOp v2.1 ${p.ver || 'unstable'} (Aybar et al., 2020), ${p.cells.length} celdas ponderadas por área, ${p.y0}–${p.y1}: precipitación media anual ${fi(p.annual.reduce((a, b) => a + b.P, 0) / p.annual.length)} mm.${p.T ? ` Temperatura media anual PISCOt v1.1 (${p.T.y0}–${p.T.y1}): ${p.T.mean.toFixed(1)} °C.` : ''}`); for (const id of ['psAnn', 'psCmp']) { const im = $(id) && await svgToPng($(id), 1100); if (im) image(im, CW * 0.9); } }
      if (st.mapas && Object.keys(st.mapas).length) { h2('Mapas temáticos de la cuenca'); for (const k of Object.keys(st.mapas)) { try { const url = await S.Suelos.figurePNG(st, k); if (url) image(url, CW); } catch (e) { console.error(e); } } }
      h2('3. Método de Gavrilović');
      para('T = √(t₀/10 + 0.1);  Z = Y·Xa·(φ + √Isr);  W = T·H·π·√Z³·F;  Ru = √(O·D)/[0.25·(Lv + 10)];  G = W·Ru  (Gavrilović, 1988).');
      table(['Unidad', 't₀ °C', 'H mm', 'Y', 'Xa', 'φ'], st.units.map(u => [u.name, f(u.inp.t0, 1), fi(u.inp.H), f(u.inp.Y, 3), f(u.inp.Xa, 3), f(u.inp.phi, 3)]));
      if (st.units.some(u => u.r)) table(['Unidad', 'T', 'Z', 'Categoría', 'W m³/año', 'Ru', 'G m³/año', 'G/km²'], st.units.map(u => u.r ? [u.name, f(u.r.T, 3), f(u.r.Z, 3), u.r.cat.join(' '), fi(u.r.W), f(u.r.Ru, 3), fi(u.r.G), f(u.r.Gk, 1)] : [u.name, '—', '—', 'sin datos', '—', '—', '—', '—']));
      if (st.dist) { para(`Cálculo celda por celda (capas: ${st.dist.used.join(', ') || 'pendiente por celda'}): G = ${fi(st.dist.res.reduce((s, x) => s + x.G, 0))} m³/año.`); }
      if (st.sens) {
        const s = st.sens; h2('4. Análisis de sensibilidad');
        para(`Variación de un parámetro a la vez sobre G total (${fi(s.baseTot)} m³/año). IS = (ΔG/G)/(ΔP/P); clases según Lenhart et al. (2002).`);
        table(['Parámetro', ...s.pcts.map(p => (p > 0 ? '+' : '') + p + ' %'), 'Clase (+10 %)'], s.params.map(P => [P.name, ...s.pcts.map(pc => { const r = s.rows.find(x => x.k === P.k && x.pc === pc); return f(r.dTot, 2) + ' %'; }), S.Sens.classify((s.rows.find(x => x.k === P.k && x.pc === 10) || s.rows.find(x => x.k === P.k)).IS)]), { fs: 8 });
        const sp = await svgToPng($('spider'), 1000); if (sp) image(sp, CW * 0.8);
      }
      if (st.spear) { h2((st.sens ? '5' : '4') + '. Correlación de Spearman'); table(['Variable', 'rs', 'p', 'Interpretación'], st.spear.rows.map(r => [r.name, f(r.rs, 3), isFinite(r.p) ? f(r.p, 3) : '—', S.Sens.strength(r.rs)])); }
      if (st.simRes) {
        const r = st.simRes; h2('Simulación 2D de sedimentos');
        para(`${r.name}: ${r.nx} × ${r.ny} celdas de ${f(r.dx, 2)} m. Flujo inercial local y arrastre de fondo Meyer-Peter y Müller con Exner (MORFAC ${fi(r.morfac)}). Depósito ${fi(r.vol.dep)} m³, erosión ${fi(r.vol.ero)} m³, cambio neto ${fi(r.vol.net)} m³. Resultado didáctico.`);
        const im = await new Promise(res => { const i = new Image(); i.onload = () => res({ url: r.image, w: i.width, h: i.height }); i.src = r.image; }); image(im, CW);
      }
      h2('Referencias'); doc.setFontSize(8.5); S.Method.REFS.forEach(t => para(t)); doc.setFontSize(10);
      h2('Fuentes de datos y créditos'); doc.setFontSize(8.5); S.Method.CREDITS.forEach(c => para(`${c[0]}: ${c[1]}`)); para(st.cfg.autores || ''); if (st.cfg.pie_ingenieros) para(st.cfg.pie_ingenieros.replace(/\s+·\s+/g, ' · ')); if (st.cfg.pie_autores) para(st.cfg.pie_autores.replace(/\s+·\s+/g, ' · ')); doc.setFontSize(10);
      const n = doc.getNumberOfPages();
      for (let i = 2; i <= n; i++) if (!withHead.has(i)) { doc.setPage(i); header(); }
      for (let i = 1; i <= n; i++) { doc.setPage(i); doc.setFillColor(...deep); doc.rect(0, PH - 11, PW, 11, 'F'); doc.setTextColor(255); doc.setFontSize(8.5); doc.setFont(FONT, 'bold'); doc.text(st.cfg.pie, PW / 2, PH - 4.3, { align: 'center' }); doc.setFont(FONT, 'normal'); doc.text(`${i} / ${n}`, PW - ML, PH - 4.3, { align: 'right' }); }
      S.download(m.nombre.replace(/[\\/:*?"<>|]/g, '') + ' - informe de sedimentos.pdf', doc.output('blob'));
    } catch (e) { console.error(e); S.toast('No se pudo crear el PDF: ' + e.message, 'err'); }
    finally { S.busy(null); }
  };
})(window.SED);
