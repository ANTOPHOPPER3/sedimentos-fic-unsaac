/* Trabajador de hidrología: relleno de depresiones (Priority-Flood + ε, Barnes et al. 2014),
   direcciones de flujo D8 (O'Callaghan y Mark, 1984) y acumulación de flujo. */
'use strict';
const DR = [0, 1, 1, 1, 0, -1, -1, -1], DC = [1, 1, 0, -1, -1, -1, 0, 1];
const f32 = new Float32Array(1), i32 = new Int32Array(f32.buffer);
function nextUp(x) {
  f32[0] = x;
  if (x > 0) i32[0]++; else if (x < 0) i32[0]--; else return 1.4e-45;
  return f32[0];
}
self.onmessage = e => {
  const { z, nx, ny } = e.data;
  const N = nx * ny;
  const F = new Float32Array(z); // superficie rellenada
  const closed = new Uint8Array(N);
  // montículo binario mínimo
  const hk = new Float32Array(N), hi = new Int32Array(N); let hn = 0;
  const push = (k, i) => { let p = hn++; while (p > 0) { const q = (p - 1) >> 1; if (hk[q] <= k) break; hk[p] = hk[q]; hi[p] = hi[q]; p = q; } hk[p] = k; hi[p] = i; };
  const pop = () => {
    const top = hi[0]; const k = hk[--hn], i = hi[hn]; let p = 0;
    while (true) { let c = 2 * p + 1; if (c >= hn) break; if (c + 1 < hn && hk[c + 1] < hk[c]) c++; if (hk[c] >= k) break; hk[p] = hk[c]; hi[p] = hi[c]; p = c; }
    hk[p] = k; hi[p] = i; return top;
  };
  const pit = new Int32Array(N); let ph = 0, pt = 0;
  const edge = new Uint8Array(N);
  let valid = 0;
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const i = r * nx + c;
    if (Number.isNaN(F[i])) { closed[i] = 1; continue; }
    valid++;
    let isEdge = r === 0 || c === 0 || r === ny - 1 || c === nx - 1;
    if (!isEdge) for (let k = 0; k < 8; k++) { if (Number.isNaN(F[i + DR[k] * nx + DC[k]])) { isEdge = true; break; } }
    if (isEdge) { edge[i] = 1; closed[i] = 1; push(F[i], i); }
  }
  let done = 0, lastP = 0;
  while (hn > 0 || ph < pt) {
    const c = ph < pt ? pit[ph++] : pop();
    const r = (c / nx) | 0, cc = c - r * nx;
    for (let k = 0; k < 8; k++) {
      const rr = r + DR[k], c2 = cc + DC[k];
      if (rr < 0 || rr >= ny || c2 < 0 || c2 >= nx) continue;
      const n = rr * nx + c2;
      if (closed[n]) continue;
      closed[n] = 1;
      const lim = nextUp(F[c]);
      if (F[n] <= lim) { F[n] = lim; pit[pt++] = n; } else push(F[n], n);
    }
    if (++done - lastP > 200000) { lastP = done; self.postMessage({ progress: 0.6 * done / valid, msg: 'Rellenando depresiones…' }); }
    if (ph === pt) { ph = 0; pt = 0; }
  }
  // D8
  self.postMessage({ progress: 0.62, msg: 'Calculando direcciones de flujo D8…' });
  const dir = new Uint8Array(N); // 0-7 vecino, 8 sale del dominio, 9 sin dato
  const S2 = Math.SQRT2;
  for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
    const i = r * nx + c;
    if (Number.isNaN(z[i])) { dir[i] = 9; continue; }
    let best = 0, bk = 8;
    for (let k = 0; k < 8; k++) {
      const rr = r + DR[k], c2 = c + DC[k];
      if (rr < 0 || rr >= ny || c2 < 0 || c2 >= nx) continue;
      const n = rr * nx + c2; if (Number.isNaN(z[n])) continue;
      const s = (F[i] - F[n]) / (k & 1 ? S2 : 1);
      if (s > best) { best = s; bk = k; }
    }
    if (bk === 8 && !edge[i]) {
      // celda interior sin descenso (no debería ocurrir): drena al vecino más bajo
      let mz = Infinity;
      for (let k = 0; k < 8; k++) { const n = (r + DR[k]) * nx + c + DC[k]; if (!Number.isNaN(z[n]) && F[n] < mz) { mz = F[n]; bk = k; } }
    }
    dir[i] = bk;
  }
  // acumulación (orden topológico)
  self.postMessage({ progress: 0.75, msg: 'Acumulando flujo…' });
  const indeg = new Uint8Array(N), acc = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const d = dir[i]; if (d > 7) continue;
    const r = (i / nx) | 0, c = i - r * nx;
    indeg[(r + DR[d]) * nx + c + DC[d]]++;
  }
  const q = new Int32Array(N); let qh = 0, qt = 0;
  for (let i = 0; i < N; i++) if (dir[i] !== 9) { acc[i] = 1; if (!indeg[i]) q[qt++] = i; }
  while (qh < qt) {
    const i = q[qh++], d = dir[i]; if (d > 7) continue;
    const r = (i / nx) | 0, c = i - r * nx, n = (r + DR[d]) * nx + c + DC[d];
    acc[n] += acc[i]; if (--indeg[n] === 0) q[qt++] = n;
    if ((qh & 0x3ffff) === 0) self.postMessage({ progress: 0.75 + 0.25 * qh / valid, msg: 'Acumulando flujo…' });
  }
  self.postMessage({ done: true, dir, acc }, [dir.buffer, acc.buffer]);
};
