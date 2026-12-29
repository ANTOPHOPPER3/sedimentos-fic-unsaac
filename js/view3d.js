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
  const ESRI = (z, x, y) => `https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}`;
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
  // en las celdas de concreto el relieve se dibuja con el terreno natural (o el fondo excavado, si es más bajo):
  // muros, barraje y colchón ya se dibujan como sólidos, así el terreno no forma rampas de 'concreto' alrededor de ellos
  function strOffset(wd) {
    const off = new Float32Array(wd.N), obs = wd.obras; if (!obs || !obs.length || !obs[0].prev) return off;
    const P = obs[0].prev.z0, F = wd.domF || 1, NXd = wd.domNx || wd.nx, NYd = wd.domNy || wd.ny;
    for (let r = 0; r < wd.ny; r++) for (let c = 0; c < wd.nx; c++) { const j = r * wd.nx + c; if (!wd.struct[j] || wd.wall[j]) continue; let sm = 0, n = 0;
      for (let a = 0; a < F; a++) for (let b = 0; b < F; b++) { const rr = r * F + a, cc = c * F + b; if (rr >= NYd || cc >= NXd) continue; const v = P[rr * NXd + cc]; if (v === v && v < 5e3) { sm += v; n++; } }
      if (n) off[j] = Math.max(0, wd.z0[j] - sm / n); }
    return off;
  }
  // celdas de concreto creadas por obras paramétricas (ya se dibujan como sólidos); las pintadas a mano conservan el color de concreto
  function obraCells(wd) {
    const m = new Uint8Array(wd.N), obs = wd.obras; if (!obs || !obs.length || !obs[0].prev) return m;
    const P = obs[0].prev.struct, F = wd.domF || 1, NXd = wd.domNx || wd.nx, NYd = wd.domNy || wd.ny;
    for (let r = 0; r < wd.ny; r++) for (let c = 0; c < wd.nx; c++) { const j = r * wd.nx + c; if (!wd.struct[j]) continue; let man = 0;
      for (let a = 0; a < F; a++) for (let b = 0; b < F; b++) { const rr = r * F + a, cc = c * F + b; if (rr < NYd && cc < NXd && P[rr * NXd + cc]) man++; }
      m[j] = man ? 0 : 1; }
    return m;
  }
  function fillWalls(src, wd) {
    const z = Float32Array.from(src), nx = wd.nx, todo = []; for (let i = 0; i < wd.N; i++) if (wd.wall[i]) { z[i] = NaN; todo.push(i); }
    for (let it = 0; it < 60 && todo.length; it++) {
      for (let k = todo.length - 1; k >= 0; k--) { const i = todo[k], r = (i / nx) | 0, c = i % nx; let s = 0, n = 0; for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= wd.ny || cc >= nx) continue; const v = z[rr * nx + cc]; if (v === v) { s += v; n++; } } if (n) { z[i] = s / n; todo.splice(k, 1); } }
    }
    for (const i of todo) z[i] = src[i];
    return z;
  }
  // ruido de valor determinista (para texturas naturales sin imágenes)
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177 | 0; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const vnoise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf); const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; };
  const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.3, y * 2.3) * 0.3 + vnoise(x * 5.1, y * 5.1) * 0.15;
  const mixc = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const COL = { grass: [118, 124, 70], grass2: [156, 148, 92], dry: [170, 154, 108], rock: [128, 122, 114], bed: [118, 108, 94], gravel: [150, 140, 122], sand: [204, 178, 124], scour: [86, 74, 64], conc: [206, 208, 211], wall: [112, 116, 120] };
  function spriteTex() { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 30); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.55, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; }

  /* ---------- obras en 3D (sólidos con aristas, como un modelo CAD sencillo) ---------- */
  V.pick = (e) => {
    if (!TS || !SU) return null;
    const rect = TS.renderer.domElement.getBoundingClientRect(), m = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    const rc = new THREE.Raycaster(); rc.setFromCamera(m, TS.camera); const hit = rc.intersectObject(TS.mesh)[0]; if (!hit) return null;
    const wd = SU.wd, W = (wd.nx - 1) * wd.dx, H = (wd.ny - 1) * wd.dx;
    return [Math.round((hit.point.z / TS.k + H / 2) / wd.dx), Math.round((hit.point.x / TS.k + W / 2) / wd.dx)];
  };
  function buildObras(wd) {
    if (!wd.obras || !wd.obras.length) return;
    const ddx = wd.domDx || wd.dx, W = (wd.nx - 1) * wd.dx, H = (wd.ny - 1) * wd.dx, k = TS.k;
    const grp = new THREE.Group(); TS.scene.add(grp); SU.obG = grp;
    const MAT = {
      conc: new THREE.MeshStandardMaterial({ color: 0xd3d6da, roughness: 0.92, metalness: 0, flatShading: true }),
      conc2: new THREE.MeshStandardMaterial({ color: 0xb9bdc2, roughness: 0.95, metalness: 0, flatShading: true }),
      steel: new THREE.MeshStandardMaterial({ color: 0x3e5d78, roughness: 0.45, metalness: 0.55, flatShading: true }),
      dark: new THREE.MeshStandardMaterial({ color: 0x2a3036, roughness: 0.8, flatShading: true }),
      earth: new THREE.MeshStandardMaterial({ color: 0x9a8565, roughness: 1, flatShading: true }),
      rip: new THREE.MeshStandardMaterial({ color: 0x8d8f91, roughness: 1, flatShading: true })
    };
    const edgeM = new THREE.LineBasicMaterial({ color: 0x4a5058, transparent: true, opacity: 0.55 });
    const zAtW = (r, c) => { const rr = Math.round(S.clamp(((r + 0.5) * ddx - 0.5 * wd.dx) / wd.dx, 0, wd.ny - 1)), cc = Math.round(S.clamp(((c + 0.5) * ddx - 0.5 * wd.dx) / wd.dx, 0, wd.nx - 1)); return wd.z0[rr * wd.nx + cc]; };
    for (const ob of wd.obras) {
      if (!ob.F) continue;
      const F = ob.F, P = (s, q, z) => { const r = F.P0[0] + (F.t[0] * s + F.n[0] * q) / ddx, c = F.P0[1] + (F.t[1] * s + F.n[1] * q) / ddx; return new THREE.Vector3((((c + 0.5) * ddx - 0.5 * wd.dx) - W / 2) * k, TS.yOf(z), (((r + 0.5) * ddx - 0.5 * wd.dx) - H / 2) * k); };
      // prisma: polígono en el plano (q, z) extruido a lo largo del eje entre s0 y s1
      const prism = (poly, s0, s1, mat) => {
        if (s1 - s0 < 0.01) return;
        const pos = [], tri = THREE.ShapeUtils.triangulateShape(poly.map(([q, z]) => new THREE.Vector2(q, z)), []), push = v => pos.push(v.x, v.y, v.z);
        for (const s of [s0, s1]) tri.forEach(t => (s === s0 ? t : [t[0], t[2], t[1]]).forEach(j => push(P(s, poly[j][0], poly[j][1]))));
        for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], A0 = P(s0, a[0], a[1]), B0 = P(s0, b[0], b[1]), A1 = P(s1, a[0], a[1]), B1 = P(s1, b[0], b[1]); [A0, B0, B1, A0, B1, A1].forEach(push); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
        const m = new THREE.Mesh(g, mat); m.material.side = THREE.DoubleSide; grp.add(m); grp.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 28), edgeM));
      };
      const rect = (q0, q1, z0, z1) => [[q0, z0], [q1, z0], [q1, z1], [q0, z1]];
      if (ob.type === 'muro') { const p = ob.prm; let zt = -Infinity; for (let s = 0; s <= F.L; s += ddx) { const r = F.P0[0] + F.t[0] * s / ddx, c = F.P0[1] + F.t[1] * s / ddx; zt = Math.max(zt, zAtW(r, c)); } prism(rect(-p.tm / 2, p.tm / 2, ob.zb - 1, zt + p.Hm), 0, F.L, MAT.conc); continue; }
      if (ob.type === 'presa') {
        const p = ob.prm, half = p.bk / 2, cr = ob.crest, zf = ob.zb - 1.2, mat = p.mat === 'tierra' ? MAT.earth : MAT.conc, sm = F.L / 2;
        const body = (top) => [[-half - (top - zf) * p.tu, zf], [half + (top - zf) * p.td, zf], [half, top], [-half, top]];
        // extremos: hasta que la ladera supera la corona
        const reach = (dir) => { let s = dir < 0 ? 0 : F.L; for (let k2 = 0; k2 < 400; k2++) { const r = F.P0[0] + F.t[0] * s / ddx, c = F.P0[1] + F.t[1] * s / ddx; if (r < 0 || c < 0 || r > wd.ny * (wd.dx / ddx) || c > wd.nx * (wd.dx / ddx) || zAtW(r, c) > cr + 0.3) break; s += dir * ddx; } return s; };
        const sA = reach(-1), sB = reach(1);
        prism(body(cr), sA, sm - p.ba / 2, mat); prism(body(cr - p.da), sm - p.ba / 2, sm + p.ba / 2, MAT.conc2); prism(body(cr), sm + p.ba / 2, sB, mat);
        if (p.mat === 'tierra') prism([[-half - (cr - zf) * p.tu - 0.3, zf], [-half - 0.2, cr - 0.2], [-half, cr], [-half - (cr - zf) * p.tu, zf]], sA, sB, MAT.rip); // enrocado aguas arriba
        continue;
      }
      // bocatoma
      const p = ob.prm, half = p.bc / 2, Lf = 1.5 * p.Hb, Ld = half + Lf + p.Lc, cr = ob.crest, z1 = ob.z1, zb = ob.zb, wt = ob.wallTop, base = z1 - 0.6, [g0, g1] = ob.gate;
      const curve = []; for (let i = 0; i <= 10; i++) { const x = i / 10; curve.push([half + Lf * x, cr - (cr - z1) * Math.pow(x, 0.85)]); }
      const W1 = [[-half - 0.6, base], [Ld, base], [Ld, z1], ...curve.slice().reverse(), [-half, cr], [-half - 0.6, zb]];
      prism(W1, 0, g0, MAT.conc); prism(W1, g1, F.L, MAT.conc);
      prism([[-half - 0.6, base], [Ld, base], [Ld, z1], [half + Lf, z1], [-half - 0.6, zb]], g0, g1, MAT.conc2); // canal de limpia
      const pt = 0.8, pTop = wt + 0.4;
      [g0, g1].forEach(gs => prism(rect(-half - 2.2, half + 1.8, base, pTop), gs - pt / 2, gs + pt / 2, MAT.conc)); // pilares
      prism(rect(-1.0, 1.0, pTop, pTop + 0.35), g0 - pt / 2, g1 + pt / 2, MAT.conc2); // puente de maniobra
      const open = p.gate !== 'cerrada', gz0 = open ? cr + 0.4 : zb, gz1 = open ? cr + 0.4 + p.Hb : cr;
      prism(rect(-half - 0.15, -half + 0.15, gz0, gz1), g0 + pt / 2, g1 - pt / 2, MAT.steel); // compuerta
      prism(rect(-half - 0.25, -half + 0.25, gz1, pTop), g0 + pt / 2 + 0.2, g0 + pt / 2 + 0.45, MAT.steel); // vástago
      prism(rect(-half - 0.25, -half + 0.25, gz1, pTop), g1 - pt / 2 - 0.45, g1 - pt / 2 - 0.2, MAT.steel);
      const wallP = rect(-p.Lu, Ld + 1, base, wt), tw = ob.tw;
      prism(wallP, -tw, 0, MAT.conc); prism(wallP, F.L, F.L + tw, MAT.conc); // muros de encauzamiento
      // toma lateral: ventana con rejilla en el muro del lado elegido
      const [sT, qT] = ob.toma, sw = p.side === 'izquierda' ? -tw - 0.05 : F.L + tw + 0.05, sw2 = p.side === 'izquierda' ? -tw - 0.35 : F.L + tw + 0.35;
      prism(rect(qT - 1.6, qT + 1.6, zb + 0.15, zb + 1.1), Math.min(sw, sw2), Math.max(sw, sw2), MAT.dark);
      for (let b = -1.4; b <= 1.41; b += 0.35) prism(rect(qT + b - 0.04, qT + b + 0.04, zb + 0.15, zb + 1.1), Math.min(sw, sw2) - 0.08, Math.max(sw, sw2) + 0.02, MAT.steel);
    }
  }
  V.simMount = (host, wd) => {
    if (TS) TS.dispose();
    host.style.background = 'linear-gradient(180deg,#9cc3e4 0%,#cfe2f1 45%,#eef3f6 75%,#dfe5e9 100%)';
    TS = new Terrain3D(host);
    const U = Math.max(1, Math.min(8, Math.ceil(340 / Math.max(wd.nx, wd.ny)))), NX = (wd.nx - 1) * U + 1, NY = (wd.ny - 1) * U + 1, N = NX * NY;
    SU = { U, NX, NY, N, z: new Float32Array(N), z0: new Float32Array(N), h: new Float32Array(N), v: new Float32Array(N), st: new Float32Array(N), wall: new Float32Array(N), bank: new Float32Array(N), nz: new Float32Array(N), tmp: new Float32Array(wd.N), wd };
    SU.off = strOffset(wd); { const zz = fillWalls(wd.z0, wd); for (let i = 0; i < wd.N; i++) zz[i] -= SU.off[i]; upsample(zz, wd.nx, wd.ny, U, SU.z0); }
    SU.obC = obraCells(wd); for (let i = 0; i < wd.N; i++) SU.tmp[i] = wd.struct[i] && !SU.obC[i] ? 1 : 0; upsample(SU.tmp, wd.nx, wd.ny, U, SU.st);
    for (let i = 0; i < wd.N; i++) SU.tmp[i] = wd.wall[i] ? 1 : 0; upsample(SU.tmp, wd.nx, wd.ny, U, SU.wall);
    // altura sobre el talweg de cada sección (ribera alta = vegetación)
    { const alongX = wd.nx >= wd.ny, z0 = fillWalls(wd.z0, wd), bk = new Float32Array(wd.N);
      if (alongX) for (let c = 0; c < wd.nx; c++) { let m = Infinity; for (let r = 0; r < wd.ny; r++) { const i = r * wd.nx + c; if (!wd.wall[i]) m = Math.min(m, z0[i]); } for (let r = 0; r < wd.ny; r++) bk[r * wd.nx + c] = z0[r * wd.nx + c] - m; }
      else for (let r = 0; r < wd.ny; r++) { let m = Infinity; for (let c = 0; c < wd.nx; c++) { const i = r * wd.nx + c; if (!wd.wall[i]) m = Math.min(m, z0[i]); } for (let c = 0; c < wd.nx; c++) bk[r * wd.nx + c] = z0[r * wd.nx + c] - m; }
      upsample(bk, wd.nx, wd.ny, U, SU.bank); }
    for (let r = 0, i = 0; r < NY; r++) for (let c = 0; c < NX; c++, i++) SU.nz[i] = fbm(c * 0.09, r * 0.09);
    let mn = Infinity, mx = -Infinity; for (let i = 0; i < N; i++) { mn = Math.min(mn, SU.z0[i]); mx = Math.max(mx, SU.z0[i]); }
    SU.relief = (mx - mn) || 1;
    TS.exag = Math.max(2, +S.clamp(Math.max(wd.nx, wd.ny) * wd.dx * 0.06 / SU.relief, 1, 6).toFixed(1));
    TS.build(NX, NY, wd.dx / U, Float32Array.from(SU.z0), { colors: true, dist: 0.85 });
    TS.mat.dispose(); TS.mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }); TS.mesh.material = TS.mat;
    TS.skirt.material.color.set(0x7a6552);
    // agua
    const g2 = new THREE.BufferGeometry(); g2.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3)); g2.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 4), 4)); g2.setIndex(TS.geo.index);
    SU.water = new THREE.Mesh(g2, new THREE.MeshPhongMaterial({ vertexColors: true, transparent: true, opacity: 1, shininess: 140, specular: 0xdde8f0, side: THREE.DoubleSide, depthWrite: false }));
    SU.water.renderOrder = 2; TS.scene.add(SU.water);
    // luz de sol y cielo
    TS.scene.children.filter(o => o.isDirectionalLight).forEach(l => { l.intensity = 1.0; l.color.set(0xfff3e0); l.position.set(-1.1, 1.3, 0.6); });
    TS.scene.children.filter(o => o.isHemisphereLight).forEach(l => { l.intensity = 0.62; l.color.set(0xcfe6ff); l.groundColor.set(0x6b5a44); });
    TS.setZ(TS.z);
    // cobertura vegetal: si el tramo está georreferenciado se sigue la imagen satelital (solo donde se ve vegetación);
    // en el tramo de ejemplo, apenas algunos arbustos dispersos, como en la puna
    SU.buildVeg = (probFn) => {
      if (SU.veg) { SU.veg.forEach(m => { TS.scene.remove(m); m.geometry.dispose(); }); SU.veg = null; }
      const trees = [], sc = TS.k * (1 + (TS.exag - 1) * 0.3), pos = TS.geo.attributes.position.array;
      for (let r = 1; r < NY - 1; r++) for (let c = 1; c < NX - 1; c++) { const i = r * NX + c; if (SU.wall[i] > 0.3 || SU.st[i] > 0.2) continue; const pr = probFn(i, c, r); if (pr <= 0 || hash(c * 7 + 3, r * 13 + 5) > pr) continue; trees.push([pos[i * 3] + (hash(c, r) - 0.5) * TS.d * TS.k, pos[i * 3 + 1], pos[i * 3 + 2] + (hash(r, c) - 0.5) * TS.d * TS.k, 1.2 + hash(c * 3, r * 5) * 2.6, hash(c * 11, r * 17), i]); }
      const nT = Math.min(trees.length, 700); if (!nT) return;
      const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), nT);
      const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.18, 1, 5), new THREE.MeshLambertMaterial({ color: 0x6b4a2e }), nT);
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
      for (let k = 0; k < nT; k++) { const [x, y, z, hgt, rnd, i] = trees[Math.floor(k * trees.length / nT)], H = hgt * sc, Rr = H * (0.3 + rnd * 0.15);
        m4.compose(new THREE.Vector3(x, y + H * 0.25, z), q.set(0, 0, 0, 1), new THREE.Vector3(Rr * 0.4, H * 0.5, Rr * 0.4)); trunk.setMatrixAt(k, m4);
        m4.compose(new THREE.Vector3(x, y + H * 0.6, z), q.setFromEuler(new THREE.Euler(0, rnd * 6, 0)), new THREE.Vector3(Rr, H * 0.42, Rr)); crown.setMatrixAt(k, m4);
        const sc2 = SU.satCol ? SU.satCol(i) : null; if (sc2) col.setRGB(lin(sc2[0] * 0.8), lin(sc2[1] * 0.85), lin(sc2[2] * 0.7)); else col.setRGB(...mixc([0.13, 0.24, 0.09], [0.32, 0.38, 0.14], rnd)); crown.setColorAt(k, col); }
      crown.instanceMatrix.needsUpdate = true; if (crown.instanceColor) crown.instanceColor.needsUpdate = true; trunk.instanceMatrix.needsUpdate = true;
      TS.scene.add(trunk, crown); SU.veg = [crown, trunk];
    };
    { const thr = Math.max(0.8, SU.relief * 0.22); SU.buildVeg((i) => { const hb = SU.bank[i]; return hb < thr * 1.2 ? 0 : 0.0045 * (0.4 + SU.nz[i] * 1.2); }); }
    // imagen satelital del tramo real (Esri World Imagery): colorea las riberas y define dónde hay vegetación
    if (wd.geo && wd.geo.epsg) (async () => {
      try {
        const g = wd.geo, W = wd.nx * g.px, Hh = wd.ny * g.px, cor = [[g.x0, g.y0], [g.x0 + W, g.y0], [g.x0, g.y0 - Hh], [g.x0 + W, g.y0 - Hh]];
        const toM = ([x, y]) => g.epsg === 3857 ? [x, y] : (() => { const [lo, la] = proj4(`+proj=utm +zone=${g.epsg % 100}${g.epsg > 32700 ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`, S.CRS.GEO, [x, y]); return S.merc.fromLL(la, lo); })();
        const mc = cor.map(toM), box = { mx0: Math.min(...mc.map(p => p[0])), mx1: Math.max(...mc.map(p => p[0])), my0: Math.min(...mc.map(p => p[1])), my1: Math.max(...mc.map(p => p[1])) };
        const me = SU, { cv } = await satelliteCanvas(box, 1400); if (SU !== me) return;
        const im = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, IW = cv.width, IH = cv.height;
        SU.satCol = (i) => { const c = i % NX, r = (i / NX) | 0, x = Math.min(IW - 1, Math.round(c / (NX - 1) * (IW - 1))), y = Math.min(IH - 1, Math.round(r / (NY - 1) * (IH - 1))), o = (y * IW + x) * 4; return [im[o], im[o + 1], im[o + 2]]; };
        // índice de verdor (ExG = 2G − R − B): árboles y arbustos solo donde la imagen muestra vegetación densa
        SU.buildVeg((i) => { const [R, Gc, B] = SU.satCol(i), exg = (2 * Gc - R - B) / (R + Gc + B + 1), dark = 1 - (R + Gc + B) / 765; const sum = R + Gc + B; return exg > 0.07 && Gc > R && Gc > B * 1.1 && sum > 130 && sum < 450 ? S.clamp((exg - 0.07) * 2.5 * dark, 0, 0.45) : 0; });
        SU.satReady = true; SU.redraw && SU.redraw();
      } catch (e) { console.warn('Imagen satelital no disponible para el tramo', e); }
    })();
    SU.ctl = TS.controls; buildObras(wd);
    // partículas de sedimento (arrastre por el fondo, del color de la arena)
    { const NP = 1400, g3 = new THREE.BufferGeometry(); g3.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NP * 3), 3)); g3.setAttribute('color', new THREE.BufferAttribute(new Float32Array(NP * 3), 3));
      SU.pts = new THREE.Points(g3, new THREE.PointsMaterial({ size: Math.max(2.5, TS.k * 1.6), map: spriteTex(), vertexColors: true, transparent: true, depthWrite: false, alphaTest: 0.05, sizeAttenuation: true }));
      SU.pts.renderOrder = 3; TS.scene.add(SU.pts);
      SU.P = { n: NP, x: new Float32Array(NP), y: new Float32Array(NP), life: new Float32Array(NP), set: new Float32Array(NP), alive: new Uint8Array(NP) };
      TS.onFrame = () => V.simParticles(); }
    return TS;
  };
  // avance de las partículas con el campo de velocidad (celdas de cálculo)
  V._su = () => SU;
  V.simParticles = () => {
    if (!SU || !SU.D || !SU.pts) return;
    const wd = SU.wd, D = SU.D, P = SU.P, nx = wd.nx, ny = wd.ny, pos = SU.pts.geometry.attributes.position.array, col = SU.pts.geometry.attributes.color.array;
    const spawnCells = (wd.inBand && wd.inBand.length ? wd.inBand : wd.inflow), on = SU.sedOn && spawnCells.length;
    const W = (SU.NX - 1) * TS.d, H = (SU.NY - 1) * TS.d, dt = SU.running ? 0.9 : 0;
    let spawn = on && SU.running ? 10 : 0;
    const samp = (A, fx, fy) => { fx = S.clamp(fx, 0, nx - 1.001); fy = S.clamp(fy, 0, ny - 1.001); const c0 = fx | 0, r0 = fy | 0, a = fx - c0, b = fy - r0, i = r0 * nx + c0; return A[i] * (1 - a) * (1 - b) + A[i + 1] * a * (1 - b) + A[i + nx] * (1 - a) * b + A[i + nx + 1] * a * b; };
    for (let k = 0; k < P.n; k++) {
      if (!P.alive[k]) { if (spawn > 0) { const i = spawnCells[(Math.random() * spawnCells.length) | 0]; P.x[k] = i % nx + Math.random() - 0.5; P.y[k] = ((i / nx) | 0) + Math.random() - 0.5; P.life[k] = 0; P.set[k] = 0; P.alive[k] = 1; spawn--; } else { pos[k * 3 + 1] = -1e5; continue; } }
      const fx = P.x[k], fy = P.y[k], hh = samp(D.h, fx, fy), u = samp(wd.ux, fx, fy), v = samp(wd.uy, fx, fy), sp = Math.hypot(u, v);
      // se mueve si la corriente supera el umbral; si no, se asienta y se desvanece (depósito)
      if (hh < 0.03 || sp < 0.35) P.set[k] += dt * 0.012; else { const jit = 0.25 * (Math.random() - 0.5); P.x[k] += (u * 0.12 + jit * 0.3) * dt; P.y[k] += (v * 0.12 + jit * 0.3) * dt; }
      P.life[k] += dt;
      if (P.set[k] > 1 || P.x[k] < 0 || P.y[k] < 0 || P.x[k] > nx - 1 || P.y[k] > ny - 1 || P.life[k] > 900) { P.alive[k] = 0; pos[k * 3 + 1] = -1e5; continue; }
      const zb = samp(wd.z, P.x[k], P.y[k]);
      pos[k * 3] = (P.x[k] * wd.dx - W / 2) * TS.k; pos[k * 3 + 2] = (P.y[k] * wd.dx - H / 2) * TS.k; pos[k * 3 + 1] = TS.yOf(zb + Math.min(0.25, Math.max(0.02, hh * 0.2))) + 0.6;
      const f = 1 - Math.min(1, P.set[k]); const c = mixc([0.62, 0.45, 0.24], [0.86, 0.72, 0.46], hash(k, 7)); col[k * 3] = c[0] * (0.6 + 0.4 * f); col[k * 3 + 1] = c[1] * (0.6 + 0.4 * f); col[k * 3 + 2] = c[2] * (0.6 + 0.4 * f);
    }
    SU.pts.geometry.attributes.position.needsUpdate = true; SU.pts.geometry.attributes.color.needsUpdate = true;
  };
  V.simUpdate = (wd, layer, rs, D) => {
    if (!TS || !SU) return;
    const { U, N } = SU;
    SU.wd = wd; SU.D = D; SU.sedOn = !!rs.sedOn; SU.running = !!rs.running;
    { const zz = fillWalls(wd.z, wd); if (SU.off) for (let i = 0; i < wd.N; i++) zz[i] -= SU.off[i]; upsample(zz, wd.nx, wd.ny, U, SU.z); }
    { const nx = wd.nx, ny = wd.ny, eta = SU.eta || (SU.eta = new Float32Array(wd.N)), ok = SU.ok || (SU.ok = new Uint8Array(wd.N));
      for (let i = 0; i < wd.N; i++) { const hh = D ? D.h[i] : wd.h[i]; ok[i] = !wd.wall[i] && hh > 0.02 ? 1 : 0; eta[i] = ok[i] ? wd.z[i] + hh : NaN; }
      for (let it = 0; it < 3; it++) { const add = []; for (let i = 0; i < wd.N; i++) { if (eta[i] === eta[i]) continue; const r = (i / nx) | 0, c = i - r * nx; let sm = 0, n = 0; for (const j of [c > 0 ? i - 1 : -1, c < nx - 1 ? i + 1 : -1, r > 0 ? i - nx : -1, r < ny - 1 ? i + nx : -1]) if (j >= 0 && eta[j] === eta[j]) { sm += eta[j]; n++; } if (n) add.push([i, sm / n]); } add.forEach(([i, v]) => eta[i] = v); }
      for (let i = 0; i < wd.N; i++) SU.tmp[i] = eta[i] === eta[i] ? eta[i] : wd.z[i] - 5; }
    upsample(SU.tmp, wd.nx, wd.ny, U, SU.h);
    // máscara mojado/seco de las celdas de cálculo: el agua termina donde termina el cálculo (p. ej., en los muros)
    SU.wet = SU.wet || new Float32Array(N); for (let i = 0; i < wd.N; i++) SU.tmp[i] = SU.ok[i] ? 1 : 0; upsample(SU.tmp, wd.nx, wd.ny, U, SU.wet);
    for (let i = 0; i < wd.N; i++) SU.tmp[i] = wd.wall[i] ? 0 : (D ? D.v[i] : Math.hypot(wd.ux[i], wd.uy[i])); upsample(SU.tmp, wd.nx, wd.ny, U, SU.v);
    TS.setZ(SU.z);
    const nrm = TS.geo.attributes.normal.array, col = TS.geo.attributes.color.array, dep = SU.dep || (SU.dep = new Float32Array(N));
    for (let i = 0; i < N; i++) dep[i] = SU.h[i] - SU.z[i];
    const thr = Math.max(0.8, SU.relief * 0.22);
    for (let i = 0; i < N; i++) {
      const n = SU.nz[i], d = SU.z[i] - SU.z0[i], slope = 1 - nrm[i * 3 + 1];
      let c;
      if (SU.wall[i] > 0.5) c = COL.wall;
      else if (SU.st[i] > 0.5) c = mixc(COL.conc, [176, 178, 182], n * 0.5);
      else if (layer === 'z') c = S.ramps.terrain((SU.z[i] - rs.zmin) / ((rs.zmax - rs.zmin) || 1));
      else {
        // ribera: pasto que se seca hacia arriba, roca en taludes fuertes; lecho: grava y arena
        const hb = SU.bank[i] + d, up = S.clamp((hb - thr * 0.35) / (thr * 0.8), 0, 1);
        const veg = mixc(mixc(COL.grass, COL.grass2, n), COL.dry, S.clamp((hb - thr * 1.6) / (thr * 2), 0, 0.5));
        const bed = mixc(COL.bed, COL.gravel, n);
        const sat = SU.satCol ? SU.satCol(i) : null;
        c = sat ? mixc(sat, bed, dep[i] > -0.05 ? 0.35 : 0) : mixc(bed, veg, up); // tramo real: color de la imagen satelital
        if (slope > 0.35 && !sat) c = mixc(c, mixc(COL.rock, [150, 144, 134], n), S.clamp((slope - 0.35) * 2.2, 0, 0.85));
        if (!sat && dep[i] > -0.3 && dep[i] < 0.6 && up > 0.2) c = mixc(c, [104, 92, 70], 0.35); // franja húmeda de la orilla
        if (d > 0.01) c = mixc(c, mixc(COL.sand, [222, 200, 150], n), S.clamp(d / Math.max(0.15, rs.dzmax * 0.5), 0, 1)); // sedimento depositado
        else if (d < -0.01) c = mixc(c, COL.scour, S.clamp(-d / Math.max(0.15, rs.dzmax * 0.5), 0, 0.8)); // socavación
        if (layer === 'dz' && Math.abs(d) > 0.003) { const k = S.clamp(Math.abs(d) / rs.dzmax * 1.6, 0, 1); c = mixc(c, S.ramps.div(0.5 + d / (2 * rs.dzmax)), k); }
      }
      col[i * 3] = lin(c[0]); col[i * 3 + 1] = lin(c[1]); col[i * 3 + 2] = lin(c[2]);
    }
    TS.geo.attributes.color.needsUpdate = true;
    // agua: realista (azul verdoso, más clara en lo somero, espuma blanca donde corre rápido) o por variable
    const wp = SU.water.geometry.attributes.position.array, wc = SU.water.geometry.attributes.color.array, tp = TS.geo.attributes.position.array;
    const real = layer === 'real', opaque = layer === 'v' || layer === 'h', aMax = opaque ? 0.95 : layer === 'dz' ? 0.32 : real ? 0.82 : 0.6;
    for (let i = 0; i < N; i++) {
      const hh = dep[i], t = S.clamp((hh - 0.01) / 0.06, 0, 1), w = S.clamp((SU.wet[i] - 0.45) / 0.35, 0, 1); let al = t * t * (3 - 2 * t) * w * w * (3 - 2 * w) * (SU.wall[i] < 0.5 ? 1 : 0);
      wp[i * 3] = tp[i * 3]; wp[i * 3 + 2] = tp[i * 3 + 2];
      wp[i * 3 + 1] = hh > 0 ? TS.yOf(SU.h[i]) + 0.04 : (hh > -4 ? Math.min(TS.yOf(SU.h[i]), tp[i * 3 + 1] - 0.05) : tp[i * 3 + 1] - 0.6); // la superficie sigue plana bajo la orilla: borde limpio
      let c;
      if (layer === 'v') c = S.ramps.vel(SU.v[i] / (rs.vmax || 1));
      else if (layer === 'h') c = S.ramps.depth(Math.max(0, hh) / (rs.hmax || 1));
      else if (real) {
        const dd = S.clamp(hh / 1.6, 0, 1), vv = SU.v[i] / (rs.vmax || 1);
        c = mixc([120, 176, 186], [30, 86, 112], dd);
        const foam = S.clamp((vv - 0.55) / 0.35, 0, 1) * (0.55 + 0.45 * vnoise(i % SU.NX * 0.35 + (SU.tick || 0) * 0.3, (i / SU.NX | 0) * 0.35));
        c = mixc(c, [240, 246, 248], foam * 0.85); al = Math.min(1, al * (0.75 + 0.25 * dd + foam * 0.3));
      } else c = [70, 150, 215];
      wc[i * 4] = lin(c[0]); wc[i * 4 + 1] = lin(c[1]); wc[i * 4 + 2] = lin(c[2]); wc[i * 4 + 3] = al * aMax;
    }
    SU.tick = (SU.tick || 0) + 1;
    const { NX, NY } = SU, idx = SU.idx || (SU.idx = new Uint32Array((NX - 1) * (NY - 1) * 6)); let m = 0;
    const isW = i => dep[i] > -0.02 && SU.wet[i] > 0.45 && SU.wall[i] < 0.5;
    for (let r = 0; r < NY - 1; r++) for (let c = 0; c < NX - 1; c++) { const a = r * NX + c, b = a + 1, e = a + NX, f = e + 1; if (isW(a) && isW(b) && isW(e) && isW(f)) { idx[m++] = a; idx[m++] = e; idx[m++] = b; idx[m++] = b; idx[m++] = e; idx[m++] = f; } }
    SU.water.geometry.setIndex(new THREE.BufferAttribute(idx.slice(0, m), 1));
    SU.water.geometry.attributes.position.needsUpdate = true; SU.water.geometry.attributes.color.needsUpdate = true; SU.water.geometry.computeVertexNormals();
    if (SU.pts) SU.pts.visible = layer !== 'z';
  };
  // traza del corte sobre el modelo (línea roja)
  V.simCutLine = (rc) => {
    if (!TS || !SU) return;
    if (SU.cutL) { TS.scene.remove(SU.cutL); SU.cutL.geometry.dispose(); SU.cutL = null; }
    if (!rc || rc.length < 2) return;
    const wd = SU.wd, W = (wd.nx - 1) * wd.dx, H = (wd.ny - 1) * wd.dx, pos = [];
    for (const [r, c] of rc) { const rr = Math.round(S.clamp(r, 0, wd.ny - 1)), cc = Math.round(S.clamp(c, 0, wd.nx - 1)), i = rr * wd.nx + cc; const zz = wd.wall[i] ? wd.z0[i] : Math.max(wd.z[i] + (wd.h[i] > 0.02 ? wd.h[i] : 0), wd.z[i]);
      pos.push((c * wd.dx - W / 2) * TS.k, TS.yOf(zz) + 0.6, (r * wd.dx - H / 2) * TS.k); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    SU.cutL = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xe0203a, depthTest: false, transparent: true, opacity: 0.95 })); SU.cutL.renderOrder = 10; TS.scene.add(SU.cutL);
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
