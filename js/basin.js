/* Cuenca: delimitación, subcuencas (Pfafstetter o puntos), parámetros morfométricos, red de drenaje,
   contornos y exportación KMZ / GeoJSON. */
'use strict';
(function (S) {
  const B = S.B = {};
  const G = S.G;
  const DR = [0, 1, 1, 1, 0, -1, -1, -1], DC = [1, 1, 0, -1, -1, -1, 0, 1];
  B.DR = DR; B.DC = DC;

  /* ---------- hidrología en trabajador ---------- */
  B.hydrology = (g, onProg) => new Promise((res, rej) => {
    let w;
    try { w = new Worker('js/hydro-worker.js'); } catch (e) { rej(new Error('El navegador no permite procesos en segundo plano (abre la página desde un servidor web).')); return; }
    w.onmessage = e => {
      const m = e.data;
      if (m.progress != null) onProg && onProg(m.progress, m.msg);
      if (m.done) { g.dir = m.dir; g.acc = m.acc; w.terminate(); res(g); }
    };
    w.onerror = e => { w.terminate(); rej(new Error('Falló el cálculo hidrológico: ' + (e.message || 'memoria insuficiente'))); };
    const z = g.z.slice();
    w.postMessage({ z, nx: g.nx, ny: g.ny }, [z.buffer]);
  });

  const down = (g, i) => { const d = g.dir[i]; if (d > 7) return -1; const r = (i / g.nx) | 0, c = i - r * g.nx, rr = r + DR[d], cc = c + DC[d]; return (rr < 0 || cc < 0 || rr >= g.ny || cc >= g.nx) ? -1 : rr * g.nx + cc; };
  B.down = down;
  // vecinos que drenan hacia i
  function ups(g, i, out) {
    const nx = g.nx, r = (i / nx) | 0, c = i - r * nx; let n = 0;
    for (let k = 0; k < 8; k++) {
      const rr = r + DR[k], cc = c + DC[k]; if (rr < 0 || cc < 0 || rr >= g.ny || cc >= nx) continue;
      const j = rr * nx + cc; if (g.dir[j] === ((k + 4) & 7)) out[n++] = j;
    }
    return n;
  }
  B.ups = ups;

  /* ---------- ajuste del punto de salida al cauce ---------- */
  B.snap = (g, lat, lon, radiusM) => {
    const [r0, c0] = G.rcFromLL(g, lat, lon);
    if (r0 < 0 || c0 < 0 || r0 >= g.ny || c0 >= g.nx) return -1;
    const cs = G.cellSizeM(g), rad = Math.max(1, Math.round(radiusM / cs));
    let best = -1, ba = -1;
    for (let r = r0 - rad; r <= r0 + rad; r++) for (let c = c0 - rad; c <= c0 + rad; c++) {
      if (r < 0 || c < 0 || r >= g.ny || c >= g.nx) continue;
      if ((r - r0) ** 2 + (c - c0) ** 2 > rad * rad) continue;
      const i = r * g.nx + c; if (g.dir[i] === 9) continue;
      if (g.acc[i] > ba) { ba = g.acc[i]; best = i; }
    }
    return best;
  };

  /* ---------- área aguas arriba ---------- */
  B.upstream = (g, outlet) => {
    const N = g.nx * g.ny, mask = new Uint8Array(N), list = new Int32Array(Math.min(N, Math.ceil(g.acc[outlet]) + 8));
    let h = 0, t = 0; list[t++] = outlet; mask[outlet] = 1; const buf = new Int32Array(8);
    while (h < t) { const i = list[h++]; const n = ups(g, i, buf); for (let k = 0; k < n; k++) { const j = buf[k]; if (!mask[j]) { mask[j] = 1; list[t++] = j; } } }
    return { mask, cells: list.subarray(0, t) };
  };
  B.edgeSides = (g, cells) => {
    const s = { n: false, s: false, w: false, e: false };
    for (const i of cells) { const r = (i / g.nx) | 0, c = i - r * g.nx; if (r <= 1) s.n = true; if (r >= g.ny - 2) s.s = true; if (c <= 1) s.w = true; if (c >= g.nx - 2) s.e = true; }
    return s;
  };

  /* ---------- etiquetado por salida más cercana aguas abajo ---------- */
  B.label = (g, mask, outlets) => {
    const N = g.nx * g.ny, lab = new Int32Array(N);
    const q = new Int32Array(N > 2e7 ? 2e7 : N); let h = 0, t = 0; const buf = new Int32Array(8);
    outlets.forEach((o, k) => { if (mask[o.cell]) { lab[o.cell] = k + 1; q[t++] = o.cell; } });
    while (h < t) {
      const i = q[h++], L = lab[i]; const n = ups(g, i, buf);
      for (let k = 0; k < n; k++) { const j = buf[k]; if (mask[j] && !lab[j]) { lab[j] = L; q[t++] = j; } }
    }
    return lab;
  };

  /* ---------- Pfafstetter (un nivel) ---------- */
  // inUnit(i) -> bool ; devuelve salidas [{cell, suf}] con suf 1..9
  B.pfafstetter = (g, outlet, inUnit) => {
    const buf = new Int32Array(8), stem = [outlet];
    let cur = outlet;
    while (true) {
      const n = ups(g, cur, buf); let best = -1, ba = -1;
      for (let k = 0; k < n; k++) { const j = buf[k]; if (inUnit(j) && g.acc[j] > ba) { ba = g.acc[j]; best = j; } }
      if (best < 0) break; stem.push(best); cur = best;
    }
    const tribs = [];
    for (let k = 0; k < stem.length; k++) {
      const n = ups(g, stem[k], buf);
      for (let m = 0; m < n; m++) { const j = buf[m]; if (j !== stem[k + 1] && inUnit(j)) tribs.push({ cell: j, area: g.acc[j], pos: k }); }
    }
    tribs.sort((a, b) => b.area - a.area);
    const top = tribs.slice(0, 4).filter(t => t.pos + 1 < stem.length).sort((a, b) => a.pos - b.pos);
    const outs = [{ cell: outlet, suf: 1 }];
    const used = new Set([outlet]);
    top.forEach((t, j) => {
      outs.push({ cell: t.cell, suf: 2 * (j + 1) });
      const u = stem[t.pos + 1];
      if (!used.has(u)) { outs.push({ cell: u, suf: 2 * (j + 1) + 1 }); used.add(u); }
      used.add(t.cell);
    });
    return { outs, stem };
  };

  /* ---------- contornos de una máscara (anillos en vértices de celdas) ---------- */
  B.trace = (g, inside, cells) => {
    const nx = g.nx, W = nx + 1, edges = new Map(); // clave vértice -> lista de direcciones
    const add = (r, c, d) => { const k = r * W + c; const a = edges.get(k); if (a) a.push(d); else edges.set(k, [d]); };
    for (const i of cells) {
      const r = (i / nx) | 0, c = i - r * nx;
      if (r === 0 || !inside(i - nx)) add(r, c, 0);           // arriba: TL->TR (este)
      if (c === nx - 1 || !inside(i + 1)) add(r, c + 1, 1);   // derecha: TR->BR (sur)
      if (r === g.ny - 1 || !inside(i + nx)) add(r + 1, c + 1, 2); // abajo: BR->BL (oeste)
      if (c === 0 || !inside(i - 1)) add(r + 1, c, 3);        // izquierda: BL->TL (norte)
    }
    const step = [[0, 1], [1, 0], [0, -1], [-1, 0]];
    const rings = [];
    for (const [k0, arr0] of edges) {
      while (arr0.length) {
        let k = k0, d = arr0.pop(); const ring = [[(k / W) | 0, k % W]];
        let guard = 0;
        while (guard++ < 5e7) {
          const r = ((k / W) | 0) + step[d][0], c = (k % W) + step[d][1]; k = r * W + c;
          if (k === k0) break; // anillo cerrado
          const arr = edges.get(k); if (!arr || !arr.length) break;
          let pick = -1; for (const pref of [(d + 1) & 3, d, (d + 3) & 3]) { const ix = arr.indexOf(pref); if (ix >= 0) { pick = ix; break; } }
          if (pick < 0) pick = 0;
          const nd = arr.splice(pick, 1)[0];
          if (nd !== d) ring.push([r, c]);
          d = nd;
        }
        if (ring.length >= 3) rings.push(ring);
      }
    }
    // área con signo (filas hacia abajo): >0 anillo exterior en sentido horario de pantalla
    rings.forEach(rg => { let a = 0; for (let i = 0; i < rg.length; i++) { const p = rg[i], q = rg[(i + 1) % rg.length]; a += p[1] * q[0] - q[1] * p[0]; } rg.area = a / 2; });
    rings.sort((a, b) => Math.abs(b.area) - Math.abs(a.area));
    return rings;
  };
  // suaviza el escalonado uniendo puntos medios de los lados
  B.smooth = ring => { const o = []; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; o.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]); } return o; };
  B.simplify = (pts, tol) => {
    if (pts.length < 5) return pts;
    const f = pts[0], l = pts[pts.length - 1];
    if (Math.abs(f[0] - l[0]) < 1e-9 && Math.abs(f[1] - l[1]) < 1e-9) {
      // anillo cerrado: se parte en el punto más lejano y se simplifica cada mitad
      let fi = 1, fd = -1; for (let i = 1; i < pts.length - 1; i++) { const d = (pts[i][0] - f[0]) ** 2 + (pts[i][1] - f[1]) ** 2; if (d > fd) { fd = d; fi = i; } }
      const a = B.simplify(pts.slice(0, fi + 1), tol), b = B.simplify(pts.slice(fi), tol);
      return a.concat(b.slice(1));
    }
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
    const st = [[0, pts.length - 1]];
    while (st.length) {
      const [a, b] = st.pop(); let md = 0, mi = -1; const A = pts[a], Bp = pts[b], dx = Bp[1] - A[1], dy = Bp[0] - A[0], L = Math.hypot(dx, dy) || 1e-9;
      for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (pts[i][1] - A[1]) - dx * (pts[i][0] - A[0])) / L; if (d > md) { md = d; mi = i; } }
      if (md > tol && mi > 0) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
    }
    return pts.filter((_, i) => keep[i]);
  };
  B.vertexXY = (g, p) => [g.x0 + p[1] * g.res, g.y0 - p[0] * g.res];
  B.ringLL = (g, ring) => ring.map(p => { const [x, y] = B.vertexXY(g, p); return G.toLL(g, x, y); });
  B.ringLength = (g, ring, sc) => { let L = 0; for (let i = 0; i < ring.length; i++) { const p = ring[i], q = ring[(i + 1) % ring.length]; const r = S.clamp(Math.round((p[0] + q[0]) / 2), 0, g.ny - 1); L += Math.hypot(p[0] - q[0], p[1] - q[1]) * g.res * sc[r]; } return L; };

  /* ---------- red de drenaje y orden de Strahler ---------- */
  B.streams = (g, mask, cells, thrCells) => {
    const N = g.nx * g.ny; const isS = i => mask[i] && g.acc[i] >= thrCells;
    const sc = cells.filter(isS);
    if (!sc.length) return { segs: [], order: null, total: 0 };
    const inflow = new Map(); const buf = new Int32Array(8);
    for (const i of sc) { let n = 0; const m = ups(g, i, buf); for (let k = 0; k < m; k++) if (isS(buf[k])) n++; inflow.set(i, n); }
    const sorted = Array.from(sc).sort((a, b) => g.acc[a] - g.acc[b]);
    const order = new Map();
    for (const i of sorted) {
      const m = ups(g, i, buf); let mx = 0, cnt = 0;
      for (let k = 0; k < m; k++) { const j = buf[k]; if (!isS(j)) continue; const o = order.get(j); if (o > mx) { mx = o; cnt = 1; } else if (o === mx) cnt++; }
      order.set(i, mx === 0 ? 1 : (cnt >= 2 ? mx + 1 : mx));
    }
    const segs = [];
    for (const s of sc) {
      const inf = inflow.get(s); if (inf === 1) continue; // inicio: cabecera (0) o confluencia (>=2)
      const seg = [s]; let i = s;
      while (true) { const d = down(g, i); if (d < 0 || !isS(d)) break; seg.push(d); if (inflow.get(d) >= 2) break; i = d; }
      segs.push({ cells: seg, order: order.get(s) });
    }
    let maxO = 0; order.forEach(v => { if (v > maxO) maxO = v; });
    return { segs, order, maxOrder: maxO, isS };
  };

  /* ---------- parámetros por unidad ---------- */
  B.params = (g, lab, units, streamsInfo) => {
    const nx = g.nx, sc = G.rowScale(g), slope = G.slope(g);
    const nU = units.length;
    const acc = units.map(() => ({ n: 0, A: 0, zs: 0, zmin: Infinity, zmax: -Infinity, sl: 0, sn: 0, sL: 0, zlist: [] }));
    const slopeCls = [0, 3, 7, 12, 25, 50, Infinity];
    const slopeHist = units.map(() => new Float64Array(6));
    // distancia de flujo hasta la salida de cada unidad (recorrido aguas arriba)
    const dist = new Float32Array(nx * g.ny);
    const buf = new Int32Array(8);
    const far = units.map(() => ({ d: 0, cell: -1 }));
    units.forEach((u, k) => {
      const L = k + 1, q = [u.cell]; dist[u.cell] = 0; let h = 0;
      while (h < q.length) {
        const i = q[h++]; const m = ups(g, i, buf);
        for (let t = 0; t < m; t++) {
          const j = buf[t]; if (lab[j] !== L) continue;
          const r = (j / nx) | 0, dk = g.dir[j]; const len = (dk & 1 ? Math.SQRT2 : 1) * g.res * sc[r];
          dist[j] = dist[i] + len; if (dist[j] > far[k].d) { far[k].d = dist[j]; far[k].cell = j; }
          q.push(j);
        }
      }
    });
    for (let i = 0; i < lab.length; i++) {
      const L = lab[i]; if (!L) continue; const a = acc[L - 1];
      const r = (i / nx) | 0, cs = g.res * sc[r], A = cs * cs, z = g.z[i];
      a.n++; a.A += A;
      if (z === z) { a.zs += z * A; if (z < a.zmin) a.zmin = z; if (z > a.zmax) a.zmax = z; if ((a.n & 3) === 0 || a.n < 20000) a.zlist.push(z); }
      const s = slope[i]; if (s === s) { a.sl += s * A; a.sn += A; const p = s * 100; for (let c = 0; c < 6; c++) if (p >= slopeCls[c] && p < slopeCls[c + 1]) { slopeHist[L - 1][c] += A; break; } }
      if (streamsInfo && streamsInfo.isS && streamsInfo.isS(i)) a.sL += (g.dir[i] & 1 ? Math.SQRT2 : 1) * cs;
    }
    const lists = units.map(() => []);
    for (let i = 0; i < lab.length; i++) if (lab[i]) lists[lab[i] - 1].push(i);
    return units.map((u, k) => {
      const a = acc[k]; const F = a.A / 1e6;
      const rings = B.trace(g, i => lab[i] === k + 1, lists[k]);
      const sm = rings.length ? B.smooth(rings[0]) : [];
      const O = sm.length ? B.ringLength(g, sm, sc) / 1000 : NaN;
      const Hsr = a.zs / a.A, zo = g.z[u.cell];
      const Hmin = zo === zo ? Math.min(zo, a.zmin) : a.zmin;
      a.zlist.sort((x, y) => x - y);
      const hyps = []; for (let p = 0; p <= 20; p++) { const idx = Math.min(a.zlist.length - 1, Math.floor((1 - p / 20) * (a.zlist.length - 1))); hyps.push([p / 20 * 100, a.zlist[idx]]); }
      // cauce principal (recorrido más largo)
      const path = []; if (far[k].cell >= 0) { let i = far[k].cell; while (i >= 0) { path.push(i); if (i === u.cell) break; i = down(g, i); if (path.length > 1e6) break; } }
      return {
        F, O, Lv: far[k].d / 1000, Hmin, Hmax: a.zmax, Hsr, D: Hsr - Hmin, Isr: a.sl / a.sn,
        Kc: 0.282 * O / Math.sqrt(F), Dd: a.sL / 1000 / F, Rel: a.zmax - Hmin, cells: a.n,
        hyps, slopeHist: Array.from(slopeHist[k]).map(v => v / 1e6), rings, path
      };
    });
  };
  B.altBands = (g, lab, step) => {
    const sc = G.rowScale(g), m = new Map();
    for (let i = 0; i < lab.length; i++) { if (!lab[i]) continue; const z = g.z[i]; if (z !== z) continue; const r = (i / g.nx) | 0, cs = g.res * sc[r]; const b = Math.floor(z / step) * step; m.set(b, (m.get(b) || 0) + cs * cs / 1e6); }
    return Array.from(m.entries()).sort((a, b) => a[0] - b[0]).map(([b, A]) => ({ from: b, to: b + step, A }));
  };

  /* ---------- exportación ---------- */
  const kmlEsc = s => S.esc(s);
  B.geometryLL = (g, rings, tolCells = 0.6) => rings.map(r => B.simplify(B.smooth(r).concat([B.smooth(r)[0]]), tolCells)).map(r => B.ringLL(g, r));
  B.toGeoJSON = (st) => {
    const g = st.grid, feats = [];
    st.units.forEach((u, k) => {
      const p = u.p; if (!p) return;
      const polys = B.geometryLL(g, p.rings.filter(r => r.area > 0).slice(0, 50));
      const holes = B.geometryLL(g, p.rings.filter(r => r.area < 0).slice(0, 50));
      const coords = polys.map((ring, i) => i === 0 ? [ring.map(([la, lo]) => [+lo.toFixed(7), +la.toFixed(7)])].concat(holes.map(h => h.map(([la, lo]) => [+lo.toFixed(7), +la.toFixed(7)]))) : [ring.map(([la, lo]) => [+lo.toFixed(7), +la.toFixed(7)])]);
      feats.push({ type: 'Feature', properties: { nombre: u.name, codigo: u.code, area_km2: +p.F.toFixed(4), perimetro_km: +p.O.toFixed(3), Lv_km: +p.Lv.toFixed(3), Hmin_m: +p.Hmin.toFixed(1), Hmax_m: +p.Hmax.toFixed(1), Hmed_m: +p.Hsr.toFixed(1), pendiente_media: +p.Isr.toFixed(4) },
        geometry: coords.length === 1 ? { type: 'Polygon', coordinates: coords[0] } : { type: 'MultiPolygon', coordinates: coords } });
      const [la, lo] = G.cellLL(g, u.cell);
      feats.push({ type: 'Feature', properties: { nombre: 'Salida ' + u.name, tipo: 'punto de salida' }, geometry: { type: 'Point', coordinates: [+lo.toFixed(7), +la.toFixed(7)] } });
    });
    (st.streams?.segs || []).forEach(s => feats.push({ type: 'Feature', properties: { tipo: 'cauce', orden_strahler: s.order }, geometry: { type: 'LineString', coordinates: s.cells.map(i => G.cellLL(g, i)).map(([la, lo]) => [+lo.toFixed(6), +la.toFixed(6)]) } }));
    return { type: 'FeatureCollection', name: 'cuenca', features: feats };
  };
  B.toKML = (st, title) => {
    const g = st.grid;
    const hex = (c, a = 'ff') => { const h = c.replace('#', ''); return a + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2); };
    let k = `<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document><name>${kmlEsc(title)}</name>\n<description>Generado con «Análisis y simulación de producción de sedimentos» (FIC-UNSAAC). DEM: ${kmlEsc(g.name || '')}.</description>\n`;
    st.units.forEach((u, i) => { k += `<Style id="u${i}"><LineStyle><color>${hex(u.color)}</color><width>2.5</width></LineStyle><PolyStyle><color>${hex(u.color, '55')}</color></PolyStyle></Style>\n`; });
    for (let o = 1; o <= 12; o++) k += `<Style id="o${o}"><LineStyle><color>ffd08a1f</color><width>${(0.8 + o * 0.7).toFixed(1)}</width></LineStyle></Style>`;
    k += '<Folder><name>Cuenca y subcuencas</name>\n';
    st.units.forEach((u, i) => {
      const p = u.p; if (!p) return;
      const outer = B.geometryLL(g, p.rings.filter(r => r.area > 0).slice(0, 50)), holes = B.geometryLL(g, p.rings.filter(r => r.area < 0).slice(0, 50));
      const cs = r => r.map(([la, lo]) => `${lo.toFixed(7)},${la.toFixed(7)},0`).join(' ');
      const desc = `Área: ${S.fmt(p.F, 3)} km²<br>Perímetro: ${S.fmt(p.O, 3)} km<br>Longitud del cauce principal: ${S.fmt(p.Lv, 3)} km<br>Cota mínima: ${S.fmt(p.Hmin, 1)} m<br>Cota máxima: ${S.fmt(p.Hmax, 1)} m<br>Altitud media: ${S.fmt(p.Hsr, 1)} m<br>Pendiente media: ${S.fmt(p.Isr * 100, 2)} %`;
      const polys = outer.map((r, j) => `<Polygon><outerBoundaryIs><LinearRing><coordinates>${cs(r)}</coordinates></LinearRing></outerBoundaryIs>${j === 0 ? holes.map(h => `<innerBoundaryIs><LinearRing><coordinates>${cs(h)}</coordinates></LinearRing></innerBoundaryIs>`).join('') : ''}</Polygon>`).join('');
      k += `<Placemark><name>${kmlEsc(u.name)}</name><description><![CDATA[${desc}]]></description><styleUrl>#u${i}</styleUrl>${outer.length > 1 ? '<MultiGeometry>' + polys + '</MultiGeometry>' : polys}</Placemark>\n`;
    });
    k += '</Folder><Folder><name>Puntos de salida</name>';
    st.units.forEach(u => { const [la, lo] = G.cellLL(g, u.cell); k += `<Placemark><name>${kmlEsc(u.name)}</name><Point><coordinates>${lo.toFixed(7)},${la.toFixed(7)},0</coordinates></Point></Placemark>`; });
    k += '</Folder><Folder><name>Red de drenaje (orden de Strahler)</name>\n';
    (st.streams?.segs || []).forEach(s => { k += `<Placemark><name>Orden ${s.order}</name><styleUrl>#o${Math.min(12, s.order)}</styleUrl><LineString><tessellate>1</tessellate><coordinates>${s.cells.map(i => G.cellLL(g, i)).map(([la, lo]) => lo.toFixed(6) + ',' + la.toFixed(6)).join(' ')}</coordinates></LineString></Placemark>\n`; });
    k += '</Folder></Document></kml>';
    return k;
  };
})(window.SED);
