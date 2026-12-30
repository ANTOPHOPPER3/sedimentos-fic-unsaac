/* Capas automáticas para Gavrilović, leídas directamente de servidores abiertos (sin descargar archivos enteros):
   - H y t₀: climatología CHELSA V2.1 1981–2010, 1 km (Karger et al., 2017), bio12 y bio1.
   - Xa: ESA WorldCover 2021 v200, 10 m (Zanaga et al., 2022), vía Microsoft Planetary Computer.
   - Y: tipo de suelo más probable de SoilGrids 2.0 (WRB), 250 m (Poggio et al., 2021), vía el servicio WCS del ISRIC.
   φ no tiene un producto global: se estima con la imagen satelital y el reconocimiento de campo. */
'use strict';
(function (S) {
  const A = S.Capas = {};
  const G = S.G, E = S.E, $ = S.$;
  const CHELSA = v => `https://os.zhdk.cloud.switch.ch/chelsav2/GLOBAL/climatologies/1981-2010/bio/CHELSA_${v}_1981-2010_V.2.1.tif`;

  // SoilGrids WRB → Y (valores sugeridos y editables, por analogía con las clases de Gavrilović)
  A.WRB = [
    [0, 'Acrisols', 0.9, 'Suelos silicatados lixiviados'], [1, 'Albeluvisols', 1.0, 'Podzoles'], [2, 'Alisols', 0.9, 'Suelos silicatados lixiviados'],
    [3, 'Andosols', 1.6, 'Tobas y cenizas volcánicas'], [4, 'Arenosols', 2.0, 'Arenas y suelos sueltos'], [5, 'Calcisols', 1.2, 'Caliza y marga disgregadas'],
    [6, 'Cambisols', 0.8, 'Cambisoles y suelos de montaña'], [7, 'Chernozems', 0.5, 'Chernozem'], [8, 'Cryosols', 0.8, 'Suelos de montaña'],
    [9, 'Durisols', 1.2, 'Suelos calcáreos endurecidos'], [10, 'Ferralsols', 0.9, 'Suelos silicatados (terra rossa)'], [11, 'Fluvisols', 0.5, 'Suelos aluviales'],
    [12, 'Gleysols', 0.6, 'Suelos pantanosos'], [13, 'Gypsisols', 1.6, 'Suelos salinos y de estepa'], [14, 'Histosols', 0.6, 'Suelos pantanosos (turba, bofedal)'],
    [15, 'Kastanozems', 1.6, 'Suelos de estepa'], [16, 'Leptosols', 0.8, 'Suelos de montaña poco profundos'], [17, 'Lixisols', 0.9, 'Suelos silicatados lixiviados'],
    [18, 'Luvisols', 0.9, 'Suelos silicatados'], [19, 'Nitisols', 0.9, 'Suelos silicatados'], [20, 'Phaeozems', 0.9, 'Suelos húmicos'],
    [21, 'Planosols', 0.6, 'Suelos con drenaje impedido'], [22, 'Plinthosols', 0.9, 'Suelos silicatados'], [23, 'Podzols', 1.0, 'Podzoles'],
    [24, 'Regosols', 1.6, 'Suelos sueltos poco desarrollados'], [25, 'Solonchaks', 1.6, 'Suelos salinos'], [26, 'Solonetz', 1.6, 'Suelos salinos'],
    [27, 'Stagnosols', 0.6, 'Suelos con drenaje impedido'], [28, 'Umbrisols', 0.8, 'Suelos de montaña'], [29, 'Vertisols', 0.6, 'Vertisoles']];
  A.REFS = [
    'Karger, D. N., Conrad, O., Böhner, J., Kawohl, T., Kreft, H., Soria-Auza, R. W., Zimmermann, N. E., Linder, H. P., & Kessler, M. (2017). Climatologies at high resolution for the earth’s land surface areas. Scientific Data, 4, 170122. https://doi.org/10.1038/sdata.2017.122',
    'Zanaga, D., Van De Kerchove, R., Daems, D., De Keersmaecker, W., Brockmann, C., Kirches, G., ... Arino, O. (2022). ESA WorldCover 10 m 2021 v200. Zenodo. https://doi.org/10.5281/zenodo.7254221',
    'Poggio, L., de Sousa, L. M., Batjes, N. H., Heuvelink, G. B. M., Kempen, B., Ribeiro, E., & Rossiter, D. (2021). SoilGrids 2.0: Producing soil information for the globe with quantified spatial uncertainty. SOIL, 7(1), 217–240. https://doi.org/10.5194/soil-7-217-2021'];

  // caja de la cuenca en grados [oeste, sur, este, norte] con margen
  function bbox(st) {
    const g = st.grid, lab = st.labels, nx = g.nx; let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
    for (let i = 0; i < lab.length; i += 3) if (lab[i]) { const [la, lo] = G.cellLL(g, i); if (lo < w) w = lo; if (lo > e) e = lo; if (la < s) s = la; if (la > n) n = la; }
    const p = Math.max(0.01, (e - w) * 0.03); return [w - p, s - p, e + p, n + p];
  }
  // lee la ventana [oeste, sur, este, norte] de un GeoTIFF en la nube (COG), eligiendo la vista general más cercana a `res` (grados)
  async function cogWindow(url, bb, res) {
    const tif = await GeoTIFF.fromUrl(url, { allowFullFile: false });
    const im0 = await tif.getImage(0), [x0, y0, x1, y1] = im0.getBoundingBox(), W0 = im0.getWidth(), r0 = (x1 - x0) / W0;
    const n = await tif.getImageCount(); let im = im0;
    if (res) for (let i = 1; i < n; i++) { const t = await tif.getImage(i); if (r0 * W0 / t.getWidth() <= res * 1.05) im = t; }
    const W = im.getWidth(), H = im.getHeight(), rx = (x1 - x0) / W, ry = (y1 - y0) / H;
    const c0 = S.clamp(Math.floor((bb[0] - x0) / rx), 0, W), c1 = S.clamp(Math.ceil((bb[2] - x0) / rx), 0, W), q0 = S.clamp(Math.floor((y1 - bb[3]) / ry), 0, H), q1 = S.clamp(Math.ceil((y1 - bb[1]) / ry), 0, H);
    if (c1 <= c0 || q1 <= q0) return null;
    const data = await im.readRasters({ window: [c0, q0, c1, q1], samples: [0], interleave: true });
    const md = (im.getFileDirectory().GDAL_METADATA || ''), sc = +(md.match(/name="SCALE"[^>]*>([^<]+)</) || [])[1] || 1, of = +(md.match(/name="OFFSET"[^>]*>([^<]+)</) || [])[1] || 0;
    return { data, w: c1 - c0, h: q1 - q0, ox: x0 + c0 * rx, oy: y1 - q0 * ry, rx, ry, nod: im.getGDALNoData(), sc, of };
  }
  const toRas = (p, label, fn) => {
    const d = new Float32Array(p.w * p.h); for (let i = 0; i < d.length; i++) { const v = p.data[i]; d[i] = (p.nod != null && v === +p.nod) ? NaN : fn(v); }
    return { w: p.w, h: p.h, ox: p.ox, oy: p.oy, rx: p.rx, ry: p.ry, data: d, proj: S.CRS.GEO, geo: true, label };
  };
  // une varias piezas en una sola grilla geográfica (vecino más cercano)
  function mosaic(pieces, bb, res, label) {
    const w = Math.max(1, Math.ceil((bb[2] - bb[0]) / res)), h = Math.max(1, Math.ceil((bb[3] - bb[1]) / res)), d = new Float32Array(w * h).fill(NaN);
    for (const p of pieces) { if (!p) continue;
      for (let r = 0; r < h; r++) { const lat = bb[3] - (r + 0.5) * res, pr = Math.floor((p.oy - lat) / p.ry); if (pr < 0 || pr >= p.h) continue;
        for (let c = 0; c < w; c++) { const lon = bb[0] + (c + 0.5) * res, pc = Math.floor((lon - p.ox) / p.rx); if (pc < 0 || pc >= p.w) continue; const v = p.data[pr * p.w + pc]; if (v !== 0 || p.zeroOk) d[r * w + c] = v; } } }
    return { w, h, ox: bb[0], oy: bb[3], rx: res, ry: res, data: d, proj: S.CRS.GEO, geo: true, label };
  }

  A.chelsa = async (st) => {
    const bb = bbox(st);
    const [p12, p1] = await Promise.all([cogWindow(CHELSA('bio12'), bb), cogWindow(CHELSA('bio1'), bb)]);
    return { H: toRas(p12, 'CHELSA V2.1 bio12, precipitación anual 1981–2010 (1 km)', v => v * p12.sc + p12.of), t0: toRas(p1, 'CHELSA V2.1 bio1, temperatura media anual 1981–2010 (1 km)', v => v * p1.sc + p1.of) };
  };
  A.worldcover = async (st) => {
    const bb = bbox(st), tok = (await (await fetch('https://planetarycomputer.microsoft.com/api/sas/v1/token/esa-worldcover')).json()).token;
    const area = (bb[2] - bb[0]) * (bb[3] - bb[1]); const res = Math.max(8.983e-5, Math.sqrt(area / 16e6)); // ≤ 16 millones de celdas (≈ 18 m en una cuenca de 2 000 km²)
    const tiles = []; for (let la = Math.floor(bb[1] / 3) * 3; la < bb[3]; la += 3) for (let lo = Math.floor(bb[0] / 3) * 3; lo < bb[2]; lo += 3) {
      const name = (la < 0 ? 'S' : 'N') + String(Math.abs(la)).padStart(2, '0') + (lo < 0 ? 'W' : 'E') + String(Math.abs(lo)).padStart(3, '0');
      tiles.push(`https://ai4edataeuwest.blob.core.windows.net/esa-worldcover/v200/2021/map/ESA_WorldCover_10m_2021_v200_${name}_Map.tif?${tok}`); }
    const pieces = await Promise.all(tiles.map(u => cogWindow(u, bb, res).catch(() => null)));
    return mosaic(pieces, bb, res, `ESA WorldCover 2021 v200 (${S.fmt(res * 111320, 0)} m)`);
  };
  A.soilgrids = async (st) => {
    const bb = bbox(st);
    const url = `https://maps.isric.org/mapserv?map=/map/wrb.map&SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=MostProbable&FORMAT=image/tiff&SUBSET=X(${bb[0].toFixed(4)},${bb[2].toFixed(4)})&SUBSET=Y(${bb[1].toFixed(4)},${bb[3].toFixed(4)})&SUBSETTINGCRS=http://www.opengis.net/def/crs/EPSG/0/4326&OUTPUTCRS=http://www.opengis.net/def/crs/EPSG/0/4326`;
    const r = await fetch(url); if (!r.ok) throw new Error('SoilGrids HTTP ' + r.status);
    const tif = await GeoTIFF.fromArrayBuffer(await r.arrayBuffer()), im = await tif.getImage(), [x0, y0, x1, y1] = im.getBoundingBox();
    const data = await im.readRasters({ samples: [0], interleave: true }), w = im.getWidth(), h = im.getHeight();
    return toRas({ data, w, h, ox: x0, oy: y1, rx: (x1 - x0) / w, ry: (y1 - y0) / h, nod: 255 }, 'SoilGrids 2.0, grupo de suelo WRB más probable (250 m)', v => v);
  };

  // promedio de una capa en cada subcuenca (con su tabla de clases si la tiene)
  A.unitMeans = (st, L) => {
    const g = st.grid, lab = st.labels, nx = g.nx; let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1;
    for (let i = 0; i < lab.length; i++) if (lab[i]) { const r = (i / nx) | 0, c = i - r * nx; if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c; }
    const f = E.sampler(L.ras, g, { r0, r1, c0, c1 }), map = L.table ? new Map(L.table.map(t => [t[0], t[2]])) : null;
    const sum = new Float64Array(st.units.length), n = new Float64Array(st.units.length), cls = st.units.map(() => new Map());
    const step = Math.max(1, Math.round(Math.sqrt(lab.length / 12e6))), sc = G.rowScale(g); // todas las celdas, ponderadas por su área real
    for (let r = r0; r <= r1; r += step) { const a = sc[r] * sc[r]; for (let c = c0; c <= c1; c += step) { const i = r * nx + c, u = lab[i]; if (!u) continue; let v = f(r, c); if (v !== v) continue; if (map) { cls[u - 1].set(v, (cls[u - 1].get(v) || 0) + a); v = map.get(v); if (v == null) continue; } sum[u - 1] += v * a; n[u - 1] += a; } }
    // subcuencas muy pequeñas que no tocó el muestreo: se recorren todas sus celdas
    if (step > 1 && st.units.some((_, k) => !n[k])) for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const i = r * nx + c, u = lab[i]; if (!u || n[u - 1] && !cls[u - 1].tiny) continue; let v = f(r, c); if (v !== v) continue; cls[u - 1].tiny = true; if (map) { cls[u - 1].set(v, (cls[u - 1].get(v) || 0) + 1); v = map.get(v); if (v == null) continue; } sum[u - 1] += v; n[u - 1]++; }
    return st.units.map((_, k) => ({ v: n[k] ? sum[k] / n[k] : NaN, cls: cls[k] }));
  };

  A.render = (st) => {
    const box = $('autoBox'); if (!box) return;
    box.innerHTML = `<div class="autoc"><div class="autoh"><span>⚡</span><div><b>Obtener H, t₀, Xa e Y automáticamente</b><small>Se leen directamente de bases de datos científicas abiertas, solo para el área de la cuenca.</small></div></div>
      <div class="autog"><div><b>H y t₀</b>PISCO del SENAMHI (Perú) · CHELSA fuera del Perú</div><div><b>Xa</b>ESA WorldCover 2021 · 10 m</div><div><b>Y</b>SoilGrids 2.0 (WRB) · 250 m</div><div class="na"><b>φ</b>Se estima con la imagen satelital y en campo</div></div>
      <button class="btn primary" id="autoRun" style="width:100%">Descargar capas y llenar la tabla</button><div id="autoInfo"></div></div>`;
    $('autoRun').onclick = () => A.run(st);
    if (st.autoInfo) $('autoInfo').innerHTML = st.autoInfo;
  };
  A.run = async (st) => {
    if (!st.units.length) { S.toast('Primero delimita la cuenca.', 'warn'); return; }
    const done = [], fail = [];
    try {
      // En el Perú se usa PISCO (SENAMHI: pluviómetros y estaciones + satélite); fuera del Perú, CHELSA
      let piscoOK = false;
      if (S.Pisco && S.Pisco.inPeru(st)) {
        S.busy('Leyendo PISCO del SENAMHI (lluvia y temperatura)…', 0.05);
        try { if (!st.pisco || !st.pisco.T) await S.Pisco.run(st); const L = st.pisco && S.Pisco.layers(st); if (L && L.H && L.t0) { st.layers.H = { ras: L.H, mode: 'value', factor: 1, auto: 'PISCO' }; st.layers.t0 = { ras: L.t0, mode: 'value', factor: 1, auto: 'PISCO' }; done.push('H', 't0'); piscoOK = true; } } catch (e) { console.error(e); }
        S.busy('Leyendo capas…', 0.3);
      }
      if (!piscoOK) S.busy('Leyendo CHELSA (precipitación y temperatura)…', 0.05);
      if (!piscoOK) try { const c = await A.chelsa(st); st.layers.H = { ras: c.H, mode: 'value', factor: 1, auto: 'CHELSA' }; st.layers.t0 = { ras: c.t0, mode: 'value', factor: 1, auto: 'CHELSA' }; done.push('H', 't0'); } catch (e) { console.error(e); fail.push('H y t₀ (CHELSA)'); }
      S.busy('Leyendo ESA WorldCover (cobertura del suelo)…', 0.4);
      try { const r = await A.worldcover(st); st.layers.Xa = { ras: r, mode: 'worldcover', table: E.WORLDCOVER.map(x => x.slice()), factor: 1, auto: 'WorldCover' }; done.push('Xa'); } catch (e) { console.error(e); fail.push('Xa (WorldCover)'); }
      S.busy('Leyendo SoilGrids (tipos de suelo)…', 0.75);
      try { const r = await A.soilgrids(st); st.layers.Y = { ras: r, mode: 'classes', table: A.WRB.map(x => x.slice()), factor: 1, auto: 'SoilGrids' }; done.push('Y'); } catch (e) { console.error(e); fail.push('Y (SoilGrids)'); }
      S.busy('Calculando promedios por subcuenca…', 0.95); await S.sleep(20);
      A.fillTable(st, done);
    } finally { S.busy(null); }
    S.app.renderEPM();
    if (done.length) S.toast(`Capas listas: ${done.join(', ')}. La tabla se llenó con los promedios de cada subcuenca.${fail.length ? ' No se pudo: ' + fail.join(', ') + '.' : ''}`, fail.length ? 'warn' : 'ok', 8000);
    else S.toast('No se pudo leer ninguna capa. Revisa tu conexión e inténtalo de nuevo.', 'err');
  };
  A.fillTable = (st, keys) => {
    const rows = [];
    keys.forEach(k => { const L = st.layers[k]; if (!L) return; const m = A.unitMeans(st, L); st.units.forEach((u, i) => { if (isFinite(m[i].v)) u.inp[k] = +m[i].v.toFixed(k === 'H' ? 0 : k === 't0' ? 2 : 3); }); if (k === 'Y' || k === 'Xa') rows.push([k, m]); });
    // resumen de clases dominantes para el informe
    const dom = (k, m, tab) => st.units.map((u, i) => { const tot = [...m[i].cls.values()].reduce((s, x) => s + x, 0); const top = [...m[i].cls.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c, n]) => { const t = tab.find(x => x[0] === c); return `${t ? t[1] : c} ${Math.round(n / tot * 100)} %`; }).join(', '); return top; });
    let h = '<p class="small ok" style="margin:8px 0 4px">✓ Tabla llenada con los promedios de cada subcuenca. Puedes ajustar las tablas de clases y volver a calcular.</p>';
    if (st.layers.Y && st.layers.Y.auto) { const m = A.unitMeans(st, st.layers.Y), d = dom('Y', m, A.WRB); h += `<details class="card"><summary>Suelos por subcuenca (Y)</summary><div class="scroll"><table><thead><tr><th>Unidad</th><th>Y</th><th>Suelos dominantes</th></tr></thead><tbody>${st.units.map((u, i) => `<tr><td>${S.esc(u.name)}</td><td>${S.fmt(m[i].v, 2)}</td><td style="white-space:normal;text-align:left">${S.esc(d[i])}</td></tr>`).join('')}</tbody></table></div></details>`; }
    if (st.layers.Xa && st.layers.Xa.auto) { const m = A.unitMeans(st, st.layers.Xa), d = dom('Xa', m, E.WORLDCOVER); h += `<details class="card"><summary>Cobertura por subcuenca (Xa)</summary><div class="scroll"><table><thead><tr><th>Unidad</th><th>Xa</th><th>Coberturas dominantes</th></tr></thead><tbody>${st.units.map((u, i) => `<tr><td>${S.esc(u.name)}</td><td>${S.fmt(m[i].v, 2)}</td><td style="white-space:normal;text-align:left">${S.esc(d[i])}</td></tr>`).join('')}</tbody></table></div></details>`; }
    h += `<p class="fsrc"><b>Fuente:</b> elaboración propia con datos de ${st.layers.H && st.layers.H.auto === 'PISCO' ? 'PISCOp v2.1 y PISCOt v1.1 del SENAMHI (Aybar et al., 2020; Huerta et al., 2023)' : 'CHELSA V2.1 (Karger et al., 2017)'}, ESA WorldCover 2021 (Zanaga et al., 2022) y SoilGrids 2.0 (Poggio et al., 2021). Las equivalencias de clases con los coeficientes de Gavrilović (1988) son sugeridas y editables.</p>`;
    st.autoInfo = h; if ($('autoInfo')) $('autoInfo').innerHTML = h;
  };
})(window.SED);
