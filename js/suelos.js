/* Mapas temáticos de la cuenca (suelo, geología, cobertura y pendiente), recortados a la cuenca delimitada:
   - Geología: Carta Geológica Nacional 1:100 000 integrada del INGEMMET (GEOCATMIN), con sus colores oficiales.
   - Grupos de suelo WRB, textura USDA, materia orgánica, pH y erodabilidad K (USLE): SoilGrids 2.0 (ISRIC), 250 m, 0–30 cm.
   - Cobertura del suelo: ESA WorldCover 2021, 10 m.
   - Pendiente: del DEM, con las clases del Reglamento de Clasificación de Tierras por su Capacidad de Uso Mayor.
   Cada mapa se ve sobre el mapa principal, trae la tabla de áreas por clase y subcuenca, y se descarga como figura PNG. */
'use strict';
(function (S) {
  const M = S.Suelos = {};
  const $ = S.$, G = S.G;
  const ISRIC = (v, d, bb) => `https://maps.isric.org/mapserv?map=/map/${v}.map&SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=${v}_${d}_mean&FORMAT=image/tiff&SUBSET=X(${bb[0].toFixed(4)},${bb[2].toFixed(4)})&SUBSET=Y(${bb[1].toFixed(4)},${bb[3].toFixed(4)})&SUBSETTINGCRS=http://www.opengis.net/def/crs/EPSG/0/4326&OUTPUTCRS=http://www.opengis.net/def/crs/EPSG/0/4326`;
  const GEO_SRV = 'https://geocatmin.ingemmet.gob.pe/arcgis/rest/services/SERV_GEOLOGIA_100K_INTEGRADA/MapServer';
  const REF = {
    soil: 'Poggio, L., de Sousa, L. M., Batjes, N. H., Heuvelink, G. B. M., Kempen, B., Ribeiro, E., & Rossiter, D. (2021). SoilGrids 2.0: Producing soil information for the globe with quantified spatial uncertainty. <i>SOIL, 7</i>(1), 217–240. https://doi.org/10.5194/soil-7-217-2021',
    wc: 'Zanaga, D., Van De Kerchove, R., Daems, D., De Keersmaecker, W., Brockmann, C., Kirches, G., ... Arino, O. (2022). <i>ESA WorldCover 10 m 2021 v200</i>. Zenodo. https://doi.org/10.5281/zenodo.7254221',
    geo: 'Instituto Geológico, Minero y Metalúrgico. (2026). <i>Carta Geológica Nacional a escala 1:100 000, integrada</i> [Servicio de mapas SERV_GEOLOGIA_100K_INTEGRADA]. GEOCATMIN. https://geocatmin.ingemmet.gob.pe/',
    usda: 'Soil Science Division Staff. (2017). <i>Soil survey manual</i> (USDA Handbook 18). United States Department of Agriculture.',
    epic: 'Williams, J. R. (1995). The EPIC model. En V. P. Singh (Ed.), <i>Computer models of watershed hydrology</i> (pp. 909–1000). Water Resources Publications.',
    ds: 'Ministerio de Agricultura. (2009). <i>Reglamento de Clasificación de Tierras por su Capacidad de Uso Mayor</i> (Decreto Supremo N.° 017-2009-AG). Diario Oficial El Peruano.'
  };
  const PAL = ['#e6194b', '#3cb44b', '#ffe119', '#4363d8', '#f58231', '#911eb4', '#46f0f0', '#f032e6', '#bcf60c', '#fabebe', '#008080', '#e6beff', '#9a6324', '#fffac8', '#800000', '#aaffc3', '#808000', '#ffd8b1', '#000075', '#808080'];
  const TEX = [['Arena', '#f7e08f'], ['Arena franca', '#f2c867'], ['Franco arenoso', '#e8a64a'], ['Franco', '#b7834a'], ['Franco limoso', '#9fb36a'], ['Limo', '#7fa35a'], ['Franco arcillo arenoso', '#d07c52'], ['Franco arcilloso', '#a8603e'], ['Franco arcillo limoso', '#7d8f4e'], ['Arcillo arenoso', '#c0504d'], ['Arcillo limoso', '#6f7a3a'], ['Arcilla', '#8c3b2e']];
  const SLOPE = [[0, 4, 'A · 0–4 % plana o ligeramente inclinada', '#1a9850'], [4, 8, 'B · 4–8 % moderadamente inclinada', '#91cf60'], [8, 15, 'C · 8–15 % fuertemente inclinada', '#d9ef8b'], [15, 25, 'D · 15–25 % moderadamente empinada', '#fee08b'], [25, 50, 'E · 25–50 % empinada', '#fc8d59'], [50, 75, 'F · 50–75 % muy empinada', '#d73027'], [75, 1e9, 'G · > 75 % extremadamente empinada', '#7f0000']];
  const WCCOL = { 10: '#006400', 20: '#ffbb22', 30: '#ffff4c', 40: '#f096ff', 50: '#fa0000', 60: '#b4b4b4', 70: '#f0f0f0', 80: '#0064c8', 90: '#0096a0', 95: '#00cf75', 100: '#fae6a0' };
  // USDA: clase textural con arena, limo y arcilla en %
  function texClass(sa, si, cl) {
    if (!(sa >= 0)) return -1;
    if (si + 1.5 * cl < 15) return 0;
    if (si + 2 * cl < 30) return 1;
    if ((cl >= 7 && cl < 20 && sa > 52) || (cl < 7 && si < 50)) return 2;
    if (cl >= 7 && cl < 27 && si >= 28 && si < 50 && sa <= 52) return 3;
    if ((si >= 50 && cl >= 12 && cl < 27) || (si >= 50 && si < 80 && cl < 12)) return 4;
    if (si >= 80 && cl < 12) return 5;
    if (cl >= 20 && cl < 35 && si < 28 && sa > 45) return 6;
    if (cl >= 27 && cl < 40 && sa > 20 && sa <= 45) return 7;
    if (cl >= 27 && cl < 40 && sa <= 20) return 8;
    if (cl >= 35 && sa > 45) return 9;
    if (cl >= 40 && si >= 40) return 10;
    return 11;
  }
  // erodabilidad K de la USLE (Williams, 1995, modelo EPIC), en t·ha·h/(ha·MJ·mm)
  function kEpic(sa, si, cl, oc) {
    const fcs = 0.2 + 0.3 * Math.exp(-0.256 * sa * (1 - si / 100)), fcl = Math.pow(si / Math.max(1e-6, cl + si), 0.3);
    const forg = 1 - 0.25 * oc / (oc + Math.exp(3.72 - 2.95 * oc)), sn = 1 - sa / 100, fhs = 1 - 0.7 * sn / (sn + Math.exp(-5.51 + 22.9 * sn));
    return fcs * fcl * forg * fhs * 0.1317;
  }

  /* ---------- datos ---------- */
  function bbox(st) {
    const g = st.grid, nx = g.nx; let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
    for (let i = 0; i < st.mask.length; i += 5) if (st.mask[i] === 1) { const [la, lo] = G.cellLL(g, i); if (lo < w) w = lo; if (lo > e) e = lo; if (la < s) s = la; if (la > n) n = la; }
    const p = Math.max(0.005, (e - w) * 0.02); return [w - p, s - p, e + p, n + p];
  }
  async function wcs(v, d, bb) {
    const r = await fetch(ISRIC(v, d, bb)); if (!r.ok) throw new Error('SoilGrids HTTP ' + r.status);
    const tif = await GeoTIFF.fromArrayBuffer(await r.arrayBuffer()), im = await tif.getImage(), [x0, y0, x1, y1] = im.getBoundingBox(), w = im.getWidth(), h = im.getHeight();
    const raw = await im.readRasters({ samples: [0], interleave: true }), data = new Float32Array(w * h);
    for (let i = 0; i < data.length; i++) { const x = raw[i]; data[i] = x <= -32768 || x >= 32767 || (v !== 'phh2o' && x === 0 && false) ? NaN : x; }
    return { w, h, ox: x0, oy: y1, rx: (x1 - x0) / w, ry: (y1 - y0) / h, data, proj: S.CRS.GEO, geo: true };
  }
  // propiedades 0–30 cm: promedio de 0–5, 5–15 y 15–30 cm ponderado por espesor
  async function soil30(v, bb, prog) {
    const D = [['0-5cm', 5], ['5-15cm', 10], ['15-30cm', 15]], R = [];
    for (const [d] of D) { R.push(await wcs(v, d, bb)); prog && prog(); }
    const out = Object.assign({}, R[0], { data: new Float32Array(R[0].data.length) });
    for (let i = 0; i < out.data.length; i++) { let s = 0, w = 0; R.forEach((r, k) => { const x = r.data[i]; if (x === x && (x > 0 || v === 'phh2o')) { s += x * D[k][1]; w += D[k][1]; } }); out.data[i] = w ? s / w : NaN; }
    return out;
  }
  const jsonp1 = (u) => new Promise((res, rej) => { const cb = 'gcb' + Math.random().toString(36).slice(2); const s = document.createElement('script'); const t = setTimeout(() => { delete window[cb]; s.remove(); rej(new Error('el servidor del INGEMMET no respondió')); }, 60000); window[cb] = d => { clearTimeout(t); res(d); delete window[cb]; s.remove(); }; s.src = u + (u.includes('?') ? '&' : '?') + 'callback=' + cb; s.onerror = () => { clearTimeout(t); rej(new Error('no se pudo conectar con el INGEMMET')); }; document.head.appendChild(s); });
  // el servidor del INGEMMET a veces corta conexiones: se reintenta con espera creciente
  const jsonp = async (u) => { let err; for (let k = 0; k < 4; k++) { try { return await jsonp1(u + (u.includes('?') ? '&' : '?') + '_=' + Date.now()); } catch (e) { err = e; await S.sleep(2500 * (k + 1)); } } throw err; };
  const GKEY = bb => 'sed_geo100k_' + bb.map(x => x.toFixed(3)).join('_');
  // polígonos de geología que tocan la cuenca (en piezas si hay más de 1000) y rasterizados a una grilla geográfica
  async function geology(st, bb, prog) {
    let cached = null; try { cached = JSON.parse(localStorage.getItem(GKEY(bb)) || 'null'); } catch (e) { }
    let field = null; const colOf = {}, feats = [];
    if (cached) { field = cached.field; Object.assign(colOf, cached.colOf); cached.feats.forEach(f => feats.push(f)); }
    else {
    const info = await jsonp(`${GEO_SRV}/6?f=json`), rnd = info.drawingInfo && info.drawingInfo.renderer; field = rnd && rnd.field1;
    if (rnd && rnd.uniqueValueInfos) rnd.uniqueValueInfos.forEach(u => { const c = u.symbol && u.symbol.color; if (c) colOf[String(u.value)] = `rgb(${c[0]},${c[1]},${c[2]})`; });
    const get = async (b, depth) => {
      const q = await jsonp(`${GEO_SRV}/6/query?geometry=${b.map(x => x.toFixed(5)).join(',')}&geometryType=esriGeometryEnvelope&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=OBJECTID,UNIDAD,DESCRIP,NAME,CODI${field ? ',' + field : ''}&returnGeometry=true&outSR=4326&maxAllowableOffset=0.0008&f=json`);
      if (q.error) throw new Error(q.error.message || 'consulta rechazada');
      if (q.exceededTransferLimit && depth < 4) { const mx = (b[0] + b[2]) / 2, my = (b[1] + b[3]) / 2; for (const p of [[b[0], b[1], mx, my], [mx, b[1], b[2], my], [b[0], my, mx, b[3]], [mx, my, b[2], b[3]]]) await get(p, depth + 1); return; }
      (q.features || []).forEach(f => feats.push(f)); prog && prog();
    };
    await get(bb, 0);
    // se guarda en este navegador (coordenadas redondeadas) para no volver a consultar al INGEMMET
    try { const slim = feats.map(f => ({ attributes: f.attributes, geometry: { rings: (f.geometry && f.geometry.rings || []).map(r => r.map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)])) } })); localStorage.setItem(GKEY(bb), JSON.stringify({ field, colOf, feats: slim })); } catch (e) { }
    }
    const seen = new Set(), uniq = feats.filter(f => { const id = f.attributes.OBJECTID; if (seen.has(id)) return false; seen.add(id); return true; });
    // clases por unidad geológica
    const classes = [], idx = new Map();
    uniq.forEach(f => { const a = f.attributes, key = (a.UNIDAD || a.DESCRIP || '—').trim(); if (!idx.has(key)) { idx.set(key, classes.length); classes.push({ name: key, code: (a.NAME || '').trim(), desc: (a.DESCRIP || '').trim(), color: (field && colOf[String(a[field])]) || PAL[classes.length % PAL.length] }); } f._k = idx.get(key); });
    // rasterización: cada clase con un color único en un lienzo geográfico
    const res = Math.max((bb[2] - bb[0]) / 1400, (bb[3] - bb[1]) / 1400), w = Math.ceil((bb[2] - bb[0]) / res), h = Math.ceil((bb[3] - bb[1]) / res);
    // relleno por barrido (par-impar), exacto y sin mezclas de color en los bordes
    const data = new Float32Array(w * h).fill(NaN);
    uniq.sort((a, b) => (b.attributes['SHAPE.AREA'] || 0) - (a.attributes['SHAPE.AREA'] || 0)).forEach(f => {
      const rings = (f.geometry && f.geometry.rings || []).map(r => r.map(([x, y]) => [(x - bb[0]) / res, (bb[3] - y) / res])); if (!rings.length) return;
      let y0 = Infinity, y1 = -Infinity; rings.forEach(r => r.forEach(p => { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }));
      for (let row = Math.max(0, Math.floor(y0)); row <= Math.min(h - 1, Math.ceil(y1)); row++) {
        const yc = row + 0.5, xs = [];
        rings.forEach(r => { for (let j = 0, n = r.length; j < n; j++) { const [ax, ay] = r[j], [bx, by] = r[(j + 1) % n]; if ((ay <= yc && by > yc) || (by <= yc && ay > yc)) xs.push(ax + (yc - ay) / (by - ay) * (bx - ax)); } });
        xs.sort((p, q) => p - q);
        for (let j = 0; j + 1 < xs.length; j += 2) { const c0 = Math.max(0, Math.ceil(xs[j] - 0.5)), c1 = Math.min(w - 1, Math.floor(xs[j + 1] - 0.5)); for (let c = c0; c <= c1; c++) data[row * w + c] = f._k; }
      }
    });
    return { ras: { w, h, ox: bb[0], oy: bb[3], rx: res, ry: res, data, proj: S.CRS.GEO, geo: true }, classes, n: uniq.length };
  }

  /* ---------- definiciones de mapas ---------- */
  const DEFS = {
    geo: { t: 'Geología', s: 'INGEMMET 1:100 000', kind: 'cat', ref: ['geo'] },
    wrb: { t: 'Grupos de suelo', s: 'SoilGrids WRB · 250 m', kind: 'cat', ref: ['soil'] },
    tex: { t: 'Textura del suelo', s: 'USDA · 0–30 cm', kind: 'cat', ref: ['soil', 'usda'] },
    mo: { t: 'Materia orgánica', s: '% · 0–30 cm', kind: 'num', unit: '%', ramp: ['#fff7bc', '#fec44f', '#d95f0e', '#7f2704', '#3d1302'], ref: ['soil'] },
    k: { t: 'Erodabilidad K', s: 'USLE (Williams, 1995)', kind: 'num', unit: 't·ha·h/(ha·MJ·mm)', dec: 4, ramp: ['#ffffcc', '#a1dab4', '#41b6c4', '#2c7fb8', '#253494'], ref: ['soil', 'epic'] },
    ph: { t: 'pH del suelo', s: 'H₂O · 0–30 cm', kind: 'num', unit: 'pH', dec: 2, ramp: ['#d7191c', '#fdae61', '#ffffbf', '#abd9e9', '#2c7bb6'], ref: ['soil'] },
    arc: { t: 'Arcilla, limo y arena', s: '% · 0–30 cm', kind: 'num', unit: '% de arcilla', ramp: ['#fff5eb', '#fdbe85', '#fd8d3c', '#d94701', '#8c2d04'], ref: ['soil'] },
    cov: { t: 'Cobertura del suelo', s: 'ESA WorldCover 2021', kind: 'cat', ref: ['wc'] },
    pen: { t: 'Pendiente', s: 'DS 017-2009-AG', kind: 'cat', ref: ['ds'] }
  };
  let soilCache = null; // arcilla, arena, limo, carbono orgánico y pH (0–30 cm)
  async function loadSoil(st, bb, upd) {
    if (soilCache && soilCache.key === bb.join(',')) return soilCache;
    let n = 0; const tick = () => upd(++n / 15);
    const [cl, sa, si, oc, ph] = [await soil30('clay', bb, tick), await soil30('sand', bb, tick), await soil30('silt', bb, tick), await soil30('soc', bb, tick), await soil30('phh2o', bb, tick)];
    return soilCache = { key: bb.join(','), cl, sa, si, oc, ph };
  }
  // construye la capa (ráster + función de valor + clases) de cada mapa
  async function build(st, k, upd) {
    const bb = bbox(st), D = DEFS[k];
    if (k === 'geo') { const g = await geology(st, bb, () => upd(0.5)); return { ras: g.ras, classes: g.classes, note: `${g.n} polígonos de la Carta Geológica Nacional` }; }
    if (k === 'wrb') { const r = await S.Capas.soilgrids(st); const present = new Set(); for (const v of r.data) if (v === v) present.add(v); return { ras: r, classes: S.Capas.WRB.map((w, i) => ({ id: w[0], name: w[1], desc: w[3], color: PAL[i % PAL.length] })), byId: true }; }
    if (k === 'cov') { const r = await S.Capas.worldcover(st); return { ras: r, classes: S.E.WORLDCOVER.map(w => ({ id: w[0], name: w[1], color: WCCOL[w[0]] || '#888' })), byId: true }; }
    if (k === 'pen') return { slope: true, classes: SLOPE.map(s => ({ name: s[2], color: s[3] })) };
    const s = await loadSoil(st, bb, upd), n = s.cl.data.length, out = Object.assign({}, s.cl, { data: new Float32Array(n) });
    for (let i = 0; i < n; i++) {
      const cl = s.cl.data[i] / 10, sa = s.sa.data[i] / 10, si = s.si.data[i] / 10, oc = s.oc.data[i] / 100; // g/kg → %; dg/kg → %
      if (!(cl >= 0 && sa >= 0 && si >= 0)) { out.data[i] = NaN; continue; }
      const t = cl + sa + si, C = cl / t * 100, A = sa / t * 100, L = si / t * 100;
      out.data[i] = k === 'tex' ? texClass(A, L, C) : k === 'mo' ? oc * 1.724 : k === 'k' ? kEpic(A, L, C, oc) : k === 'ph' ? s.ph.data[i] / 10 : C;
    }
    if (k === 'tex') return { ras: out, classes: TEX.map(t => ({ name: t[0], color: t[1] })) };
    if (k === 'arc') { out.extra = s; }
    return { ras: out };
  }

  /* ---------- cálculo sobre la cuenca ---------- */
  const hexRGB = h => h.startsWith('rgb') ? h.match(/\d+/g).map(Number) : [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const ramp = (cols, t) => { t = S.clamp(t, 0, 1) * (cols.length - 1); const a = Math.floor(t), b = Math.min(cols.length - 1, a + 1), f = t - a, A = hexRGB(cols[a]), B = hexRGB(cols[b]); return A.map((x, i) => x + (B[i] - x) * f); };
  function analyze(st, k, L) {
    const g = st.grid, nx = g.nx, mask = st.mask, lab = st.labels; let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1;
    for (let i = 0; i < mask.length; i++) if (mask[i] === 1) { const r = (i / nx) | 0, c = i - r * nx; if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c; }
    const box = { r0, r1, c0, c1 }, slope = L.slope ? G.slope(g) : null, f = L.ras ? S.E.sampler(L.ras, g, box) : null;
    const clsIdx = L.byId ? new Map(L.classes.map((c, i) => [c.id, i])) : null;
    const val = (r, c) => { const i = r * nx + c; if (slope) { const p = slope[i] * 100; if (!(p === p)) return NaN; return SLOPE.findIndex(s => p >= s[0] && p < s[1]); } let v = f(r, c); if (!(v === v)) return NaN; if (clsIdx) { const j = clsIdx.get(Math.round(v)); return j == null ? NaN : j; } return v; };
    // estadísticas (muestreo regular; áreas con la escala de fila de la grilla)
    const step = Math.max(1, Math.round(Math.sqrt((r1 - r0 + 1) * (c1 - c0 + 1) / 600000))), sc = G.rowScale(g), nU = st.units.length, cat = !!L.classes;
    const cnt = cat ? L.classes.map(() => 0) : null, cntU = cat ? Array.from({ length: nU }, () => L.classes.map(() => 0)) : null, sum = new Float64Array(nU + 1), wsum = new Float64Array(nU + 1), vals = [];
    for (let r = r0; r <= r1; r += step) { const a = (g.res * sc[r]) ** 2 * step * step / 1e6; for (let c = c0; c <= c1; c += step) { const i = r * nx + c; if (mask[i] !== 1) continue; const v = val(r, c); if (!(v === v)) continue; const u = lab ? lab[i] - 1 : -1;
      if (cat) { if (v < 0) continue; cnt[v] += a; if (u >= 0) cntU[u][v] += a; } else { sum[nU] += v * a; wsum[nU] += a; if (u >= 0) { sum[u] += v * a; wsum[u] += a; } vals.push(v); } } }
    let lo = 0, hi = 1; if (!cat && vals.length) { vals.sort((a, b) => a - b); lo = vals[Math.floor(vals.length * 0.02)]; hi = vals[Math.floor(vals.length * 0.98)]; if (hi - lo < 1e-9) hi = lo + 1; }
    const D = DEFS[k], color = cat ? (i => { const v = val((i / nx) | 0, i % nx); if (!(v === v) || v < 0) return null; const c = hexRGB(L.classes[v].color); return [c[0], c[1], c[2], 255]; }) : (i => { const v = val((i / nx) | 0, i % nx); if (!(v === v)) return null; const c = ramp(D.ramp, (v - lo) / (hi - lo)); return [c[0], c[1], c[2], 255]; });
    return { cat, cnt, cntU, mean: wsum[nU] ? sum[nU] / wsum[nU] : NaN, meanU: st.units.map((_, u) => wsum[u] ? sum[u] / wsum[u] : NaN), lo, hi, min: vals[0], max: vals[vals.length - 1], color, total: cat ? cnt.reduce((a, b) => a + b, 0) : wsum[nU] };
  }
  // imagen del mapa con relieve sombreado del DEM debajo (para la figura PNG)
  function figure(st, k, L, A) {
    const g = st.grid, nx = g.nx, z = g.z, mask = st.mask, D = DEFS[k], rs = G.rowScale(g);
    const ov = G.overlay(g, i => { if (mask[i] !== 1) return null; const c = A.color(i); if (!c) return [220, 220, 220, 255]; const r = (i / nx) | 0, cc = i % nx; const dzx = (z[i + 1] - z[i - 1]) || 0, dzy = (z[i + nx] - z[i - nx]) || 0, hs = S.clamp(0.75 + (-dzx + dzy) / (4 * g.res * (rs[r] || 1)) * 2.2, 0.45, 1.15); return [c[0] * hs, c[1] * hs, c[2] * hs, 255]; }, 1300);
    return ov;
  }
  async function exportPNG(st, k, L, A) {
    const D = DEFS[k], g = st.grid, ov = figure(st, k, L, A), im = new Image(); im.src = ov.url; await im.decode();
    // recorte al contorno de la cuenca (+4 %) para que el mapa llene el marco
    const tc = document.createElement('canvas'); tc.width = im.width; tc.height = im.height; const tx = tc.getContext('2d'); tx.drawImage(im, 0, 0);
    const px = tx.getImageData(0, 0, im.width, im.height).data; let x0 = im.width, x1 = -1, y0 = im.height, y1 = -1;
    for (let yy = 0; yy < im.height; yy++) for (let xx = 0; xx < im.width; xx++) if (px[(yy * im.width + xx) * 4 + 3] > 10) { if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (yy < y0) y0 = yy; if (yy > y1) y1 = yy; }
    if (x1 < 0) { x0 = 0; y0 = 0; x1 = im.width - 1; y1 = im.height - 1; }
    const mg = Math.round(Math.max(x1 - x0, y1 - y0) * 0.04); x0 = Math.max(0, x0 - mg); y0 = Math.max(0, y0 - mg); x1 = Math.min(im.width - 1, x1 + mg); y1 = Math.min(im.height - 1, y1 + mg);
    const cw = x1 - x0 + 1, chh = y1 - y0 + 1;
    const items = A.cat ? L.classes.map((c, i) => ({ c, a: A.cnt[i] })).filter(x => x.a > 0).sort((a, b) => b.a - a.a) : null;
    const LW = 400, mc = document.createElement('canvas').getContext('2d'); mc.font = '13px Inter,Arial';
    const wrap = (t, w) => { const out = []; let line = ''; t.split(/\s+/).forEach(wd => { const tt = line ? line + ' ' + wd : wd; if (mc.measureText(tt).width > w && line) { out.push(line); line = wd; } else line = tt; }); if (line) out.push(line); return out; };
    const pct = a => { const p = a / A.total * 100; return p < 0.1 ? '< 0.1 %' : S.fmt(p, 1) + ' %'; };
    const leg = A.cat ? items.slice(0, 28).map(it => ({ it, lines: wrap(`${it.c.code ? it.c.code + ' · ' : ''}${it.c.name} (${pct(it.a)})`, LW - 40) })) : null;
    const legH = A.cat ? leg.reduce((s2, l) => s2 + 8 + l.lines.length * 16, 0) + (items.length > 28 ? 24 : 0) + 60 : 160;
    let Wm = 900, Hm = Math.round(Wm * chh / cw); if (Hm > 1000) { Hm = 1000; Wm = Math.round(Hm * cw / chh); }
    const W = Math.max(Wm, 520) + LW + 60; mc.font = '12px Inter,Arial';
    const cite = r => { const t = REF[r].replace(/<[^>]+>/g, ''), yr = (t.match(/\((\d{4})\)/) || [, ''])[1], au = t.split(' (')[0].trim(), n = (au.match(/&/g) || []).length + (au.match(/\., /g) || []).length; return (n >= 2 ? au.split(',')[0] + ' et al.' : au.replace(/\.$/, '')) + ' (' + yr + ')'; };
    const src = D.ref.map(cite).join('; ');
    const srcL = wrap('Fuente: elaboración propia con ' + src + '. Relieve sombreado del DEM.', W - 48);
    const H = 84 + Math.max(Hm, legH) + 24 + srcL.length * 16 + 12;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const x = cv.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.fillStyle = '#5c1323'; x.font = '700 26px Inter,Arial'; x.fillText(`Mapa de ${D.t.charAt(0).toLowerCase() + D.t.slice(1)} de la cuenca`, 24, 40);
    x.font = '15px Inter,Arial'; x.fillStyle = '#555'; x.fillText(`${st.units.length > 1 ? st.units.length + ' subcuencas · ' : ''}${S.fmt(st.whole.F, 2)} km² · ${D.s}`, 24, 64);
    x.drawImage(tc, x0, y0, cw, chh, 20, 84, Wm, Hm); x.strokeStyle = '#999'; x.strokeRect(20, 84, Wm, Hm);
    // norte
    x.fillStyle = '#222'; x.beginPath(); x.moveTo(Wm - 2, 104); x.lineTo(Wm - 14, 140); x.lineTo(Wm - 2, 132); x.lineTo(Wm + 10, 140); x.closePath(); x.fill(); x.font = '700 16px Inter,Arial'; x.fillText('N', Wm - 8, 100);
    // escala (ancho real del recorte)
    const b = G.boundsLL(g), kmW = (b[1][1] - b[0][1]) * 111.32 * Math.cos((b[0][0] + b[1][0]) / 2 * Math.PI / 180) * cw / im.width, kmPx = Wm / kmW, sk = [1, 2, 5, 10, 20, 50].find(v => v * kmPx > 90) || 50;
    x.fillStyle = '#222'; x.fillRect(36, 84 + Hm - 24, sk * kmPx / 2, 6); x.strokeStyle = '#222'; x.strokeRect(36, 84 + Hm - 24, sk * kmPx, 6); x.font = '13px Inter,Arial'; x.fillText('0', 32, 84 + Hm - 30); x.textAlign = 'center'; x.fillText(`${sk} km`, 36 + sk * kmPx, 84 + Hm - 30); x.textAlign = 'left';
    // leyenda
    const LX = Math.max(Wm, 520) + 44; let y = 110; x.font = '700 16px Inter,Arial'; x.fillStyle = '#5c1323'; x.fillText('Leyenda', LX, y); y += 10; x.font = '13px Inter,Arial';
    if (A.cat) { leg.forEach(({ it, lines }) => { y += 8; x.fillStyle = it.c.color; x.fillRect(LX, y + 2, 22, 15); x.strokeStyle = '#666'; x.strokeRect(LX, y + 2, 22, 15); x.fillStyle = '#222'; lines.forEach((t, j) => x.fillText(t, LX + 30, y + 14 + j * 16)); y += lines.length * 16; }); if (items.length > 28) { x.fillStyle = '#666'; x.fillText(`… y ${items.length - 28} unidades menores (ver tabla)`, LX, y + 22); } }
    else { const gr = x.createLinearGradient(LX, 0, LX + 320, 0); D.ramp.forEach((c, i) => gr.addColorStop(i / (D.ramp.length - 1), c)); x.fillStyle = gr; x.fillRect(LX, y + 10, 320, 18); x.fillStyle = '#222'; x.fillText(S.fmt(A.lo, D.dec ?? 1), LX, y + 46); x.textAlign = 'right'; x.fillText(S.fmt(A.hi, D.dec ?? 1), LX + 320, y + 46); x.textAlign = 'left'; x.fillText(D.unit, LX, y + 66); x.fillText(`Media de la cuenca: ${S.fmt(A.mean, D.dec ?? 2)}`, LX, y + 90); let nd = 0, nt = 0; for (let i = 0; i < st.mask.length; i++) if (st.mask[i] === 1) { nt++; if (!A.color(i)) nd++; } if (nd) { x.fillStyle = '#dcdcdc'; x.fillRect(LX, y + 108, 22, 15); x.strokeStyle = '#666'; x.strokeRect(LX, y + 108, 22, 15); x.fillStyle = '#222'; x.fillText(`Sin dato: roca, nieve o agua (${S.fmt(nd / nt * 100, 1)} %)`, LX + 30, y + 120); } }
    x.font = '12px Inter,Arial'; x.fillStyle = '#666'; srcL.forEach((t, j) => x.fillText(t, 24, 84 + Math.max(Hm, legH) + 28 + j * 16));
    const url = cv.toDataURL('image/png'); return url;
  }

  /* ---------- interfaz ---------- */
  let layer = null; const legendEl = () => $('cbar');
  M.show = async (st, k) => {
    if (!st.units || !st.units.length) { S.toast('Primero delimita la cuenca.', 'warn'); return; }
    st.mapas = st.mapas || {};
    try {
      let L = st.mapas[k] && st.mapas[k].L;
      if (!L) { S.busy(`Generando el mapa de ${DEFS[k].t.toLowerCase()}…`, 0.05); L = await build(st, k, f => S.busy(`Generando el mapa de ${DEFS[k].t.toLowerCase()}…`, 0.05 + 0.8 * f)); }
      S.busy('Recortando a la cuenca y calculando áreas…', 0.9); await S.sleep(20);
      const A = analyze(st, k, L), map = S.app.map();
      const ov = G.overlay(st.grid, i => st.mask[i] === 1 ? A.color(i) : null, 1600);
      if (layer) map.removeLayer(layer); layer = L.ras || L.slope ? window.L.imageOverlay(ov.url, ov.bounds, { opacity: 0.88 }).addTo(map) : null; M.layer = layer;
      st.mapas[k] = { L, A, at: S.today() }; M.cur = k;
      legend(st, k, L, A); M.render(st); S.busy(null);
    } catch (e) {
      S.busy(null); console.error(e);
      if (k === 'geo') { // sin consulta de polígonos: al menos se muestra el mapa oficial como imagen
        const bb = bbox(st), map = S.app.map(); if (layer) map.removeLayer(layer);
        layer = window.L.imageOverlay(`${GEO_SRV}/export?bbox=${bb.join(',')}&bboxSR=4326&imageSR=3857&size=1400,1400&format=png32&transparent=true&f=image&_=${Date.now()}`, [[bb[1], bb[0]], [bb[3], bb[2]]], { opacity: 0.8 }).addTo(map); M.layer = layer;
        S.toast('El servidor del INGEMMET no respondió a la consulta de polígonos: se muestra la Carta Geológica como imagen (sin áreas por unidad). Vuelve a intentarlo en unos minutos para obtener la tabla y la figura.', 'warn', 12000);
        return;
      }
      S.toast(`No se pudo generar el mapa de ${DEFS[k].t.toLowerCase()}: ${e.message}`, 'err', 9000);
    }
  };
  function legend(st, k, L, A) {
    const D = DEFS[k], cb = legendEl(); if (!cb) return;
    if (A.cat) { const it = L.classes.map((c, i) => ({ c, a: A.cnt[i] })).filter(x => x.a > 0).sort((a, b) => b.a - a.a); cb.innerHTML = `<b>${S.esc(D.t)}</b> <span class="small muted">${S.esc(D.s)}</span><div style="max-height:220px;overflow:auto;margin-top:4px">${it.map(x => `<div style="display:flex;gap:6px;align-items:center;margin:2px 0"><i style="width:14px;height:12px;border-radius:2px;background:${x.c.color};flex:0 0 auto;border:1px solid #0003"></i><span style="flex:1">${S.esc(x.c.name)}</span><b>${x.a / A.total * 100 < 0.1 ? "< 0.1" : S.fmt(x.a / A.total * 100, 1)} %</b></div>`).join('')}</div><button class="btn" id="mpOff" style="min-height:24px;margin-top:4px;font-size:11px">Quitar del mapa</button>`; }
    else cb.innerHTML = `<b>${S.esc(D.t)}</b> <span class="small muted">${S.esc(D.s)}</span><div class="grad" style="background:linear-gradient(90deg,${D.ramp.join(',')})"></div><div class="ends"><span>${S.fmt(A.lo, D.dec ?? 1)}</span><span>${S.esc(D.unit)}</span><span>${S.fmt(A.hi, D.dec ?? 1)}</span></div><button class="btn" id="mpOff" style="min-height:24px;margin-top:4px;font-size:11px">Quitar del mapa</button>`;
    cb.classList.add('on'); cb.style.width = A.cat ? '300px' : '';
    $('mpOff').onclick = () => { if (layer) S.app.map().removeLayer(layer); layer = null; cb.classList.remove('on'); cb.style.width = ''; M.cur = null; M.render(st); };
  }
  M.render = (st) => {
    const box = $('mapasBox'); if (!box) return;
    if (M.cur && !(st.mapas && st.mapas[M.cur])) { if (layer) S.app.map().removeLayer(layer); layer = null; M.cur = null; const cb = legendEl(); if (cb) { cb.classList.remove('on'); cb.style.width = ''; } }
    if (!st.units || !st.units.length) { box.innerHTML = ''; return; }
    const cur = M.cur && st.mapas && st.mapas[M.cur], D = cur ? DEFS[M.cur] : null;
    let h = `<h3>Mapas temáticos de la cuenca</h3><p class="small muted">Suelo, geología, cobertura y pendiente recortados a la cuenca, con el área de cada clase por subcuenca y la figura lista para la tesis (PNG con leyenda, norte, escala y fuente).</p>
      <div class="mpgrid">${Object.entries(DEFS).map(([k, d]) => `<button class="mpb ${M.cur === k ? 'on' : ''}" data-mp="${k}"><b>${S.esc(d.t)}</b><small>${S.esc(d.s)}</small>${st.mapas && st.mapas[k] ? '<i>✓</i>' : ''}</button>`).join('')}</div>`;
    if (cur) {
      const A = cur.A, L = cur.L;
      h += `<h3>${S.esc(D.t)} <span class="small muted">· ${S.esc(D.s)}</span></h3>`;
      if (A.cat) {
        const it = L.classes.map((c, i) => ({ c, i, a: A.cnt[i] })).filter(x => x.a > 0).sort((a, b) => b.a - a.a);
        h += `<div class="scroll"><table><thead><tr><th style="text-align:left">Clase</th><th>Área (km²)</th><th>%</th></tr></thead><tbody>${it.map(x => `<tr><td style="text-align:left;white-space:normal"><i style="display:inline-block;width:12px;height:10px;background:${x.c.color};border:1px solid #0003;margin-right:6px"></i>${S.esc(x.c.name)}${x.c.desc && x.c.desc !== x.c.name ? `<br><span class="small muted">${S.esc(x.c.desc)}</span>` : ''}</td><td>${S.fmt(x.a, 2)}</td><td>${x.a / A.total * 100 < 0.1 ? "< 0.1" : S.fmt(x.a / A.total * 100, 1)}</td></tr>`).join('')}</tbody></table></div>`;
        if (st.units.length > 1) h += `<details class="card"><summary>Por subcuenca (clases dominantes)</summary><div class="scroll"><table><thead><tr><th>Unidad</th><th style="text-align:left">Clases principales</th></tr></thead><tbody>${st.units.map((u, k2) => { const tot = A.cntU[k2].reduce((a, b) => a + b, 0); const top = A.cntU[k2].map((a, i) => [a, i]).filter(x => x[0] > 0).sort((a, b) => b[0] - a[0]).slice(0, 3).map(([a, i]) => `${L.classes[i].name} ${S.fmt(a / tot * 100, 0)} %`).join(' · '); return `<tr><td>${S.esc(u.name)}</td><td style="text-align:left;white-space:normal">${S.esc(top)}</td></tr>`; }).join('')}</tbody></table></div></details>`;
      } else {
        h += `<div class="kpis"><div class="kpi big"><b>${S.fmt(A.mean, D.dec ?? 2)}</b><span>${S.esc(D.unit)} · media de la cuenca</span></div><div class="kpi"><b>${S.fmt(A.min, D.dec ?? 2)}</b><span>mínimo</span></div><div class="kpi"><b>${S.fmt(A.max, D.dec ?? 2)}</b><span>máximo</span></div></div>`;
        if (st.units.length > 1) h += `<div class="scroll"><table><thead><tr><th>Unidad</th><th>${S.esc(D.t)} (${S.esc(D.unit)})</th></tr></thead><tbody>${st.units.map((u, k2) => `<tr><td>${S.esc(u.name)}</td><td>${S.fmt(A.meanU[k2], D.dec ?? 2)}</td></tr>`).join('')}</tbody></table></div>`;
        if (M.cur === 'arc' && L.ras.extra) h += `<p class="small">Composición media 0–30 cm en la cuenca: se muestra la arcilla; la textura combinada está en «Textura del suelo».</p>`;
      }
      if (M.cur === 'geo') h += `<p class="small muted">Las unidades y sus colores son los de la Carta Geológica Nacional del INGEMMET (GEOCATMIN). Sirven para los coeficientes de permeabilidad (fp, fpp, fo) de IntErO y para justificar Y.</p>`;
      if (M.cur === 'k') h += `<p class="small muted">K se estima con arena, limo, arcilla y carbono orgánico (ecuación del modelo EPIC, Williams, 1995): sirve para contrastar el coeficiente Y de Gavrilović.</p>`;
      h += `<div class="row" style="margin-top:8px"><button class="btn primary" id="mpPng">Descargar figura PNG</button><button class="btn" id="mpCsv">Tabla CSV</button></div>
        <p class="fsrc"><b>Fuente:</b> elaboración propia con ${D.ref.map(r => REF[r].replace(/<[^>]+>/g, '').split('. (')[0] + ' (' + (REF[r].match(/\((\d{4})\)/) || [, ''])[1] + ')').join('; ')}.</p>
        <div class="biblio"><h4>Referencias bibliográficas</h4><ol>${D.ref.map(r => REF[r]).sort((a, b) => a.localeCompare(b, 'es')).map(r => `<li>${r.replace(/(https:\/\/\S+)$/, '<a href="$1" target="_blank" rel="noopener">$1</a>')}</li>`).join('')}</ol></div>`;
    }
    box.innerHTML = h;
    box.querySelectorAll('[data-mp]').forEach(b => b.onclick = () => M.show(st, b.dataset.mp));
    if (cur) {
      $('mpPng').onclick = async () => { S.busy('Armando la figura…', 0.5); try { const url = await exportPNG(st, M.cur, cur.L, cur.A); cur.png = url; const b = await (await fetch(url)).blob(); S.download(`Mapa_${DEFS[M.cur].t.replace(/\s+/g, '_')}.png`, b, 'image/png'); } catch (e) { console.error(e); S.toast('No se pudo armar la figura: ' + e.message, 'err'); } finally { S.busy(null); } };
      $('mpCsv').onclick = () => { const A = cur.A, L = cur.L; const rows = A.cat ? [['CLASE', 'DESCRIPCION', 'AREA_KM2', 'PORCENTAJE'], ...L.classes.map((c, i) => [c.name, c.desc || '', A.cnt[i], A.cnt[i] / A.total * 100]).filter(r => r[2] > 0)] : [['UNIDAD', D.t + ' (' + D.unit + ')'], ['Cuenca', A.mean], ...st.units.map((u, k2) => [u.name, A.meanU[k2]])]; S.download(`mapa_${M.cur}.csv`, rows.map(r => r.map(v => typeof v === 'number' ? +v.toFixed(4) : String(v).replace(/;/g, ',')).join(';')).join('\n'), 'text/csv'); };
    }
  };
  M.figurePNG = async (st, k) => { const m = st.mapas && st.mapas[k]; if (!m) return null; if (!m.png) m.png = await exportPNG(st, k, m.L, m.A); return m.png; };
  M.DEFS = DEFS; M.REF = REF;
})(window.SED);
