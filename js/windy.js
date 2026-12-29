/* Tiempo en vivo sobre el mapa, al estilo de Windy: partículas de viento animadas y campo de color
   (velocidad del viento, lluvia o temperatura) con línea de tiempo hora por hora.
   Datos: pronóstico de Open-Meteo (modelos ECMWF IFS, GFS, ICON o "mejor combinación"), en una grilla
   de puntos sobre la vista actual del mapa, interpolada de forma bilineal en espacio y lineal en el tiempo. */
'use strict';
(function (S) {
  const W = S.Wx = { active: false };
  const $ = S.$;
  const LAYERS = {
    wind: { name: 'Viento', unit: 'm/s', key: 'S', dom: [0, 25], stops: [[0, '#6271b7'], [1.5, '#3c64b0'], [3, '#3d91c2'], [5, '#4aad97'], [7, '#5fb655'], [9, '#9cba3c'], [11, '#d0b434'], [13, '#e48c35'], [16, '#da5338'], [20, '#a83a6e'], [25, '#7c3a9e']] },
    rain: { name: 'Lluvia', unit: 'mm/h', key: 'P', dom: [0, 20], stops: [[0, '#5d6f8c'], [0.1, '#5a8fc9'], [0.5, '#3fb0c9'], [1, '#33b88d'], [2, '#5cc148'], [4, '#e2d23b'], [7, '#ef8b2c'], [10, '#df453a'], [15, '#b8329a'], [20, '#7a2fa8']] },
    temp: { name: 'Temperatura', unit: '°C', key: 'T', dom: [-25, 40], stops: [[-25, '#9b6fcf'], [-15, '#6b62c8'], [-5, '#4b83cc'], [0, '#4fa8d8'], [5, '#58c2b0'], [10, '#7fc75e'], [15, '#cfd04a'], [20, '#f1ab3c'], [25, '#ea6e39'], [30, '#cc3a46'], [40, '#8a1f4a']] }
  };
  const MODELS = [['best_match', 'Mejor combinación'], ['ecmwf_ifs025', 'ECMWF IFS'], ['gfs_seamless', 'GFS (NOAA)'], ['icon_seamless', 'ICON (DWD)']];
  const WUNITS = [['m/s', 1], ['km/h', 3.6], ['kt', 1.943844]];
  const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  const ST = { layer: 'wind', model: 'best_match', t: 0, playing: false, opacity: 0.62, parts: true, wu: 0, data: null, busy: false };
  let map, pane, fcv, pcv, fctx, pctx, view = null, raf = 0, parts = [], lastField = 0, ui = null, fetchTimer = 0, playLast = 0, clickH = null;

  /* ---------- color ---------- */
  const hex = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const LUT = {};
  function lut(k) {
    if (LUT[k]) return LUT[k];
    const L = LAYERS[k], [a, b] = L.dom, out = new Uint8ClampedArray(256 * 3);
    for (let i = 0; i < 256; i++) {
      const v = a + (b - a) * i / 255; let j = 0; while (j < L.stops.length - 2 && v > L.stops[j + 1][0]) j++;
      const [v0, c0] = L.stops[j], [v1, c1] = L.stops[j + 1], f = S.clamp((v - v0) / (v1 - v0 || 1), 0, 1), A = hex(c0), B = hex(c1);
      for (let q = 0; q < 3; q++) out[i * 3 + q] = A[q] + (B[q] - A[q]) * f;
    }
    return LUT[k] = out;
  }

  /* ---------- datos ---------- */
  async function fetchData() {
    const b = map.getBounds().pad(0.3), MIN = 3.6; // los modelos tienen celdas de 9–25 km: la grilla no debe ser más fina que eso
    let s = Math.max(b.getSouth(), -85), n = Math.min(b.getNorth(), 85), w = b.getWest(), e = b.getEast();
    if (n - s < MIN) { const c = (n + s) / 2; s = c - MIN / 2; n = c + MIN / 2; }
    if (e - w < MIN) { const c = (e + w) / 2; w = c - MIN / 2; e = c + MIN / 2; }
    if (e - w > 300) { w = -180; e = 180; }
    const N = 15, dlat = Math.max((n - s) / (N - 1), 0.05), dlon = Math.max((e - w) / (N - 1), 0.05);
    const lats = [], lons = [];
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { lats.push((s + i * dlat).toFixed(3)); lons.push((((w + j * dlon + 540) % 360) - 180).toFixed(3)); }
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats.join(',')}&longitude=${lons.join(',')}&hourly=wind_speed_10m,wind_direction_10m,precipitation,temperature_2m&models=${ST.model}&past_days=1&forecast_days=6&wind_speed_unit=ms&timezone=GMT&cell_selection=land`;
    ST.busy = true; status('Descargando pronóstico…');
    try {
      const r = await fetch(url);
      if (r.status === 429) throw new Error('límite de consultas alcanzado, espera un minuto');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      let j = await r.json(); if (!Array.isArray(j)) j = [j];
      const times = j[0].hourly.time.map(t => new Date(t + 'Z')), nt = times.length, np = N * N;
      const mk = () => Array.from({ length: nt }, () => new Float32Array(np));
      const U = mk(), V = mk(), P = mk(), T = mk(), Sp = mk();
      j.forEach((o, p) => {
        const h = o.hourly;
        for (let t = 0; t < nt; t++) {
          const sp = h.wind_speed_10m[t], d = h.wind_direction_10m[t];
          const ok = sp != null && d != null, rad = (d || 0) * Math.PI / 180;
          U[t][p] = ok ? -sp * Math.sin(rad) : 0; V[t][p] = ok ? -sp * Math.cos(rad) : 0; Sp[t][p] = ok ? sp : 0;
          P[t][p] = h.precipitation[t] ?? 0; T[t][p] = h.temperature_2m[t] ?? NaN;
        }
      });
      // rellena temperaturas vacías (mar sin dato) con el vecino válido más cercano
      T.forEach(a => { for (let p = 0; p < np; p++) if (!isFinite(a[p])) { let best = NaN, bd = 1e9; for (let q = 0; q < np; q++) if (isFinite(a[q])) { const d = (((q / N) | 0) - ((p / N) | 0)) ** 2 + (q % N - p % N) ** 2; if (d < bd) { bd = d; best = a[q]; } } a[p] = best; } });
      const now = Date.now(); let t0 = times.findIndex(t => t.getTime() > now); t0 = t0 < 1 ? 0 : t0 - 1 + (now - times[t0 - 1].getTime()) / 3.6e6;
      ST.data = { N, s, w, dlat, dlon, times, U, V, P, T, S: Sp, bbox: [s, w, s + (N - 1) * dlat, w + (N - 1) * dlon], model: ST.model, at: new Date() };
      if (!ST.tSet) { ST.t = t0; ST.tSet = true; } else ST.t = Math.min(ST.t, nt - 1);
      ST.now = t0;
      status(`${MODELS.find(m => m[0] === ST.model)[1]} · actualizado ${ST.data.at.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`);
      buildTimeline(); reset();
    } catch (e) { console.error(e); status('No se pudo descargar el pronóstico: ' + e.message, true); }
    finally { ST.busy = false; }
  }
  function sample(arrT, t, lat, lon) {
    const d = ST.data, N = d.N; let fi = (lat - d.s) / d.dlat, fj = (lon - d.w) / d.dlon;
    if (fi < 0) fi = 0; if (fj < 0) fj = 0; if (fi > N - 1.0001) fi = N - 1.0001; if (fj > N - 1.0001) fj = N - 1.0001;
    const i = fi | 0, j = fj | 0, a = fi - i, b = fj - j, t0 = Math.floor(t), t1 = Math.min(t0 + 1, arrT.length - 1), ft = t - t0;
    const bil = A => A[i * N + j] * (1 - a) * (1 - b) + A[i * N + j + 1] * (1 - a) * b + A[(i + 1) * N + j] * a * (1 - b) + A[(i + 1) * N + j + 1] * a * b;
    const v0 = bil(arrT[t0]); return ft > 0 ? v0 + (bil(arrT[t1]) - v0) * ft : v0;
  }

  /* ---------- lienzos ---------- */
  function ensureCanvas() {
    if (pane) return;
    pane = map.createPane('wxPane'); pane.style.zIndex = 390; pane.style.pointerEvents = 'none';
    fcv = document.createElement('canvas'); pcv = document.createElement('canvas');
    [fcv, pcv].forEach(c => { c.style.position = 'absolute'; c.style.left = '0'; c.style.top = '0'; pane.appendChild(c); });
    fctx = fcv.getContext('2d'); pctx = pcv.getContext('2d');
  }
  function place() {
    const sz = map.getSize(), tl = map.containerPointToLayerPoint([0, 0]);
    [fcv, pcv].forEach(c => { if (c.width !== sz.x || c.height !== sz.y) { c.width = sz.x; c.height = sz.y; } c.style.width = sz.x + 'px'; c.style.height = sz.y + 'px'; L.DomUtil.setPosition(c, tl); });
    const step = 6, gw = Math.ceil(sz.x / step) + 1, gh = Math.ceil(sz.y / step) + 1, lat = new Float32Array(gw * gh), lon = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const ll = map.containerPointToLatLng([x * step, y * step]); lat[y * gw + x] = ll.lat; let lo = ll.lng; const d = ST.data; if (d) { while (lo < d.w - 180) lo += 360; while (lo > d.w + 180) lo -= 360; } lon[y * gw + x] = lo; }
    view = { W: sz.x, H: sz.y, step, gw, gh, lat, lon, u: new Float32Array(gw * gh), v: new Float32Array(gw * gh), img: new ImageData(gw, gh), off: document.createElement('canvas') };
    view.off.width = gw; view.off.height = gh;
  }
  function drawField() {
    if (!ST.data || !view) return;
    const d = ST.data, L = LAYERS[ST.layer], lt = lut(ST.layer), arr = d[L.key], [a, b] = L.dom, px = view.img.data, n = view.gw * view.gh;
    const k = 0.15 * Math.max(1, view.W / 1400 + 0.4);
    for (let i = 0; i < n; i++) {
      const la = view.lat[i], lo = view.lon[i];
      let val = sample(arr, ST.t, la, lo);
      if (ST.layer === 'rain') val = Math.sqrt(Math.max(val, 0) / 20) * 20; // escala más sensible para lluvias débiles
      const c = S.clamp(Math.round((val - a) / (b - a) * 255), 0, 255) * 3;
      px[i * 4] = lt[c]; px[i * 4 + 1] = lt[c + 1]; px[i * 4 + 2] = lt[c + 2]; px[i * 4 + 3] = 255;
      view.u[i] = sample(d.U, ST.t, la, lo) * k; view.v[i] = -sample(d.V, ST.t, la, lo) * k;
    }
    view.off.getContext('2d').putImageData(view.img, 0, 0);
    fctx.clearRect(0, 0, view.W, view.H); fctx.globalAlpha = ST.opacity; fctx.imageSmoothingEnabled = true; fctx.imageSmoothingQuality = 'high';
    const pxPerDeg = view.W / Math.max(1e-6, map.getBounds().getEast() - map.getBounds().getWest()), cellPx = pxPerDeg * Math.min(d.dlat, d.dlon);
    fctx.filter = `blur(${S.clamp(cellPx * 0.18, 2, 26).toFixed(1)}px)`; // suaviza como Windy
    fctx.drawImage(view.off, 0, 0, view.gw * view.step, view.gh * view.step); fctx.filter = 'none'; fctx.globalAlpha = 1;
    updateBubble();
  }
  const vec = (x, y) => { const i = Math.round(y / view.step) * view.gw + Math.round(x / view.step); return [view.u[i] || 0, view.v[i] || 0]; };
  function seed(p) { p.x = Math.random() * view.W; p.y = Math.random() * view.H; p.age = 0; p.max = 40 + Math.random() * 70; return p; }
  function reset() {
    cancelAnimationFrame(raf); if (!W.active) return;
    place(); drawField();
    const n = S.clamp(Math.round(view.W * view.H / 1100), 500, 3600); parts = Array.from({ length: n }, () => seed({}));
    pctx.clearRect(0, 0, view.W, view.H);
    if (ST.parts && !matchMedia('(prefers-reduced-motion: reduce)').matches) raf = requestAnimationFrame(frame);
  }
  function frame(ts) {
    if (!W.active || !view) return;
    if (ST.playing) {
      const dt = playLast ? ts - playLast : 0; playLast = ts;
      ST.t += dt / 450; const nt = ST.data.times.length - 1; if (ST.t > nt) ST.t = 0;
      if (ts - lastField > 110) { lastField = ts; drawField(); syncSlider(); }
    } else playLast = 0;
    pctx.globalCompositeOperation = 'destination-in'; pctx.fillStyle = 'rgba(0,0,0,0.9)'; pctx.fillRect(0, 0, view.W, view.H);
    pctx.globalCompositeOperation = 'source-over'; pctx.strokeStyle = ST.layer === 'temp' ? 'rgba(30,20,25,0.55)' : 'rgba(255,255,255,0.9)'; pctx.lineWidth = 1.35; pctx.beginPath();
    for (const p of parts) {
      const [u, v] = vec(p.x, p.y), nx = p.x + u, ny = p.y + v;
      if (++p.age > p.max || nx < 0 || ny < 0 || nx > view.W || ny > view.H || (Math.abs(u) + Math.abs(v)) < 0.02) { seed(p); continue; }
      pctx.moveTo(p.x, p.y); pctx.lineTo(nx, ny); p.x = nx; p.y = ny;
    }
    pctx.stroke();
    raf = requestAnimationFrame(frame);
  }

  /* ---------- interfaz ---------- */
  function status(t, err) { const e = $('wxStat'); if (e) { e.textContent = t; e.style.color = err ? '#ffb4b4' : ''; } }
  const fmtT = d => d.toLocaleString('es-PE', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  function buildUI() {
    if (ui) return;
    const wrap = $('mapwrap');
    ui = document.createElement('div'); ui.id = 'wxUI';
    ui.innerHTML = `
      <div class="wxp">
        <div class="wxh"><b>Tiempo en vivo</b><button id="wxX" aria-label="Cerrar">×</button></div>
        <div class="wxl" id="wxLay">${Object.entries(LAYERS).map(([k, l]) => `<button data-l="${k}" class="${k === ST.layer ? 'on' : ''}">${l.name}</button>`).join('')}</div>
        <label class="wxr"><span>Modelo</span><select id="wxMod">${MODELS.map(([k, n]) => `<option value="${k}">${n}</option>`).join('')}</select></label>
        <label class="wxr"><span>Opacidad</span><input type="range" id="wxOp" min="0.2" max="0.95" step="0.05" value="${ST.opacity}"></label>
        <label class="wxr"><span>Partículas</span><input type="checkbox" id="wxPa" checked></label>
        <div class="wxs" id="wxStat">—</div>
      </div>
      <div class="wxleg" id="wxLeg"></div>
      <div class="wxt"><button id="wxPlay" aria-label="Reproducir">▶</button><div class="wxtr"><div id="wxDays"></div><input type="range" id="wxSl" min="0" max="1" step="0.01" value="0" aria-label="Hora"><div class="wxb" id="wxBub">—</div></div></div>`;
    wrap.appendChild(ui);
    ['click', 'dblclick', 'wheel', 'mousedown', 'touchstart', 'pointerdown'].forEach(ev => ui.querySelectorAll('.wxp,.wxt,.wxleg').forEach(n => L.DomEvent.on(n, ev, L.DomEvent.stopPropagation)));
    $('wxX').onclick = () => { W.userClosed = true; W.toggle(false); };
    $('wxLay').onclick = e => { const b = e.target.closest('button'); if (!b) return; ST.layer = b.dataset.l; [...$('wxLay').children].forEach(x => x.classList.toggle('on', x === b)); legend(); drawField(); };
    $('wxMod').onchange = e => { ST.model = e.target.value; fetchData(); };
    $('wxOp').oninput = e => { ST.opacity = +e.target.value; drawField(); };
    $('wxPa').onchange = e => { ST.parts = e.target.checked; reset(); };
    $('wxPlay').onclick = () => { ST.playing = !ST.playing; $('wxPlay').textContent = ST.playing ? '❚❚' : '▶'; if (ST.playing && !ST.parts) { ST.parts = true; $('wxPa').checked = true; reset(); } };
    $('wxSl').oninput = e => { ST.t = +e.target.value; drawField(); };
    $('wxLeg').onclick = () => { if (ST.layer !== 'wind') return; ST.wu = (ST.wu + 1) % WUNITS.length; legend(); updateBubble(); };
    legend();
  }
  function legend() {
    const L = LAYERS[ST.layer], [a, b] = L.dom; let ticks, unit = L.unit, f = 1;
    if (ST.layer === 'wind') { [unit, f] = WUNITS[ST.wu]; ticks = [0, 5, 10, 15, 20, 25]; }
    else if (ST.layer === 'rain') ticks = [0, 1, 2, 5, 10, 20]; else ticks = [-20, -10, 0, 10, 20, 30, 40];
    const pos = v => ST.layer === 'rain' ? Math.sqrt(v / 20) * 100 : (v - a) / (b - a) * 100;
    const grad = Array.from({ length: 24 }, (_, i) => { const t = i / 23, lt = lut(ST.layer), c = Math.round(t * 255) * 3; return `rgb(${lt[c]},${lt[c + 1]},${lt[c + 2]}) ${(t * 100).toFixed(1)}%`; }).join(',');
    $('wxLeg').innerHTML = `<span class="u">${unit}</span><div class="g" style="background:linear-gradient(90deg,${grad})">${ticks.map(v => `<i style="left:${pos(v)}%">${Math.round(v * f)}</i>`).join('')}</div>`;
    $('wxLeg').title = ST.layer === 'wind' ? 'Clic para cambiar la unidad' : '';
  }
  function buildTimeline() {
    const d = ST.data; if (!d || !ui) return;
    const nt = d.times.length - 1, sl = $('wxSl'); sl.max = nt; sl.value = ST.t;
    const firstMid = d.times.findIndex(t => t.getHours() === 0); let h = ''; d.times.forEach((t, i) => { if (t.getHours() === 0 || (i === 0 && firstMid > 12)) { const lab = t.toLocaleDateString('es-PE', { weekday: 'short', day: 'numeric' }); h += `<span style="left:${i / nt * 100}%">${lab}</span>`; } });
    h += `<em style="left:${ST.now / nt * 100}%" title="Ahora"></em>`;
    $('wxDays').innerHTML = h; updateBubble();
  }
  function syncSlider() { const sl = $('wxSl'); if (sl) sl.value = ST.t; }
  function updateBubble() {
    const d = ST.data, b = $('wxBub'); if (!d || !b) return;
    const nt = d.times.length - 1, ms = d.times[0].getTime() + ST.t * 3.6e6, t = new Date(Math.round(ms / 3.6e6) * 3.6e6);
    b.textContent = fmtT(t); b.style.left = (ST.t / nt * 100) + '%';
  }
  function onClick(e) {
    if (!W.active || !ST.data) return;
    const h = $('hint'); if (h && h.classList.contains('on')) return;
    const { lat, lng } = e.latlng, d = ST.data;
    let lo = lng; while (lo < d.w - 180) lo += 360; while (lo > d.w + 180) lo -= 360;
    const u = sample(d.U, ST.t, lat, lo), v = sample(d.V, ST.t, lat, lo), sp = Math.hypot(u, v), dir = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360;
    const p = Math.max(0, sample(d.P, ST.t, lat, lo)), t = sample(d.T, ST.t, lat, lo), when = new Date(Math.round((d.times[0].getTime() + ST.t * 3.6e6) / 3.6e6) * 3.6e6);
    L.popup({ className: 'wxpop', maxWidth: 260 }).setLatLng(e.latlng).setContent(`<b>${fmtT(when)}</b><br>Viento: <b>${S.fmt(sp, 1)} m/s</b> (${S.fmt(sp * 3.6, 0)} km/h) del ${DIRS[Math.round(dir / 22.5) % 16]}<br>Lluvia: <b>${S.fmt(p, 1)} mm/h</b><br>Temperatura: <b>${S.fmt(t, 1)} °C</b><br><span style="color:#888;font-size:11px">${MODELS.find(m => m[0] === d.model)[1]} vía Open-Meteo · interpolado</span>`).openOn(map);
  }
  const onMoveStart = () => { cancelAnimationFrame(raf); if (pctx && view) pctx.clearRect(0, 0, view.W, view.H); };
  const onZoomStart = () => { if (fcv) fcv.style.opacity = 0; onMoveStart(); };
  const onMoveEnd = () => {
    if (!W.active) return; if (fcv) fcv.style.opacity = 1;
    const d = ST.data, b = map.getBounds();
    const inside = d && b.getSouth() >= d.bbox[0] && b.getNorth() <= d.bbox[2] && b.getWest() >= d.bbox[1] && b.getEast() <= d.bbox[3];
    const tooCoarse = d && (d.bbox[2] - d.bbox[0]) > 6 && (b.getNorth() - b.getSouth()) < (d.bbox[2] - d.bbox[0]) / 5;
    reset();
    if (!inside || tooCoarse) { clearTimeout(fetchTimer); fetchTimer = setTimeout(() => { if (!ST.busy) fetchData(); }, 900); }
  };
  W.toggle = (on) => {
    map = S.app.map(); if (on === undefined) on = !W.active;
    if (on === W.active) { if (on && ui) ui.hidden = false; return; }
    W.active = on; const btn = $('wxBtn'); if (btn) btn.classList.toggle('on', on);
    if (on) {
      ensureCanvas(); buildUI(); ui.hidden = false; pane.style.display = '';
      map.on('movestart', onMoveStart).on('zoomstart', onZoomStart).on('moveend', onMoveEnd).on('click', onClick);
      map.attributionControl.addAttribution('Pronóstico: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0)');
      document.body.classList.add('wx-on');
      if (!ST.data) { place(); fetchData(); } else reset();
    } else {
      cancelAnimationFrame(raf); ST.playing = false; if ($('wxPlay')) $('wxPlay').textContent = '▶';
      if (ui) ui.hidden = true; if (pane) pane.style.display = 'none';
      map.off('movestart', onMoveStart).off('zoomstart', onZoomStart).off('moveend', onMoveEnd).off('click', onClick);
      map.attributionControl.removeAttribution('Pronóstico: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0)');
      document.body.classList.remove('wx-on');
    }
  };
})(window.SED);
