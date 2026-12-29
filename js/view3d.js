/* Vistas 3D: maqueta de la cuenca con imagen satelital y vista 3D de la simulación (three.js) */
'use strict';
(function (S) {
  const V = S.V3 = {};
  const G = S.G, $ = S.$;

  /* ---------- motor 3D genérico de terreno ---------- */
  class Terrain3D {
    constructor(host) {
      this.host = host;
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
      this.renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
      this.renderer.outputEncoding = THREE.sRGBEncoding;
      host.appendChild(this.renderer.domElement);
      this.scene = new THREE.Scene();
      this.camera = new THREE.PerspectiveCamera(38, 1, 1, 100000);
      this.controls = new THREE.OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true; this.controls.dampingFactor = 0.08; this.controls.maxPolarAngle = Math.PI * 0.49;
      this.scene.add(new THREE.HemisphereLight(0xffffff, 0x6b5a4a, 0.75));
      const sun = new THREE.DirectionalLight(0xffffff, 0.75); sun.position.set(-1, 1.4, -0.8); this.scene.add(sun);
      this.exag = 2; this.running = true;
      this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
      const loop = () => { if (!this.running) return; this.controls.update(); this.renderer.render(this.scene, this.camera); this.onFrame && this.onFrame(); this.raf = requestAnimationFrame(loop); };
      this.raf = requestAnimationFrame(loop);
    }
    resize() { const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return; this.renderer.setSize(w, h); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    // malla regular nx×ny con separación d (m); z: Float32Array (NaN = sin dato)
    build(nx, ny, d, z, opt = {}) {
      this.clear();
      this.nx = nx; this.ny = ny; this.d = d;
      let zmin = Infinity, zmax = -Infinity; for (const v of z) if (v === v) { if (v < zmin) zmin = v; if (v > zmax) zmax = v; }
      this.zmin = zmin; this.zmax = zmax;
      const W = (nx - 1) * d, H = (ny - 1) * d; this.size = Math.max(W, H);
      this.k = 1000 / this.size; // escala de la escena
      const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2);
      for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { const i = r * nx + c; pos[i * 3] = (c * d - W / 2) * this.k; pos[i * 3 + 2] = (r * d - H / 2) * this.k; uv[i * 2] = opt.uv ? opt.uv[i * 2] : c / (nx - 1); uv[i * 2 + 1] = opt.uv ? opt.uv[i * 2 + 1] : 1 - r / (ny - 1); }
      const idx = []; for (let r = 0; r < ny - 1; r++) for (let c = 0; c < nx - 1; c++) { const a = r * nx + c, b = a + 1, e = a + nx, f = e + 1; idx.push(a, e, b, b, e, f); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
      if (opt.colors) geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(nx * ny * 3), 3));
      this.geo = geo; this.z = z;
      this.mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: !!opt.colors, side: THREE.DoubleSide });
      this.mesh = new THREE.Mesh(geo, this.mat); this.scene.add(this.mesh);
      // paredes de la maqueta
      this.skirtGeo = new THREE.BufferGeometry(); this.skirt = new THREE.Mesh(this.skirtGeo, new THREE.MeshLambertMaterial({ color: 0x6b4a3a, side: THREE.DoubleSide })); this.scene.add(this.skirt);
      this.setZ(z);
      const dist = 1000 * (opt.dist || 1.25); this.camera.position.set(dist * 0.45, dist * 0.55, dist * 0.85); this.controls.target.set(0, (zmax - zmin) * this.k * this.exag * 0.25, 0); this.camera.near = 1; this.camera.far = 20000; this.camera.updateProjectionMatrix();
      this.resize();
    }
    yOf(v) { return ((v === v ? v : this.zmin) - this.zmin) * this.k * this.exag; }
    setZ(z) {
      this.z = z; const pos = this.geo.attributes.position.array, n = this.nx * this.ny;
      for (let i = 0; i < n; i++) pos[i * 3 + 1] = this.yOf(z[i]);
      this.geo.attributes.position.needsUpdate = true; this.geo.computeVertexNormals();
      // paredes
      const { nx, ny } = this, base = -Math.max(8, (this.zmax - this.zmin) * this.k * this.exag * 0.12), edge = [];
      for (let c = 0; c < nx; c++) edge.push(c); for (let r = 1; r < ny; r++) edge.push(r * nx + nx - 1); for (let c = nx - 2; c >= 0; c--) edge.push((ny - 1) * nx + c); for (let r = ny - 2; r >= 0; r--) edge.push(r * nx);
      const sp = new Float32Array(edge.length * 6); edge.forEach((i, k) => { sp[k * 6] = pos[i * 3]; sp[k * 6 + 1] = pos[i * 3 + 1]; sp[k * 6 + 2] = pos[i * 3 + 2]; sp[k * 6 + 3] = pos[i * 3]; sp[k * 6 + 4] = base; sp[k * 6 + 5] = pos[i * 3 + 2]; });
      const si = []; for (let k = 0; k < edge.length - 1; k++) { const a = k * 2, b = a + 1, c = a + 2, d = a + 3; si.push(a, b, c, c, b, d); }
      this.skirtGeo.setAttribute('position', new THREE.BufferAttribute(sp, 3)); this.skirtGeo.setIndex(si); this.skirtGeo.computeVertexNormals();
    }
    setExag(e) { this.exag = e; this.setZ(this.z); if (this.water) this.setWater(this.wh); }
    setTexture(canvas) { const t = new THREE.CanvasTexture(canvas); t.encoding = THREE.sRGBEncoding; t.anisotropy = this.renderer.capabilities.getMaxAnisotropy(); this.mat.map = t; this.mat.vertexColors = false; this.mat.needsUpdate = true; }
    setColors(fn) { const col = this.geo.attributes.color.array, n = this.nx * this.ny; for (let i = 0; i < n; i++) { const c = fn(i); col[i * 3] = Math.pow(c[0] / 255, 2.2); col[i * 3 + 1] = Math.pow(c[1] / 255, 2.2); col[i * 3 + 2] = Math.pow(c[2] / 255, 2.2); } this.geo.attributes.color.needsUpdate = true; this.mat.map = null; this.mat.vertexColors = true; this.mat.needsUpdate = true; }
    setWater(h) {
      this.wh = h; if (!h) return;
      if (!this.water) {
        const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.nx * this.ny * 3), 3)); g2.setIndex(this.geo.index);
        this.water = new THREE.Mesh(g2, new THREE.MeshPhongMaterial({ color: 0x2f8fd0, transparent: true, opacity: 0.55, shininess: 80, specular: 0x99ccff, side: THREE.DoubleSide, depthWrite: false })); this.scene.add(this.water);
      }
      const p = this.water.geometry.attributes.position.array, t = this.geo.attributes.position.array, n = this.nx * this.ny;
      for (let i = 0; i < n; i++) { p[i * 3] = t[i * 3]; p[i * 3 + 2] = t[i * 3 + 2]; p[i * 3 + 1] = h[i] > 0.01 ? this.yOf(this.z[i] + h[i]) : t[i * 3 + 1] - 0.6; }
      this.water.geometry.attributes.position.needsUpdate = true; this.water.geometry.computeVertexNormals();
    }
    shot() { this.renderer.render(this.scene, this.camera); return this.renderer.domElement.toDataURL('image/png'); }
    clear() { [this.mesh, this.skirt, this.water].forEach(m => { if (m) { this.scene.remove(m); m.geometry.dispose(); } }); this.mesh = this.skirt = this.water = null; }
    dispose() { this.running = false; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.clear(); this.renderer.dispose(); this.renderer.domElement.remove(); }
  }
  V.Terrain3D = Terrain3D;

  /* ---------- textura satelital (Esri World Imagery) ---------- */
  const ESRI = (z, x, y) => `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
  function loadImg(url) { return new Promise((res, rej) => { const i = new Image(); i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = rej; i.src = url; }); }
  async function satelliteCanvas(box, maxPx, onProg) {
    const R = S.R, full = 2 * Math.PI * R; let z = 17;
    while (z > 3 && (box.mx1 - box.mx0) / (full / (256 * 2 ** z)) > maxPx) z--;
    const res = full / (256 * 2 ** z);
    const W = Math.round((box.mx1 - box.mx0) / res), H = Math.round((box.my1 - box.my0) / res);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d');
    const tx0 = Math.floor((box.mx0 + Math.PI * R) / (256 * res)), tx1 = Math.floor((box.mx1 + Math.PI * R) / (256 * res));
    const ty0 = Math.floor((Math.PI * R - box.my1) / (256 * res)), ty1 = Math.floor((Math.PI * R - box.my0) / (256 * res));
    const jobs = []; for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) jobs.push([x, y]);
    let done = 0, fail = 0;
    const work = async () => { while (jobs.length) { const [x, y] = jobs.shift(); try { const im = await loadImg(ESRI(z, x, y)); const px = (x * 256 * res - Math.PI * R - box.mx0) / res, py = (Math.PI * R - y * 256 * res - box.my1) / -res; ctx.drawImage(im, Math.round(px), Math.round(py)); } catch (e) { fail++; } onProg && onProg(++done / (done + jobs.length)); } };
    await Promise.all(Array.from({ length: 8 }, work));
    ctx.getImageData(0, 0, 1, 1); // lanza error si la imagen quedó contaminada (sin CORS)
    return { cv, z, fail };
  }

  /* ---------- maqueta 3D de la cuenca ---------- */
  let T = null;
  V.openBasin = async () => {
    const st = S.st; if (!st.units.length) { S.toast('Primero delimita la cuenca.', 'warn'); return; }
    const g = st.grid, lab = st.labels, nx = g.nx;
    let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1;
    for (let i = 0; i < lab.length; i++) if (lab[i]) { const r = (i / nx) | 0, c = i - r * nx; if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c; }
    const pad = Math.round(Math.max(r1 - r0, c1 - c0) * 0.07) + 2;
    r0 = Math.max(0, r0 - pad); c0 = Math.max(0, c0 - pad); r1 = Math.min(g.ny - 1, r1 + pad); c1 = Math.min(nx - 1, c1 + pad);
    const step = Math.max(1, Math.ceil(Math.max(r1 - r0, c1 - c0) / 380));
    const mx = Math.floor((c1 - c0) / step) + 1, my = Math.floor((r1 - r0) / step) + 1;
    const z = new Float32Array(mx * my), uv = new Float32Array(mx * my * 2), merc = new Float64Array(mx * my * 2);
    for (let a = 0; a < my; a++) for (let b = 0; b < mx; b++) {
      const r = r0 + a * step, c = c0 + b * step, k = a * mx + b; z[k] = g.z[r * nx + c];
      let X = G.cx(g, c), Y = G.cy(g, r); if (g.kind !== 'merc') { const [la, lo] = G.toLL(g, X, Y); [X, Y] = S.merc.fromLL(la, lo); }
      merc[k * 2] = X; merc[k * 2 + 1] = Y;
    }
    // seguridad: limpia picos que queden y acota valores absurdos respecto de la cuenca
    G.despike(z, mx, my, Math.max(40, G.cellSizeM(g) * step * 2));
    { const lo = st.whole.Hmin - Math.max(300, (st.whole.Hmax - st.whole.Hmin)), hi = st.whole.Hmax + Math.max(400, (st.whole.Hmax - st.whole.Hmin) * 1.5); for (let k = 0; k < z.length; k++) if (z[k] === z[k] && (z[k] < lo || z[k] > hi)) z[k] = NaN;
      for (let it = 0; it < 50; it++) { let left = 0; for (let k = 0; k < z.length; k++) { if (z[k] === z[k]) continue; const a = (k / mx) | 0, b = k % mx; let sm = 0, n = 0; for (let da = -1; da <= 1; da++) for (let db = -1; db <= 1; db++) { const aa = a + da, bb = b + db; if (aa < 0 || bb < 0 || aa >= my || bb >= mx) continue; const w = z[aa * mx + bb]; if (w === w) { sm += w; n++; } } if (n) z[k] = sm / n; else left++; } if (!left) break; } }
    let mx0 = Infinity, mx1 = -Infinity, my0 = Infinity, my1 = -Infinity; for (let k = 0; k < mx * my; k++) { mx0 = Math.min(mx0, merc[k * 2]); mx1 = Math.max(mx1, merc[k * 2]); my0 = Math.min(my0, merc[k * 2 + 1]); my1 = Math.max(my1, merc[k * 2 + 1]); }
    const box = { mx0, mx1, my0, my1 };
    for (let k = 0; k < mx * my; k++) { uv[k * 2] = (merc[k * 2] - mx0) / (mx1 - mx0); uv[k * 2 + 1] = (merc[k * 2 + 1] - my0) / (my1 - my0); }
    $('v3View').hidden = false; $('v3Title').textContent = 'Modelo 3D de la cuenca';
    if (T) T.dispose(); T = new Terrain3D($('v3Host'));
    const dGround = G.cellSizeM(g) * step;
    const relief = (st.whole.Hmax - st.whole.Hmin) || 1, size = Math.max(mx, my) * dGround;
    const ex = +S.clamp(size * 0.1 / relief, 1, 4).toFixed(1); T.exag = ex; $('v3Ex').value = ex; $('v3ExV').textContent = ex + '×';
    T.build(mx, my, dGround, z, { uv });
    V._box = box; V._kind = 'basin';
    await V.texture($('v3Tex').value);
    V.compass();
  };
  // dibuja contornos, ríos y salidas sobre la textura
  function decorate(cv, box) {
    const st = S.st, g = st.grid, ctx = cv.getContext('2d'), W = cv.width, H = cv.height;
    const P = (r, c) => { let X = g.x0 + c * g.res, Y = g.y0 - r * g.res; if (g.kind !== 'merc') { const [la, lo] = G.toLL(g, X, Y); [X, Y] = S.merc.fromLL(la, lo); } return [(X - box.mx0) / (box.mx1 - box.mx0) * W, (box.my1 - Y) / (box.my1 - box.my0) * H]; };
    const lw = Math.max(2, W / 600);
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    (st.streams.segs || []).forEach(s => { ctx.strokeStyle = 'rgba(90,200,255,.95)'; ctx.lineWidth = lw * (0.4 + 0.5 * s.order / (st.streams.maxOrder || 1)); ctx.beginPath(); s.cells.forEach((i, k) => { const r = (i / g.nx) | 0, c = i - r * g.nx; const [x, y] = P(r + 0.5, c + 0.5); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.stroke(); });
    if (st.units.length > 1) st.units.forEach(u => { ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = lw * 0.7; u.p.rings.filter(r => r.area > 0).slice(0, 3).forEach(rg => { ctx.beginPath(); S.B.smooth(rg).forEach((p, k) => { const [x, y] = P(p[0], p[1]); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.stroke(); }); });
    ctx.strokeStyle = '#f2b134'; ctx.lineWidth = lw * 1.6; ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = lw * 2;
    st.whole.rings.filter(r => r.area > 0).slice(0, 5).forEach(rg => { ctx.beginPath(); S.B.smooth(rg).forEach((p, k) => { const [x, y] = P(p[0], p[1]); k ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }); ctx.closePath(); ctx.stroke(); });
    ctx.shadowBlur = 0;
    ctx.font = `800 ${Math.round(W / 45)}px Montserrat, Inter, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (st.units.length > 1) st.units.forEach(u => { const rg = u.p.rings.find(r => r.area > 0); if (!rg) return; let sr = 0, sc = 0; rg.forEach(p => { sr += p[0]; sc += p[1]; }); const [x, y] = P(sr / rg.length, sc / rg.length); ctx.lineWidth = lw * 2; ctx.strokeStyle = 'rgba(0,0,0,.65)'; ctx.strokeText(u.code, x, y); ctx.fillStyle = '#fff'; ctx.fillText(u.code, x, y); });
    const o = st.outlet, r = (o / g.nx) | 0, c = o - r * g.nx, [x, y] = P(r + 0.5, c + 0.5);
    ctx.fillStyle = '#f2b134'; ctx.strokeStyle = '#fff'; ctx.lineWidth = lw; ctx.beginPath(); ctx.arc(x, y, lw * 4, 0, 7); ctx.fill(); ctx.stroke();
  }
  V.texture = async (kind) => {
    if (!T || V._kind !== 'basin') return;
    const st = S.st, g = st.grid, box = V._box;
    const reliefCanvas = (w, h, extra) => {
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d'), im = ctx.createImageData(w, h), px = im.data;
      const hs = G.hillshadeFn(g), wmap = extra;
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const X = box.mx0 + (x + 0.5) / w * (box.mx1 - box.mx0), Y = box.my1 - (y + 0.5) / h * (box.my1 - box.my0);
        let gx = X, gy = Y; if (g.kind !== 'merc') { const [la, lo] = S.merc.toLL(X, Y); [gx, gy] = G.fromLL(g, la, lo); }
        const c = Math.floor((gx - g.x0) / g.res), r = Math.floor((g.y0 - gy) / g.res); if (r < 0 || c < 0 || r >= g.ny || c >= g.nx) continue;
        const i = r * g.nx + c; let col = hs(i); if (!col) continue;
        if (wmap && wmap[i] === wmap[i]) { const e = S.ramps.erosion((Math.log(Math.max(wmap[i], 1e-6)) - Math.log(st.wRange[0])) / (Math.log(st.wRange[1]) - Math.log(st.wRange[0]) || 1)); const k = Math.max(0.35, (col[0] + col[1] + col[2]) / 600); col = [e[0] * k * 1.3, e[1] * k * 1.3, e[2] * k * 1.3]; }
        const o = (y * w + x) * 4; px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255;
      }
      ctx.putImageData(im, 0, 0); return cv;
    };
    const asp = (box.mx1 - box.mx0) / (box.my1 - box.my0), w = asp >= 1 ? 2048 : Math.round(2048 * asp), h = asp >= 1 ? Math.round(2048 / asp) : 2048;
    let cv;
    if (kind === 'sat') {
      S.busy('Descargando imagen satelital…', 0);
      try { const r = await satelliteCanvas(box, 2048, p => S.busy('Descargando imagen satelital…', p)); cv = r.cv; if (r.fail) S.toast(`${r.fail} mosaicos de imagen no cargaron; se ven vacíos.`, 'warn'); }
      catch (e) { S.toast('No se pudo usar la imagen satelital; se muestra el relieve.', 'warn'); cv = reliefCanvas(w, h); }
      finally { S.busy(null); }
    } else if (kind === 'w') {
      if (!st.dist) { S.toast('Primero calcula Gavrilović celda por celda.', 'warn'); $('v3Tex').value = 'sat'; return V.texture('sat'); }
      cv = reliefCanvas(w, h, st.dist.wSpec);
    } else cv = reliefCanvas(w, h);
    decorate(cv, box); T.setTexture(cv);
  };
  V.compass = () => { if (!T) return; T.onFrame = () => { const v = new THREE.Vector3(); T.camera.getWorldDirection(v); const a = Math.atan2(v.x, -v.z); $('v3N').style.transform = `rotate(${-a}rad)`; }; };

  /* ---------- vista 3D de la simulación ---------- */
  let TS = null;
  /* ---------- simulación en 3D con estilo de visor CFD (tipo FLOW-3D) ----------
     La grilla de cálculo se remuestrea de forma bilineal a una malla fina (unas 320 columnas) para que el lecho
     y la superficie del agua se vean continuos; el agua se colorea por velocidad (escala arcoíris) o tirante. */
  let SU = null;
  const lin = c => Math.pow(c / 255, 2.2);
  function upsample(A, nx, ny, U, out) {
    const NX = (nx - 1) * U + 1, NY = (ny - 1) * U + 1;
    for (let r = 0; r < NY; r++) {
      const fy = r / U, r0 = Math.min(ny - 2, Math.floor(fy)), b = fy - r0;
      for (let c = 0; c < NX; c++) { const fx = c / U, c0 = Math.min(nx - 2, Math.floor(fx)), a = fx - c0, i = r0 * nx + c0; out[r * NX + c] = A[i] * (1 - a) * (1 - b) + A[i + 1] * a * (1 - b) + A[i + nx] * (1 - a) * b + A[i + nx + 1] * a * b; }
    }
    return out;
  }
  // rellena las celdas de pared con el valor de sus vecinas para que no queden huecos
  function fillWalls(src, wd) {
    const z = Float32Array.from(src), nx = wd.nx, todo = []; for (let i = 0; i < wd.N; i++) if (wd.wall[i]) { z[i] = NaN; todo.push(i); }
    for (let it = 0; it < 60 && todo.length; it++) {
      for (let k = todo.length - 1; k >= 0; k--) { const i = todo[k], r = (i / nx) | 0, c = i % nx; let s = 0, n = 0; for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= wd.ny || cc >= nx) continue; const v = z[rr * nx + cc]; if (v === v) { s += v; n++; } } if (n) { z[i] = s / n; todo.splice(k, 1); } }
    }
    for (const i of todo) z[i] = src[i];
    return z;
  }
  V.simMount = (host, wd) => {
    if (TS) TS.dispose();
    host.style.background = 'radial-gradient(ellipse at 50% 35%,#f7f9fb 0%,#d9e0e6 55%,#a7b2bb 100%)';
    TS = new Terrain3D(host);
    const U = Math.max(1, Math.min(8, Math.ceil(320 / Math.max(wd.nx, wd.ny)))), NX = (wd.nx - 1) * U + 1, NY = (wd.ny - 1) * U + 1, N = NX * NY;
    SU = { U, NX, NY, N, z: new Float32Array(N), z0: new Float32Array(N), h: new Float32Array(N), v: new Float32Array(N), st: new Float32Array(N), wall: new Float32Array(N), tmp: new Float32Array(wd.N) };
    upsample(fillWalls(wd.z0, wd), wd.nx, wd.ny, U, SU.z0);
    for (let i = 0; i < wd.N; i++) SU.tmp[i] = wd.struct[i] ? 1 : 0; upsample(SU.tmp, wd.nx, wd.ny, U, SU.st);
    for (let i = 0; i < wd.N; i++) SU.tmp[i] = wd.wall[i] ? 1 : 0; upsample(SU.tmp, wd.nx, wd.ny, U, SU.wall);
    let mn = Infinity, mx = -Infinity; for (let i = 0; i < N; i++) { mn = Math.min(mn, SU.z0[i]); mx = Math.max(mx, SU.z0[i]); }
    TS.exag = +S.clamp(Math.max(wd.nx, wd.ny) * wd.dx * 0.06 / ((mx - mn) || 1), 1, 6).toFixed(1);
    TS.build(NX, NY, wd.dx / U, Float32Array.from(SU.z0), { colors: true, dist: 0.9 });
    TS.mat.dispose(); TS.mat = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 18, specular: 0x222222, side: THREE.DoubleSide }); TS.mesh.material = TS.mat;
    TS.skirt.material.color.set(0x8a8f94);
    // agua con colores por vértice
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g2.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 4), 4)); g2.setIndex(TS.geo.index);
    SU.water = new THREE.Mesh(g2, new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, opacity: 1, shininess: 110, specular: 0xbbbbbb, side: THREE.DoubleSide, depthWrite: false }));
    TS.scene.add(SU.water);
    // caja del dominio, como en los visores CFD
    const W = (NX - 1) * TS.d * TS.k, H = (NY - 1) * TS.d * TS.k, top = (mx - mn) * TS.k * TS.exag * 1.6 + 20, bot = -Math.max(8, (mx - mn) * TS.k * TS.exag * 0.12);
    const bx = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(W, top - bot, H)), new THREE.LineBasicMaterial({ color: 0x5f6b75, transparent: true, opacity: 0.55 }));
    bx.position.set(0, (top + bot) / 2, 0); TS.scene.add(bx); SU.box = bx;
    TS.scene.children.filter(o => o.isDirectionalLight).forEach(l => { l.intensity = 1.05; l.position.set(-1.2, 1.1, 0.7); });
    TS.scene.children.filter(o => o.isHemisphereLight).forEach(l => { l.intensity = 0.5; });
    TS.exag = Math.max(TS.exag, 2); TS.setZ(TS.z);
    return TS;
  };
  V.simUpdate = (wd, layer, rs, D) => {
    if (!TS || !SU) return;
    const { U, N } = SU;
    upsample(fillWalls(wd.z, wd), wd.nx, wd.ny, U, SU.z);
    // cota de la superficie libre: en las celdas secas se extiende la de las vecinas mojadas, y la orilla queda donde
    // esa superficie corta el terreno fino (como en los visores CFD)
    { const nx = wd.nx, ny = wd.ny, eta = SU.eta || (SU.eta = new Float32Array(wd.N)), ok = SU.ok || (SU.ok = new Uint8Array(wd.N));
      for (let i = 0; i < wd.N; i++) { const hh = D ? D.h[i] : wd.h[i]; ok[i] = !wd.wall[i] && hh > 0.02 ? 1 : 0; eta[i] = ok[i] ? wd.z[i] + hh : NaN; }
      for (let it = 0; it < 3; it++) { const add = []; for (let i = 0; i < wd.N; i++) { if (eta[i] === eta[i]) continue; const r = (i / nx) | 0, c = i - r * nx; let sm = 0, n = 0; for (const j of [c > 0 ? i - 1 : -1, c < nx - 1 ? i + 1 : -1, r > 0 ? i - nx : -1, r < ny - 1 ? i + nx : -1]) if (j >= 0 && eta[j] === eta[j]) { sm += eta[j]; n++; } if (n) add.push([i, sm / n]); } add.forEach(([i, v]) => eta[i] = v); }
      for (let i = 0; i < wd.N; i++) SU.tmp[i] = eta[i] === eta[i] ? eta[i] : wd.z[i] - 5; }
    upsample(SU.tmp, wd.nx, wd.ny, U, SU.h); // aquí SU.h guarda la cota de la superficie (eta)
    for (let i = 0; i < wd.N; i++) SU.tmp[i] = wd.wall[i] ? 0 : (D ? D.v[i] : Math.hypot(wd.ux[i], wd.uy[i])); upsample(SU.tmp, wd.nx, wd.ny, U, SU.v);
    TS.setZ(SU.z);
    // lecho: gris arena como sólido CFD; Δz o cota según la capa
    const col = TS.geo.attributes.color.array;
    for (let i = 0; i < N; i++) {
      let c = [182, 170, 148];
      if (SU.wall[i] > 0.5) c = [120, 124, 128];
      else if (SU.st[i] > 0.5) c = [222, 224, 228];
      else if (layer === 'z') c = S.ramps.terrain((SU.z[i] - rs.zmin) / ((rs.zmax - rs.zmin) || 1));
      else if (layer === 'dz') { const d = SU.z[i] - SU.z0[i]; if (Math.abs(d) > 0.003) { const k = S.clamp(Math.abs(d) / rs.dzmax * 1.6, 0, 1); const dc = S.ramps.div(0.5 + d / (2 * rs.dzmax)); c = [c[0] + (dc[0] - c[0]) * k, c[1] + (dc[1] - c[1]) * k, c[2] + (dc[2] - c[2]) * k]; } }
      col[i * 3] = lin(c[0]); col[i * 3 + 1] = lin(c[1]); col[i * 3 + 2] = lin(c[2]);
    }
    TS.geo.attributes.color.needsUpdate = true;
    // superficie del agua
    const wp = SU.water.geometry.attributes.position.array, wc = SU.water.geometry.attributes.color.array, tp = TS.geo.attributes.position.array;
    const opaque = layer === 'v' || layer === 'h', aMax = opaque ? 0.95 : layer === 'dz' ? 0.32 : 0.6;
    for (let i = 0; i < N; i++) {
      const hh = SU.h[i] - SU.z[i], t = S.clamp((hh - 0.01) / 0.06, 0, 1), al = t * t * (3 - 2 * t) * (SU.wall[i] < 0.5 ? 1 : 0);
      wp[i * 3] = tp[i * 3]; wp[i * 3 + 2] = tp[i * 3 + 2];
      wp[i * 3 + 1] = hh > 0 ? TS.yOf(SU.h[i]) + 0.04 : tp[i * 3 + 1] - 0.6;
      const c = layer === 'v' ? S.ramps.vel(SU.v[i] / (rs.vmax || 1)) : layer === 'h' ? S.ramps.depth(Math.max(0, hh) / (rs.hmax || 1)) : [70, 150, 215];
      wc[i * 4] = lin(c[0]); wc[i * 4 + 1] = lin(c[1]); wc[i * 4 + 2] = lin(c[2]); wc[i * 4 + 3] = al * aMax;
      SU.dep = SU.dep || new Float32Array(N); SU.dep[i] = hh;
    }
    // solo se dibujan los triángulos con al menos un vértice mojado (evita parpadeos sobre las riberas secas)
    const { NX, NY } = SU, idx = SU.idx || (SU.idx = new Uint32Array((NX - 1) * (NY - 1) * 6)); let m = 0;
    const isW = i => SU.dep[i] > 0.005 && SU.wall[i] < 0.5;
    for (let r = 0; r < NY - 1; r++) for (let c = 0; c < NX - 1; c++) { const a = r * NX + c, b = a + 1, e = a + NX, f = e + 1; if (isW(a) || isW(b) || isW(e) || isW(f)) { idx[m++] = a; idx[m++] = e; idx[m++] = b; idx[m++] = b; idx[m++] = e; idx[m++] = f; } }
    SU.water.geometry.setIndex(new THREE.BufferAttribute(idx.slice(0, m), 1));
    SU.water.geometry.attributes.position.needsUpdate = true; SU.water.geometry.attributes.color.needsUpdate = true; SU.water.geometry.computeVertexNormals();
  };
  V.simUnmount = () => { if (TS) { TS.dispose(); TS = null; } SU = null; };
  V.simExag = e => TS && TS.setExag(e);
  V.simShot = () => TS && TS.shot();

  /* ---------- controles ---------- */
  V.init = () => {
    $('v3Close').onclick = () => { $('v3View').hidden = true; if (T) { T.dispose(); T = null; } };
    $('v3Ex').oninput = () => { $('v3ExV').textContent = $('v3Ex').value + '×'; T && T.setExag(+$('v3Ex').value); };
    $('v3Tex').onchange = () => V.texture($('v3Tex').value);
    $('v3Rot').onclick = () => { if (!T) return; T.controls.autoRotate = !T.controls.autoRotate; T.controls.autoRotateSpeed = 1.2; $('v3Rot').classList.toggle('on', T.controls.autoRotate); };
    $('v3Shot').onclick = async () => { if (!T) return; const url = T.shot(); const b = await (await fetch(url)).blob(); S.download('modelo_3d_cuenca.png', b); };
    let rec = null, chunks = [];
    $('v3Rec').onclick = () => {
      if (!T) return;
      if (rec && rec.state === 'recording') { rec.stop(); return; }
      try {
        const mt = ['video/webm;codecs=vp9', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
        rec = new MediaRecorder(T.renderer.domElement.captureStream(30), mt ? { mimeType: mt, videoBitsPerSecond: 8e6 } : undefined); chunks = [];
        rec.ondataavailable = e => e.data.size && chunks.push(e.data);
        rec.onstop = () => { $('v3Rec').classList.remove('on'); $('v3Rec').textContent = '● Grabar video'; S.download('recorrido_3d_cuenca.webm', new Blob(chunks, { type: 'video/webm' })); };
        rec.start(500); $('v3Rec').classList.add('on'); $('v3Rec').textContent = '■ Detener video';
        if (!T.controls.autoRotate) $('v3Rot').click();
      } catch (e) { S.toast('Este navegador no permite grabar video.', 'err'); }
    };
  };
})(window.SED);
