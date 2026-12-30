/* Batimetría del cauce para la simulación.
   Los DEM satelitales (SRTM, Copernicus, ALOS) miden la superficie del agua, no el fondo del río. Aquí se puede:
   (1) completar el cauce de forma automática: se traza el talweg y se excava una sección parabólica cuyo ancho sale
       del régimen de Lacey (P = 4.75 √Q) y cuya profundidad sale de Manning para el caudal de cauce lleno; o
   (2) subir una batimetría propia (puntos CSV/TXT de ecosonda o estación total, GeoTIFF o ASCII Grid) que se
       interpola sobre las celdas del tramo. */
'use strict';
(function (S) {
  const B = S.Bati = {};
  const $ = S.$, G = S.G;
  const BIB = ['Lacey, G. (1930). Stable channels in alluvium. <i>Minutes of Proceedings of the Institution of Civil Engineers, 229</i>, 259–292.',
    'Chow, V. T. (1959). <i>Open-channel hydraulics</i>. McGraw-Hill.'];

  /* ---------- geometría ---------- */
  // eje del río por el talweg (siguiendo el mínimo sin saltos laterales), suavizado y orientado de aguas arriba a aguas abajo
  function thalweg(d, z) {
    const { nx, ny } = d, alongX = nx >= ny, nA = alongX ? nx : ny, nB = alongX ? ny : nx, zf = (a, b) => z[alongX ? b * nx + a : a * nx + b], wl = (a, b) => d.wall[alongX ? b * nx + a : a * nx + b];
    // en un fondo plano (el DEM ve el espejo de agua) el talweg se pone en el centro de la franja más baja
    const run = (from, dir) => { const rs = []; let cur = from; for (let k = 0; k < nA; k++) { const a = dir > 0 ? k : nA - 1 - k; let best = cur, bz = Infinity; const lo = Math.max(0, cur - 4), hi = Math.min(nB - 1, cur + 4); for (let b = lo; b <= hi; b++) { if (wl(a, b)) continue; const v = zf(a, b); if (v < bz) { bz = v; best = b; } }
      let b0 = best, b1 = best; const tol = 0.3; while (b0 > 0 && !wl(a, b0 - 1) && zf(a, b0 - 1) <= bz + tol) b0--; while (b1 < nB - 1 && !wl(a, b1 + 1) && zf(a, b1 + 1) <= bz + tol) b1++;
      cur = Math.round((b0 + b1) / 2); rs.push([a, cur]); } return rs; };
    // arranca en la entrada (si la hay) o en el punto más bajo del borde
    let a0 = 0, b0 = 0;
    if (d.inflow.length) { const i = d.inflow[d.inflow.length >> 1], r = (i / nx) | 0, c = i % nx; a0 = alongX ? c : r; b0 = alongX ? r : c; }
    else { let bz = Infinity; for (let b = 0; b < nB; b++) { const v = zf(0, b); if (v < bz) { bz = v; b0 = b; } } }
    let line = run(b0, a0 > nA / 2 ? -1 : 1);
    const n = line.length, sm = line.map((_, k) => { let t = 0, c = 0; for (let j = Math.max(0, k - 6); j <= Math.min(n - 1, k + 6); j++) { t += line[j][1]; c++; } return t / c; });
    let pts = line.map(([a], k) => alongX ? [sm[k], a] : [a, sm[k]]);
    const zAt = p => { const i = Math.round(p[0]) * nx + Math.round(p[1]); return z[i]; };
    if (zAt(pts[0]) < zAt(pts[pts.length - 1])) pts.reverse(); // primero aguas arriba
    return pts;
  }
  // profundidad de Manning en una sección parabólica (A = 2/3 B h, R ≈ 2/3 h para cauces anchos)
  B.manningDepth = (Q, Bw, n, S0) => { let lo = 0.01, hi = 30; for (let k = 0; k < 60; k++) { const h = (lo + hi) / 2, A = 2 / 3 * Bw * h, R = A / (Bw + 8 * h * h / (3 * Bw)), q = A * Math.pow(R, 2 / 3) * Math.sqrt(S0) / n; if (q > Q) hi = h; else lo = h; } return (lo + hi) / 2; };
  B.laceyWidth = Q => 4.75 * Math.sqrt(Q);

  /* ---------- aplicar ---------- */
  // reconstruye el terreno del tramo: DEM original + batimetría + obras (las obras se vuelven a colocar encima)
  function rebuild(d, fn) {
    if (!d.zDem) d.zDem = (d.obras && d.obras.length && d.obras[0].prev ? d.obras[0].prev.z0 : d.z0).slice();
    const obras = (d.obras || []).map(o => ({ type: o.type, prm: o.prm, pts: o.pts }));
    if (d.obras && d.obras.length) { const p = d.obras[0].prev; d.struct.set(p.struct); d.zfix.set(p.zfix); d.nman.set(p.nman); d.capt = p.capt; d.hInit = p.hInit; }
    d.z0.set(d.zDem); const info = fn ? fn(d) : null;
    d.obras = []; obras.forEach(o => d.obras.push(S.Obras.apply(d, o.type, o.prm, o.pts)));
    d.z.set(d.z0); d.h.fill(0); d.qx.fill(0); d.qy.fill(0);
    return info;
  }
  B.auto = (d, o) => rebuild(d, dd => {
    const line = thalweg(dd, dd.z0), dx = dd.dx, half = o.B / 2, h = o.h;
    // nivel del agua en el DEM a lo largo del eje: suavizado y nunca subiendo hacia aguas abajo
    const zs = line.map(p => { const i = Math.round(p[0]) * dd.nx + Math.round(p[1]); return dd.z0[i]; }), n = zs.length, zsm = zs.map((_, k) => { let t = 0, c = 0; for (let j = Math.max(0, k - 5); j <= Math.min(n - 1, k + 5); j++) { t += zs[j]; c++; } return t / c; });
    for (let k = 1; k < n; k++) zsm[k] = Math.min(zsm[k], zsm[k - 1]);
    // índice espacial del eje
    const R = Math.ceil(half / dx) + 2; let changed = 0, vol = 0;
    for (let r = 0; r < dd.ny; r++) for (let c = 0; c < dd.nx; c++) {
      const i = r * dd.nx + c; if (dd.wall[i]) continue;
      let best = Infinity, bk = -1;
      for (let k = 0; k < n; k++) { const dr = line[k][0] - r, dc = line[k][1] - c; if (Math.abs(dr) > R || Math.abs(dc) > R) continue; const dd2 = dr * dr + dc * dc; if (dd2 < best) { best = dd2; bk = k; } }
      if (bk < 0) continue; const dist = Math.sqrt(best) * dx; if (dist > half) continue;
      const zb = zsm[bk] - h * (1 - (dist / half) ** 2);
      if (zb < dd.z0[i]) { vol += (dd.z0[i] - zb) * dx * dx; dd.z0[i] = zb; changed++; }
    }
    dd.bathy = { mode: 'auto', Q: o.Q, B: o.B, h, n: o.n, S0: o.S0, cells: changed, vol };
    return dd.bathy;
  });
  // celda del tramo → latitud y longitud
  function cellLL(d, r, c) {
    const g = d.geo, X = g.x0 + (c + 0.5) * g.px, Y = g.y0 - (r + 0.5) * g.px;
    if (g.epsg === 3857) return S.merc.toLL(X, Y);
    const [lon, lat] = proj4(S.epsgToProj(g.epsg), S.CRS.GEO, [X, Y]); return [lat, lon];
  }
  B.fromGrid = (d, g, o) => rebuild(d, dd => {
    let n = 0, up = 0, down = 0, zmin = Infinity, zmax = -Infinity;
    for (let r = 0; r < dd.ny; r++) for (let c = 0; c < dd.nx; c++) {
      const i = r * dd.nx + c; if (dd.wall[i]) continue;
      const [lat, lon] = cellLL(dd, r, c), [x, y] = G.fromLL(g, lat, lon), gc = (x - g.x0) / g.res - 0.5, gr = (g.y0 - y) / g.res - 0.5;
      if (gc < 0 || gr < 0 || gc > g.nx - 1 || gr > g.ny - 1) continue;
      const v = G.bilinear(g.z, g.nx, g.ny, gc, gr); if (!(v === v)) continue;
      const nv = o.lowerOnly ? Math.min(dd.z0[i], v) : v; if (nv < dd.z0[i]) down++; else if (nv > dd.z0[i]) up++;
      dd.z0[i] = nv; n++; zmin = Math.min(zmin, v); zmax = Math.max(zmax, v);
    }
    dd.bathy = { mode: 'file', name: g.name || o.name, cells: n, up, down, zmin, zmax, lowerOnly: o.lowerOnly };
    return dd.bathy;
  });
  B.reset = d => { rebuild(d, null); d.bathy = null; };

  /* ---------- interfaz ---------- */
  const qBank = () => {
    const c = S.st.caudal; if (c && c.days && S.Caudal) { const v = S.Caudal.view(c), g = v.gumbel.find(x => x.T === 2); if (g) return { q: g.q, src: `Q2 de GloFAS${c.corr ? ' corregido' : ''} (máximo diario, T = 2 años)` }; }
    const qs = Array.from({ length: 12 }, (_, i) => S.num(($('qm' + i) || {}).value, NaN)).filter(isFinite); if (qs.length) return { q: Math.max(...qs), src: 'mayor caudal mensual de la tabla de caudales' };
    return { q: 50, src: 'valor inicial: escríbelo' };
  };
  B.onDomain = (d) => {
    const box = $('batiBox'); if (!box || !d) return;
    // tramo recortado de un DEM real: el cauce se completa automáticamente al recortarlo (luego el usuario puede cambiar de opción)
    if (d.geo && !d.bathy && !d._btChoice) {
      d._btChoice = 'auto';
      const q0 = qBank(), bw0 = B.laceyWidth(q0.q), n0 = S.num(($('nBed') || {}).value, 0.04), s00 = S.num(($('s0') || {}).value, 0.0035);
      if (bw0 < Math.min(d.nx, d.ny) * d.dx * 0.8) { const r = B.auto(d, { Q: q0.q, B: bw0, h: B.manningDepth(q0.q, bw0, n0, s00), n: n0, S0: s00 }); S.SimUI._setDomain(d, true); S.toast(`Cauce completado automáticamente (B = ${S.fmt(r.B, 1)} m, h = ${S.fmt(r.h, 2)} m). Si tienes batimetría de campo, súbela en «Batimetría del cauce».`, 'info', 9000); return; }
    }
    const geo = !!d.geo, qb = qBank(), Bw = B.laceyWidth(qb.q), n = S.num(($('nBed') || {}).value, 0.04), s0 = S.num(($('s0') || {}).value, 0.0035), h = B.manningDepth(qb.q, Bw, n, s0), b = d.bathy;
    box.innerHTML = `<p class="small muted">El DEM satelital mide la superficie del agua, no el fondo del río. Elige: la página genera el cauce automáticamente (opción por defecto en tramos reales) o, si levantaste el cauce en campo (ecosonda, estación total, GPS diferencial o dron), sube tu archivo.</p>
      <div class="seg" id="btMode"><label><input type="radio" name="btM" value="auto" ${b && b.mode === 'auto' ? 'checked' : ''}>Automática</label><label><input type="radio" name="btM" value="file" ${b && b.mode === 'file' ? 'checked' : ''}>Subir mi batimetría</label><label><input type="radio" name="btM" value="none" ${!b ? 'checked' : ''}>${geo ? 'Mi DEM ya incluye el cauce' : 'Terreno del ejemplo (ya tiene cauce)'}</label></div>
      <div id="btAuto" ${b && b.mode === 'auto' ? '' : 'hidden'}>
        <div class="grid2"><label class="fld"><span>Caudal de cauce lleno Q (m³/s) · ${S.esc(qb.src)}</span><input id="btQ" inputmode="decimal" value="${(+qb.q.toFixed(1))}"></label>
        <label class="fld"><span>Ancho del cauce B (m) · Lacey: 4.75 √Q</span><input id="btB" inputmode="decimal" value="${(+Bw.toFixed(1))}"></label></div>
        <p class="small" id="btH">Profundidad de Manning (n = ${S.fmt(n, 3)}, S = ${S.fmt(s0, 4)}): <b>${S.fmt(h, 2)} m</b> en el centro, sección parabólica.</p>
        <button class="btn primary" id="btAutoGo">Completar el cauce automáticamente</button></div>
      <div id="btFile" ${b && b.mode === 'file' ? '' : 'hidden'}>
        ${geo ? '' : '<p class="small err">El tramo de ejemplo no está georreferenciado: para subir una batimetría recorta un tramo del terreno cargado.</p>'}
        <label class="fld"><span>Archivo: puntos CSV/TXT/XYZ (E, N, Z en UTM), GeoTIFF o ASCII Grid (.asc)</span><input type="file" id="btFileIn" accept=".csv,.txt,.xyz,.tif,.tiff,.asc" ${geo ? '' : 'disabled'}></label>
        <label class="wxr" style="justify-content:flex-start;gap:10px"><input type="checkbox" id="btLow"><span>Solo bajar el terreno (si tu archivo trae solo el fondo mojado y el DEM ya es bueno en las riberas)</span></label></div>
      ${geo ? '<p class="small muted" style="margin-top:4px">«Mi DEM ya incluye el cauce» es solo para un DEM que trae el fondo del río (levantamiento del cauce o LiDAR batimétrico). Un DEM satelital (SRTM, ALOS, Copernicus) no lo trae: usa «Automática» o sube tu batimetría.</p>' : ''}<div id="btInfo" class="small">${b ? info(b) : ''}</div>`;
    box.querySelectorAll('input[name=btM]').forEach(r => r.onchange = () => {
      $('btAuto').hidden = r.value !== 'auto' || !r.checked; $('btFile').hidden = r.value !== 'file' || !r.checked;
      if (r.checked) d._btChoice = r.value;
      if (r.checked && r.value === 'none' && d.bathy) { B.reset(d); S.SimUI._setDomain(d, true); B.onDomain(d); S.toast('Se usa el DEM cargado tal cual: elige esta opción solo si tu DEM ya trae el fondo del río (levantamiento topográfico del cauce o LiDAR batimétrico).', 'info', 8000); }
    });
    const upd = () => { const q = S.num($('btQ').value, 0), bw = S.num($('btB').value, 0); $('btH').innerHTML = q > 0 && bw > 0 ? `Profundidad de Manning (n = ${S.fmt(n, 3)}, S = ${S.fmt(s0, 4)}): <b>${S.fmt(B.manningDepth(q, bw, n, s0), 2)} m</b> en el centro, sección parabólica.` : 'Escribe Q y B.'; };
    $('btQ').oninput = () => { const q = S.num($('btQ').value, 0); if (q > 0) $('btB').value = +B.laceyWidth(q).toFixed(1); upd(); };
    $('btB').oninput = upd;
    $('btAutoGo').onclick = () => {
      const q = S.num($('btQ').value, 0), bw = S.num($('btB').value, 0); if (!(q > 0 && bw > 0)) { S.toast('Escribe el caudal y el ancho.', 'warn'); return; }
      if (bw > Math.min(d.nx, d.ny) * d.dx * 0.8) { S.toast('El ancho es mayor que el tramo recortado.', 'warn'); return; }
      const r = B.auto(d, { Q: q, B: bw, h: B.manningDepth(q, bw, n, s0), n, S0: s0 }); S.SimUI._setDomain(d, true); B.onDomain(d);
      S.toast(`Cauce completado: ${S.fmtInt(r.cells)} celdas, profundidad máxima ${S.fmt(r.h, 2)} m, ${S.fmtInt(r.vol)} m³ excavados.`, 'ok', 7000);
    };
    $('btFileIn').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      try {
        S.busy('Leyendo la batimetría…', 0.3); const ext = f.name.toLowerCase().split('.').pop(); let g;
        if (ext === 'tif' || ext === 'tiff') { g = G.rasterToGrid(await G.readTiff(await f.arrayBuffer(), f.name)); }
        else if (ext === 'asc') g = G.rasterToGrid(await G.readASC(await f.text(), f.name));
        else { S.busy(null); g = await G.readPoints(await f.text(), f.name); }
        g.name = g.name || f.name; S.busy('Interpolando sobre el tramo…', 0.7);
        const r = B.fromGrid(d, g, { lowerOnly: $('btLow').checked, name: f.name }); S.busy(null);
        if (!r.cells) { S.toast('La batimetría no cae dentro del tramo recortado. Revisa el sistema de coordenadas.', 'err', 9000); B.reset(d); }
        else S.toast(`Batimetría aplicada en ${S.fmtInt(r.cells)} celdas (cotas ${S.fmt(r.zmin, 2)} a ${S.fmt(r.zmax, 2)} m).`, 'ok', 7000);
        S.SimUI._setDomain(d, true); B.onDomain(d);
      } catch (err) { S.busy(null); if (err.message !== 'Cancelado') S.toast('No se pudo leer la batimetría: ' + err.message, 'err', 8000); }
      e.target.value = '';
    };
  };
  const info = b => b.mode === 'auto' ? `<div class="card" style="margin-top:8px">✔ Cauce automático: Q = ${S.fmt(b.Q, 1)} m³/s, B = ${S.fmt(b.B, 1)} m, h = ${S.fmt(b.h, 2)} m (Manning, n = ${S.fmt(b.n, 3)}, S = ${S.fmt(b.S0, 4)}); ${S.fmtInt(b.cells)} celdas excavadas, ${S.fmtInt(b.vol)} m³. Ancho de régimen según Lacey (1930); profundidad con la ecuación de Manning (Chow, 1959). Es una batimetría sintética: reemplázala por la medida en campo cuando la tengas.</div>`
    : `<div class="card" style="margin-top:8px">✔ Batimetría «${S.esc(b.name)}» en ${S.fmtInt(b.cells)} celdas (cotas ${S.fmt(b.zmin, 2)} a ${S.fmt(b.zmax, 2)} m); bajó el terreno en ${S.fmtInt(b.down)} celdas y lo subió en ${S.fmtInt(b.up)}${b.lowerOnly ? ' (modo «solo bajar»)' : ''}.</div>`;
  B.BIB = BIB;
})(window.SED);
