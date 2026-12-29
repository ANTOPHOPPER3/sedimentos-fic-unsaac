/* Método de Gavrilović (EPM): cálculo agregado por subcuenca (como IntErO) y distribuido celda por celda,
   tablas de coeficientes y lectura de rásteres de insumos. */
'use strict';
(function (S) {
  const E = S.E = {};
  const G = S.G;

  // Tablas de clasificación (Gavrilović, 1988; tal como las presenta IntErO, Spalevic 2011)
  E.TAB = {
    Y: { name: 'Coeficiente de resistencia del suelo a la erosión (Y)', rows: [
      ['Arenas, gravas y suelos sueltos', 2.0], ['Loess, tobas, suelos salinos, suelos de estepa', 1.6], ['Caliza y marga disgregadas', 1.2],
      ['Serpentina, areniscas rojas, flysch', 1.1], ['Podzoles y esquistos disgregados', 1.0], ['Caliza compacta, terra rossa, suelos húmicos silicatados', 0.9],
      ['Cambisoles éutricos y suelos de montaña', 0.8], ['Vertisoles, suelos pantanosos', 0.6], ['Chernozem y suelos aluviales bien estructurados', 0.5], ['Rocas eruptivas desnudas y compactas', 0.25]] },
    Xa: { name: 'Coeficiente de uso y protección del suelo (Xa)', rows: [
      ['Suelo desnudo', 1.0], ['Cultivos', 0.9], ['Frutales y viñedos', 0.7], ['Pastos de montaña', 0.6], ['Praderas', 0.4], ['Bosque degradado', 0.6], ['Bosque bien constituido', 0.05]] },
    phi: { name: 'Coeficiente del tipo y grado de erosión observada (φ)', rows: [
      ['Erosión profunda', 1.0], ['80 % de la cuenca con surcos y cárcavas', 0.9], ['50 % de la cuenca con surcos y cárcavas', 0.8], ['Toda la cuenca con erosión superficial', 0.7],
      ['Erosión superficial sin surcos, cárcavas ni deslizamientos', 0.6], ['50 % de la cuenca con erosión superficial', 0.5], ['20 % de la cuenca con erosión superficial', 0.3],
      ['Pequeños deslizamientos en los cauces', 0.2], ['Cuenca mayormente cultivada', 0.15], ['Cuenca bajo bosque y vegetación perenne', 0.1]] }
  };
  // ESA WorldCover -> Xa (valores sugeridos y editables)
  E.WORLDCOVER = [
    [10, 'Cobertura arbórea', 0.05, 'Bosque bien constituido'], [20, 'Matorral', 0.6, 'Bosque degradado'], [30, 'Pastizal', 0.6, 'Pastos de montaña'],
    [40, 'Cultivos', 0.9, 'Cultivos'], [50, 'Área urbana', 0.9, 'Asumido: suelo intervenido'], [60, 'Suelo desnudo o vegetación escasa', 1.0, 'Suelo desnudo'],
    [70, 'Nieve y hielo', 0, 'Sin aporte por erosión hídrica'], [80, 'Cuerpos de agua', 0, 'Sin aporte'], [90, 'Humedal herbáceo (bofedal)', 0.4, 'Praderas'],
    [95, 'Manglar', 0.05, 'Bosque bien constituido'], [100, 'Musgo y liquen', 0.4, 'Praderas']];

  E.category = Z => Z > 1 ? ['I', 'Excesiva'] : Z > 0.7 ? ['II', 'Fuerte'] : Z > 0.4 ? ['III', 'Media'] : Z > 0.19 ? ['IV', 'Débil'] : ['V', 'Muy débil'];
  E.catColor = { I: '#7f0000', II: '#d7301f', III: '#fc8d59', IV: '#fdd49e', V: '#fff7ec' };

  // cálculo agregado. p: parámetros morfométricos; v: {t0, H, Y, Xa, phi}
  E.calc = (p, v, mod = {}) => {
    const t0 = v.t0 * (mod.t0 || 1), H = v.H * (mod.H || 1), Y = v.Y * (mod.Y || 1), Xa = v.Xa * (mod.Xa || 1), phi = v.phi * (mod.phi || 1), I = p.Isr * (mod.Isr || 1);
    if (![t0, H, Y, Xa, phi, I, p.F].every(isFinite)) return null;
    const T = Math.sqrt(t0 / 10 + 0.1);
    const Z = Y * Xa * (phi + Math.sqrt(I));
    const W = T * H * Math.PI * Math.pow(Z, 1.5) * p.F;
    const Ru = Math.sqrt(p.O * (p.D / 1000)) / (0.25 * (p.Lv + 10));
    const Gq = W * Ru;
    return { T, Z, W, Ru, G: Gq, Gk: Gq / p.F, Wk: W / p.F, cat: E.category(Z) };
  };

  /* ---------- rásteres de insumos ---------- */
  // devuelve función (r,c) -> valor del ráster en el centro de la celda de g, usando una retícula de transformación
  E.sampler = (ras, g, box) => {
    const { r0, r1, c0, c1 } = box, L = 12;
    const nr = Math.ceil((r1 - r0 + 1) / L) + 1, nc = Math.ceil((c1 - c0 + 1) / L) + 1;
    const PX = new Float64Array(nr * nc), PY = new Float64Array(nr * nc);
    const merc = ras.proj.includes('+proj=merc');
    for (let a = 0; a < nr; a++) for (let b = 0; b < nc; b++) {
      const r = r0 + a * L, c = c0 + b * L, [lat, lon] = G.toLL(g, G.cx(g, c), G.cy(g, r));
      let x, y;
      if (ras.geo) { x = lon; y = lat; } else if (merc) { [x, y] = S.merc.fromLL(lat, lon); } else { [x, y] = proj4(S.CRS.GEO, ras.proj, [lon, lat]); }
      PX[a * nc + b] = (x - ras.ox) / ras.rx; PY[a * nc + b] = (ras.oy - y) / ras.ry;
    }
    return (r, c) => {
      const fa = (r - r0) / L, fb = (c - c0) / L, a = Math.min(nr - 2, Math.max(0, fa | 0)), b = Math.min(nc - 2, Math.max(0, fb | 0)), u = fb - b, v = fa - a;
      const i00 = a * nc + b, i10 = i00 + 1, i01 = i00 + nc, i11 = i01 + 1;
      const px = (1 - v) * ((1 - u) * PX[i00] + u * PX[i10]) + v * ((1 - u) * PX[i01] + u * PX[i11]);
      const py = (1 - v) * ((1 - u) * PY[i00] + u * PY[i10]) + v * ((1 - u) * PY[i01] + u * PY[i11]);
      const ix = Math.floor(px), iy = Math.floor(py);
      if (ix < 0 || iy < 0 || ix >= ras.w || iy >= ras.h) return NaN;
      return ras.data[iy * ras.w + ix];
    };
  };

  /* ---------- cálculo distribuido celda por celda ---------- */
  // st: estado; layers: {H, t0, Y, Xa, phi} -> {ras, mode:'value'|'worldcover', table}
  E.distributed = (st, layers, mod = {}) => {
    const g = st.grid, lab = st.labels, nx = g.nx, sc = G.rowScale(g), slope = G.slope(g);
    let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1;
    for (let i = 0; i < lab.length; i++) if (lab[i]) { const r = (i / nx) | 0, c = i - r * nx; if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c; }
    const box = { r0, r1, c0, c1 };
    const fns = {};
    for (const k of ['H', 't0', 'Y', 'Xa', 'phi']) {
      const L = layers[k]; if (!L || !L.ras) continue;
      const f = E.sampler(L.ras, g, box);
      if (L.mode === 'worldcover' || L.mode === 'classes') { const map = new Map(L.table.map(t => [t[0], t[2]])); fns[k] = (r, c) => { const v = f(r, c); return map.has(v) ? map.get(v) : NaN; }; }
      else fns[k] = (r, c) => { const v = f(r, c); return v * (L.factor || 1); };
    }
    const nU = st.units.length, W = new Float64Array(nU), A = new Float64Array(nU), missing = new Float64Array(nU);
    const wSpec = new Float32Array(lab.length).fill(NaN), zMap = new Float32Array(lab.length).fill(NaN);
    for (let i = 0; i < lab.length; i++) {
      const L = lab[i]; if (!L) continue; const u = st.units[L - 1], v = u.inp;
      const r = (i / nx) | 0, c = i - r * nx, cs = g.res * sc[r], Ak = cs * cs / 1e6;
      const val = (k, def) => { if (!fns[k]) return def; const x = fns[k](r, c); return x === x ? x : def; };
      const t0 = val('t0', v.t0) * (mod.t0 || 1), H = val('H', v.H) * (mod.H || 1), Y = val('Y', v.Y) * (mod.Y || 1), Xa = val('Xa', v.Xa) * (mod.Xa || 1), phi = val('phi', v.phi) * (mod.phi || 1);
      const I = (slope[i] === slope[i] ? slope[i] : u.p.Isr) * (mod.Isr || 1);
      if (![t0, H, Y, Xa, phi].every(isFinite)) { missing[L - 1] += Ak; continue; }
      const T = Math.sqrt(Math.max(0, t0 / 10 + 0.1)), Z = Y * Xa * (phi + Math.sqrt(I));
      const w = T * H * Math.PI * Math.pow(Math.max(Z, 0), 1.5) * Ak;
      W[L - 1] += w; A[L - 1] += Ak; wSpec[i] = w / Ak; zMap[i] = Z;
    }
    const res = st.units.map((u, k) => {
      const p = u.p, Ru = Math.sqrt(p.O * (p.D / 1000)) / (0.25 * (p.Lv + 10));
      return { W: W[k], Ru, G: W[k] * Ru, Gk: W[k] * Ru / p.F, Wk: W[k] / p.F, missing: missing[k] };
    });
    return { res, wSpec, zMap, used: Object.keys(fns) };
  };
})(window.SED);
