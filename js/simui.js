/* Visor y controles de la simulación 2D */
'use strict';
(function (S) {
  const $ = S.$, M = S.Sim, G = S.G;
  const U = S.SimUI = {};
  let map, lyr, dom = null, wd = null, F = 1, sim = null, running = false, tool = null, pend = null, rec = null, recChunks = [], raf = 0;
  const cv = () => $('simCanvas');
  let K = 1, off = null;

  U._dbg = () => sim && ({ tm: sim.tm, steps: sim.steps, dt: sim.dtLast, morfac: sim.prm.morfac, eff: sim.morfacEff, maxdz: sim.prm.maxdz, smooth: sim.prm.smooth, d50: sim.prm.d50, warm: sim.warm, N: sim.d.N });
  U.init = (m, l) => {
    map = m; lyr = l;
    const MN = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    $('simM0').innerHTML = MN.map((m, i) => `<option value="${i}">${m}</option>`).join('');
    $('simNM').innerHTML = [1, 2, 3, 4, 6, 9, 12, 18, 24].map(n => `<option value="${n}" ${n === 12 ? 'selected' : ''}>${n} ${n === 1 ? 'mes' : 'meses'}${n === 12 ? ' (un año)' : n === 24 ? ' (dos años)' : ''}</option>`).join('');
    $('simM0').onchange = $('simNM').onchange = () => { if (wd) { stop(); build(); charts(); draw(); } };
    $('qMonths').innerHTML = M.MONTHS.map((n, i) => `<label class="fld"><span>${n}</span><input id="qm${i}" inputmode="decimal" value="${M.EXAMPLE_Q[i]}"></label>`).join('');
    $('simEx').onclick = () => { setDomain(M.example()); $('qNote').textContent = 'Caudales de ejemplo (m³/s). Reemplázalos por los de tu estación o estudio.'; };
    $('simCrop').onclick = () => {
      const src = S.st.fileGrid || S.st.grid;
      if (!src) { S.toast('Carga primero un terreno (pestaña Terreno) o delimita una cuenca.', 'warn'); return; }
      S.showTab('sim'); S.setMode('rect1', 'Haz clic en una esquina del tramo a simular');
    };
    document.querySelectorAll('input[name=simMode]').forEach(r => r.onchange = () => { const ev = document.querySelector('input[name=simMode]:checked').value === 'evento'; $('qAnual').hidden = ev; $('qEvento').hidden = !ev; });
    $('sedIn').onchange = () => { $('gRow').hidden = $('sedIn').value !== 'gavrilovic'; U.syncG(); };
    $('openSim').onclick = openViewer;
    $('gYear').oninput = () => { U._gEdited = true; $('gNote').textContent = 'valor ingresado'; };
    $('sClose').onclick = () => { stop(); if (is3D) toggle3D(); $('simView').hidden = true; setTimeout(() => map.invalidateSize(), 50); };
    $('sPlay').onclick = () => running ? stop() : play();
    $('sReset').onclick = () => { stop(); build(); setupCanvas(); draw(); charts(); };
    $('sLayer').onchange = draw;
    document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { tool = tool === b.dataset.tool ? null : b.dataset.tool; pend = null; document.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === tool)); });
    const c = cv();
    c.addEventListener('pointerdown', e => { if (!tool) return; c.setPointerCapture(e.pointerId); act(e, true); });
    c.addEventListener('pointermove', e => { if (tool && e.buttons && (tool === 'struct' || tool === 'erase')) act(e, false); });
    $('sRec').onclick = toggleRec;
    $('s3d').onclick = toggle3D;
    $('sTif').onclick = () => { if (!sim) return; S.download('cambio_del_lecho.tif', M.toTIFF(sim, 'dz')); };
    $('simRes').onchange = () => { if (wd && !$('simView').hidden) { stop(); build(); setupCanvas(); draw(); charts(); } };
    $('sCsv').onclick = () => { if (!sim) return; const h = 'tiempo_dias;Q_m3s;deposito_m3;erosion_m3;neto_m3;sedimento_entrante_m3\n'; S.download('serie_simulacion.csv', '\ufeff' + h + sim.series.map(s => [s.t, s.Q, s.dep, s.ero, s.net, s.sin].map(v => (+v).toFixed(4).replace('.', ',')).join(';')).join('\n'), 'text/csv'); };
  };
  U.syncG = () => { const t = S.st.epmTot; if (t && !U._gEdited) { $('gYear').value = Math.round(t.G); $('gNote').textContent = 'tomado del cálculo de Gavrilović (puedes editarlo)'; } };
  U.fromRect = (a, b) => {
    const src = S.st.fileGrid || S.st.grid;
    const [ra, ca] = G.rcFromLL(src, a[0], a[1]), [rb, cb] = G.rcFromLL(src, b[0], b[1]);
    const box = { r0: S.clamp(Math.min(ra, rb), 0, src.ny - 1), r1: S.clamp(Math.max(ra, rb), 0, src.ny - 1), c0: S.clamp(Math.min(ca, cb), 0, src.nx - 1), c1: S.clamp(Math.max(ca, cb), 0, src.nx - 1) };
    if (box.r1 - box.r0 < 8 || box.c1 - box.c0 < 8) { S.toast('El rectángulo es muy pequeño para el DEM cargado.', 'warn'); return; }
    lyr.rect.clearLayers(); L.rectangle([a, b], { color: '#f2b134', weight: 2.5, fill: false, dashArray: '6 4' }).addTo(lyr.rect);
    const d = M.fromGrid(src, box);
    setDomain(d);
    S.toast(`Tramo listo: ${d.nx} × ${d.ny} celdas de ${S.fmt(d.dx, 2)} m. Marca la entrada de caudal y la estructura en el visor.`, 'ok', 8000);
  };
  function setDomain(d) {
    dom = d; sim = null; bg = null; $('simCfg').hidden = false;
    const nb = S.num($('nBed').value, 0.04); for (let i = 0; i < d.N; i++) if (!d.struct[i]) d.nman[i] = nb;
    S.toast(d.name + ': configura los datos y pulsa «Abrir visor y simular».', 'info');
    $('openSim').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function readPrm() {
    const mode = document.querySelector('input[name=simMode]:checked').value;
    const Q = M.MONTHS.map((_, i) => Math.max(0, S.num($('qm' + i).value, 0)));
    return {
      mode, Q, m0: +$('simM0').value, nm: +$('simNM').value, Qevent: S.num($('qEv').value, 10), durH: S.num($('qEvH').value, 24), Qcapt: S.num($('qCapt').value, 0),
      nBed: S.num($('nBed').value, 0.04), nStr: S.num($('nStr').value, 0.015), d50: S.num($('d50').value, 20), rhos: S.num($('rhos').value, 2650), por: S.num($('por').value, 0.4),
      thc: S.num($('thc').value, 0.047), alpha: S.num($('alpha').value, 8), maxEro: S.num($('maxEro').value, 1.5), sedIn: $('sedIn').value, Gyear: S.num($('gYear').value, 0),
      morfacUser: S.num($('morfac').value), S0: S.num($('s0').value, 0.0035), warm: S.num($('warm').value, 900), maxdz: S.num($('maxdz').value, 0.02), sediment: true, repose: 32
    };
  }
  let base = null;
  function build() {
    if (!dom) return;
    if (!base) base = { z: dom.z0.slice(), struct: dom.struct.slice(), zfix: dom.zfix.slice() };
    dom.z.set(dom.z0); dom.h.fill(0); dom.qx.fill(0); dom.qy.fill(0); dom.ux.fill(0); dom.uy.fill(0);
    const p = readPrm();
    for (let i = 0; i < dom.N; i++) { dom.nman[i] = dom.struct[i] ? p.nStr : p.nBed; if (dom.struct[i]) dom.zfix[i] = dom.z0[i]; }
    p.T = p.mode === 'evento' ? p.durH * 3600 : p.nm * 365 / 12 * 86400;
    p.morfac = 1;
    const res = $('simRes').value;
    F = res === 'orig' ? 1 : Math.max(1, p.mode === 'anual' ? Math.round(Math.sqrt(dom.N / 3000)) : Math.ceil(Math.sqrt(dom.N / 40000)));
    wd = M.coarsen(dom, F);
    p.smooth = 1;
    sim = M.create(wd, p); sim.nextSer = 0;
    if (is3D && S.V3) S.V3.simMount($('sim3d'), wd);
    if (!dom.inflow.length) S.toast('Marca la entrada de caudal con la herramienta «↦ Entrada» (dos clics a lo ancho del río, en el borde de aguas arriba).', 'warn', 9000);
  }
  function openViewer() {
    if (!dom) { S.toast('Elige primero la zona a simular.', 'warn'); return; }
    base = null; build();
    $('simView').hidden = false;
    if (F > 1) S.toast(`Para recorrer el año completo se calcula con celdas de ${S.fmt(wd.dx, 1)} m (${wd.nx}×${wd.ny}). Puedes cambiarlo en «Resolución de cálculo».`, 'info', 8000); tool = null; document.querySelectorAll('[data-tool]').forEach(x => x.classList.remove('on'));
    setupCanvas(); draw(); charts();
  }
  function setupCanvas() {
    const c = cv(), bb = c.parentElement.getBoundingClientRect(), st = { width: bb.width - 16, height: bb.height - 16 };
    K = Math.max(1, Math.min(16, Math.floor(Math.min(st.width / wd.nx, (st.height - 20) / wd.ny)) || 1));
    c.width = wd.nx * K; c.height = wd.ny * K;
    const s = Math.min(st.width / c.width, st.height / c.height, 1.0 * Math.max(1, K)); c.style.width = (c.width * Math.min(1, s)) + 'px'; c.style.height = (c.height * Math.min(1, s)) + 'px';
    off = document.createElement('canvas'); off.width = wd.nx; off.height = wd.ny;
  }
  function cellOf(e) { const r = cv().getBoundingClientRect(); return [Math.floor((e.clientY - r.top) / r.height * wd.ny), Math.floor((e.clientX - r.left) / r.width * wd.nx)]; }
  function line(a, b) { const out = []; let r0 = Math.round(a[0]), c0 = Math.round(a[1]); const r1 = Math.round(b[0]), c1 = Math.round(b[1]); const dr = Math.abs(r1 - r0), dc = Math.abs(c1 - c0), sr = r0 < r1 ? 1 : -1, sc = c0 < c1 ? 1 : -1; let err = dc - dr; while (true) { out.push([r0, c0]); if (r0 === r1 && c0 === c1) break; const e2 = 2 * err; if (e2 > -dr) { err -= dr; c0 += sc; } if (e2 < dc) { err += dc; r0 += sr; } } return out; }
  function act(e, down) {
    if (running) stop();
    const [r0, c0] = cellOf(e); if (r0 < 0 || c0 < 0 || r0 >= wd.ny || c0 >= wd.nx) return;
    const r = Math.min(dom.ny - 1, Math.floor((r0 + 0.5) * F)), c = Math.min(dom.nx - 1, Math.floor((c0 + 0.5) * F));
    const p = readPrm();
    if (tool === 'struct' || tool === 'erase') {
      const R = Math.max(1, Math.round(F * 1.2));
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const rr = r + a, cc = c + b; if (rr < 0 || cc < 0 || rr >= dom.ny || cc >= dom.nx) continue; const i = rr * dom.nx + cc;
        if (tool === 'struct') { dom.struct[i] = 1; dom.zfix[i] = dom.z0[i]; dom.nman[i] = p.nStr; } else { dom.struct[i] = 0; dom.zfix[i] = -1e9; dom.nman[i] = p.nBed; } }
      dom._v = (dom._v || 0) + 1; build(); draw(); return;
    }
    if (!down) return;
    if (tool === 'capt') { dom.capt = r * dom.nx + c; build(); draw(); return; }
    if (!pend) { pend = [r0, c0]; draw(); return; }
    const P0 = [Math.floor((pend[0] + 0.5) * F), Math.floor((pend[1] + 0.5) * F)];
    const pts = line(P0, [r, c]);
    if (tool === 'inflow') { dom.inflow = pts.map(([a, b]) => a * dom.nx + b).filter(i => !dom.wall[i]); }
    if (tool === 'profile') { dom.profile = [P0, [r, c]]; }
    pend = null; build(); draw(); charts();
  }
  let is3D = false;
  async function toggle3D() {
    if (!wd) return;
    is3D = !is3D; $('s3d').classList.toggle('on', is3D);
    $('simCanvas').hidden = is3D; $('sim3d').hidden = !is3D;
    if (is3D) {
      try { S.busy('Preparando la vista 3D…'); await S.need('three.min.js'); await S.need('OrbitControls.js'); } catch (e) { S.toast(e.message, 'err'); is3D = false; return; } finally { S.busy(null); }
      S.V3.simMount($('sim3d'), wd); draw();
    } else S.V3.simUnmount();
  }
  function play() {
    if (!wd.inflow.length) { S.toast('Falta la entrada de caudal: usa «↦ Entrada».', 'warn'); return; }
    if (!sim || sim.done) build();
    running = true; $('sPlay').textContent = '❚❚ Pausar'; tool = null; document.querySelectorAll('[data-tool]').forEach(x => x.classList.remove('on'));
    let lastDraw = 0, lastChart = 0;
    const loop = (ts) => {
      if (!running) return; U._frames = (U._frames || 0) + 1;
      const p = sim.prm, t0 = performance.now(), n = +$('sSpeed').value;
      for (let k = 0; k < n; k++) {
        const wasWarm = sim.warm;
        M.step(sim); U._steps = (U._steps || 0) + 1;
        if (wasWarm && !sim.warm) p.morfac = p.morfacUser > 0 ? p.morfacUser : (p.mode === 'evento' ? Math.max(1, p.T / (sim.dtLast * 40000)) : 1e5);
        if (!sim.warm && sim.tm >= sim.nextSer) { const v = M.volumes(sim); sim.series.push({ t: sim.tm / 86400, Q: sim.Q, dep: v.dep, ero: v.ero, net: v.net, sin: sim.vol.sedIn }); sim.nextSer += p.T / 240; }
        if (!sim.warm && sim.tm >= p.T) { sim.done = true; break; }
        if (performance.now() - t0 > 28) break;
      }
      if (ts - lastDraw > (is3D ? 140 : 60)) { draw(); lastDraw = ts; }
      if (ts - lastChart > 700) { charts(); lastChart = ts; }
      if (sim.done) { stop(); draw(); charts(); finish(); return; }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }
  function stop() { if (!running && !rec) return; running = false; cancelAnimationFrame(raf); $('sPlay').textContent = '▶ Simular'; if (rec && rec.state === 'recording' && sim && sim.done) toggleRec(); }
  function finish() {
    const v = M.volumes(sim);
    S.st.simRes = { name: wd.name, nx: wd.nx, ny: wd.ny, dx: wd.dx, prm: sim.prm, vol: v, sedIn: sim.vol.sedIn, series: sim.series.slice(), morfac: sim.prm.morfac, image: cv().toDataURL('image/png') };
    S.toast(`Simulación terminada. Depósito: ${S.fmtInt(v.dep)} m³ · erosión: ${S.fmtInt(v.ero)} m³.`, 'ok', 9000);
  }

  /* ---------- dibujo ---------- */
  let bg = null;
  function makeBg() {
    // relieve del terreno original a resolución completa (fondo nítido)
    const { nx, ny, z0 } = dom; bg = document.createElement('canvas'); bg.width = nx; bg.height = ny;
    const ctx = bg.getContext('2d'), im = ctx.createImageData(nx, ny), px = im.data;
    let zmin = Infinity, zmax = -Infinity; for (let i = 0; i < dom.N; i++) if (!dom.wall[i]) { if (z0[i] < zmin) zmin = z0[i]; if (z0[i] > zmax) zmax = z0[i]; }
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const i = r * nx + c, o = i * 4;
      if (dom.wall[i]) { px[o] = 40; px[o + 1] = 30; px[o + 2] = 32; px[o + 3] = 255; continue; }
      const zl = c > 0 ? z0[i - 1] : z0[i], zr = c < nx - 1 ? z0[i + 1] : z0[i], zu = r > 0 ? z0[i - nx] : z0[i], zd = r < ny - 1 ? z0[i + nx] : z0[i];
      const dzdx = (zr - zl) / (2 * dom.dx) * 3, dzdy = (zd - zu) / (2 * dom.dx) * 3;
      let hs = (1 - 0.70711 * (dzdx - dzdy)) / Math.sqrt(1 + dzdx * dzdx + dzdy * dzdy); hs = S.clamp(hs * 0.85 + 0.08, 0, 1);
      let col = S.ramps.terrain(0.15 + 0.55 * (z0[i] - zmin) / (zmax - zmin || 1)); col = mix(col, [214, 206, 190], 0.55).map(x => x * (0.5 + 0.6 * hs));
      if (dom.struct[i]) col = [228, 230, 232].map(x => x * (0.75 + 0.3 * hs));
      px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
  }
  function draw() {
    if (!wd || !off) return;
    if (!bg || bg.width !== dom.nx || bg._v !== dom._v) { makeBg(); bg._v = dom._v; }
    const { nx, ny, z, h, z0 } = wd, ctx = off.getContext('2d'), im = ctx.createImageData(nx, ny), px = im.data;
    const layer = $('sLayer').value;
    const cols3 = is3D ? new Uint8Array(wd.N * 3) : null;
    let zmin = Infinity, zmax = -Infinity, hmax = 0.05, vmax = 0.2, dzmax = 0.05;
    for (let i = 0; i < wd.N; i++) { if (wd.wall[i]) continue; if (z[i] < zmin) zmin = z[i]; if (z[i] > zmax) zmax = z[i]; if (h[i] > hmax) hmax = h[i]; const v = Math.hypot(wd.ux[i], wd.uy[i]); if (h[i] > 0.02 && v > vmax) vmax = v; const d = Math.abs(z[i] - z0[i]); if (d > dzmax) dzmax = d; }
    for (let i = 0; i < wd.N; i++) {
      const o = i * 4; let col = null, a = 0;
      if (wd.wall[i]) { px[o + 3] = 0; continue; }
      if (layer === 'h') { if (h[i] > 0.01) { col = S.ramps.depth(h[i] / hmax); a = 0.82; } }
      else if (layer === 'v') { if (h[i] > 0.01) { col = S.ramps.vel(Math.hypot(wd.ux[i], wd.uy[i]) / vmax); a = 0.85; } }
      else if (layer === 'z') { col = S.ramps.terrain((z[i] - zmin) / (zmax - zmin || 1)); a = 0.75; }
      else { const d = z[i] - z0[i]; if (Math.abs(d) > 0.003) { col = S.ramps.div(0.5 + d / (2 * dzmax)); a = Math.min(0.92, 0.25 + Math.abs(d) / dzmax * 1.4); } else if (h[i] > 0.05) { col = [110, 170, 214]; a = 0.35; } }
      if (col) { px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255 * a; } else px[o + 3] = 0;
      if (is3D) { const base = wd.struct[i] ? [232, 234, 236] : [205, 192, 168]; const c3 = col ? mix(base, col, Math.min(1, a * 1.1)) : base; cols3[i * 3] = c3[0]; cols3[i * 3 + 1] = c3[1]; cols3[i * 3 + 2] = c3[2]; }
    }
    if (is3D) S.V3.simUpdate(wd, i => [cols3[i * 3], cols3[i * 3 + 1], cols3[i * 3 + 2]]);
    ctx.putImageData(im, 0, 0);
    const c = cv(), x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(bg, 0, 0, c.width, c.height);
    x.drawImage(off, 0, 0, c.width, c.height);
    x.save(); x.scale(K, K); x.lineWidth = 1.6 / K;
    // entrada, captación, perfil
    x.fillStyle = '#2ee67a'; wd.inflow.forEach(i => { const r = (i / nx) | 0, cc = i - r * nx; x.fillRect(cc, r, 1, 1); });
    if (wd.capt >= 0) { const r = (wd.capt / nx) | 0, cc = wd.capt - r * nx; x.fillStyle = '#ff2d55'; x.strokeStyle = '#fff'; x.beginPath(); x.arc(cc + 0.5, r + 0.5, Math.max(0.6, 7 / K), 0, 7); x.fill(); x.lineWidth = 2 / K; x.stroke(); }
    if (wd.profile) { x.strokeStyle = '#ffd54a'; x.setLineDash([4 / K, 3 / K]); x.lineWidth = 2 / K; x.beginPath(); x.moveTo(wd.profile[0][1] + .5, wd.profile[0][0] + .5); x.lineTo(wd.profile[1][1] + .5, wd.profile[1][0] + .5); x.stroke(); x.setLineDash([]); }
    if (pend) { x.fillStyle = '#ffd54a'; x.beginPath(); x.arc(pend[1] + .5, pend[0] + .5, 5 / K, 0, 7); x.fill(); }
    // flechas de velocidad
    if (layer === 'v' || layer === 'h') {
      const stp = Math.max(2, Math.round(Math.min(nx, ny) / 18)); x.strokeStyle = '#ffffffd9'; x.lineWidth = 1.4 / K;
      for (let r = stp / 2 | 0; r < ny; r += stp) for (let cc = stp / 2 | 0; cc < nx; cc += stp) { const i = r * nx + cc; if (h[i] < 0.05) continue; const u = wd.ux[i], v = wd.uy[i], s = Math.hypot(u, v); if (s < 0.05) continue; const L = stp * 0.85 * Math.min(1, s / vmax); const ex = cc + .5 + u / s * L, ey = r + .5 + v / s * L; x.beginPath(); x.moveTo(cc + .5, r + .5); x.lineTo(ex, ey); const ang = Math.atan2(v, u), hl = Math.min(L * 0.4, stp * 0.3); x.lineTo(ex - hl * Math.cos(ang - 0.5), ey - hl * Math.sin(ang - 0.5)); x.moveTo(ex, ey); x.lineTo(ex - hl * Math.cos(ang + 0.5), ey - hl * Math.sin(ang + 0.5)); x.stroke(); }
    }
    x.restore();
    info(layer, { hmax, vmax, dzmax, zmin, zmax });
  }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function info(layer, r) {
    const p = sim ? sim.prm : readPrm();
    let t = '—';
    if (sim) { if (sim.warm) t = `Estabilizando el flujo… ${S.fmt(sim.t, 0)} / ${p.warm} s`; else t = p.mode === 'evento' ? `${S.fmt(sim.tm / 3600, 1)} h de ${p.durH} h` : `${M.MONTHS[M.monthAt(sim)]} · día ${S.fmtInt(sim.tm / 86400)} de ${S.fmtInt(p.T / 86400)}`; }
    const v = sim ? M.volumes(sim) : { dep: 0, ero: 0, net: 0 };
    $('sInfo').innerHTML = `<b>${t}</b>Q entrada: ${S.fmt(sim ? sim.Q : NaN, 2)} m³/s${p.Qcapt > 0 && wd.capt >= 0 ? ` · captación: ${S.fmt(sim && sim.Qtaken, 2)} m³/s` : ''}<br>Depósito: ${S.fmtInt(v.dep)} m³ · Erosión: ${S.fmtInt(v.ero)} m³<br>Neto: <b style="display:inline;font-size:15px">${S.fmtInt(v.net)} m³</b>${sim && !sim.warm && sim.morfacEff ? ` · aceleración ×${S.fmtInt(sim.morfacEff)}` : ''}<br><span style="opacity:.75">${S.esc(wd.name)} · ${wd.nx}×${wd.ny} celdas de ${S.fmt(wd.dx, 2)} m</span>`;
    const ramps = { dz: [S.ramps.div, `−${S.fmt(r.dzmax, 2)} m`, 'Δz (erosión ← → depósito)', `+${S.fmt(r.dzmax, 2)} m`], h: [S.ramps.depth, '0', 'Tirante', `${S.fmt(r.hmax, 2)} m`], v: [S.ramps.vel, '0', 'Velocidad', `${S.fmt(r.vmax, 2)} m/s`], z: [S.ramps.terrain, `${S.fmt(r.zmin, 1)}`, 'Cota del lecho', `${S.fmt(r.zmax, 1)} m`] }[layer];
    $('sCb').innerHTML = `<div>${ramps[2]}</div><div class="grad" style="background:linear-gradient(90deg,${[0, .25, .5, .75, 1].map(t => 'rgb(' + ramps[0](t).map(Math.round).join(',') + ')').join(',')})"></div><div class="ends"><span>${ramps[1]}</span><span>${ramps[3]}</span></div><div style="margin-top:4px;opacity:.85"><span style="color:#2ee67a">■</span> entrada · <span style="color:#ff2d55">●</span> captación · <span style="color:#eceff1">■</span> estructura</div>`;
  }
  function charts() {
    if (!wd) return;
    const p = sim ? sim.prm : readPrm();
    if (p.mode === 'evento') S.lineChart($('scQ'), [{ name: 'Q', color: '#1f9ed1', pts: [[0, p.Qevent], [p.durH, p.Qevent]] }], { h: 130, xlab: 'horas', vline: sim ? sim.tm / 3600 : null, y0zero: true });
    else { const nm = p.nm || 12, m0 = p.m0 || 0; S.lineChart($('scQ'), [{ name: 'Q', color: '#1f9ed1', pts: Array.from({ length: nm }, (_, k) => p.Q[(m0 + k) % 12]).flatMap((q, i) => [[i * 365 / 12, q], [(i + 1) * 365 / 12, q]]) }], { h: 130, xlab: `días desde ${M.MONTHS[m0]}`, vline: sim && !sim.warm ? sim.tm / 86400 : null, y0zero: true }); }
    const ser = sim ? sim.series : [];
    const fx = p.mode === 'evento' ? 24 : 1;
    S.lineChart($('scV'), ser.length > 1 ? [{ name: 'Depósito', color: '#b5651d', pts: ser.map(s => [s.t * fx, s.dep]) }, { name: 'Erosión', color: '#2b8cbe', pts: ser.map(s => [s.t * fx, s.ero]) }, { name: 'Neto', color: '#2a1a1d', pts: ser.map(s => [s.t * fx, s.net]), dash: true }] : [{ name: 'Depósito', color: '#b5651d', pts: [[0, 0]] }], { h: 130, xlab: p.mode === 'evento' ? 'horas' : 'días', ylab: 'm³', y0zero: true });
    if (wd.profile) {
      const pts = line(wd.profile[0], wd.profile[1]);
      const d = (k) => k * wd.dx * Math.hypot(wd.profile[1][0] - wd.profile[0][0], wd.profile[1][1] - wd.profile[0][1]) / Math.max(1, pts.length - 1);
      const zz = pts.map(([r, c]) => r * wd.nx + c);
      S.lineChart($('scP'), [{ name: 'Lecho inicial', color: '#9aa8ad', pts: zz.map((i, k) => [d(k), wd.z0[i]]), dash: true }, { name: 'Lecho actual', color: '#8c510a', pts: zz.map((i, k) => [d(k), wd.z[i]]) }, { name: 'Agua', color: '#1f9ed1', pts: zz.map((i, k) => [d(k), wd.h[i] > 0.01 ? wd.z[i] + wd.h[i] : NaN]) }], { h: 130, xlab: 'distancia (m)', ylab: 'cota (m)' });
    } else $('scP').innerHTML = '<p class="small muted">Traza un perfil con «⟋ Perfil» (dos clics).</p>';
  }
  function toggleRec() {
    if (rec && rec.state === 'recording') { rec.stop(); return; }
    try {
      const stream = cv().captureStream(30);
      const mt = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
      rec = new MediaRecorder(stream, mt ? { mimeType: mt, videoBitsPerSecond: 6e6 } : undefined); recChunks = [];
      rec.ondataavailable = e => e.data.size && recChunks.push(e.data);
      rec.onstop = () => { $('sRec').classList.remove('on'); $('sRec').textContent = '● Grabar video'; S.download('simulacion_sedimentos.webm', new Blob(recChunks, { type: 'video/webm' })); };
      rec.start(500); $('sRec').classList.add('on'); $('sRec').textContent = '■ Detener video';
      S.toast('Grabando el visor. Pulsa «Detener video» o deja que termine la simulación.', 'info');
    } catch (e) { S.toast('Este navegador no permite grabar video.', 'err'); }
  }
  addEventListener('resize', () => { if (!$('simView').hidden && wd) { setupCanvas(); draw(); } });
})(window.SED);
