/* Simulación 2D básica de flujo y transporte de fondo.
   Hidráulica: aproximación inercial local de las ecuaciones de aguas someras (Bates et al., 2010; de Almeida et al., 2012).
   Sedimento: arrastre de fondo con Meyer-Peter y Müller (1948) y ecuación de Exner, con aceleración morfológica (MORFAC; Roelvink, 2006).
   Es una herramienta didáctica; no reemplaza a un modelo como BASEMENT o HEC-RAS. */
'use strict';
(function (S) {
  const M = S.Sim = {};
  const g = 9.81;

  M.EXAMPLE_Q = [34.13, 46.49, 50.09, 17.05, 8.18, 5.95, 5.33, 5.27, 5.05, 4.85, 5.69, 8.13];
  M.MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];

  function blank(nx, ny, dx) {
    const N = nx * ny;
    return {
      nx, ny, dx, N,
      z: new Float32Array(N), z0: new Float32Array(N), zfix: new Float32Array(N).fill(-1e9), wall: new Uint8Array(N),
      h: new Float32Array(N), qx: new Float32Array((nx + 1) * ny), qy: new Float32Array(nx * (ny + 1)),
      ux: new Float32Array(N), uy: new Float32Array(N), nman: new Float32Array(N).fill(0.04), struct: new Uint8Array(N),
      inflow: [], capt: -1, open: { n: false, s: false, w: false, e: true }, profile: null, geo: null
    };
  }

  /* ---------- dominios ---------- */
  // tramo de ejemplo con barraje (terreno generado, no corresponde a un lugar real)
  M.example = () => {
    const nx = 240, ny = 110, dx = 1, d = blank(nx, ny, dx), S0 = 0.0035;
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const x = c * dx, yc = 55 + 7 * Math.sin(2 * Math.PI * x / 200), half = 18, off = Math.abs(r * dx - yc);
      let z = 100 - S0 * x;
      if (off < half) z += 0.35 * (off / half) ** 2;
      else z += 0.35 + Math.min(4.5, (off - half) * 0.5) + 0.04 * (off - half);
      z += 0.05 * Math.sin(x * 0.7 + r * 0.31) + 0.04 * Math.cos(r * 0.9 - x * 0.23);
      d.z[r * nx + c] = z;
    }
    d.z0.set(d.z);
    for (let r = 0; r < ny; r++) { const off = Math.abs(r - 55); if (off < 17) d.inflow.push(r * nx + 0); }
    const yc165 = Math.round(55 + 7 * Math.sin(2 * Math.PI * 165 / 200));
    d.capt = (yc165 - 13) * nx + 165;
    d.open = { n: false, s: false, w: false, e: true };
    d.profile = [[55, 0], [Math.round(55 + 7 * Math.sin(2 * Math.PI * 239 / 200)), 239]];
    d.name = 'Tramo de ejemplo con barraje (terreno generado)';
    return d;
  };
  // recorte del DEM cargado (rectángulo en filas/columnas de la grilla) remuestreado a dx metros
  M.fromGrid = (G0, box, dxTarget) => {
    const Gg = S.G, scale = Gg.cellSizeM(G0) / G0.res; // metros por unidad de grilla
    const wM = (box.c1 - box.c0 + 1) * G0.res * scale, hM = (box.r1 - box.r0 + 1) * G0.res * scale;
    let dx = dxTarget > 0 ? dxTarget : Math.max(Gg.cellSizeM(G0), Math.sqrt(wM * hM / 60000));
    while ((wM / dx) * (hM / dx) > 160000) dx *= 1.25;
    const nx = Math.max(10, Math.round(wM / dx)), ny = Math.max(10, Math.round(hM / dx)), d = blank(nx, ny, dx);
    const step = dx / (G0.res * scale);
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const gr = box.r0 + (r + 0.5) * step - 0.5, gc = box.c0 + (c + 0.5) * step - 0.5;
      const v = Gg.bilinear(G0.z, G0.nx, G0.ny, gc, gr);
      d.z[r * nx + c] = v;
    }
    let mn = Infinity; for (const v of d.z) if (v === v && v < mn) mn = v;
    for (let i = 0; i < d.N; i++) if (!(d.z[i] === d.z[i])) { d.wall[i] = 1; d.z[i] = mn + 1000; }
    d.z0.set(d.z);
    const x0 = G0.x0 + box.c0 * G0.res, y0 = G0.y0 - box.r0 * G0.res;
    let epsg = null;
    if (G0.kind === 'merc') epsg = 3857; else { const m = G0.proj.match(/zone=(\d+)/); if (m && G0.proj.includes('WGS84')) epsg = (G0.proj.includes('+south') ? 32700 : 32600) + (+m[1]); }
    d.geo = { x0, y0, px: step * G0.res, epsg };
    // salida abierta en el borde más bajo
    const edgeMean = (cells) => cells.reduce((s, i) => s + d.z[i], 0) / cells.length;
    const W = [], E2 = [], Nn = [], Ss = [];
    for (let r = 0; r < ny; r++) { W.push(r * nx); E2.push(r * nx + nx - 1); }
    for (let c = 0; c < nx; c++) { Nn.push(c); Ss.push((ny - 1) * nx + c); }
    const means = { w: edgeMean(W), e: edgeMean(E2), n: edgeMean(Nn), s: edgeMean(Ss) };
    const low = Object.entries(means).sort((a, b) => a[1] - b[1])[0][0];
    d.open = { n: false, s: false, w: false, e: false }; d.open[low] = true;
    d.name = 'Recorte del terreno cargado';
    return d;
  };

  // dominio de cálculo más grueso (para recorrer un año completo en poco tiempo)
  M.coarsen = (d, f) => {
    if (f <= 1) return d;
    const nx = Math.max(4, Math.floor(d.nx / f)), ny = Math.max(4, Math.floor(d.ny / f)), o = blank(nx, ny, d.dx * f);
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      let zs = 0, n = 0, st = 0, zf = -1e9, nm = 0, walls = 0;
      for (let a = 0; a < f; a++) for (let b = 0; b < f; b++) {
        const i = (r * f + a) * d.nx + c * f + b;
        if (d.wall[i]) { walls++; continue; }
        zs += d.z0[i]; n++; nm += d.nman[i]; if (d.struct[i]) { st++; zf = Math.max(zf, d.z0[i]); }
      }
      const j = r * nx + c;
      if (!n) { o.wall[j] = 1; o.z[j] = 1e4; continue; }
      // muros y crestas delgadas no deben desaparecer al engrosar la grilla: si una celda de concreto sobresale del resto, manda ella
      const mean = zs / n;
      if (st * 2 >= n || (st > 0 && zf > mean + 0.25)) { o.struct[j] = 1; o.z[j] = Math.max(zf, mean); o.zfix[j] = o.z[j]; } else o.z[j] = mean;
      o.nman[j] = nm / n;
    }
    o.z0.set(o.z);
    const map = i => { const r = Math.min(ny - 1, Math.floor(((i / d.nx) | 0) / f)), c = Math.min(nx - 1, Math.floor((i % d.nx) / f)); return r * nx + c; };
    o.inflow = [...new Set(d.inflow.map(map))].filter(i => !o.wall[i]);
    o.capt = d.capt >= 0 ? map(d.capt) : -1;
    // la toma debe caer en una celda de agua: si al engrosar quedó sobre un muro, se pasa a la vecina más baja que no sea concreto
    if (o.capt >= 0 && o.struct[o.capt]) { let best = -1, bz = Infinity; const r0 = (o.capt / nx) | 0, c0 = o.capt % nx;
      for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) { const r = r0 + a, c = c0 + b; if (r < 0 || c < 0 || r >= ny || c >= nx) continue; const j = r * nx + c; if (o.struct[j] || o.wall[j]) continue; const zz = o.z[j] + 0.3 * Math.hypot(a, b); if (zz < bz) { bz = zz; best = j; } }
      if (best >= 0) o.capt = best; }
    o.open = { ...d.open };
    o.profile = d.profile ? d.profile.map(([r, c]) => [Math.min(ny - 1, Math.floor(r / f)), Math.min(nx - 1, Math.floor(c / f))]) : null;
    o.geo = d.geo ? { ...d.geo, px: d.geo.px * f } : null;
    if (d.hInit) { for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { let sm = 0, n = 0; for (let a = 0; a < f; a++) for (let b = 0; b < f; b++) { const i = (r * f + a) * d.nx + c * f + b; if (!d.wall[i]) { sm += d.hInit[i]; n++; } } o.h[r * nx + c] = n ? sm / n : 0; } }
    o.obras = d.obras; o.domDx = d.dx; o.domF = f; o.domNx = d.nx; o.domNy = d.ny;
    o.name = d.name; o.factor = f;
    return o;
  };

  /* ---------- motor ---------- */
  M.create = (dom, prm) => {
    const d = dom, { nx, ny, dx, N } = d;
    const st = {
      d, prm, t: 0, tm: 0, steps: 0, warm: true, vol: { dep: 0, ero: 0, sedIn: 0 }, series: [], dtLast: 0,
      hmin: 0.002
    };
    st.qbx = new Float32Array(N); st.qby = new Float32Array(N); st.dz = new Float32Array(N);
    st.fx = new Float32Array((nx + 1) * ny); st.fy = new Float32Array(nx * (ny + 1));
    // pesos de entrada: celdas de cota baja
    let zmin = Infinity; d.inflow.forEach(i => { if (d.z[i] < zmin) zmin = d.z[i]; });
    st.inW = d.inflow.map(i => d.z[i] < zmin + 1.5 ? 1 : 0);
    if (!st.inW.some(Boolean)) st.inW = d.inflow.map(() => 1);
    return st;
  };
  M.Qat = (st) => {
    const p = st.prm, days = st.tm / 86400;
    if (p.mode === 'evento') return p.Qevent;
    return p.Q[M.monthAt(st)];
  };
  // calendario real: ene 31, feb 28, mar 31… (año no bisiesto)
  M.ML = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  M.daysOf = (m0, nm) => { let t = 0; for (let k = 0; k < nm; k++) t += M.ML[(m0 + k) % 12]; return t; };
  M.cal = st => { const p = st.prm, m0 = p.m0 || 0, nm = p.nm || 12, day = st.tm / 86400; let acc = 0;
    for (let k = 0; k < nm; k++) { const m = (m0 + k) % 12, L = M.ML[m]; if (day < acc + L || k === nm - 1) return { m, k, dom: Math.min(L, Math.floor(day - acc) + 1), day: Math.min(M.daysOf(m0, nm), Math.floor(day) + 1) }; acc += L; } };
  M.monthAt = st => M.cal(st).m;

  M.step = (st) => {
    const d = st.d, p = st.prm, { nx, ny, dx, z, h, qx, qy, wall } = d, hmin = st.hmin;
    // paso de tiempo (CFL)
    let hmax = 0.01; for (let i = 0; i < d.N; i++) if (h[i] > hmax) hmax = h[i];
    const dt = Math.min(5, 0.6 * dx / Math.sqrt(g * hmax)); st.dtLast = dt;
    // ponderación θ de de Almeida et al. (2012) para amortiguar oscilaciones
    if (!st.qx0) { st.qx0 = new Float32Array(qx.length); st.qy0 = new Float32Array(qy.length); }
    const qx0 = st.qx0, qy0 = st.qy0, TH = 0.8; qx0.set(qx); qy0.set(qy);
    const n2 = (i, j) => { const a = d.nman[i], b = j >= 0 ? d.nman[j] : a; const m = 0.5 * (a + b); return m * m; };
    const S0 = p.S0 || 0.003;
    // flujos en caras x
    for (let r = 0; r < ny; r++) {
      for (let c = 0; c <= nx; c++) {
        const f = r * (nx + 1) + c; const L = c > 0 ? r * nx + c - 1 : -1, Rr = c < nx ? r * nx + c : -1;
        let q = qx[f];
        if (L >= 0 && Rr >= 0) {
          if (wall[L] || wall[Rr]) { qx[f] = 0; continue; }
          const eL = z[L] + h[L], eR = z[Rr] + h[Rr], hf = Math.max(eL, eR) - Math.max(z[L], z[Rr]);
          if (hf <= hmin) { qx[f] = 0; continue; }
          const qs = (c > 1 && c < nx - 1) ? TH * q + (1 - TH) * 0.5 * (qx0[f - 1] + qx0[f + 1]) : q;
          q = (qs - g * hf * dt * (eR - eL) / dx) / (1 + g * dt * n2(L, Rr) * Math.abs(q) / Math.pow(hf, 7 / 3));
          qx[f] = q;
        } else {
          const i = L >= 0 ? L : Rr, side = L >= 0 ? 'e' : 'w';
          if (!d.open[side] || wall[i] || h[i] <= hmin) { qx[f] = 0; continue; }
          const hf = h[i], sgn = side === 'e' ? 1 : -1;
          q = (q - g * hf * dt * (-S0) * sgn) / (1 + g * dt * n2(i, -1) * Math.abs(q) / Math.pow(hf, 7 / 3));
          qx[f] = sgn > 0 ? Math.max(0, q) : Math.min(0, q);
        }
      }
    }
    for (let r = 0; r <= ny; r++) {
      for (let c = 0; c < nx; c++) {
        const f = r * nx + c; const T = r > 0 ? (r - 1) * nx + c : -1, Bt = r < ny ? r * nx + c : -1;
        let q = qy[f];
        if (T >= 0 && Bt >= 0) {
          if (wall[T] || wall[Bt]) { qy[f] = 0; continue; }
          const eT = z[T] + h[T], eB = z[Bt] + h[Bt], hf = Math.max(eT, eB) - Math.max(z[T], z[Bt]);
          if (hf <= hmin) { qy[f] = 0; continue; }
          const qs = (r > 1 && r < ny - 1) ? TH * q + (1 - TH) * 0.5 * (qy0[f - nx] + qy0[f + nx]) : q;
          q = (qs - g * hf * dt * (eB - eT) / dx) / (1 + g * dt * n2(T, Bt) * Math.abs(q) / Math.pow(hf, 7 / 3));
          qy[f] = q;
        } else {
          const i = T >= 0 ? T : Bt, side = T >= 0 ? 's' : 'n';
          if (!d.open[side] || wall[i] || h[i] <= hmin) { qy[f] = 0; continue; }
          const hf = h[i], sgn = side === 's' ? 1 : -1;
          q = (q - g * hf * dt * (-S0) * sgn) / (1 + g * dt * n2(i, -1) * Math.abs(q) / Math.pow(hf, 7 / 3));
          qy[f] = sgn > 0 ? Math.max(0, q) : Math.min(0, q);
        }
      }
    }
    // limitador de positividad
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const i = r * nx + c, fe = r * (nx + 1) + c + 1, fw = fe - 1, fs = (r + 1) * nx + c, fn = r * nx + c;
      let out = 0;
      if (qx[fe] > 0) out += qx[fe]; if (qx[fw] < 0) out -= qx[fw]; if (qy[fs] > 0) out += qy[fs]; if (qy[fn] < 0) out -= qy[fn];
      const vol = out * dt * dx, avail = h[i] * dx * dx;
      if (vol > avail && vol > 0) {
        const k = avail / vol;
        if (qx[fe] > 0) qx[fe] *= k; if (qx[fw] < 0) qx[fw] *= k; if (qy[fs] > 0) qy[fs] *= k; if (qy[fn] < 0) qy[fn] *= k;
      }
    }
    // continuidad
    let outflow = 0;
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const i = r * nx + c, fe = r * (nx + 1) + c + 1, fw = fe - 1, fs = (r + 1) * nx + c, fn = r * nx + c;
      h[i] = Math.max(0, h[i] + dt / dx * (qx[fw] - qx[fe] + qy[fn] - qy[fs]));
    }
    // caudal de entrada
    const Q = M.Qat(st); st.Q = Q;
    const wsum = d.inflow.reduce((s, i, k) => s + st.inW[k] * Math.pow(Math.max(h[i], 0.05), 5 / 3), 0) || 1;
    d.inflow.forEach((i, k) => { h[i] += Q * dt * st.inW[k] * Math.pow(Math.max(h[i], 0.05), 5 / 3) / wsum / (dx * dx); });
    // captación (sumidero)
    if (d.capt >= 0 && p.Qcapt > 0) { const take = Math.min(h[d.capt] * dx * dx, p.Qcapt * dt); h[d.capt] -= take / (dx * dx); st.Qtaken = take / dt; }
    // velocidades en celdas
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const i = r * nx + c, hh = h[i];
      if (hh < 0.02) { d.ux[i] = 0; d.uy[i] = 0; continue; }
      let ux = 0.5 * (qx[r * (nx + 1) + c] + qx[r * (nx + 1) + c + 1]) / hh, uy = 0.5 * (qy[r * nx + c] + qy[(r + 1) * nx + c]) / hh;
      const um = Math.hypot(ux, uy), cap = 2 * Math.sqrt(g * hh) + 0.5; // evita picos numéricos en láminas muy delgadas
      if (um > cap) { ux *= cap / um; uy *= cap / um; }
      d.ux[i] = ux; d.uy[i] = uy;
    }
    st.t += dt; st.steps++;
    if (st.warm) { if (st.t >= p.warm) st.warm = false; return; }
    if (p.sediment) morph(st, dt * p.morfac);
    else st.tm += dt * p.morfac;
  };

  function morph(st, dtm) {
    const d = st.d, p = st.prm, { nx, ny, dx, z, h, ux, uy } = d, sp = p.rhos / 1000 - 1, dd = p.d50 / 1000;
    const qbx = st.qbx, qby = st.qby, fac = p.alpha * Math.sqrt(sp * g * dd * dd * dd), por = p.por, slopeK = 0.5;
    for (let i = 0; i < d.N; i++) {
      qbx[i] = 0; qby[i] = 0;
      if (h[i] < 0.1 || d.wall[i]) continue;
      const U = Math.hypot(ux[i], uy[i]); if (U < 1e-4) continue;
      const nm = d.nman[i], ustar2 = g * nm * nm * U * U / Math.cbrt(h[i]);
      const th = ustar2 / (sp * g * dd);
      if (th <= p.thc) continue;
      let qb = fac * Math.pow(th - p.thc, 1.5);
      if (d.struct[i] && z[i] <= d.zfix[i] + 1e-3) qb = Math.min(qb, 1e9); // sobre concreto: transporta lo que llega
      qbx[i] = qb * ux[i] / U; qby[i] = qb * uy[i] / U;
      // corrección por pendiente local del lecho
      const r = (i / nx) | 0, c = i - r * nx;
      if (c > 0 && c < nx - 1) qbx[i] -= slopeK * qb * (z[i + 1] - z[i - 1]) / (2 * dx);
      if (r > 0 && r < ny - 1) qby[i] -= slopeK * qb * (z[i + nx] - z[i - nx]) / (2 * dx);
    }
    // suavizado 3x3 del transporte para quitar el ruido de tablero de ajedrez de la hidráulica
    if (!st.sbx) { st.sbx = new Float32Array(d.N); st.sby = new Float32Array(d.N); }
    const sbx = st.sbx, sby = st.sby, SM = p.smooth ?? 1;
    for (let pass = 0; pass < SM; pass++) {
      for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
        const i = r * nx + c; if (qbx[i] === 0 && qby[i] === 0) { sbx[i] = 0; sby[i] = 0; continue; }
        let ax = 0, ay = 0, n = 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const rr = r + a, cc = c + b; if (rr < 0 || cc < 0 || rr >= ny || cc >= nx) continue; const j = rr * nx + cc; if (h[j] < 0.03) continue; const w = (a === 0 && b === 0) ? 4 : (a === 0 || b === 0) ? 2 : 1; ax += qbx[j] * w; ay += qby[j] * w; n += w; }
        sbx[i] = n ? ax / n : 0; sby[i] = n ? ay / n : 0;
      }
      qbx.set(sbx); qby.set(sby);
    }
    // flujos en caras (aguas arriba)
    const fx = st.fx, fy = st.fy;
    for (let r = 0; r < ny; r++) for (let c = 0; c <= nx; c++) {
      const f = r * (nx + 1) + c, L = c > 0 ? r * nx + c - 1 : -1, Rr = c < nx ? r * nx + c : -1;
      if (L < 0) { fx[f] = d.open.w ? Math.min(0, qbx[Rr]) : 0; continue; }
      if (Rr < 0) { fx[f] = d.open.e ? Math.max(0, qbx[L]) : 0; continue; }
      const u = d.qx[f]; fx[f] = u > 0 ? Math.max(0, qbx[L]) : u < 0 ? Math.min(0, qbx[Rr]) : 0;
    }
    for (let r = 0; r <= ny; r++) for (let c = 0; c < nx; c++) {
      const f = r * nx + c, T = r > 0 ? (r - 1) * nx + c : -1, Bt = r < ny ? r * nx + c : -1;
      if (T < 0) { fy[f] = d.open.n ? Math.min(0, qby[Bt]) : 0; continue; }
      if (Bt < 0) { fy[f] = d.open.s ? Math.max(0, qby[T]) : 0; continue; }
      const u = d.qy[f]; fy[f] = u > 0 ? Math.max(0, qby[T]) : u < 0 ? Math.min(0, qby[Bt]) : 0;
    }
    // disponibilidad: una celda no puede exportar más sedimento del que tiene más el que le llega
    const dz = st.dz;
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const i = r * nx + c, fe = r * (nx + 1) + c + 1, fw = fe - 1, fs = (r + 1) * nx + c, fn = r * nx + c;
      let out = 0, inn = 0;
      if (fx[fe] > 0) out += fx[fe]; else inn -= fx[fe];
      if (fx[fw] < 0) out -= fx[fw]; else inn += fx[fw];
      if (fy[fs] > 0) out += fy[fs]; else inn -= fy[fs];
      if (fy[fn] < 0) out -= fy[fn]; else inn += fy[fn];
      if (out <= 0) continue;
      const floor = Math.max(d.zfix[i], d.z0[i] - p.maxEro);
      const avail = Math.max(0, z[i] - floor) * (1 - por) * dx / dtm + inn; // por unidad de ancho
      if (out > avail) {
        const k = avail / out;
        if (fx[fe] > 0) fx[fe] *= k; if (fx[fw] < 0) fx[fw] *= k; if (fy[fs] > 0) fy[fs] *= k; if (fy[fn] < 0) fy[fn] *= k;
      }
    }
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const i = r * nx + c;
      const div = (fx[r * (nx + 1) + c + 1] - fx[r * (nx + 1) + c] + fy[(r + 1) * nx + c] - fy[r * nx + c]) / dx;
      dz[i] = -div / (1 - por);
    }
    // aporte de sedimento por la entrada
    let Qs = 0;
    if (p.sedIn === 'gavrilovic') {
      // G anual (m³/año de sedimento depositado) repartido por mes en proporción a Q²
      const q2 = p.Q.reduce((s, q, k) => s + q * q * M.ML[k], 0) / 365 * 12 || 1, m = p.mode === 'evento' ? 0 : M.monthAt(st), Qm = p.mode === 'evento' ? p.Qevent : p.Q[m];
      Qs = p.Gyear * (p.bedFrac ?? 1) / (365 * 86400) * (p.mode === 'evento' ? 1 : 12 * Qm * Qm / q2); // m³/s (solo la fracción de arrastre de fondo)
      // se reparte en la franja de entrada (4 celdas hacia aguas abajo) para no formar un montículo puntual
      if (!d.inBand) { d.inBand = []; d.inflow.forEach(i => { const r = (i / nx) | 0, c = i - r * nx; const sd = c === 0 ? 1 : c === nx - 1 ? -1 : r === 0 ? nx : r === ny - 1 ? -nx : (ux[i] >= 0 ? 1 : -1); for (let k = 0; k < 4; k++) { const j = i + sd * k; if (j >= 0 && j < d.N && !d.wall[j]) d.inBand.push(j); } }); }
      const nIn = d.inBand.length || 1;
      d.inBand.forEach(i => { dz[i] += Qs / nIn / (dx * dx); });
    } else {
      d.inflow.forEach(i => { dz[i] = 0; }); // equilibrio: la entrada aporta su capacidad de transporte
    }
    // limitador de estabilidad: el paso morfológico se ajusta al percentil 99 del cambio
    const mags = []; for (let i = 0; i < d.N; i += 3) { const a = Math.abs(dz[i]); if (a > 0) mags.push(a); }
    let ref = 0; if (mags.length) { mags.sort((a, b) => a - b); ref = mags[Math.floor(mags.length * 0.99)]; }
    const lim = p.maxdz || 0.02;
    let dtEff = dtm; if (ref * dtm > lim) dtEff = lim / ref;
    st.mSteps = (st.mSteps || 0) + 1; dtEff *= Math.min(1, 0.05 + st.mSteps / 1500); // arranque suave
    let dep = 0, ero = 0;
    // el depósito no puede superar la lámina de agua: el exceso avanza en la dirección del flujo (avance del delta)
    if (!st.xs) st.xs = new Float32Array(d.N);
    const xs = st.xs; xs.fill(0);
    const pushDown = (i, ex) => {
      const r = (i / nx) | 0, c = i - r * nx, u = ux[i], v = uy[i];
      let j = -1;
      if (Math.abs(u) >= Math.abs(v)) { const cc = c + (u >= 0 ? 1 : -1); if (cc >= 0 && cc < nx) j = i + (u >= 0 ? 1 : -1); }
      else { const rr = r + (v >= 0 ? 1 : -1); if (rr >= 0 && rr < ny) j = i + (v >= 0 ? nx : -nx); }
      if (j >= 0 && !d.wall[j]) xs[j] += ex; else st.vol.passed = (st.vol.passed || 0) + ex * dx * dx;
    };
    for (let i = 0; i < d.N; i++) {
      if (d.wall[i] || dz[i] === 0) continue;
      let dzi = S.clamp(dz[i] * dtEff, -2 * lim, 2 * lim);
      const floor = Math.max(d.zfix[i], d.z0[i] - p.maxEro);
      if (z[i] + dzi < floor) dzi = Math.min(0, floor - z[i]);
      if (dzi > 0) { const cap = Math.max(0, h[i] - 0.05); if (dzi > cap) { pushDown(i, dzi - cap); dzi = cap; } }
      z[i] += dzi; if (dzi > 0) dep += dzi; else ero -= dzi;
    }
    for (let it = 0; it < 6; it++) {
      let any = false;
      for (let i = 0; i < d.N; i++) {
        const ex = xs[i]; if (!ex) continue; xs[i] = 0; any = true;
        const cap = Math.max(0, h[i] - 0.05 - Math.max(0, z[i] - (d.z0[i] + 0)) * 0);
        const put = Math.min(ex, cap * 0.5);
        z[i] += put; if (ex - put > 1e-9) pushDown(i, ex - put);
      }
      if (!any) break;
    }
    // deslizamiento por pendiente crítica (cada cierto número de pasos)
    if ((st.steps & 7) === 0) avalanche(d, p);
    st.vol.sedIn += Qs * dtEff;
    st.tm += dtEff;
    st.morfacEff = dtEff / (st.dtLast || 1);
  }
  function avalanche(d, p) {
    const { nx, ny, dx, z } = d, tc = Math.tan((p.repose || 32) * Math.PI / 180) * dx;
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const i = r * nx + c; if (d.wall[i]) continue;
      for (const j of [c < nx - 1 ? i + 1 : -1, r < ny - 1 ? i + nx : -1]) {
        if (j < 0 || d.wall[j]) continue;
        const diff = z[i] - z[j]; if (Math.abs(diff) <= tc * 1.05) continue;
        const hi = diff > 0 ? i : j, lo = diff > 0 ? j : i;
        let mv = (Math.abs(diff) - tc) / 2;
        mv = Math.min(mv, Math.max(0, z[hi] - Math.max(d.zfix[hi], d.z0[hi] - p.maxEro)));
        if (d.struct[hi] && z[hi] <= d.zfix[hi] + 1e-3) mv = 0;
        z[hi] -= mv; z[lo] += mv;
      }
    }
  }
  M.volumes = st => {
    const d = st.d, A = d.dx * d.dx; let dep = 0, ero = 0, wet = 0, Vw = 0;
    for (let i = 0; i < d.N; i++) { if (d.wall[i]) continue; const dzi = d.z[i] - d.z0[i]; if (dzi > 0) dep += dzi * A; else ero -= dzi * A; if (d.h[i] > 0.01) { wet++; Vw += d.h[i] * A; } }
    return { dep, ero, net: dep - ero, wetA: wet * A, Vw };
  };

  /* ---------- exportación ---------- */
  M.toTIFF = (st, which) => {
    const d = st.d, arr = new Float32Array(d.N);
    for (let i = 0; i < d.N; i++) arr[i] = d.wall[i] ? -9999 : which === 'dz' ? d.z[i] - d.z0[i] : which === 'h' ? d.h[i] : d.z[i];
    const meta = { height: d.ny, width: d.nx, GTModelTypeGeoKey: 1, GTRasterTypeGeoKey: 1, GDAL_NODATA: '-9999' };
    if (d.geo) { meta.ModelPixelScale = [d.geo.px, d.geo.px, 0]; meta.ModelTiepoint = [0, 0, 0, d.geo.x0, d.geo.y0, 0]; if (d.geo.epsg) meta.ProjectedCSTypeGeoKey = d.geo.epsg; }
    else { meta.ModelPixelScale = [d.dx, d.dx, 0]; meta.ModelTiepoint = [0, 0, 0, 0, d.ny * d.dx, 0]; }
    return GeoTIFF.writeArrayBuffer(arr, meta);
  };
})(window.SED);
