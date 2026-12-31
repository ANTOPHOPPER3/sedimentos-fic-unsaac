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
    gust: { name: 'Ráfagas', unit: 'm/s', key: 'G', dom: [0, 35], stops: [[0, '#6271b7'], [3, '#3d91c2'], [6, '#4aad97'], [9, '#5fb655'], [12, '#9cba3c'], [15, '#d0b434'], [18, '#e48c35'], [22, '#da5338'], [28, '#a83a6e'], [35, '#7c3a9e']] },
    cloud: { name: 'Nubosidad', unit: '%', key: 'C', dom: [0, 100], stops: [[0, '#3d4a5c'], [30, '#8a96a8'], [60, '#c9d1dc'], [100, '#ffffff']] },
    acc: { name: 'Lluvia 24 h', unit: 'mm', key: 'A', dom: [0, 60], stops: [[0, '#5d6f8c'], [0.5, '#5a8fc9'], [2, '#3fb0c9'], [5, '#33b88d'], [10, '#5cc148'], [20, '#e2d23b'], [30, '#ef8b2c'], [40, '#df453a'], [50, '#b8329a'], [60, '#7a2fa8']] },
    acc3: { name: 'Lluvia 3 días', unit: 'mm', key: 'A', hours: 72, dom: [0, 120], stops: [[0, '#5d6f8c'], [1, '#5a8fc9'], [4, '#3fb0c9'], [10, '#33b88d'], [20, '#5cc148'], [40, '#e2d23b'], [60, '#ef8b2c'], [80, '#df453a'], [100, '#b8329a'], [120, '#7a2fa8']] },
    acc7: { name: 'Lluvia 7 días', unit: 'mm', key: 'A', hours: 168, dom: [0, 200], stops: [[0, '#5d6f8c'], [2, '#5a8fc9'], [6, '#3fb0c9'], [15, '#33b88d'], [30, '#5cc148'], [60, '#e2d23b'], [100, '#ef8b2c'], [140, '#df453a'], [170, '#b8329a'], [200, '#7a2fa8']] },
    obs: { name: 'Lluvia observada', unit: 'mm/h', key: 'O', dom: [0, 20], stops: [[0, '#5d6f8c'], [20, '#7a2fa8']] },
    temp: { name: 'Temperatura', unit: '°C', key: 'T', dom: [-25, 40], stops: [[-25, '#9b6fcf'], [-15, '#6b62c8'], [-5, '#4b83cc'], [0, '#4fa8d8'], [5, '#58c2b0'], [10, '#7fc75e'], [15, '#cfd04a'], [20, '#f1ab3c'], [25, '#ea6e39'], [30, '#cc3a46'], [40, '#8a1f4a']] }
  };
  const MODELS = [['best_match', 'Mejor combinación'], ['ecmwf_ifs025', 'ECMWF IFS'], ['gfs_seamless', 'GFS (NOAA)'], ['icon_seamless', 'ICON (DWD)']];
  const WUNITS = [['m/s', 1], ['km/h', 3.6], ['kt', 1.943844]];
  const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  const ST = { layer: 'wind', model: 'best_match', t: 0, playing: false, opacity: 0.55, parts: true, wu: 0, data: null, busy: false, local: true, rng: null, drops: true };
  let map, pane, fcv, pcv, dcv, fctx, pctx, dctx, view = null, raf = 0, parts = [], drops = [], DPR = 1, lastField = 0, ui = null, fetchTimer = 0, playLast = 0, clickH = null;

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
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats.join(',')}&longitude=${lons.join(',')}&hourly=wind_speed_10m,wind_direction_10m,precipitation,precipitation_probability,temperature_2m,wind_gusts_10m,cloud_cover&models=${ST.model}&past_days=1&forecast_days=8&wind_speed_unit=ms&timezone=GMT&cell_selection=land`;
    ST.busy = true; status('Descargando pronóstico…');
    try {
      const r = await fetch(url);
      if (r.status === 429) throw new Error('límite de consultas alcanzado, espera un minuto');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      let j = await r.json(); if (!Array.isArray(j)) j = [j];
      const times = j[0].hourly.time.map(t => new Date(t + 'Z')), nt = times.length, np = N * N;
      const mk = () => Array.from({ length: nt }, () => new Float32Array(np));
      const U = mk(), V = mk(), P = mk(), T = mk(), Sp = mk(), Gu = mk(), Cl = mk(), Pp = mk(); let hasPp = false;
      j.forEach((o, p) => {
        const h = o.hourly;
        for (let t = 0; t < nt; t++) {
          const sp = h.wind_speed_10m[t], d = h.wind_direction_10m[t];
          const ok = sp != null && d != null, rad = (d || 0) * Math.PI / 180;
          U[t][p] = ok ? -sp * Math.sin(rad) : 0; V[t][p] = ok ? -sp * Math.cos(rad) : 0; Sp[t][p] = ok ? sp : 0;
          P[t][p] = h.precipitation[t] ?? 0; T[t][p] = h.temperature_2m[t] ?? NaN; Gu[t][p] = (h.wind_gusts_10m || [])[t] ?? (ok ? sp : 0); Cl[t][p] = (h.cloud_cover || [])[t] ?? 0; const pp = (h.precipitation_probability || [])[t]; if (pp != null) hasPp = true; Pp[t][p] = pp ?? NaN;
        }
      });
      // rellena temperaturas vacías (mar sin dato) con el vecino válido más cercano
      T.forEach(a => { for (let p = 0; p < np; p++) if (!isFinite(a[p])) { let best = NaN, bd = 1e9; for (let q = 0; q < np; q++) if (isFinite(a[q])) { const d = (((q / N) | 0) - ((p / N) | 0)) ** 2 + (q % N - p % N) ** 2; if (d < bd) { bd = d; best = a[q]; } } a[p] = best; } });
      // consenso de lluvia: tres modelos independientes (ECMWF IFS, GFS, ICON); sólo se pinta donde al menos 2 coinciden en ≥ 0.5 mm/h
      let Pc = null, Pm = null; const CM = ['ecmwf_ifs025', 'gfs_seamless', 'icon_seamless'];
      try {
        status('Comparando la lluvia de tres modelos…');
        const r2 = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lats.join(',')}&longitude=${lons.join(',')}&hourly=precipitation&models=${CM.join(',')}&past_days=1&forecast_days=8&timezone=GMT&cell_selection=land`);
        if (r2.ok) {
          let j2 = await r2.json(); if (!Array.isArray(j2)) j2 = [j2];
          if (j2.length === np && j2[0].hourly.time.length === nt) {
            Pc = mk(); Pm = CM.map(() => mk());
            j2.forEach((o, p) => { const h = o.hourly; for (let t = 0; t < nt; t++) { let c = 0; CM.forEach((m, k) => { const v = (h['precipitation_' + m] || [])[t]; Pm[k][t][p] = v ?? NaN; if (v != null && v >= 0.5) c++; }); Pc[t][p] = c; } });
          }
        }
      } catch (e) { console.warn('consenso de modelos no disponible', e); }
      const now = Date.now(); let t0 = times.findIndex(t => t.getTime() > now); t0 = t0 < 1 ? 0 : t0 - 1 + (now - times[t0 - 1].getTime()) / 3.6e6;
      ST.data = { N, s, w, dlat, dlon, times, U, V, P, T, S: Sp, G: Gu, C: Cl, Pp: hasPp ? Pp : null, Pc, Pm, CM, bbox: [s, w, s + (N - 1) * dlat, w + (N - 1) * dlon], model: ST.model, at: new Date() };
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
    fcv = document.createElement('canvas'); pcv = document.createElement('canvas'); dcv = document.createElement('canvas');
    [fcv, pcv, dcv].forEach(c => { c.style.position = 'absolute'; c.style.left = '0'; c.style.top = '0'; pane.appendChild(c); });
    fctx = fcv.getContext('2d'); pctx = pcv.getContext('2d'); dctx = dcv.getContext('2d');
  }
  function place() {
    const sz = map.getSize(), tl = map.containerPointToLayerPoint([0, 0]);
    DPR = Math.min(2, window.devicePixelRatio || 1); // líneas nítidas en pantallas de alta densidad
    [fcv, pcv, dcv].forEach(c => { const w = Math.round(sz.x * DPR), h = Math.round(sz.y * DPR); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } c.style.width = sz.x + 'px'; c.style.height = sz.y + 'px'; L.DomUtil.setPosition(c, tl); });
    [fctx, pctx, dctx].forEach(x => x.setTransform(DPR, 0, 0, DPR, 0, 0));
    const step = 6, gw = Math.ceil(sz.x / step) + 1, gh = Math.ceil(sz.y / step) + 1, lat = new Float32Array(gw * gh), lon = new Float32Array(gw * gh);
    for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) { const ll = map.containerPointToLatLng([x * step, y * step]); lat[y * gw + x] = ll.lat; let lo = ll.lng; const d = ST.data; if (d) { while (lo < d.w - 180) lo += 360; while (lo > d.w + 180) lo -= 360; } lon[y * gw + x] = lo; }
    view = { W: sz.x, H: sz.y, step, gw, gh, lat, lon, u: new Float32Array(gw * gh), v: new Float32Array(gw * gh), val: new Float32Array(gw * gh), rain: new Float32Array(gw * gh), pf: new Float32Array(gw * gh), sp: new Float32Array(gw * gh), img: new ImageData(gw, gh), off: document.createElement('canvas') };
    view.off.width = gw; view.off.height = gh;
  }
  // lluvia acumulada en las 24 h siguientes a la hora elegida (en cada nodo de la grilla)
  function accArr(hours = 24) {
    const d = ST.data, t0 = Math.floor(ST.t), key = t0 + '|' + hours + '|' + d.at; d._acc = d._acc || {}; if (d._acc[key]) return d._acc[key];
    const np = d.N * d.N, A = new Float32Array(np); for (let h = 0; h < hours; h++) { const P = d.P[Math.min(d.P.length - 1, t0 + h)]; for (let p = 0; p < np; p++) A[p] += Math.max(0, P[p]); }
    if (Object.keys(d._acc).length > 12) d._acc = {}; d._acc[key] = [A]; return d._acc[key];
  }
  const qtl = (arr, n, q) => { const a = Array.from(arr.subarray(0, n)).filter(Number.isFinite).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(q * (a.length - 1)))] : 0; };
  /* ---------- lluvia observada por satélite: NASA GPM IMERG (30 min, ~0.1°), servida por NASA GIBS ---------- */
  const OBS_URL = (t) => `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate_30min/default/${t}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png`;
  let obsLayer = null, obsTimes = null, obsIdx = 0;
  async function obsTimesGet() {
    if (obsTimes) return obsTimes;
    const cap = await (await fetch('https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi?SERVICE=WMTS&REQUEST=GetCapabilities')).text();
    const i = cap.indexOf('<ows:Identifier>IMERG_Precipitation_Rate_30min</ows:Identifier>'), blk = cap.slice(i, cap.indexOf('</Layer>', i));
    const last = (blk.match(/<Default>([^<]+)/) || [])[1]; if (!last) throw new Error('sin fechas');
    const t1 = new Date(last).getTime(); obsTimes = Array.from({ length: 24 }, (_, k) => new Date(t1 - (23 - k) * 1800e3).toISOString().slice(0, 19) + 'Z'); obsIdx = 23; return obsTimes;
  }
  async function showObs() {
    fctx.clearRect(0, 0, view.W, view.H); const tl = ui && ui.querySelector('.wxt'); if (tl) tl.style.display = 'none';
    try { await obsTimesGet(); } catch (e) { status('No se pudo consultar la lluvia observada (NASA GIBS).', true); return; }
    const t = obsTimes[obsIdx];
    if (obsLayer) { if (obsLayer._url !== OBS_URL(t)) obsLayer.setUrl(OBS_URL(t)); } else obsLayer = L.tileLayer(OBS_URL(t), { maxNativeZoom: 6, maxZoom: 21, opacity: Math.min(0.75, ST.opacity), className: 'wxobs', pane: 'wxPane', crossOrigin: true, attribution: 'Lluvia observada: NASA GPM IMERG vía <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>' }).addTo(map);
    const loc = new Date(t), ago = (Date.now() - loc.getTime()) / 3.6e6;
    status(`Observado por satélite (GPM IMERG Early): ${loc.toLocaleString('es-PE', { weekday: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })} hora de Perú · hace ${ago < 1 ? Math.round(ago * 60) + ' min' : ago.toFixed(1).replace('.0', '') + ' h'}`);
    const lg = $('wxLeg'); if (lg) { lg.innerHTML = `<span class="u">mm/h</span><input type="range" id="wxObsT" min="0" max="23" value="${obsIdx}" style="flex:1" title="Últimas 12 horas observadas"><img src="https://gibs.earthdata.nasa.gov/legends/GPM_Precipitation_Rate_H.svg" alt="Escala de lluvia de la NASA" style="height:34px;background:#fff;border-radius:4px">`; lg.title = 'Lluvia medida por la constelación de satélites GPM (NASA), cada 30 minutos, con unas 4 a 6 horas de retraso. Mueve el control para ver las últimas 12 horas.'; const r = $('wxObsT'); r.oninput = () => { obsIdx = +r.value; showObs(); }; }
  }
  function hideObs() { if (obsLayer) { map.removeLayer(obsLayer); obsLayer = null; } const tl = ui && ui.querySelector('.wxt'); if (tl) tl.style.display = ''; }
  function drawField() {
    if (!ST.data || !view) return;
    if (ST.layer === 'obs') { showObs(); return; } else hideObs();
    const d = ST.data, L = LAYERS[ST.layer], lt = lut(ST.layer), px = view.img.data, n = view.gw * view.gh, isAcc = L.key === 'A', isRain = ST.layer === 'rain' || isAcc, isCloud = ST.layer === 'cloud';
    const hrs = L.hours || 24, arr = isAcc ? accArr(hrs) : d[L.key], tt = isAcc ? 0 : ST.t;
    for (let i = 0; i < n; i++) {
      const la = view.lat[i], lo = view.lon[i], u = sample(d.U, ST.t, la, lo), v = sample(d.V, ST.t, la, lo);
      view.val[i] = sample(arr, tt, la, lo); view.rain[i] = isAcc ? Math.max(0, view.val[i]) / (hrs / 4) : Math.max(0, sample(d.P, ST.t, la, lo));
      // probabilidad de precipitación del conjunto de modelos: la llovizna que sólo da un modelo (sesgo típico) no se pinta
      if (!isAcc && d.Pc) { const c = sample(d.Pc, ST.t, la, lo); view.pf[i] = c >= 2.5 ? 1 : c >= 1.5 ? 0.6 : 0; if (!view.pf[i]) view.rain[i] = 0; }
      else if (!isAcc && d.Pp) { const pp = sample(d.Pp, ST.t, la, lo); view.pf[i] = isFinite(pp) ? S.clamp((pp - 30) / 40, 0, 1) : 1; view.rain[i] *= view.pf[i] >= 0.5 ? 1 : 0; } else view.pf[i] = 1;
      // en «Lluvia 24 h» las gotas marcan dónde lloverá
      view.u[i] = u; view.v[i] = v; view.sp[i] = Math.hypot(u, v);
    }
    // escala local: la paleta completa se reparte en el rango que hay en pantalla, así se notan las diferencias (en la sierra el viento es suave)
    let [lo, hi] = L.dom;
    if (ST.local) {
      if (isRain) { [lo, hi] = L.dom; } // la lluvia siempre en escala absoluta: estirar la paleta exageraba lloviznas mínimas
      else if (isCloud) { lo = 0; hi = 100; }
      else { lo = qtl(view.val, n, 0.02); hi = qtl(view.val, n, 0.98); const minSpan = ST.layer === 'wind' || ST.layer === 'gust' ? 3 : 6, c = (lo + hi) / 2; if (hi - lo < minSpan) { lo = c - minSpan / 2; hi = c + minSpan / 2; } if (ST.layer === 'wind' || ST.layer === 'gust') lo = Math.max(0, lo); }
    }
    ST.rng = [lo, hi];
    // umbral de lluvia perceptible: 0.2 mm/h (por debajo son trazas); acumulados: 1 mm en 24 h. Ligera < 2.5 mm/h, moderada 2.5–7.6, fuerte > 7.6 (AMS)
    const thr = isAcc ? 1 * hrs / 24 : 0.5, full = isAcc ? 10 * hrs / 24 : 4;
    for (let i = 0; i < n; i++) {
      const val = view.val[i]; let f = (val - lo) / (hi - lo || 1);
      const c = S.clamp(Math.round(f * 255), 0, 255) * 3;
      px[i * 4] = lt[c]; px[i * 4 + 1] = lt[c + 1]; px[i * 4 + 2] = lt[c + 2];
      px[i * 4 + 3] = isRain ? (val < thr || (!isAcc && view.pf[i] === 0) ? 0 : Math.round(255 * (0.62 + 0.38 * S.clamp((val - thr) / (full - thr), 0, 1) ** 0.7) * (isAcc ? 1 : 0.75 + 0.25 * view.pf[i]))) : isCloud ? Math.round(255 * S.clamp(val / 100, 0, 1) ** 0.8) : 255; // sin lluvia = transparente (se ve el mapa); con lluvia, color intenso
    }
    // velocidad de las partículas en pantalla: proporcional al viento y normalizada para que se vea a cualquier escala
    // velocidad física: 0.4 px por cuadro por cada m/s (2 m/s se ve lento, 10 m/s rápido), con tope para vientos muy fuertes
    for (let i = 0; i < n; i++) { const sp = view.sp[i], f = sp > 0.2 ? Math.min(Math.max(0.4 * sp, 0.35), 5) / sp : 0; /* con calma, deriva lenta pero visible */ view.u[i] *= f; view.v[i] *= -f; }
    view.wet = null;
    view.off.getContext('2d').putImageData(view.img, 0, 0);
    fctx.clearRect(0, 0, view.W, view.H); fctx.globalAlpha = isRain ? Math.min(1, ST.opacity + 0.25) : ST.opacity; fctx.imageSmoothingEnabled = true; fctx.imageSmoothingQuality = 'high';
    const pxPerDeg = view.W / Math.max(1e-6, map.getBounds().getEast() - map.getBounds().getWest()), cellPx = pxPerDeg * Math.min(d.dlat, d.dlon);
    fctx.filter = `blur(${S.clamp(cellPx * (isRain ? 0.1 : 0.18), 2, isRain ? 12 : 26).toFixed(1)}px)`; // suaviza como Windy
    fctx.drawImage(view.off, 0, 0, view.gw * view.step, view.gh * view.step); fctx.filter = 'none'; fctx.globalAlpha = 1;
    if (ui) legend();
    updateBubble();
  }
  const vec = (x, y) => { const i = Math.round(y / view.step) * view.gw + Math.round(x / view.step); return [view.u[i] || 0, view.v[i] || 0]; };
  const at = (arr, x, y) => arr[Math.round(y / view.step) * view.gw + Math.round(x / view.step)] || 0;
  function seed(p) { p.x = Math.random() * view.W; p.y = Math.random() * view.H; p.age = 0; p.max = 60 + Math.random() * 90; return p; }
  // gotas: aparecen donde llueve, más densas cuanto más fuerte es la lluvia, y caen inclinadas por el viento
  const RAIN_MIN = 0.5; // mm/h: gotas sólo con lluvia que se nota
  function rainCells() { const L = []; for (let i = 0; i < view.rain.length; i++) if (view.rain[i] >= RAIN_MIN) L.push(i); view.wet = L; return L; }
  function seedDrop(q) { const L = view.wet || rainCells(); if (!L.length) { q.age = 1e9; return q; } for (let k = 0; k < 6; k++) { const ci = L[(Math.random() * L.length) | 0], x = (ci % view.gw + Math.random() - 0.5) * view.step, y = (((ci / view.gw) | 0) + Math.random() - 0.5) * view.step, r = at(view.rain, x, y); if (r >= RAIN_MIN && Math.random() < Math.min(1, 0.45 + r / 6)) { q.x = x; q.y = y; q.age = 0; q.max = 14 + Math.random() * 16; q.r = r; return q; } } q.age = 1e9; return q; }
  function reset() {
    cancelAnimationFrame(raf); if (!W.active) return;
    place(); drawField();
    const n = S.clamp(Math.round(view.W * view.H / 1600), 400, 2200); parts = Array.from({ length: n }, () => seed({}));
    const wetF = rainCells().length / (view.rain.length || 1); drops = Array.from({ length: Math.round(S.clamp(view.W * view.H / 1400 * wetF, wetF > 0 ? 40 : 0, 900)) }, () => seedDrop({}));
    pctx.clearRect(0, 0, view.W, view.H); dctx.clearRect(0, 0, view.W, view.H);
    if (ST.parts || ST.drops) raf = requestAnimationFrame(frame);
  }
  function frame(ts) {
    if (!W.active || !view) return;
    if (ST.playing) {
      const dt = playLast ? ts - playLast : 0; playLast = ts;
      ST.t += dt / 450; const nt = ST.data.times.length - 1; if (ST.t > nt) ST.t = 0;
      if (ts - lastField > 110) { lastField = ts; drawField(); syncSlider(); }
    } else playLast = 0;
    // estelas largas (como Windy): el lienzo se desvanece poco a poco
    pctx.globalCompositeOperation = 'destination-in'; pctx.fillStyle = 'rgba(0,0,0,0.92)'; pctx.fillRect(0, 0, view.W, view.H);
    pctx.globalCompositeOperation = 'source-over'; pctx.lineCap = 'round';
    const dark = ST.layer === 'temp' || ST.layer === 'cloud', groups = [[], [], []];
    if (ST.parts) for (const p of parts) {
      const u = at(view.u, p.x, p.y), v = at(view.v, p.x, p.y), nx = p.x + u, ny = p.y + v;
      if (++p.age > p.max || nx < 0 || ny < 0 || nx > view.W || ny > view.H || (Math.abs(u) + Math.abs(v)) < 0.08) { seed(p); continue; }
      const sp = Math.hypot(u, v); groups[sp < 1.2 ? 0 : sp < 2.4 ? 1 : 2].push(p.x, p.y, nx, ny); p.x = nx; p.y = ny;
    }
    const styles = dark ? [['rgba(25,15,20,0.45)', 1.2], ['rgba(25,15,20,0.6)', 1.6], ['rgba(25,15,20,0.75)', 2.1]] : [['rgba(255,255,255,0.4)', 1], ['rgba(255,255,255,0.6)', 1.3], ['rgba(255,255,255,0.8)', 1.7]];
    groups.forEach((g, gi) => { if (!g.length) return; pctx.strokeStyle = styles[gi][0]; pctx.lineWidth = styles[gi][1]; pctx.beginPath(); for (let i = 0; i < g.length; i += 4) { pctx.moveTo(g[i], g[i + 1]); pctx.lineTo(g[i + 2], g[i + 3]); } pctx.stroke(); });
    // lluvia animada
    dctx.clearRect(0, 0, view.W, view.H);
    if (ST.drops && (ST.layer === 'rain' || ST.layer === 'wind' || LAYERS[ST.layer].key === 'A')) {
      dctx.lineCap = 'round'; dctx.strokeStyle = 'rgba(70,165,255,0.9)'; dctx.lineWidth = 1.4; dctx.beginPath();
      for (const q of drops) {
        if (++q.age > q.max) { seedDrop(q); continue; }
        const wu = at(view.u, q.x, q.y) * 0.9, fall = 5 + Math.min(5, q.r), len = 5 + Math.min(7, q.r * 1.5);
        const m = Math.hypot(wu, fall); dctx.moveTo(q.x, q.y); dctx.lineTo(q.x - wu / m * len, q.y - fall / m * len); q.x += wu; q.y += fall;
        if (q.y > view.H) q.age = 1e9;
      }
      dctx.stroke();
    }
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
        <label class="wxr"><span>Viento <i style="display:inline-block;width:18px;height:2px;background:#fff;vertical-align:middle;margin-left:4px;border-radius:2px;box-shadow:0 0 0 1px #0003"></i> estelas blancas</span><input type="checkbox" id="wxPa" checked></label>
        <label class="wxr"><span>Lluvia <i style="display:inline-block;width:2px;height:12px;background:#46a5ff;vertical-align:middle;margin:0 4px;transform:rotate(12deg)"></i> gotas azules</span><input type="checkbox" id="wxDr" checked></label>
        <label class="wxr" title="Local: la paleta de colores se ajusta a los valores que hay en pantalla (resalta las diferencias). Global: escala fija como Windy."><span>Escala de color</span><select id="wxSc"><option value="1">Local (resalta)</option><option value="0">Global fija</option></select></label>
        <div class="wxs" id="wxStat">—</div>
      </div>
      <div class="wxleg" id="wxLeg"></div>
      <div class="wxt"><button id="wxPlay" aria-label="Reproducir">▶</button><div class="wxtr"><div id="wxDays"></div><input type="range" id="wxSl" min="0" max="1" step="0.01" value="0" aria-label="Hora"><div class="wxb" id="wxBub">—</div></div></div>`;
    wrap.appendChild(ui);
    ['click', 'dblclick', 'wheel', 'mousedown', 'touchstart', 'pointerdown'].forEach(ev => ui.querySelectorAll('.wxp,.wxt,.wxleg').forEach(n => L.DomEvent.on(n, ev, L.DomEvent.stopPropagation)));
    $('wxX').onclick = () => { W.userClosed = true; W.toggle(false); };
    $('wxLay').onclick = e => { const b = e.target.closest('button'); if (!b) return; const was = ST.layer; ST.layer = b.dataset.l; [...$('wxLay').children].forEach(x => x.classList.toggle('on', x === b)); if (was === 'obs' && ST.data) status(`${MODELS.find(m => m[0] === ST.model)[1]} · actualizado ${ST.data.at.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`); drawField(); if (ST.layer === 'rain') rainHint(); };
    $('wxMod').onchange = e => { ST.model = e.target.value; fetchData(); };
    $('wxOp').oninput = e => { ST.opacity = +e.target.value; drawField(); };
    $('wxPa').onchange = e => { ST.parts = e.target.checked; reset(); };
    $('wxDr').onchange = e => { ST.drops = e.target.checked; };
    $('wxSc').onchange = e => { ST.local = e.target.value === '1'; drawField(); };
    $('wxPlay').onclick = () => { ST.playing = !ST.playing; $('wxPlay').textContent = ST.playing ? '❚❚' : '▶'; if (ST.playing && !ST.parts) { ST.parts = true; $('wxPa').checked = true; reset(); } };
    $('wxSl').oninput = e => { ST.t = +e.target.value; drawField(); };
    $('wxLeg').onclick = () => { if (ST.layer !== 'wind' && ST.layer !== 'gust') return; ST.wu = (ST.wu + 1) % WUNITS.length; legend(); updateBubble(); };
    legend();
  }
  const nice = (lo, hi, n) => { const span = hi - lo || 1, st0 = span / n, mg = Math.pow(10, Math.floor(Math.log10(st0))), st = [1, 2, 2.5, 5, 10].map(x => x * mg).find(x => x >= st0) || 10 * mg, out = []; for (let v = Math.ceil(lo / st) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(6)); return out; };
  function legend() {
    const L = LAYERS[ST.layer], [a, b] = ST.rng || L.dom, isRain = ST.layer === 'rain' || L.key === 'A'; let unit = L.unit, f = 1;
    if (ST.layer === 'wind' || ST.layer === 'gust') [unit, f] = WUNITS[ST.wu];
    const ticks = isRain ? nice(0, b, 4).filter(v => v <= b) : nice(a, b, 5);
    const pos = v => isRain ? S.clamp(v / (b || 1), 0, 1) * 100 : S.clamp((v - a) / (b - a || 1), 0, 1) * 100;
    const grad = Array.from({ length: 24 }, (_, i) => { const t = i / 23, lt = lut(ST.layer), c = Math.round(t * 255) * 3; return `rgb(${lt[c]},${lt[c + 1]},${lt[c + 2]}) ${(t * 100).toFixed(1)}%`; }).join(',');
    const fm = v => { const x = v * f; return Math.abs(x) < 10 && x % 1 ? x.toFixed(1) : Math.round(x); };
    $('wxLeg').innerHTML = `<span class="u">${unit}</span><div class="g" style="background:linear-gradient(90deg,${grad})">${ticks.map(v => `<i style="left:${pos(v)}%">${fm(v)}</i>`).join('')}</div>`;
    $('wxLeg').title = isRain ? (L.key === 'A' ? 'Escala fija. Transparente: menos de 1 mm por día.' : 'Escala fija. Se pinta la lluvia de 0.5 mm/h o más sólo donde al menos 2 de 3 modelos (ECMWF, GFS, ICON) coinciden; más intensa si coinciden los 3. Ligera hasta 2.5 mm/h, moderada hasta 7.6, fuerte más de 7.6.') : (ST.local ? 'Escala local: colores ajustados al rango en pantalla. ' : 'Escala global fija. ') + (ST.layer === 'wind' || ST.layer === 'gust' ? 'Clic para cambiar la unidad.' : '');
  }
  // si en la hora elegida no llueve en pantalla, avisa cuándo llueve en los próximos días
  function rainHint() {
    const d = ST.data; if (!d || !view) return; const n = view.gw * view.gh; let mx = 0; for (let i = 0; i < n; i++) mx = Math.max(mx, view.rain[i]); if (mx >= 0.5) return;
    let best = -1, bv = 0; for (let t = Math.ceil(ST.t); t < d.times.length; t++) { let m = 0; const P = d.P[t]; for (let p = 0; p < P.length; p++) m = Math.max(m, P[p]); if (m > bv + 0.05) { bv = m; best = t; } if (bv > 1) break; }
    if (best >= 0 && bv > 0.1) S.toast(`Ahora no llueve en esta zona. La próxima lluvia del pronóstico: ${fmtT(d.times[best])} (hasta ${S.fmt(bv, 1)} mm/h). Mueve la línea de tiempo o pulsa ▶. También puedes ver «Lluvia 24 h».`, 'info', 9000);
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
  // intensidad de la lluvia (American Meteorological Society): ligera hasta 2.5 mm/h, moderada 2.6–7.6, fuerte más de 7.6
  const intens = p => p < 0.2 ? 'sin lluvia o trazas' : p <= 2.5 ? 'ligera' : p <= 7.6 ? 'moderada' : 'fuerte';
  const WMO = { 0: 'despejado', 1: 'mayormente despejado', 2: 'parcialmente nublado', 3: 'cubierto', 45: 'niebla', 48: 'niebla con escarcha', 51: 'llovizna ligera', 53: 'llovizna', 55: 'llovizna intensa', 56: 'llovizna helada', 57: 'llovizna helada intensa', 61: 'lluvia ligera', 63: 'lluvia moderada', 65: 'lluvia fuerte', 66: 'lluvia helada', 67: 'lluvia helada fuerte', 71: 'nevada ligera', 73: 'nevada', 75: 'nevada fuerte', 77: 'granizo fino', 80: 'chubascos ligeros', 81: 'chubascos', 82: 'chubascos fuertes', 85: 'chubascos de nieve', 86: 'chubascos de nieve fuertes', 95: 'tormenta', 96: 'tormenta con granizo', 99: 'tormenta con granizo fuerte' };
  // condiciones actuales en el punto exacto (no interpoladas de la grilla), con la lluvia de los últimos 15 minutos
  async function nowAt(lat, lon) {
    const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&current=precipitation,rain,showers,weather_code,temperature_2m,cloud_cover,wind_speed_10m&minutely_15=precipitation&past_minutely_15=4&forecast_minutely_15=4&models=${ST.model}&timezone=auto`);
    if (!r.ok) throw new Error('HTTP ' + r.status); const j = await r.json(), c = j.current || {};
    const m15 = (j.minutely_15 && j.minutely_15.precipitation || []).filter(v => v != null), last = m15.length ? m15[Math.min(m15.length - 1, 4)] : null;
    const pr = c.precipitation ?? 0, wc = WMO[c.weather_code] || '—', rain = pr >= 0.1 || (c.weather_code >= 51 && c.weather_code <= 99);
    return `<b>Ahora en este punto</b> (${(c.time || '').slice(11, 16)} hora local): ${wc}${rain ? '' : ', <b>sin lluvia</b>'}<br>Lluvia de la última hora: <b>${S.fmt(pr, 1)} mm</b>${last != null ? ` · últimos 15 min: <b>${S.fmt(last, 1)} mm</b>` : ''}<br>Temperatura ${S.fmt(c.temperature_2m, 1)} °C · nubosidad ${S.fmt(c.cloud_cover, 0)} %<br><span style="opacity:.75">Es un modelo numérico (${MODELS.find(x => x[0] === ST.model)[1]}), no una observación: puede diferir de lo que ves por la ventana.</span>`;
  }
  function onClick(e) {
    if (!W.active || !ST.data) return;
    const h = $('hint'); if (h && h.classList.contains('on')) return;
    const { lat, lng } = e.latlng, d = ST.data;
    let lo = lng; while (lo < d.w - 180) lo += 360; while (lo > d.w + 180) lo -= 360;
    const u = sample(d.U, ST.t, lat, lo), v = sample(d.V, ST.t, lat, lo), sp = Math.hypot(u, v), dir = (Math.atan2(-u, -v) * 180 / Math.PI + 360) % 360;
    const p = Math.max(0, sample(d.P, ST.t, lat, lo)), t = sample(d.T, ST.t, lat, lo), when = new Date(Math.round((d.times[0].getTime() + ST.t * 3.6e6) / 3.6e6) * 3.6e6);
    const pop = L.popup({ className: 'wxpop', maxWidth: 280 }).setLatLng(e.latlng).setContent(`<b>${fmtT(when)}</b><br>Viento: <b>${S.fmt(sp, 1)} m/s</b> (${S.fmt(sp * 3.6, 0)} km/h) del ${DIRS[Math.round(dir / 22.5) % 16]}<br>Ráfagas: <b>${S.fmt(sample(d.G, ST.t, lat, lo), 1)} m/s</b> · nubosidad <b>${S.fmt(sample(d.C, ST.t, lat, lo), 0)} %</b><br>Lluvia: <b>${S.fmt(p, 1)} mm/h</b> (${intens(p)})${d.Pm ? `<br><span style="opacity:.85">Modelos: ${d.CM.map((m, k) => `${['ECMWF', 'GFS', 'ICON'][k]} ${S.fmt(Math.max(0, sample(d.Pm[k], ST.t, lat, lo)), 1)}`).join(' · ')} mm/h → ${sample(d.Pc, ST.t, lat, lo) >= 1.5 ? '<b>coinciden en lluvia</b>' : '<b>no coinciden: no se pinta</b>'}</span>` : d.Pp ? ` · probabilidad <b>${S.fmt(sample(d.Pp, ST.t, lat, lo), 0)} %</b>` : ''} · 24 h: <b>${S.fmt(sample(accArr(24), 0, lat, lo), 1)}</b> · 3 días: <b>${S.fmt(sample(accArr(72), 0, lat, lo), 1)}</b> · 7 días: <b>${S.fmt(sample(accArr(168), 0, lat, lo), 0)} mm</b><br>Temperatura: <b>${S.fmt(t, 1)} °C</b><br><span style="color:#888;font-size:11px">${MODELS.find(m => m[0] === d.model)[1]} vía Open-Meteo · interpolado</span>`).openOn(map);
    pop.setContent(pop.getContent() + `<div class="wxnow" style="margin-top:6px;padding-top:6px;border-top:1px solid #0002">Consultando las condiciones actuales en este punto exacto…</div>`);
    nowAt(lat, lng).then(h => { const el = pop.getElement() && pop.getElement().querySelector('.wxnow'); if (el) el.innerHTML = h; }).catch(() => { const el = pop.getElement() && pop.getElement().querySelector('.wxnow'); if (el) el.textContent = 'No se pudo consultar el punto exacto.'; });
  }
  const onMoveStart = () => { cancelAnimationFrame(raf); if (pctx && view) { pctx.clearRect(0, 0, view.W, view.H); dctx.clearRect(0, 0, view.W, view.H); } };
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
      if (ui) ui.hidden = true; if (pane) pane.style.display = 'none'; hideObs();
      map.off('movestart', onMoveStart).off('zoomstart', onZoomStart).off('moveend', onMoveEnd).off('click', onClick);
      map.attributionControl.removeAttribution('Pronóstico: <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0)');
      document.body.classList.remove('wx-on');
    }
  };
})(window.SED);
