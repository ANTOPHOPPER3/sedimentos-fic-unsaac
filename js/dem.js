/* Terreno: DEM automático (SRTM vía AWS Terrain Tiles), lectura de GeoTIFF, ASCII Grid y puntos XYZ,
   remuestreo, sombreado y pendientes. */
'use strict';
(function (S) {
  const G = S.G = {};
  const R = S.R, TWO_PI_R = 2 * Math.PI * R;

  /* ---------- operaciones de grilla ---------- */
  G.cx = (g, c) => g.x0 + (c + 0.5) * g.res;
  G.cy = (g, r) => g.y0 - (r + 0.5) * g.res;
  G.toLL = (g, x, y) => g.kind === 'merc' ? S.merc.toLL(x, y) : (([lon, lat]) => [lat, lon])(proj4(g.proj, S.CRS.GEO, [x, y]));
  G.fromLL = (g, lat, lon) => g.kind === 'merc' ? S.merc.fromLL(lat, lon) : proj4(S.CRS.GEO, g.proj, [lon, lat]);
  G.cellLL = (g, i) => { const r = (i / g.nx) | 0, c = i - r * g.nx; return G.toLL(g, G.cx(g, c), G.cy(g, r)); };
  G.rcFromLL = (g, lat, lon) => { const [x, y] = G.fromLL(g, lat, lon); return [Math.floor((g.y0 - y) / g.res), Math.floor((x - g.x0) / g.res)]; };
  // metros de terreno por unidad de la grilla, por fila
  G.rowScale = g => {
    const s = new Float64Array(g.ny);
    for (let r = 0; r < g.ny; r++) s[r] = g.kind === 'merc' ? Math.cos(S.merc.toLL(0, G.cy(g, r))[0] * Math.PI / 180) : 1;
    return s;
  };
  G.cellSizeM = g => g.res * (g.kind === 'merc' ? Math.cos(S.merc.toLL(0, G.cy(g, g.ny >> 1))[0] * Math.PI / 180) : 1);
  G.boundsLL = g => {
    const pts = [[g.x0, g.y0], [g.x0 + g.nx * g.res, g.y0], [g.x0, g.y0 - g.ny * g.res], [g.x0 + g.nx * g.res, g.y0 - g.ny * g.res]].map(([x, y]) => G.toLL(g, x, y));
    return [[Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1]))], [Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))]];
  };
  G.stats = g => { let mn = Infinity, mx = -Infinity, n = 0; for (const v of g.z) if (v === v) { if (v < mn) mn = v; if (v > mx) mx = v; n++; } return { min: mn, max: mx, n }; };

  // pendiente (m/m) por el método de Horn (1981)
  G.slope = g => {
    if (g._slope) return g._slope;
    const { nx, ny, z } = g, sc = G.rowScale(g), out = new Float32Array(nx * ny).fill(NaN);
    for (let r = 0; r < ny; r++) {
      const d = g.res * sc[r];
      for (let c = 0; c < nx; c++) {
        const i = r * nx + c; if (z[i] !== z[i]) continue;
        const v = (rr, cc) => { rr = S.clamp(rr, 0, ny - 1); cc = S.clamp(cc, 0, nx - 1); const w = z[rr * nx + cc]; return w === w ? w : z[i]; };
        const a = v(r - 1, c - 1), b = v(r - 1, c), cq = v(r - 1, c + 1), dd = v(r, c - 1), f = v(r, c + 1), gg = v(r + 1, c - 1), h = v(r + 1, c), k = v(r + 1, c + 1);
        const dzdx = ((cq + 2 * f + k) - (a + 2 * dd + gg)) / (8 * d), dzdy = ((gg + 2 * h + k) - (a + 2 * b + cq)) / (8 * d);
        out[i] = Math.sqrt(dzdx * dzdx + dzdy * dzdy);
      }
    }
    return (g._slope = out);
  };

  /* ---------- imagen para el mapa (alineada a Web Mercator) ---------- */
  // colorFn(i) devuelve [r,g,b,a] o null; devuelve {url, bounds}
  G.overlay = (g, colorFn, maxPx = 1600) => {
    const b = G.boundsLL(g);
    const [mx0, my0] = S.merc.fromLL(b[0][0], b[0][1]), [mx1, my1] = S.merc.fromLL(b[1][0], b[1][1]);
    let w, h, step = 1;
    if (g.kind === 'merc') { step = Math.max(1, Math.ceil(Math.max(g.nx, g.ny) / maxPx)); w = Math.ceil(g.nx / step); h = Math.ceil(g.ny / step); }
    else { const asp = (mx1 - mx0) / (my1 - my0); const n = Math.min(maxPx, Math.max(g.nx, g.ny)); if (asp >= 1) { w = n; h = Math.round(n / asp); } else { h = n; w = Math.round(n * asp); } }
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const ctx = cv.getContext('2d'), im = ctx.createImageData(w, h), px = im.data;
    let map;
    if (g.kind === 'merc') map = (x, y) => { const c = Math.min(g.nx - 1, x * step), r = Math.min(g.ny - 1, y * step); return r * g.nx + c; };
    else {
      // retícula de transformación para no proyectar cada píxel
      const L = 24, lat = [];
      for (let j = 0; j <= L; j++) for (let i2 = 0; i2 <= L; i2++) {
        const X = mx0 + (mx1 - mx0) * i2 / L, Y = my1 - (my1 - my0) * j / L;
        const [la, lo] = S.merc.toLL(X, Y); const [gx, gy] = G.fromLL(g, la, lo);
        lat.push([(gx - g.x0) / g.res, (g.y0 - gy) / g.res]);
      }
      map = (x, y) => {
        const fx = x / (w - 1) * L, fy = y / (h - 1) * L, i0 = Math.min(L - 1, fx | 0), j0 = Math.min(L - 1, fy | 0), u = fx - i0, v = fy - j0;
        const p00 = lat[j0 * (L + 1) + i0], p10 = lat[j0 * (L + 1) + i0 + 1], p01 = lat[(j0 + 1) * (L + 1) + i0], p11 = lat[(j0 + 1) * (L + 1) + i0 + 1];
        const c = Math.floor((1 - v) * ((1 - u) * p00[0] + u * p10[0]) + v * ((1 - u) * p01[0] + u * p11[0]));
        const r = Math.floor((1 - v) * ((1 - u) * p00[1] + u * p10[1]) + v * ((1 - u) * p01[1] + u * p11[1]));
        return (r < 0 || c < 0 || r >= g.ny || c >= g.nx) ? -1 : r * g.nx + c;
      };
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = map(x, y); if (i < 0) continue;
      const col = colorFn(i); if (!col) continue;
      const o = (y * w + x) * 4; px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = col[3] ?? 255;
    }
    ctx.putImageData(im, 0, 0);
    return { url: cv.toDataURL('image/png'), canvas: cv, bounds: b };
  };
  // relieve sombreado con tinte hipsométrico
  G.hillshadeFn = (g, opts = {}) => {
    const { nx, ny, z } = g, st = G.stats(g), sc = G.rowScale(g), az = 315 * Math.PI / 180, alt = 45 * Math.PI / 180;
    const zf = opts.zf || 1.5;
    return i => {
      const v = z[i]; if (v !== v) return null;
      const r = (i / nx) | 0, c = i - r * nx, d = g.res * sc[r];
      const q = (rr, cc) => { rr = S.clamp(rr, 0, ny - 1); cc = S.clamp(cc, 0, nx - 1); const w = z[rr * nx + cc]; return w === w ? w : v; };
      const dzdx = ((q(r - 1, c + 1) + 2 * q(r, c + 1) + q(r + 1, c + 1)) - (q(r - 1, c - 1) + 2 * q(r, c - 1) + q(r + 1, c - 1))) / (8 * d) * zf;
      const dzdy = ((q(r + 1, c - 1) + 2 * q(r + 1, c) + q(r + 1, c + 1)) - (q(r - 1, c - 1) + 2 * q(r - 1, c) + q(r - 1, c + 1))) / (8 * d) * zf;
      const slp = Math.atan(Math.hypot(dzdx, dzdy)), asp = Math.atan2(dzdy, -dzdx);
      let hs = Math.cos(alt) * Math.cos(slp) + Math.sin(alt) * Math.sin(slp) * Math.cos(az - Math.PI / 2 - asp);
      hs = S.clamp(hs, 0, 1);
      if (opts.gray) { const k = 40 + 215 * hs; return [k, k, k, opts.alpha ?? 255]; }
      const col = S.ramps.terrain((v - st.min) / (st.max - st.min || 1)), m = 0.35 + 0.75 * hs;
      return [Math.min(255, col[0] * m), Math.min(255, col[1] * m), Math.min(255, col[2] * m), opts.alpha ?? 255];
    };
  };

  /* ---------- DEM automático: AWS Terrain Tiles (Terrarium) ---------- */
  G.TILE_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
  const tileCache = new Map();
  function fetchTile(z, x, y) {
    const key = z + '/' + x + '/' + y;
    if (tileCache.has(key)) return tileCache.get(key);
    const p = new Promise((res, rej) => {
      const img = new Image(); img.crossOrigin = 'anonymous';
      let tries = 0;
      img.onload = () => {
        const cv = document.createElement('canvas'); cv.width = cv.height = 256;
        const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, 256, 256).data, out = new Float32Array(65536);
        for (let i = 0; i < 65536; i++) out[i] = d[i * 4] * 256 + d[i * 4 + 1] + d[i * 4 + 2] / 256 - 32768;
        res(out);
      };
      img.onerror = () => { if (++tries < 3) setTimeout(() => { img.src = G.TILE_URL(z, x, y) + '?r=' + tries; }, 600 * tries); else rej(new Error('No se pudo descargar el mosaico ' + key)); };
      img.src = G.TILE_URL(z, x, y);
    });
    tileCache.set(key, p); p.catch(() => tileCache.delete(key));
    return p;
  }
  G.tileXY = (lat, lon, z) => {
    const n = 2 ** z, x = Math.floor((lon + 180) / 360 * n);
    const lr = lat * Math.PI / 180, y = Math.floor((1 - Math.log(Math.tan(lr) + 1 / Math.cos(lr)) / Math.PI) / 2 * n);
    return [x, y];
  };
  // quita picos y pozos de 1–2 celdas (artefactos del SRTM / Terrain Tiles): celda que sobresale más de `thr` m
  // por encima del máximo (o por debajo del mínimo) de sus 8 vecinas → se reemplaza por la mediana de las vecinas
  G.despike = (z, nx, ny, thr = 60, passes = 3) => {
    let fixed = 0; const nb = new Float32Array(8);
    for (let p = 0; p < passes; p++) {
      let n = 0;
      for (let r = 1; r < ny - 1; r++) for (let c = 1; c < nx - 1; c++) {
        const i = r * nx + c, v = z[i]; if (v !== v) continue;
        let k = 0, mx = -Infinity, mn = Infinity;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { if (!dr && !dc) continue; const w = z[i + dr * nx + dc]; if (w === w) { nb[k++] = w; if (w > mx) mx = w; if (w < mn) mn = w; } }
        if (k < 5 || (v - mx <= thr && mn - v <= thr)) continue;
        const a = Array.from(nb.subarray(0, k)).sort((x, y) => x - y); z[i] = a[k >> 1]; n++;
      }
      fixed += n; if (!n) break;
    }
    return fixed;
  };
  // quita picos y pozos de varias celdas (un píxel malo del SRTM remuestreado a zoom alto ocupa 3×3 o más):
  // apertura/cierre morfológico con una ventana de ~150 m; si la celda se aleja más de thr del resultado, se corrige
  G.deblob = (z, nx, ny, res) => {
    const w = Math.max(3, Math.round(150 / res)) | 1, h = w >> 1, thr = 100 + h * res, N = nx * ny;
    const filt = (src, op, horiz) => { const out = new Float32Array(N); for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { let m = op === 'min' ? Infinity : -Infinity; for (let k = -h; k <= h; k++) { const rr = horiz ? r : r + k, cc = horiz ? c + k : c; if (rr < 0 || cc < 0 || rr >= ny || cc >= nx) continue; const v = src[rr * nx + cc]; if (v !== v) continue; if (op === 'min' ? v < m : v > m) m = v; } out[r * nx + c] = isFinite(m) ? m : src[r * nx + c]; } return out; };
    const open = filt(filt(filt(filt(z, 'min', true), 'min', false), 'max', true), 'max', false);
    let n = 0; for (let i = 0; i < N; i++) if (z[i] - open[i] > thr) { z[i] = open[i]; n++; }
    const close = filt(filt(filt(filt(z, 'max', true), 'max', false), 'min', true), 'min', false);
    for (let i = 0; i < N; i++) if (close[i] - z[i] > thr) { z[i] = close[i]; n++; }
    if (n) console.info('DEM: celdas anómalas corregidas', n);
    return n;
  };
  G.tileRes = z => TWO_PI_R / (256 * 2 ** z);
  G.fromTiles = async (z, tx0, ty0, tx1, ty1, onProg) => {
    const ntx = tx1 - tx0 + 1, nty = ty1 - ty0 + 1, nx = ntx * 256, ny = nty * 256;
    const zz = new Float32Array(nx * ny); const jobs = [];
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push([tx, ty]);
    let done = 0;
    const worker = async () => {
      while (jobs.length) {
        const [tx, ty] = jobs.shift();
        const t = await fetchTile(z, tx, ty);
        const ox = (tx - tx0) * 256, oy = (ty - ty0) * 256;
        for (let r = 0; r < 256; r++) zz.set(t.subarray(r * 256, r * 256 + 256), (oy + r) * nx + ox);
        onProg && onProg(++done / (ntx * nty));
      }
    };
    await Promise.all(Array.from({ length: Math.min(8, jobs.length) }, worker));
    const res = G.tileRes(z);
    G.despike(zz, nx, ny, Math.max(40, res * 3)); G.deblob(zz, nx, ny, res);
    return { kind: 'merc', nx, ny, res, x0: -Math.PI * R + tx0 * 256 * res, y0: Math.PI * R - ty0 * 256 * res, z: zz, tiles: { z, tx0, ty0, tx1, ty1 },
      name: `SRTM (AWS Terrain Tiles) z${z}`, source: 'srtm' };
  };

  /* ---------- DEM automático preferente: Copernicus GLO-30 (OpenTopography, COG) ----------
     El DEM global de 1″ más exacto en las comparaciones con LiDAR e ICESat-2 (Guth y Geoffroy, 2021; Bielski et al., 2024).
     Se lee sólo la ventana necesaria de cada mosaico de 1°×1° y se remuestrea (bilineal) a una grilla Mercator de ≈30 m. */
  G.COP_URL = (la, lo) => { const ns = la < 0 ? 'S' : 'N', ew = lo < 0 ? 'W' : 'E'; return `https://opentopography.s3.sdsc.edu/raster/COP30/COP30_hh/Copernicus_DSM_10_${ns}${String(Math.abs(la)).padStart(2, '0')}_00_${ew}${String(Math.abs(lo)).padStart(3, '0')}_00_DEM.tif`; };
  const copTif = new Map();
  const copOpen = url => { if (!copTif.has(url)) { const p = GeoTIFF.fromUrl(url, { allowFullFile: false }).then(t => t.getImage().then(im => ({ t, im }))); copTif.set(url, p); p.catch(() => copTif.delete(url)); } return copTif.get(url); };
  G.fromCop30 = async (z, tx0, ty0, tx1, ty1, onProg, maxCells = 7.5e6, mbox = null) => {
    if (!window.GeoTIFF) await S.need('geotiff.js');
    const rz = G.tileRes(z);
    let mx0 = -Math.PI * R + tx0 * 256 * rz, mx1 = -Math.PI * R + (tx1 + 1) * 256 * rz, my1 = Math.PI * R - ty0 * 256 * rz, my0 = Math.PI * R - (ty1 + 1) * 256 * rz;
    if (mbox) [mx0, my0, mx1, my1] = mbox; // recorte exacto (metros Mercator)
    const [la0, lo0] = S.merc.toLL(mx0, my0), [la1, lo1] = S.merc.toLL(mx1, my1), cl = Math.cos((la0 + la1) / 2 * Math.PI / 180);
    let res = 30 / cl; const cells = ((mx1 - mx0) / res) * ((my1 - my0) / res); if (cells > maxCells) res *= Math.sqrt(cells / maxCells);
    const nx = Math.round((mx1 - mx0) / res), ny = Math.round((my1 - my0) / res); res = (mx1 - mx0) / nx;
    const jobs = []; for (let la = Math.floor(la0); la < la1; la++) for (let lo = Math.floor(lo0); lo < lo1; lo++) jobs.push([la, lo]);
    let done = 0; const pieces = [];
    await Promise.all(jobs.map(async ([la, lo]) => {
      let o; try { o = await copOpen(G.COP_URL(la, lo)); } catch (e) { onProg && onProg(++done / jobs.length); return; } // sin mosaico (mar) o sin conexión
      const im = o.im, [bx0, by0, bx1, by1] = im.getBoundingBox(), W = im.getWidth(), H = im.getHeight(), rx = (bx1 - bx0) / W, ry = (by1 - by0) / H;
      const c0 = S.clamp(Math.floor((Math.max(lo0, la === la ? lo0 : lo0) - bx0) / rx) - 2, 0, W), c1 = S.clamp(Math.ceil((lo1 - bx0) / rx) + 2, 0, W), q0 = S.clamp(Math.floor((by1 - la1) / ry) - 2, 0, H), q1 = S.clamp(Math.ceil((by1 - la0) / ry) + 2, 0, H);
      if (c1 > c0 && q1 > q0) { const d = await im.readRasters({ window: [c0, q0, c1, q1], samples: [0], interleave: true }); pieces.push({ d, w: c1 - c0, h: q1 - q0, ox: bx0 + c0 * rx, oy: by1 - q0 * ry, rx, ry }); }
      onProg && onProg(++done / jobs.length);
    }));
    if (!pieces.length) throw new Error('Copernicus GLO-30 no disponible para esta zona');
    const zz = new Float32Array(nx * ny).fill(NaN);
    for (let r = 0; r < ny; r++) {
      const lat = S.merc.toLL(0, my1 - (r + 0.5) * res)[0];
      for (let c = 0; c < nx; c++) {
        const lon = (mx0 + (c + 0.5) * res) / R * 180 / Math.PI;
        for (const p of pieces) { const sc = (lon - p.ox) / p.rx - 0.5, sr = (p.oy - lat) / p.ry - 0.5; if (sc < 0 || sr < 0 || sc > p.w - 1 || sr > p.h - 1) continue; const v = bilinear(p.d, p.w, p.h, sc, sr); if (v === v && v > -1000) { zz[r * nx + c] = v; break; } }
      }
    }
    let nn = 0; for (let i = 0; i < zz.length; i++) if (zz[i] !== zz[i]) nn++;
    if (nn > zz.length * 0.02) throw new Error('Copernicus GLO-30 incompleto en esta zona');
    G.despike(zz, nx, ny, 60);
    return { kind: 'merc', nx, ny, res, x0: mx0, y0: my1, z: zz, name: `Copernicus GLO-30 (≈${Math.round(res * cl)} m)`, source: 'cop30' };
  };

  /* ---------- remuestreo ---------- */
  // promedio por bloques (para DEM muy grandes)
  G.coarsen = (g, f) => {
    if (f <= 1) return g;
    const nx = Math.floor(g.nx / f), ny = Math.floor(g.ny / f), z = new Float32Array(nx * ny);
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      let s = 0, n = 0;
      for (let a = 0; a < f; a++) for (let b = 0; b < f; b++) { const v = g.z[(r * f + a) * g.nx + c * f + b]; if (v === v) { s += v; n++; } }
      z[r * nx + c] = n ? s / n : NaN;
    }
    return Object.assign({}, g, { nx, ny, res: g.res * f, z, _slope: null });
  };
  // ráster geográfico (grados) -> grilla Mercator
  G.geoToMerc = (src) => {
    const { w, h, ox, oy, rx, ry, data } = src; // ry positivo (grados por píxel)
    const lat0 = oy - h * ry, lat1 = oy, lon0 = ox, lon1 = ox + w * rx;
    const [mx0, my0] = S.merc.fromLL(lat0, lon0), [mx1, my1] = S.merc.fromLL(lat1, lon1);
    const res = rx * Math.PI / 180 * R * Math.cos(((lat0 + lat1) / 2) * Math.PI / 180) / Math.cos(((lat0 + lat1) / 2) * Math.PI / 180);
    const nx = Math.max(2, Math.round((mx1 - mx0) / res)), ny = Math.max(2, Math.round((my1 - my0) / res));
    const z = new Float32Array(nx * ny);
    for (let r = 0; r < ny; r++) {
      const lat = S.merc.toLL(0, my1 - (r + 0.5) * res)[0], sr = (oy - lat) / ry - 0.5;
      for (let c = 0; c < nx; c++) {
        const lon = (mx0 + (c + 0.5) * res) / R * 180 / Math.PI, sc = (lon - ox) / rx - 0.5;
        z[r * nx + c] = bilinear(data, w, h, sc, sr);
      }
    }
    return { kind: 'merc', nx, ny, res, x0: mx0, y0: my1, z };
  };
  function bilinear(d, w, h, x, y) {
    const x0 = Math.floor(x), y0 = Math.floor(y), u = x - x0, v = y - y0;
    const g = (xx, yy) => (xx < 0 || yy < 0 || xx >= w || yy >= h) ? NaN : d[yy * w + xx];
    const a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), e = g(x0 + 1, y0 + 1);
    if (a !== a || b !== b || c !== c || e !== e) { const near = g(Math.round(x), Math.round(y)); return near; }
    return (1 - v) * ((1 - u) * a + u * b) + v * ((1 - u) * c + u * e);
  }
  G.bilinear = bilinear;

  /* ---------- lectura de archivos ---------- */
  async function askCRS(title, def = 'WGS84-19S') {
    const opts = Object.keys(S.CRS).map(k => `<option value="${k}" ${k === def ? 'selected' : ''}>${S.CRS_NAMES[k]}</option>`).join('');
    let val = def, custom = '';
    const r = await S.dialog(title, `<p>El archivo no indica su sistema de coordenadas. Elige el que usaste al generarlo (levantamiento, dron, QGIS o Civil 3D).</p>
      <label class="fld"><span>Sistema de coordenadas</span><select id="crsSel">${opts}<option value="custom">Otro (cadena proj4)…</option></select></label>
      <label class="fld"><span>Cadena proj4 (solo si elegiste «Otro»)</span><input id="crsCustom" placeholder="+proj=utm +zone=18 +south +datum=WGS84 +units=m"></label>`,
      [{ label: 'Cancelar', value: null }, { label: 'Aceptar', primary: true, value: 'ok', onClick: () => { val = S.$('crsSel').value; custom = S.$('crsCustom').value.trim(); } }]);
    if (r !== 'ok') return null;
    if (val === 'custom') { try { proj4(custom, S.CRS.GEO, [0, 0]); return custom; } catch (e) { S.toast('La cadena proj4 no es válida.', 'err'); return null; } }
    return S.CRS[val];
  }
  G.askCRS = askCRS;

  // lee un GeoTIFF genérico (DEM o ráster de insumos): devuelve objeto ráster
  G.readTiff = async (buf, label) => {
    const tiff = await GeoTIFF.fromArrayBuffer(buf);
    const img = await tiff.getImage();
    const w = img.getWidth(), h = img.getHeight();
    const [ox, oy] = img.getOrigin(), [rx, ryNeg] = img.getResolution();
    const keys = img.getGeoKeys() || {};
    let nod = img.getGDALNoData();
    const ras = await img.readRasters({ samples: [0], interleave: true });
    const data = new Float32Array(ras.length);
    for (let i = 0; i < ras.length; i++) { const v = ras[i]; data[i] = (nod != null && v === nod) || v < -1e20 || v > 1e30 || (v === -32768 && nod == null) ? NaN : v; }
    let proj = null, geo = false;
    const pc = keys.ProjectedCSTypeGeoKey, gc = keys.GeographicTypeGeoKey;
    if (pc && pc !== 32767) proj = S.epsgToProj(pc);
    else if (!pc && gc) { geo = true; proj = S.CRS.GEO; }
    if (!proj && pc === undefined && gc === undefined && Math.abs(ox) <= 360 && Math.abs(oy) <= 90 && Math.abs(rx) < 1) { geo = true; proj = S.CRS.GEO; }
    if (!proj) { proj = await askCRS('Sistema de coordenadas de «' + label + '»'); if (!proj) throw new Error('Sin sistema de coordenadas'); geo = proj === S.CRS.GEO; }
    return { w, h, ox, oy, rx, ry: Math.abs(ryNeg), data, proj, geo, label };
  };
  const MAXCELLS = 12e6;
  G.rasterToGrid = (ras) => {
    let g;
    if (ras.geo) g = G.geoToMerc(ras);
    else if (ras.proj.includes('+proj=merc')) g = { kind: 'merc', nx: ras.w, ny: ras.h, res: ras.rx, x0: ras.ox, y0: ras.oy, z: ras.data };
    else g = { kind: 'proj', proj: ras.proj, nx: ras.w, ny: ras.h, res: ras.rx, x0: ras.ox, y0: ras.oy, z: ras.data };
    if (!ras.geo && Math.abs(ras.rx - ras.ry) / ras.rx > 0.01) S.toast('Las celdas del DEM no son cuadradas; se usa el ancho de celda en X.', 'warn');
    const f = Math.ceil(Math.sqrt(g.nx * g.ny / MAXCELLS));
    if (f > 1) { g = G.coarsen(g, f); S.toast(`El DEM es muy grande para el navegador: se promedió a celdas de ${S.fmt(g.res, 1)} (factor ${f}).`, 'warn', 8000); }
    return g;
  };
  G.readASC = async (text, label) => {
    const lines = text.split(/\r?\n/); const hd = {}; let i = 0;
    for (; i < lines.length; i++) { const m = lines[i].trim().match(/^([a-zA-Z_]+)\s+(-?[\d.eE+-]+)$/); if (!m) break; hd[m[1].toLowerCase()] = parseFloat(m[2]); }
    const w = hd.ncols, h = hd.nrows, cs = hd.cellsize, nod = hd.nodata_value;
    if (!w || !h || !cs) throw new Error('Encabezado ASCII Grid incompleto');
    const xll = hd.xllcorner ?? (hd.xllcenter - cs / 2), yll = hd.yllcorner ?? (hd.yllcenter - cs / 2);
    const data = new Float32Array(w * h); let k = 0;
    for (; i < lines.length && k < w * h; i++) { const parts = lines[i].trim().split(/\s+/); for (const p of parts) { if (p === '') continue; const v = parseFloat(p); data[k++] = (v === nod || !isFinite(v)) ? NaN : v; } }
    const geo = Math.abs(xll) <= 360 && Math.abs(yll) <= 90 && cs < 1;
    const proj = geo ? S.CRS.GEO : await askCRS('Sistema de coordenadas de «' + label + '»');
    if (!proj) throw new Error('Sin sistema de coordenadas');
    return { w, h, ox: xll, oy: yll + h * cs, rx: cs, ry: cs, data, proj, geo: proj === S.CRS.GEO, label };
  };
  // puntos topográficos (E, N, Z) -> TIN (Delaunay) -> grilla
  G.readPoints = async (text, label) => {
    const rows = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l.split(/[,;\t ]+/));
    const numeric = rows.filter(r => r.filter(v => isFinite(parseFloat(v))).length >= 3);
    if (numeric.length < 10) throw new Error('Se necesitan al menos 10 puntos con este formato: E, N, Z.');
    const head = rows[0].map(s => s.toLowerCase());
    const ncol = Math.max(...numeric.slice(0, 50).map(r => r.length));
    let ci = { e: 0, n: 1, z: 2 };
    const find = arr => head.findIndex(h => arr.includes(h.replace(/[^a-záéíóú]/g, '')));
    const he = find(['e', 'este', 'x', 'east', 'easting']), hn = find(['n', 'norte', 'y', 'north', 'northing']), hz = find(['z', 'cota', 'elev', 'elevacion', 'elevación', 'h', 'altura']);
    if (he >= 0 && hn >= 0 && hz >= 0) ci = { e: he, n: hn, z: hz };
    else if (ncol >= 5) ci = { e: 2, n: 1, z: 3 }; // formato P,N,E,Z,D de estación total
    else if (ncol === 4) ci = { e: 1, n: 2, z: 3 }; // P,E,N,Z
    const colOpts = sel => Array.from({ length: ncol }, (_, k) => `<option value="${k}" ${k === sel ? 'selected' : ''}>Columna ${k + 1} (p. ej. ${S.esc(numeric[0][k] ?? '')})</option>`).join('');
    const sample = numeric.slice(0, 4).map(r => S.esc(r.join('  '))).join('<br>');
    let cfg = null;
    const ok = await S.dialog('Puntos del levantamiento', `<p class="small">Primeras filas:<br><code>${sample}</code></p>
      <div class="grid3"><label class="fld"><span>Este (E)</span><select id="pcE">${colOpts(ci.e)}</select></label>
      <label class="fld"><span>Norte (N)</span><select id="pcN">${colOpts(ci.n)}</select></label>
      <label class="fld"><span>Cota (Z)</span><select id="pcZ">${colOpts(ci.z)}</select></label></div>
      <label class="fld"><span>Tamaño de celda de la grilla (m); en blanco = automático</span><input id="pcCell" inputmode="decimal" placeholder="automático"></label>`,
      [{ label: 'Cancelar', value: null }, { label: 'Generar superficie', primary: true, value: 'ok', onClick: () => { cfg = { e: +S.$('pcE').value, n: +S.$('pcN').value, z: +S.$('pcZ').value, cell: S.num(S.$('pcCell').value) }; } }]);
    if (ok !== 'ok') throw new Error('Cancelado');
    const P = [];
    for (const r of numeric) { const e = parseFloat(r[cfg.e]), n = parseFloat(r[cfg.n]), z = parseFloat(r[cfg.z]); if (isFinite(e) && isFinite(n) && isFinite(z)) P.push([e, n, z]); }
    const proj = await askCRS('Sistema de coordenadas de los puntos');
    if (!proj) throw new Error('Sin sistema de coordenadas');
    if (proj === S.CRS.GEO) throw new Error('Para puntos usa coordenadas UTM (metros).');
    let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
    for (const p of P) { xmin = Math.min(xmin, p[0]); xmax = Math.max(xmax, p[0]); ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); }
    let cell = cfg.cell;
    if (!(cell > 0)) cell = Math.max(0.1, +(Math.sqrt((xmax - xmin) * (ymax - ymin) / P.length) * 0.7).toPrecision(2));
    let nx = Math.ceil((xmax - xmin) / cell) + 1, ny = Math.ceil((ymax - ymin) / cell) + 1;
    while (nx * ny > 6e6) { cell *= 1.5; nx = Math.ceil((xmax - xmin) / cell) + 1; ny = Math.ceil((ymax - ymin) / cell) + 1; }
    const x0 = xmin - cell / 2, y0 = ymax + cell / 2, z = new Float32Array(nx * ny).fill(NaN);
    const coords = new Float64Array(P.length * 2); P.forEach((p, i) => { coords[2 * i] = p[0]; coords[2 * i + 1] = p[1]; });
    const tri = new Delaunator(coords).triangles;
    const maxEdge = cell * 60; // evita triángulos gigantes en el borde
    for (let t = 0; t < tri.length; t += 3) {
      const a = P[tri[t]], b = P[tri[t + 1]], c = P[tri[t + 2]];
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) > maxEdge || Math.hypot(b[0] - c[0], b[1] - c[1]) > maxEdge || Math.hypot(a[0] - c[0], a[1] - c[1]) > maxEdge) continue;
      const det = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); if (Math.abs(det) < 1e-12) continue;
      const c0 = Math.max(0, Math.floor((Math.min(a[0], b[0], c[0]) - x0) / cell)), c1 = Math.min(nx - 1, Math.floor((Math.max(a[0], b[0], c[0]) - x0) / cell));
      const r0 = Math.max(0, Math.floor((y0 - Math.max(a[1], b[1], c[1])) / cell)), r1 = Math.min(ny - 1, Math.floor((y0 - Math.min(a[1], b[1], c[1])) / cell));
      for (let r = r0; r <= r1; r++) { const y = y0 - (r + 0.5) * cell; for (let cc = c0; cc <= c1; cc++) {
        const x = x0 + (cc + 0.5) * cell;
        const l1 = ((b[1] - c[1]) * (x - c[0]) + (c[0] - b[0]) * (y - c[1])) / det, l2 = ((c[1] - a[1]) * (x - c[0]) + (a[0] - c[0]) * (y - c[1])) / det, l3 = 1 - l1 - l2;
        if (l1 >= -1e-9 && l2 >= -1e-9 && l3 >= -1e-9) z[r * nx + cc] = l1 * a[2] + l2 * b[2] + l3 * c[2];
      } }
    }
    return { kind: 'proj', proj, nx, ny, res: cell, x0, y0, z, name: label + ` (TIN, celda ${cell} m)`, source: 'puntos', npts: P.length };
  };
})(window.SED);
