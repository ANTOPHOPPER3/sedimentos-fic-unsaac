/* Visor y controles de la simulación 2D */
'use strict';
(function (S) {
  const $ = S.$, M = S.Sim, G = S.G;
  const U = S.SimUI = {};
  let map, lyr, dom = null, wd = null, F = 1, sim = null, running = false, tool = null, pend = null, rec = null, recChunks = [], raf = 0;
  const cv = () => $('simCanvas');
  let K = 1, off = null;

  U._readPrm = () => readPrm(); U._setDomain = (d, q) => setDomain(d, q); U._dom = () => dom;
  U._dbg = () => sim && ({ tm: sim.tm, steps: sim.steps, dt: sim.dtLast, morfac: sim.prm.morfac, eff: sim.morfacEff, maxdz: sim.prm.maxdz, smooth: sim.prm.smooth, d50: sim.prm.d50, warm: sim.warm, N: sim.d.N });
  U.init = (m, l) => {
    map = m; lyr = l;
    const MN = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Setiembre', 'Octubre', 'Noviembre', 'Diciembre'];
    $('simM0').innerHTML = MN.map((m, i) => `<option value="${i}">${m}</option>`).join('');
    $('simNM').innerHTML = [1, 2, 3, 4, 6, 9, 12, 18, 24].map(n => `<option value="${n}" ${n === 12 ? 'selected' : ''}>${n} ${n === 1 ? 'mes' : 'meses'}${n === 12 ? ' (un año)' : n === 24 ? ' (dos años)' : ''}</option>`).join('');
    $('simM0').onchange = $('simNM').onchange = () => { if (wd) { stop(); build(); charts(); draw(); } };
    $('qMonths').innerHTML = M.MONTHS.map((n, i) => `<label class="fld"><span>${n}</span><input id="qm${i}" inputmode="decimal" value="${M.EXAMPLE_Q[i]}"></label>`).join('');
    $('simEx').onclick = () => {
      const d = M.example(), yc = x => Math.round(55 + 7 * Math.sin(2 * Math.PI * x / 200));
      d.obras = [S.Obras.apply(d, 'bocatoma', { Hb: 1.6, bc: 1.0, Lc: 12, dc: 0.3, bg: 3, gate: 'abierta', side: 'izquierda', Hm: 1.2, Lu: 10, Qt: 2.5 }, [[yc(169) - 16, 169], [yc(169) + 16, 169]])];
      d.z.set(d.z0); setDomain(d); $('qNote').textContent = 'Caudales de ejemplo (m³/s). Reemplázalos por los de tu estación o estudio.'; };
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
    const setTool = (t) => { tool = t; pend = null; obraPts = []; document.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x.dataset.tool === tool)); $('sObra').classList.toggle('on', tool === 'obra'); if (S.V3._su && S.V3._su() && S.V3._su().ctl) S.V3._su().ctl.enabled = !tool; };
    document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => setTool(tool === b.dataset.tool ? null : b.dataset.tool));
    $('sObra').onclick = async () => { if (running) stop(); const o = await S.Obras.dialog(); if (!o) return; obra = o; setTool('obra'); S.toast(S.Obras.TYPES[o.type].hint + (is3D ? ' (sobre el modelo 3D).' : '.'), 'info', 7000); };
    $('sUndo').onclick = () => { if (!dom || !S.Obras.undo(dom)) { S.toast('No hay obras para deshacer.', 'warn'); return; } stop(); dom._v = (dom._v || 0) + 1; build(); draw(); charts(); S.toast('Se quitó la última obra.', 'ok'); };
    $('sim3d').addEventListener('pointerdown', e => { if (!tool || tool === 'struct' || tool === 'erase') return; const rc = S.V3.pick && S.V3.pick(e); if (rc) actCell(rc[0], rc[1], true); });
    const c = cv();
    c.addEventListener('pointerdown', e => { if (!tool) return; c.setPointerCapture(e.pointerId); act(e, true); });
    c.addEventListener('pointermove', e => { if (tool && e.buttons && (tool === 'struct' || tool === 'erase')) act(e, false); });
    $('sCutB').onclick = () => { const h = !$('sCutP').hidden; $('sCutP').hidden = h; $('sCutB').classList.toggle('on', !h); cutChart(); };
    $('sCutX').onclick = () => { $('sCutP').hidden = true; $('sCutB').classList.remove('on'); cutChart(); };
    $('sCutL').onclick = () => { if (dom) { dom.cut = null; dom.cutKind = null; U._life.on = false; $('sLife').classList.remove('on'); cutChart(); } };
    $('sLife').onclick = () => { U._life.on = !U._life.on; $('sLife').classList.toggle('on', U._life.on); if (U._life.timer) { clearInterval(U._life.timer); U._life.timer = 0; } $('sCutP').hidden = false; $('sCutB').classList.add('on'); if (U._life.on) { dom._life = null; lifeChart(); } else cutChart(); };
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
    // celdas de cálculo finas (2–6 m) aunque el DEM sea más grueso: así una bocatoma o un muro sí caben en la grilla
    const cs = G.cellSizeM(src), wM = (box.c1 - box.c0 + 1) * cs, hM = (box.r1 - box.r0 + 1) * cs;
    const d = M.fromGrid(src, box, Math.min(cs, Math.max(2, Math.sqrt(wM * hM / 40000))));
    d.demRes = cs;
    setDomain(d);
    S.toast(`Tramo listo: ${d.nx} × ${d.ny} celdas de ${S.fmt(d.dx, 2)} m. Marca la entrada de caudal y la estructura en el visor.`, 'ok', 8000);
  };
  function setDomain(d, quiet) {
    dom = d; sim = null; bg = null; $('simCfg').hidden = false; S.Bati && S.Bati.onDomain(d);
    const nb = S.num($('nBed').value, 0.04); for (let i = 0; i < d.N; i++) if (!d.struct[i]) d.nman[i] = nb;
    if (quiet) return;
    S.toast(d.name + ': configura los datos y pulsa «Abrir visor y simular».', 'info');
    $('openSim').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  function readPrm() {
    const mode = document.querySelector('input[name=simMode]:checked').value;
    const Q = M.MONTHS.map((_, i) => Math.max(0, S.num($('qm' + i).value, 0)));
    return {
      mode, Q, m0: +$('simM0').value, nm: +$('simNM').value, Qevent: S.num($('qEv').value, 10), durH: S.num($('qEvH').value, 24), Qcapt: S.num($('qCapt').value, 0),
      nBed: S.num($('nBed').value, 0.04), nStr: S.num($('nStr').value, 0.015), d50: S.num($('d50').value, 20), rhos: S.num($('rhos').value, 2650), por: S.num($('por').value, 0.4),
      thc: S.num($('thc').value, 0.047), alpha: S.num($('alpha').value, 8), maxEro: S.num($('maxEro').value, 1.5), sedIn: $('sedIn').value, Gyear: S.num($('gYear').value, 0), bedFrac: S.clamp(S.num($('bedFrac').value, 15), 0, 100) / 100,
      morfacUser: S.num($('morfac').value), S0: S.num($('s0').value, 0.0035), warm: S.num($('warm').value, 900), maxdz: S.num($('maxdz').value, 0.02), sediment: true, repose: 32
    };
  }
  let base = null;
  function build() {
    if (!dom) return;
    if (!base) base = { z: dom.z0.slice(), struct: dom.struct.slice(), zfix: dom.zfix.slice() };
    dom.z.set(dom.z0); dom.h.fill(0); if (dom.hInit) dom.h.set(dom.hInit); dom.qx.fill(0); dom.qy.fill(0); dom.ux.fill(0); dom.uy.fill(0);
    const p = readPrm();
    for (let i = 0; i < dom.N; i++) { dom.nman[i] = dom.struct[i] ? p.nStr : p.nBed; if (dom.struct[i]) dom.zfix[i] = dom.z0[i]; }
    p.T = p.mode === 'evento' ? p.durH * 3600 : M.daysOf(p.m0, p.nm) * 86400;
    p.morfac = 1;
    const res = $('simRes').value;
    F = res === 'orig' ? 1 : Math.max(1, p.mode === 'anual' ? Math.round(Math.sqrt(dom.N / 3000)) : Math.ceil(Math.sqrt(dom.N / 40000)));
    // con obras, la celda de cálculo no pasa de 6 m (si no, muros y barraje se pierden al engrosar)
    if (dom.obras && dom.obras.length) F = Math.min(F, Math.max(1, Math.floor(6 / dom.dx + 1e-9)));
    wd = M.coarsen(dom, F);
    p.smooth = 1;
    sim = M.create(wd, p); sim.nextSer = 0;
    if (is3D && S.V3) { S.V3.simMount($('sim3d'), wd); S.V3._su().redraw = () => { if (!running) draw(); }; }
    if (!dom.inflow.length) S.toast('Marca la entrada de caudal con la herramienta «↦ Entrada» (dos clics a lo ancho del río, en el borde de aguas arriba).', 'warn', 9000);
  }
  function openViewer() {
    if (!dom) { S.toast('Elige primero la zona a simular.', 'warn'); return; }
    base = null; build();
    $('simView').hidden = false;
    if (dom.obras && dom.obras.length && wd.N > 16000) S.toast(`Con la obra, el cálculo usa celdas de ${S.fmt(wd.dx, 1)} m (${wd.nx}×${wd.ny}) y tomará varios minutos. Para la sustentación conviene un tramo de 200 a 400 m alrededor de la obra.`, 'info', 12000);
    else if (dom.demRes > 12 && dom.obras && dom.obras.length) S.toast(`El DEM tiene celdas de ${S.fmt(dom.demRes, 0)} m: las riberas se ven suavizadas. ${dom.bathy ? 'El cauce se completó ' + (dom.bathy.mode === 'auto' ? 'automáticamente' : 'con tu batimetría') + '. ' : ''}Si tienes topografía de campo o un DEM de dron, súbelos para más detalle.`, 'warn', 12000);
    else if (F > 1) S.toast(`Para recorrer el año completo se calcula con celdas de ${S.fmt(wd.dx, 1)} m (${wd.nx}×${wd.ny}). Puedes cambiarlo en «Resolución de cálculo».`, 'info', 8000); tool = null; document.querySelectorAll('[data-tool]').forEach(x => x.classList.remove('on'));
    setupCanvas(); draw(); charts();
    if (!is3D && window.WebGLRenderingContext) { $('sLayer').value = 'real'; toggle3D(); }
  }
  function setupCanvas() {
    const c = cv(), bb = c.parentElement.getBoundingClientRect();
    if (bb.width < 40 || bb.height < 40) { requestAnimationFrame(() => { setupCanvas(); draw(); }); return; }
    // ocupa todo el espacio disponible conservando la proporción; resolución interna = tamaño en pantalla × densidad de píxeles
    let hs = document.querySelector('.shead').offsetHeight || 0;
    const full = Math.min((bb.width - 24) / wd.nx, (bb.height - 20) / wd.ny), side = (bb.width - wd.nx * full) / 2;
    const sideW = Math.max($('sInfo').offsetWidth, $('sCb').offsetWidth) + 20;
    if (side >= sideW) hs = 0; // los paneles caben a los lados: el tramo usa toda la altura
    c.parentElement.style.paddingTop = (hs ? hs + 4 : 8) + 'px';
    const sc = Math.min((bb.width - 24) / wd.nx, (bb.height - 20 - hs) / wd.ny), dw = wd.nx * sc, dh = wd.ny * sc, dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(1, Math.round(dw * dpr)); c.height = Math.max(1, Math.round(dh * dpr)); c.style.width = dw + 'px'; c.style.height = dh + 'px';
    K = c.width / wd.nx;
    off = document.createElement('canvas'); off.width = wd.nx; off.height = wd.ny;
  }
  function cellOf(e) { const r = cv().getBoundingClientRect(); return [Math.floor((e.clientY - r.top) / r.height * wd.ny), Math.floor((e.clientX - r.left) / r.width * wd.nx)]; }
  function line(a, b) { const out = []; let r0 = Math.round(a[0]), c0 = Math.round(a[1]); const r1 = Math.round(b[0]), c1 = Math.round(b[1]); const dr = Math.abs(r1 - r0), dc = Math.abs(c1 - c0), sr = r0 < r1 ? 1 : -1, sc = c0 < c1 ? 1 : -1; let err = dc - dr; while (true) { out.push([r0, c0]); if (r0 === r1 && c0 === c1) break; const e2 = 2 * err; if (e2 > -dr) { err -= dr; c0 += sc; } if (e2 < dc) { err += dc; r0 += sr; } } return out; }
  let obra = null, obraPts = [];
  function act(e, down) { const [r0, c0] = cellOf(e); actCell(r0, c0, down); }
  function actCell(r0, c0, down) {
    if (running && tool !== 'cut' && tool !== 'profile') stop();
    if (r0 < 0 || c0 < 0 || r0 >= wd.ny || c0 >= wd.nx) return;
    const r = Math.min(dom.ny - 1, Math.floor((r0 + 0.5) * F)), c = Math.min(dom.nx - 1, Math.floor((c0 + 0.5) * F));
    const p = readPrm();
    if (tool === 'struct' || tool === 'erase') {
      const R = Math.max(1, Math.round(F * 1.2));
      for (let a = -R; a <= R; a++) for (let b = -R; b <= R; b++) { const rr = r + a, cc = c + b; if (rr < 0 || cc < 0 || rr >= dom.ny || cc >= dom.nx) continue; const i = rr * dom.nx + cc;
        if (tool === 'struct') { dom.struct[i] = 1; dom.zfix[i] = dom.z0[i]; dom.nman[i] = p.nStr; } else { dom.struct[i] = 0; dom.zfix[i] = -1e9; dom.nman[i] = p.nBed; } }
      dom._v = (dom._v || 0) + 1; build(); draw(); return;
    }
    if (!down) return;
    if (tool === 'obra' && obra) {
      obraPts.push([Math.min(dom.ny - 1, (r0 + 0.5) * F - 0.5), Math.min(dom.nx - 1, (c0 + 0.5) * F - 0.5)]);
      const need = S.Obras.TYPES[obra.type].clicks;
      if (obraPts.length < need) { pend = [r0, c0]; draw(); S.toast('Ahora el segundo punto.', 'info', 3000); return; }
      const ob = S.Obras.apply(dom, obra.type, obra.prm, obraPts, p.nStr); (dom.obras = dom.obras || []).push(ob);
      if (obra.type === 'bocatoma' && obra.prm.Qt >= 0) $('qCapt').value = obra.prm.Qt;
      const nm = S.Obras.TYPES[obra.type].name; if (ob.type === 'bocatoma' && ob.tied === false) S.toast('Ojo: a un lado no se encontró ladera más alta que la corona de los muros dentro de 60 m; el agua podría rodear el muro. Ubica el eje donde el cauce esté encajonado.', 'warn', 12000); obra = null; obraPts = []; pend = null; tool = null; $('sObra').classList.remove('on'); if (S.V3._su && S.V3._su() && S.V3._su().ctl) S.V3._su().ctl.enabled = true;
      dom._v = (dom._v || 0) + 1; build(); draw(); charts(); S.toast(`${nm} agregada. Puedes deshacerla con «↶ Deshacer obra».`, 'ok'); return;
    }
    if (tool === 'capt') { dom.capt = r * dom.nx + c; build(); draw(); return; }
    if (!pend) { pend = [r0, c0]; draw(); return; }
    const P0 = [Math.floor((pend[0] + 0.5) * F), Math.floor((pend[1] + 0.5) * F)];
    const pts = line(P0, [r, c]);
    if (tool === 'inflow') { dom.inflow = pts.map(([a, b]) => a * dom.nx + b).filter(i => !dom.wall[i]); }
    // perfil y corte no cambian el cálculo: no se reinicia la simulación
    if (tool === 'profile') { dom.profile = [P0, [r, c]]; wd.profile = dom.profile.map(([a, b]) => [Math.min(wd.ny - 1, Math.floor(a / F)), Math.min(wd.nx - 1, Math.floor(b / F))]); pend = null; draw(); charts(); return; }
    if (tool === 'cut') { pend = null; dom.cut = [P0, [r, c]]; dom.cutKind = 'user'; $('sCutP').hidden = false; $('sCutB').classList.add('on'); tool = null; document.querySelectorAll('[data-tool]').forEach(x => x.classList.remove('on')); if (S.V3._su && S.V3._su() && S.V3._su().ctl) S.V3._su().ctl.enabled = true; draw(); cutChart(); return; }
    pend = null; build(); draw(); charts();
  }
  let is3D = false;
  async function toggle3D() {
    if (!wd) return;
    is3D = !is3D; $('s3d').classList.toggle('on', is3D); $('s3d').textContent = is3D ? '▦ Vista 2D' : '▲ Vista 3D';
    $('simCanvas').hidden = is3D; $('sim3d').hidden = !is3D;
    if (is3D) {
      try { S.busy('Preparando la vista 3D…'); await S.need('three.min.js'); await S.need('OrbitControls.js'); } catch (e) { S.toast(e.message, 'err'); is3D = false; return; } finally { S.busy(null); }
      S.V3.simMount($('sim3d'), wd); S.V3._su().redraw = () => { if (!running) draw(); }; draw();
    } else S.V3.simUnmount();
  }
  function play() {
    if (!wd.inflow.length) { S.toast('Falta la entrada de caudal: usa «↦ Entrada».', 'warn'); return; }
    if (!sim || sim.done) build();
    running = true; $('sPlay').textContent = '❚❚ Pausar'; tool = null; document.querySelectorAll('[data-tool]').forEach(x => x.classList.remove('on'));
    let lastDraw = 0, lastChart = 0, pace = null, win = null, rLow = null;
    const loop = (ts) => {
      if (!running) return; U._frames = (U._frames || 0) + 1;
      const p = sim.prm, t0 = performance.now(), sp = +$('sSpeed').value, n = Math.max(200, sp * 4);
      // ritmo parejo: cada mes (o cada hora de la crecida) dura lo mismo en pantalla, aunque en estiaje el cálculo avance más rápido
      const dur = sp <= 10 ? 180 : sp <= 40 ? 90 : 40;
      // la época de lluvias exige más cálculo: el estiaje no corre más de 1.5 veces lo que se logró en lluvias (ritmo casi parejo todo el año)
      if (!sim.warm) { if (!win) win = { w: t0, tm: sim.tm, lag: true }; else if (t0 - win.w > 2000) { const r = (sim.tm - win.tm) / ((t0 - win.w) / 1000); if (win.lag && r > 0 && t0 - win.w < 4000) rLow = rLow == null ? r : 0.6 * rLow + 0.4 * r; win = { w: t0, tm: sim.tm, lag: true }; } }
      const rate = Math.min(p.T / dur, rLow != null ? 1.5 * rLow : Infinity);
      if (!sim.warm && (!pace || pace.sp !== sp)) pace = { sp, w: t0, tm: sim.tm };
      if (pace && sim.tm < pace.tm + rate * (t0 - pace.w) / 1000 - rate * 0.25) pace = { sp, w: t0 - 250, tm: sim.tm }; // si el cálculo va atrasado no se acumula ventaja (evita saltos después)
      const tmMax = pace ? pace.tm + rate * (t0 - pace.w) / 1000 : Infinity;
      for (let k = 0; k < n; k++) {
        if (!sim.warm && sim.tm >= tmMax) { if (win) win.lag = false; break; }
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
    // relieve sombreado a alta resolución: la cota se interpola de forma bilineal entre celdas, así el fondo se ve nítido y continuo
    const { nx, ny } = dom, z0 = new Float32Array(dom.N); // relieve suavizado (3×3) para que el sombreado no muestre ruido de celda
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { let sm = 0, w = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= ny || cc >= nx) continue; const j = rr * nx + cc; if (dom.wall[j]) continue; const k = (dr ? 1 : 2) * (dc ? 1 : 2); sm += dom.z0[j] * k; w += k; } z0[r * nx + c] = w ? sm / w : dom.z0[r * nx + c]; }
    const Ux = Math.max(1, Math.min(8, Math.ceil((cv().width || nx) / nx))), W = nx * Ux, H = ny * Ux;
    bg = document.createElement('canvas'); bg.width = W; bg.height = H; bg._U = Ux;
    const ctx = bg.getContext('2d'), im = ctx.createImageData(W, H), px = im.data;
    let zmin = Infinity, zmax = -Infinity; for (let i = 0; i < dom.N; i++) if (!dom.wall[i]) { if (z0[i] < zmin) zmin = z0[i]; if (z0[i] > zmax) zmax = z0[i]; }
    const zat = (fx, fy) => { fx = S.clamp(fx, 0, nx - 1.001); fy = S.clamp(fy, 0, ny - 1.001); const c0 = fx | 0, r0 = fy | 0, a = fx - c0, b = fy - r0, i = r0 * nx + c0; return z0[i] * (1 - a) * (1 - b) + z0[i + 1] * a * (1 - b) + z0[i + nx] * (1 - a) * b + z0[i + nx + 1] * a * b; };
    const d = 1 / Ux, cs = dom.dx / Ux, alongX = nx >= ny, cmin = new Float32Array(alongX ? nx : ny).fill(Infinity);
    for (let i = 0; i < dom.N; i++) if (!dom.wall[i]) { const k = alongX ? i % nx : (i / nx) | 0; if (z0[i] < cmin[k]) cmin[k] = z0[i]; }
    const thr = Math.max(0.8, (zmax - zmin) * 0.22);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / Ux - 0.5, fy = (y + 0.5) / Ux - 0.5, ci = Math.min(nx - 1, Math.max(0, Math.round(fx))), ri = Math.min(ny - 1, Math.max(0, Math.round(fy))), i = ri * nx + ci, o = (y * W + x) * 4;
      if (dom.wall[i]) { px[o] = 40; px[o + 1] = 30; px[o + 2] = 32; px[o + 3] = 255; continue; }
      const zc = zat(fx, fy), dzdx = (zat(fx + d, fy) - zat(fx - d, fy)) / (2 * cs) * 2.5, dzdy = (zat(fx, fy + d) - zat(fx, fy - d)) / (2 * cs) * 2.5;
      let hs = (1 - 0.70711 * (dzdx - dzdy)) / Math.sqrt(1 + dzdx * dzdx + dzdy * dzdy); hs = S.clamp(hs * 0.85 + 0.1, 0, 1);
      // colores naturales: lecho de grava en el fondo, pasto en la ribera alta, roca en taludes fuertes
      const hb = zc - (alongX ? cmin[ci] : cmin[ri]), up = S.clamp((hb - thr * 0.35) / (thr * 0.8), 0, 1), nn = (Math.sin(x * 0.7) * Math.cos(y * 0.9) + Math.sin(x * 0.23 + y * 0.31)) * 0.25 + 0.5;
      let col = mix(mix([118, 108, 94], [150, 140, 122], nn), mix(mix([118, 124, 70], [156, 148, 92], nn), [170, 154, 108], S.clamp((hb - thr * 1.6) / (thr * 2), 0, 0.5)), up);
      const slp = Math.hypot(dzdx, dzdy) / 2.5; if (slp > 0.5) col = mix(col, [128, 122, 114], S.clamp((slp - 0.5) * 1.5, 0, 0.8));
      col = col.map(v => v * (0.55 + 0.55 * hs));
      if (dom.struct[i]) col = [226, 228, 231].map(v => v * (0.78 + 0.28 * hs));
      px[o] = col[0]; px[o + 1] = col[1]; px[o + 2] = col[2]; px[o + 3] = 255;
    }
    ctx.putImageData(im, 0, 0);
  }
  // campos para mostrar: sin charcos aislados, sin picos y suavizados (la orilla se ve continua, como en un visor CFD)
  function dispFields() {
    const { nx, ny, N } = wd, h = new Float32Array(N), v = new Float32Array(N), comp = new Int32Array(N).fill(-1), q = new Int32Array(N);
    for (let i = 0; i < N; i++) if (!wd.wall[i]) { h[i] = wd.h[i]; v[i] = Math.hypot(wd.ux[i], wd.uy[i]); }
    const sizes = [], inflow = new Set(wd.inflow); let big = 0; const keep = new Set();
    for (let i0 = 0; i0 < N; i0++) {
      if (comp[i0] >= 0 || h[i0] <= 0.03) continue;
      const k = sizes.length; let qa = 0, qb = 0, n = 0, hasIn = false; q[qb++] = i0; comp[i0] = k;
      while (qa < qb) { const i = q[qa++]; n++; if (inflow.has(i)) hasIn = true; const r = (i / nx) | 0, c = i - r * nx;
        if (c > 0 && comp[i - 1] < 0 && h[i - 1] > 0.03) { comp[i - 1] = k; q[qb++] = i - 1; } if (c < nx - 1 && comp[i + 1] < 0 && h[i + 1] > 0.03) { comp[i + 1] = k; q[qb++] = i + 1; }
        if (r > 0 && comp[i - nx] < 0 && h[i - nx] > 0.03) { comp[i - nx] = k; q[qb++] = i - nx; } if (r < ny - 1 && comp[i + nx] < 0 && h[i + nx] > 0.03) { comp[i + nx] = k; q[qb++] = i + nx; } }
      sizes.push(n); if (n > big) big = n; if (hasIn) keep.add(k);
    }
    sizes.forEach((n, k) => { if (n >= Math.max(6, big * 0.06)) keep.add(k); });
    for (let i = 0; i < N; i++) if (comp[i] < 0 || !keep.has(comp[i])) { h[i] = 0; v[i] = 0; }
    // recorta picos: tirante y velocidad al percentil 99 de las celdas mojadas
    const wh = [], wv = []; for (let i = 0; i < N; i++) if (h[i] > 0.03) { wh.push(h[i]); wv.push(v[i]); }
    if (wh.length > 10) { wh.sort((a, b) => a - b); wv.sort((a, b) => a - b); const hc = wh[Math.floor(wh.length * 0.99)], vc = wv[Math.floor(wv.length * 0.99)]; for (let i = 0; i < N; i++) { if (h[i] > hc) h[i] = hc; if (v[i] > vc) v[i] = vc; } }
    // dos pasadas de suavizado 3×3 (sin mezclar con las paredes)
    const blur = A => { const B = new Float32Array(N); for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { const i = r * nx + c; if (wd.wall[i]) continue; let s = 0, w = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const rr = r + dr, cc = c + dc; if (rr < 0 || cc < 0 || rr >= ny || cc >= nx) continue; const j = rr * nx + cc; if (wd.wall[j] || h[j] <= 0.03) continue; const k = (dr ? 1 : 2) * (dc ? 1 : 2); s += A[j] * k; w += k; } B[i] = w ? s / w : A[i]; } return B; };
    let hs = blur(blur(h)), vs = blur(blur(v));
    // donde el agua real es profunda se conserva el valor original (el suavizado solo afina la orilla)
    // el suavizado nunca pone agua donde el cálculo no la tiene (p. ej., detrás de un muro)
    for (let i = 0; i < N; i++) if (h[i] <= 0.03) { hs[i] = 0; vs[i] = 0; }
    for (let i = 0; i < N; i++) if (h[i] > 0.15) { hs[i] = 0.5 * hs[i] + 0.5 * h[i]; vs[i] = 0.5 * vs[i] + 0.5 * v[i]; }
    return { h: hs, v: vs };
  }
  function draw() {
    if (!wd || !off) return;
    if (!bg || bg._nx !== dom.nx || bg._v !== dom._v || bg._U !== Math.max(1, Math.min(8, Math.ceil(cv().width / dom.nx)))) { makeBg(); bg._v = dom._v; bg._nx = dom.nx; }
    const { nx, ny, z, h, z0 } = wd, ctx = off.getContext('2d');
    const layer = $('sLayer').value;
    const D = dispFields();
    let zmin = Infinity, zmax = -Infinity, hmax = 0.05, vmax = 0.2, dzmax = 0.05;
    for (let i = 0; i < wd.N; i++) { if (wd.wall[i]) continue; if (z[i] < zmin) zmin = z[i]; if (z[i] > zmax) zmax = z[i]; if (D.h[i] > hmax) hmax = D.h[i]; if (D.h[i] > 0.03 && D.v[i] > vmax) vmax = D.v[i]; const d = Math.abs(z[i] - z0[i]); if (d > dzmax) dzmax = d; }
    const colOf = (i, hh, vv, zz, dz) => {
      const wet = (t => t * t * (3 - 2 * t))(S.clamp((hh - 0.012) / 0.07, 0, 1));
      if (layer === 'real') { if (dz > 0.01) return [mix([204, 178, 124], [110, 160, 175], wet * 0.55), Math.min(0.9, 0.35 + dz / dzmax)]; if (dz < -0.01 && wet < 0.3) return [[86, 74, 64], Math.min(0.8, -dz / dzmax)]; if (wet > 0) { const f = S.clamp((vv / vmax - 0.55) / 0.35, 0, 1); return [mix(mix([120, 176, 186], [30, 86, 112], S.clamp(hh / 1.6, 0, 1)), [240, 246, 248], f * 0.85), 0.8 * wet]; } return null; }
      if (layer === 'h') return wet > 0 ? [S.ramps.depth(hh / hmax), 0.82 * wet] : null;
      if (layer === 'v') return wet > 0 ? [S.ramps.vel(vv / vmax), 0.85 * wet] : null;
      if (layer === 'z') return [S.ramps.terrain((zz - zmin) / (zmax - zmin || 1)), 0.75];
      const ad = Math.abs(dz), fd = S.clamp((ad - 0.002) / 0.02, 0, 1);
      if (ad > 0.002) { const c = S.ramps.div(0.5 + dz / (2 * dzmax)), al = Math.min(0.92, 0.25 + ad / dzmax * 1.4) * fd; return wet > 0 && al < 0.5 ? [mix([110, 170, 214], c, fd), Math.max(al, 0.45 * wet)] : [c, al]; }
      if (wet > 0) return [[110, 170, 214], Math.min(0.55, 0.2 + hh / hmax * 0.5) * wet];
      return null;
    };
    if (is3D) {
      S.V3.simUpdate(wd, layer, { hmax, vmax, dzmax, zmin, zmax, sedOn: (sim ? sim.prm : readPrm()).sedIn === 'gavrilovic', running }, D);
    } else {
      // capa de resultados a resolución de pantalla, con interpolación bilineal de los valores (no de los colores): bordes suaves y continuos
      const RW = Math.max(nx, Math.min(cv().width, 1100)), RH = Math.max(ny, Math.round(RW * ny / nx));
      if (off.width !== RW || off.height !== RH) { off.width = RW; off.height = RH; }
      const im2 = ctx.createImageData(RW, RH), q = im2.data, sp = new Float32Array(wd.N);
      sp.set(D.v);
      for (let y = 0; y < RH; y++) {
        const fy = S.clamp((y + 0.5) * ny / RH - 0.5, 0, ny - 1.001), r0 = fy | 0, b = fy - r0;
        for (let xx = 0; xx < RW; xx++) {
          const fx = S.clamp((xx + 0.5) * nx / RW - 0.5, 0, nx - 1.001), c0 = fx | 0, a = fx - c0, i = r0 * nx + c0, o = (y * RW + xx) * 4;
          const ni = (b < 0.5 ? r0 : r0 + 1) * nx + (a < 0.5 ? c0 : c0 + 1);
          const w00 = wd.wall[i] ? 0 : (1 - a) * (1 - b), w10 = wd.wall[i + 1] ? 0 : a * (1 - b), w01 = wd.wall[i + nx] ? 0 : (1 - a) * b, w11 = wd.wall[i + nx + 1] ? 0 : a * b, ws = w00 + w10 + w01 + w11; if (ws < 0.35) { q[o + 3] = 0; continue; }
          const L = A => (A[i] * w00 + A[i + 1] * w10 + A[i + nx] * w01 + A[i + nx + 1] * w11) / ws;
          const zz = L(z), hh = L(D.h), r = colOf(ni, hh, L(sp), zz, zz - L(z0));
          if (r) { q[o] = r[0][0]; q[o + 1] = r[0][1]; q[o + 2] = r[0][2]; q[o + 3] = 255 * r[1] * Math.min(1, (ws - 0.35) / 0.4); } else q[o + 3] = 0;
        }
      }
      ctx.putImageData(im2, 0, 0);
    }
    const c = cv(), x = c.getContext('2d');
    x.imageSmoothingEnabled = true; x.imageSmoothingQuality = 'high';
    x.drawImage(bg, 0, 0, c.width, c.height);
    x.drawImage(off, 0, 0, c.width, c.height);
    // granos de sedimento que entran y viajan con la corriente (vista 2D)
    if ((layer === 'real' || layer === 'dz') && (sim ? sim.prm : readPrm()).sedIn === 'gavrilovic' && wd.inflow.length) {
      const P = U.P2 || (U.P2 = { n: 700, x: new Float32Array(700), y: new Float32Array(700), s: new Float32Array(700), a: new Uint8Array(700) }), cells = wd.inBand && wd.inBand.length ? wd.inBand : wd.inflow;
      const sm = (A, fx, fy) => { fx = S.clamp(fx, 0, nx - 1.001); fy = S.clamp(fy, 0, ny - 1.001); const c0 = fx | 0, r0 = fy | 0, a = fx - c0, b = fy - r0, i = r0 * nx + c0; return A[i] * (1 - a) * (1 - b) + A[i + 1] * a * (1 - b) + A[i + nx] * (1 - a) * b + A[i + nx + 1] * a * b; };
      let spawn = running ? 14 : 0; x.save(); x.scale(K, K);
      for (let k = 0; k < P.n; k++) {
        if (!P.a[k]) { if (!spawn) continue; const i = cells[(Math.random() * cells.length) | 0]; P.x[k] = i % nx + Math.random() - 0.5; P.y[k] = ((i / nx) | 0) + Math.random() - 0.5; P.s[k] = 0; P.a[k] = 1; spawn--; }
        if (running) { const u = sm(wd.ux, P.x[k], P.y[k]), v = sm(wd.uy, P.x[k], P.y[k]), hh = sm(D.h, P.x[k], P.y[k]), sp = Math.hypot(u, v); if (hh < 0.03 || sp < 0.35) P.s[k] += 0.03; else { P.x[k] += u * 0.35 + (Math.random() - 0.5) * 0.25; P.y[k] += v * 0.35 + (Math.random() - 0.5) * 0.25; } }
        if (P.s[k] > 1 || P.x[k] < 0 || P.y[k] < 0 || P.x[k] > nx - 1 || P.y[k] > ny - 1) { P.a[k] = 0; continue; }
        const f = 1 - P.s[k]; x.fillStyle = `rgba(${150 + 60 * f | 0},${110 + 50 * f | 0},${60 + 30 * f | 0},${0.55 + 0.4 * f})`; x.beginPath(); x.arc(P.x[k] + 0.5, P.y[k] + 0.5, Math.max(0.16, 2.2 / K), 0, 7); x.fill();
      }
      x.restore();
    }
    x.save(); x.scale(K, K); x.lineWidth = 1.6 / K;
    // entrada, captación, perfil
    x.fillStyle = '#2ee67a'; wd.inflow.forEach(i => { const r = (i / nx) | 0, cc = i - r * nx; x.fillRect(cc, r, 1, 1); });
    if (wd.capt >= 0) { const r = (wd.capt / nx) | 0, cc = wd.capt - r * nx; x.fillStyle = '#ff2d55'; x.strokeStyle = '#fff'; x.beginPath(); x.arc(cc + 0.5, r + 0.5, Math.max(0.6, 7 / K), 0, 7); x.fill(); x.lineWidth = 2 / K; x.stroke(); }
    if (wd.profile) { x.strokeStyle = '#ffd54a'; x.setLineDash([4 / K, 3 / K]); x.lineWidth = 2 / K; x.beginPath(); x.moveTo(wd.profile[0][1] + .5, wd.profile[0][0] + .5); x.lineTo(wd.profile[1][1] + .5, wd.profile[1][0] + .5); x.stroke(); x.setLineDash([]); }
    if (pend) { x.fillStyle = '#ffd54a'; x.beginPath(); x.arc(pend[1] + .5, pend[0] + .5, 5 / K, 0, 7); x.fill(); }
    // flechas de velocidad
    if (layer === 'v' || layer === 'h') {
      const stp = Math.max(2, Math.round(Math.min(nx, ny) / 18)); x.strokeStyle = '#ffffffd9'; x.lineWidth = 1.4 / K;
      for (let r = stp / 2 | 0; r < ny; r += stp) for (let cc = stp / 2 | 0; cc < nx; cc += stp) { const i = r * nx + cc; if (D.h[i] < 0.08) continue; const u = wd.ux[i], v = wd.uy[i], s = Math.hypot(u, v); if (s < 0.05) continue; const L = stp * 0.85 * Math.min(1, s / vmax); const ex = cc + .5 + u / s * L, ey = r + .5 + v / s * L; x.beginPath(); x.moveTo(cc + .5, r + .5); x.lineTo(ex, ey); const ang = Math.atan2(v, u), hl = Math.min(L * 0.4, stp * 0.3); x.lineTo(ex - hl * Math.cos(ang - 0.5), ey - hl * Math.sin(ang - 0.5)); x.moveTo(ex, ey); x.lineTo(ex - hl * Math.cos(ang + 0.5), ey - hl * Math.sin(ang + 0.5)); x.stroke(); }
    }
    x.restore();
    info(layer, { hmax, vmax, dzmax, zmin, zmax });
  }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  function info(layer, r) {
    const p = sim ? sim.prm : readPrm();
    let t = '—';
    if (sim) { if (sim.warm) t = `Estabilizando el flujo… ${S.fmt(sim.t, 0)} / ${p.warm} s`; else t = p.mode === 'evento' ? `${S.fmt(sim.tm / 3600, 1)} h de ${p.durH} h` : (c => `${c.dom} ${M.MONTHS[c.m]} · día ${c.day} de ${S.fmtInt(p.T / 86400)}`)(M.cal(sim)); }
    const v = sim ? M.volumes(sim) : { dep: 0, ero: 0, net: 0 };
    $('sInfo').innerHTML = `<b>${t}</b>Q entrada: ${S.fmt(sim ? sim.Q : NaN, 2)} m³/s${p.Qcapt > 0 && wd.capt >= 0 ? ` · captación: ${S.fmt(sim && sim.Qtaken, 2)} m³/s` : ''}<br>Depósito: ${S.fmtInt(v.dep)} m³ · Erosión: ${S.fmtInt(v.ero)} m³<br>Neto: <b style="display:inline;font-size:15px">${S.fmtInt(v.net)} m³</b>${sim && !sim.warm && sim.morfacEff ? ` · aceleración ×${S.fmtInt(sim.morfacEff)}` : ''}<br><span style="opacity:.75">${S.esc(wd.name)} · ${wd.nx}×${wd.ny} celdas de ${S.fmt(wd.dx, 2)} m</span>`;
    if (layer === 'real') { $('sCb').innerHTML = `<div>Vista realista</div><div style="display:grid;grid-template-columns:14px 1fr;gap:3px 6px;align-items:center;margin-top:4px"><i style="width:14px;height:10px;border-radius:3px;background:linear-gradient(90deg,#78b0ba,#1e5670)"></i>agua (somera → profunda)<i style="width:14px;height:10px;border-radius:3px;background:#f0f6f8"></i>espuma: corriente rápida<i style="width:14px;height:10px;border-radius:3px;background:#ccb27c"></i>sedimento depositado<i style="width:14px;height:10px;border-radius:3px;background:#564a40"></i>socavación<i style="width:14px;height:10px;border-radius:50%;background:#c89a56"></i>granos en movimiento<i style="width:14px;height:10px;border-radius:3px;background:#5c7c3a"></i>ribera con vegetación</div><div style="margin-top:4px;opacity:.85"><span style="color:#2ee67a">■</span> entrada · <span style="color:#ff2d55">●</span> captación</div>`; return; }
    const ramps = { dz: [S.ramps.div, `−${S.fmt(r.dzmax, 2)} m`, 'Δz (erosión ← → depósito)', `+${S.fmt(r.dzmax, 2)} m`], h: [S.ramps.depth, '0', 'Tirante', `${S.fmt(r.hmax, 2)} m`], v: [S.ramps.vel, '0', 'Velocidad', `${S.fmt(r.vmax, 2)} m/s`], z: [S.ramps.terrain, `${S.fmt(r.zmin, 1)}`, 'Cota del lecho', `${S.fmt(r.zmax, 1)} m`] }[layer];
    $('sCb').innerHTML = `<div>${ramps[2]}</div><div class="grad" style="background:linear-gradient(90deg,${[0, .25, .5, .75, 1].map(t => 'rgb(' + ramps[0](t).map(Math.round).join(',') + ')').join(',')})"></div><div class="ends"><span>${ramps[1]}</span><span>${ramps[3]}</span></div><div style="margin-top:4px;opacity:.85"><span style="color:#2ee67a">■</span> entrada · <span style="color:#ff2d55">●</span> captación · <span style="color:#eceff1">■</span> estructura</div>`;
  }
  /* ---------- corte (sección vertical) ---------- */
  const natZ = () => dom.obras && dom.obras.length && dom.obras[0].prev ? dom.obras[0].prev.z0 : dom.z0;
  // eje del río (talweg suavizado del terreno natural); en la obra pasa por el barraje (no por la compuerta de limpia)
  function riverLine() {
    const nz = natZ(), { nx, ny } = dom, alongX = nx >= ny, nA = alongX ? nx : ny, nB = alongX ? ny : nx, rs = [];
    const zf = (a, b) => nz[alongX ? b * nx + a : a * nx + b];
    // la entrada fija el punto de partida y el talweg se sigue sin saltos laterales
    let cur = null; if (dom.inflow.length) { const i = dom.inflow[dom.inflow.length >> 1]; cur = alongX ? (i / nx) | 0 : i % nx; }
    for (let a = 0; a < nA; a++) { let best = cur ?? 0, bz = Infinity; const lo = cur == null ? 0 : Math.max(0, cur - 3), hi = cur == null ? nB - 1 : Math.min(nB - 1, cur + 3);
      for (let b = lo; b <= hi; b++) { if (dom.wall[alongX ? b * nx + a : a * nx + b]) continue; const z = zf(a, b); if (z < bz) { bz = z; best = b; } } cur = best; rs.push(best); }
    const sm = rs.map((_, k) => { let t = 0, n = 0; for (let j = Math.max(0, k - 8); j <= Math.min(nA - 1, k + 8); j++) { t += rs[j]; n++; } return t / n; });
    let pts = sm.map((b, a) => alongX ? [b, a] : [a, b]);
    const ob = (dom.obras || []).find(o => o.type === 'bocatoma' || o.type === 'presa');
    if (ob && ob.F) { const F = ob.F, dx = dom.dx, sMid = ob.type === 'bocatoma' ? (ob.prm.side === 'izquierda' ? (ob.gate[1] + F.L) / 2 : ob.gate[0] / 2) : F.L / 2;
      const q0 = ob.type === 'bocatoma' ? -ob.prm.Lu - 4 : -ob.prm.H * ob.prm.tu - 6, q1 = ob.type === 'bocatoma' ? ob.prm.bc / 2 + 1.5 * ob.prm.Hb + ob.prm.Lc + 4 : ob.prm.H * ob.prm.td + 6;
      pts = pts.map(([r, c]) => { const vr = r - F.P0[0], vc = c - F.P0[1], q = (vr * F.n[0] + vc * F.n[1]) * dx; if (q < q0 || q > q1) return [r, c]; return [F.P0[0] + (F.t[0] * sMid + F.n[0] * q) / dx, F.P0[1] + (F.t[1] * sMid + F.n[1] * q) / dx]; });
      // transición suave hacia el eje del barraje
      for (let k = 1; k < pts.length - 1; k++) { const a = pts[k - 1], b = pts[k + 1]; pts[k] = [(a[0] + 2 * pts[k][0] + b[0]) / 4, (a[1] + 2 * pts[k][1] + b[1]) / 4]; }
    }
    return pts;
  }
  function secData(line) {
    const nz = natZ(), dx = dom.dx, ds = dx * 0.5, D = { d: [], nat: [], bed: [], bed0: [], eta: [], cTop: [], cBot: [], rc: [] };
    let dist = 0;
    for (let k = 0; k < line.length - 1; k++) {
      const [r0, c0] = line[k], [r1, c1] = line[k + 1], L = Math.hypot(r1 - r0, c1 - c0) * dx, n = Math.max(1, Math.ceil(L / ds));
      for (let j = 0; j < n || (k === line.length - 2 && j === n); j++) {
        const f = j / n, r = r0 + (r1 - r0) * f, c = c0 + (c1 - c0) * f, rr = Math.round(r), cc = Math.round(c);
        if (rr < 0 || cc < 0 || rr >= dom.ny || cc >= dom.nx) { continue; }
        const iF = rr * dom.nx + cc; if (dom.wall[iF]) continue;
        const rw = Math.min(wd.ny - 1, Math.floor((r + 0.5) / F)), cw = Math.min(wd.nx - 1, Math.floor((c + 0.5) / F)), jC = rw * wd.nx + cw, dz = wd.z[jC] - wd.z0[jC];
        let bed0, bed, cT = NaN, cB = NaN;
        if (dom.struct[iF]) { cT = dom.z0[iF]; cB = Math.min(cT, nz[iF]) - 0.6; bed0 = cT; bed = cT + Math.max(0, dz); }
        else { bed0 = dom.z0[iF]; bed = bed0 + dz; }
        const h = wd.h[jC], eta = h > 0.02 ? wd.z[jC] + h : NaN;
        D.d.push(dist + f * L); D.nat.push(nz[iF]); D.bed0.push(bed0); D.bed.push(bed); D.cTop.push(cT); D.cBot.push(cB); D.eta.push(eta > bed + 0.005 ? eta : NaN); D.rc.push([r, c]);
      }
      dist += L;
    }
    // suavizado ligero a lo largo del corte (las celdas de cálculo son más gruesas que el muestreo): cambio del lecho y nivel del agua
    const n = D.d.length, w = Math.max(1, Math.round(F * 1.2)), sm = (get, ok) => { const o = new Array(n); for (let k = 0; k < n; k++) { if (!ok(k)) { o[k] = NaN; continue; } let t = 0, c = 0; for (let j = Math.max(0, k - w); j <= Math.min(n - 1, k + w); j++) if (ok(j)) { t += get(j); c++; } o[k] = t / c; } return o; };
    const free = k => !isFinite(D.cTop[k]), dzs = sm(k => D.bed[k] - D.bed0[k], free), etas = sm(k => D.eta[k], k => isFinite(D.eta[k]));
    for (let k = 0; k < n; k++) { if (free(k)) D.bed[k] = D.bed0[k] + dzs[k]; if (isFinite(D.eta[k])) D.eta[k] = etas[k] > D.bed[k] + 0.005 ? etas[k] : NaN; }
    return D;
  }
  /* ---------- vida útil del barraje ---------- */
  // El arrastre de fondo que llega queda atrapado aguas arriba del barraje como una cuña (delta) cuya superficie superior
  // tiene la mitad de la pendiente original del río (Morris y Fan, 1998). El barraje se colmata cuando la cuña llega a la cresta.
  function lifeSetup() {
    const ob = (dom.obras || []).find(o => o.type === 'bocatoma' || o.type === 'presa'); if (!ob) return null;
    const p = readPrm(), Qb = Math.max(0, p.Gyear) * p.bedFrac, key = [dom.obras.length, ob.crest, Qb, p.S0, dom.bathy ? dom.bathy.vol || dom.bathy.cells : 0].join('|');
    if (dom._life && dom._life.key === key) return dom._life;
    const crest = ob.type === 'presa' ? ob.crest - ob.prm.da : ob.crest, Sd = p.S0 / 2, half = ob.type === 'bocatoma' ? ob.prm.bc / 2 : ob.prm.bk / 2 + ob.prm.H * ob.prm.tu;
    const { nx, ny } = dom, dx = dom.dx, mark = new Uint8Array(dom.N), dist = new Float32Array(dom.N), F0 = ob.F, loc = (r, c) => { const vr = r - F0.P0[0], vc = c - F0.P0[1]; return [(vr * F0.t[0] + vc * F0.t[1]) * dx, (vr * F0.n[0] + vc * F0.n[1]) * dx]; };
    // relleno por inundación desde la cara aguas arriba del barraje: celdas que quedarían bajo la cuña llena
    const stack = [];
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) { const [sv, q] = loc(r, c); if (sv >= 0 && sv <= F0.L && q < -half && q >= -half - 2 * dx) { const i = r * nx + c; if (!dom.wall[i] && !dom.struct[i] && dom.z0[i] < crest) { mark[i] = 1; dist[i] = Math.max(0, -q - half); stack.push(i); } } }
    while (stack.length) { const i = stack.pop(), r = (i / nx) | 0, c = i % nx;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const rr = r + a, cc = c + b; if (rr < 0 || cc < 0 || rr >= ny || cc >= nx) continue; const j = rr * nx + cc; if (mark[j] || dom.wall[j] || dom.struct[j]) continue;
        const [, q] = loc(rr, cc); if (q >= -half) continue; const dj = Math.max(0, -q - half); if (dom.z0[j] < crest + Sd * dj) { mark[j] = 1; dist[j] = dj; stack.push(j); } } }
    const cells = []; for (let i = 0; i < dom.N; i++) if (mark[i]) cells.push(i);
    const V = l => { let v = 0; for (const i of cells) { const sf = l + Sd * dist[i]; if (sf > dom.z0[i]) v += sf - dom.z0[i]; } return v * dx * dx; };
    const Vmax = V(crest);
    // la cuña completa puede salir del tramo modelado: estimación prismática con el ancho del barraje y la pendiente del río
    const Hd = crest - ob.zb, Lw = Hd / (p.S0 - Sd), Vfull = 0.5 * Hd * Lw * F0.L, reach = Math.max(...cells.map(i => dist[i]), 0);
    let zmin = Infinity; for (const i of cells) zmin = Math.min(zmin, dom.z0[i] - Sd * dist[i]);
    return dom._life = { key, ob, crest, Sd, mark, dist, cells, V, Vmax, Vfull, Lw, reach, truncated: reach < Lw * 0.95, Qb, zmin, Hd, S0: p.S0, Gyear: p.Gyear, bedFrac: p.bedFrac };
  }
  function lifeLevel(L, vol) { if (vol >= L.Vmax) return L.crest; let lo = L.zmin, hi = L.crest; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (L.V(m) > vol) hi = m; else lo = m; } return (lo + hi) / 2; }
  function lifeData(line, L, lev) {
    const D = secData(line); // misma geometría del corte; el lecho se reemplaza por la cuña de sedimento del año elegido
    D.rc.forEach(([r, c], k) => { const i = Math.round(r) * dom.nx + Math.round(c); D.eta[k] = NaN; if (!isFinite(D.cTop[k])) { D.bed0[k] = dom.z0[i]; D.bed[k] = L.mark[i] ? Math.max(dom.z0[i], lev + L.Sd * L.dist[i]) : dom.z0[i]; } else { D.bed[k] = D.bed0[k] = D.cTop[k]; } });
    return D;
  }
  U._life = { year: 0, on: false, timer: 0 };
  function lifeChart() {
    const L = lifeSetup(), el = $('sCutC'); if (!L) { $('sCutT').textContent = 'Vida útil: coloca primero una bocatoma o una presa con «Obras».'; el.innerHTML = ''; return; }
    const Vtot = L.truncated ? L.Vfull : L.Vmax, N = L.Qb > 0 ? Vtot / L.Qb : Infinity, yMax = Math.max(1, Math.ceil(isFinite(N) ? N * 1.15 : 50)), Y = S.clamp(U._life.year, 0, yMax);
    const volIn = L.Qb * Y, frac = Math.min(1, volIn / Vtot), lev = lifeLevel(L, frac * L.Vmax), line = dom.cut || riverLine(), D = lifeData(line, L, lev);
    $('sCutT').innerHTML = `⏳ Vida útil del barraje · año <b>${Y.toFixed(Y < 10 ? 1 : 0)}</b> · colmatado <b>${S.fmt(frac * 100, 0)} %</b> · ${isFinite(N) ? `se llena en <b>${S.fmt(N, N < 10 ? 1 : 0)} años</b>` : 'sin aporte de sedimento'}`;
    S.sectionChart(el, D, { h: Math.max(120, el.clientHeight - 58), xlab: 'distancia desde la entrada (m)' });
    const info = document.createElement('div'); info.className = 'small'; info.style.cssText = 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:2px';
    info.innerHTML = `<button class="btn" id="lfPlay" style="min-height:26px">${U._life.timer ? '❚❚' : '▶'} Animar</button><input type="range" id="lfY" min="0" max="${yMax}" step="${yMax > 40 ? 1 : 0.1}" value="${Y}" style="flex:1;min-width:160px;accent-color:#8f2236"><span>Arrastre de fondo que llega: <b>${S.fmtInt(L.Qb)} m³/año</b> (${S.fmt(L.bedFrac * 100, 0)} % de G = ${S.fmtInt(L.Gyear)} m³/año) · poza: <b>${S.fmtInt(Vtot)} m³</b>${L.truncated ? ` (cuña de ${S.fmtInt(L.Lw)} m; el tramo modelado cubre ${S.fmtInt(L.reach)} m: ${S.fmtInt(L.Vmax)} m³)` : ''} · cuña con pendiente S/2 (Morris y Fan, 1998)</span>`;
    el.appendChild(info);
    $('lfY').oninput = e => { U._life.year = +e.target.value; lifeChart(); };
    $('lfPlay').onclick = () => { if (U._life.timer) { clearInterval(U._life.timer); U._life.timer = 0; lifeChart(); return; } if (U._life.year >= yMax) U._life.year = 0; U._life.timer = setInterval(() => { U._life.year = Math.min(yMax, U._life.year + yMax / 120); if (U._life.year >= yMax) { clearInterval(U._life.timer); U._life.timer = 0; } lifeChart(); }, 90); lifeChart(); };
  }
  function cutChart() {
    if (!wd || !dom) return;
    if (U._life.on && !$('sCutP').hidden) { if (!U._life.timer) lifeChart(); return; }
    const open = !$('sCutP').hidden; if (S.V3.simCutLine) S.V3.simCutLine(open ? (U._cutRC || null) : null);
    if (!open) return;
    const line = dom.cut || riverLine(); if (!dom.cut) dom.cutKind = null;
    const D = secData(line); U._cutRC = D.rc.filter((_, k) => k % 2 === 0).map(([r, c]) => [(r + 0.5) / F - 0.5, (c + 0.5) / F - 0.5]); if (S.V3.simCutLine) S.V3.simCutLine(U._cutRC);
    $('sCutT').textContent = (dom.cut ? 'Corte dibujado' : 'Corte longitudinal a lo largo del río (entrada → obra → salida)') + (sim && sim.vol.sedIn > 0 ? ` · sedimento que ha entrado: ${S.fmtInt(sim.vol.sedIn)} m³` : '');
    const el = $('sCutC'); S.sectionChart(el, D, { h: Math.max(120, el.clientHeight - 26), xlab: dom.cut ? 'distancia a lo largo del corte (m)' : 'distancia desde la entrada (m)' });
  }
  function charts() {
    cutChart();
    if (!wd) return;
    const p = sim ? sim.prm : readPrm();
    if (p.mode === 'evento') S.lineChart($('scQ'), [{ name: 'Q', color: '#1f9ed1', pts: [[0, p.Qevent], [p.durH, p.Qevent]] }], { h: Math.max(120, Math.min(260, Math.floor((innerHeight - 110) / 3) - 88)), xlab: 'horas', vline: sim ? sim.tm / 3600 : null, y0zero: true });
    else { const nm = p.nm || 12, m0 = p.m0 || 0; S.lineChart($('scQ'), [{ name: 'Q', color: '#1f9ed1', pts: Array.from({ length: nm }, (_, k) => p.Q[(m0 + k) % 12]).flatMap((q, i) => [[M.daysOf(m0, i), q], [M.daysOf(m0, i + 1), q]]) }], { h: Math.max(120, Math.min(260, Math.floor((innerHeight - 110) / 3) - 88)), xlab: `días desde ${M.MONTHS[m0]}`, vline: sim && !sim.warm ? sim.tm / 86400 : null, y0zero: true }); }
    const ser = sim ? sim.series : [];
    const fx = p.mode === 'evento' ? 24 : 1;
    S.lineChart($('scV'), ser.length > 1 ? [{ name: 'Depósito', color: '#b5651d', pts: ser.map(s => [s.t * fx, s.dep]) }, { name: 'Erosión', color: '#2b8cbe', pts: ser.map(s => [s.t * fx, s.ero]) }, { name: 'Neto', color: '#2a1a1d', pts: ser.map(s => [s.t * fx, s.net]), dash: true }] : [{ name: 'Depósito', color: '#b5651d', pts: [[0, 0]] }], { h: Math.max(120, Math.min(260, Math.floor((innerHeight - 110) / 3) - 88)), xlab: p.mode === 'evento' ? 'horas' : 'días', ylab: 'm³', y0zero: true });
    if (wd.profile) {
      const pts = line(wd.profile[0], wd.profile[1]);
      const d = (k) => k * wd.dx * Math.hypot(wd.profile[1][0] - wd.profile[0][0], wd.profile[1][1] - wd.profile[0][1]) / Math.max(1, pts.length - 1);
      const zz = pts.map(([r, c]) => r * wd.nx + c);
      S.lineChart($('scP'), [{ name: 'Lecho inicial', color: '#9aa8ad', pts: zz.map((i, k) => [d(k), wd.z0[i]]), dash: true }, { name: 'Lecho actual', color: '#8c510a', pts: zz.map((i, k) => [d(k), wd.z[i]]) }, { name: 'Agua', color: '#1f9ed1', pts: zz.map((i, k) => [d(k), wd.h[i] > 0.01 ? wd.z[i] + wd.h[i] : NaN]) }], { h: Math.max(120, Math.min(260, Math.floor((innerHeight - 110) / 3) - 88)), xlab: 'distancia (m)', ylab: 'cota (m)' });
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
  if (window.ResizeObserver) new ResizeObserver(() => { if (!$('simView').hidden && wd && !is3D) { setupCanvas(); draw(); } }).observe(document.querySelector('.scv'));
})(window.SED);
