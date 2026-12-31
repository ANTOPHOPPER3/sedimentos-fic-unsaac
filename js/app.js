/* Interfaz principal: mapa, búsqueda, delimitación, subcuencas, Gavrilović y sensibilidad */
'use strict';
(function (S) {
  const $ = S.$, G = S.G, B = S.B, E = S.E;
  const st = S.st = { units: [], layers: {}, cfg: {} };

  /* =============== configuración =============== */
  const CFG_DEF = { titulo: 'Análisis y simulación de producción de sedimentos', subtitulo: 'Facultad de Ingeniería Civil · UNSAAC', pie: 'PARA NUESTRA AMADA FACULTAD DE INGENIERÍA CIVIL', autores: '', mapa_inicio: { lat: -14.45, lon: -71.6, zoom: 8 }, aviso: '' };
  async function loadCfg() {
    let c = {};
    try { const r = await fetch('config.json', { cache: 'no-store' }); if (r.ok) c = await r.json(); } catch (e) { }
    st.cfg = Object.assign({}, CFG_DEF, c);
    $('appTitle').textContent = st.cfg.titulo; $('appSub').textContent = st.cfg.subtitulo; $('appFoot').textContent = st.cfg.pie; $('footIng').textContent = st.cfg.pie_ingenieros || ''; $('footAut').textContent = st.cfg.pie_autores || ''; $('footIng').hidden = !st.cfg.pie_ingenieros; $('footAut').hidden = !st.cfg.pie_autores;
    if (st.cfg.acreditacion) { const m = String(st.cfg.acreditacion).match(/^(.*?)(\S+)$/); $('appAcred').querySelector('.at').textContent = m ? m[1].trim() : st.cfg.acreditacion; $('appAcred').querySelector('.ai').textContent = m ? m[2] : ''; } $('appAcred').hidden = !st.cfg.acreditacion;
    if (Array.isArray(st.cfg.fotos_encabezado) && st.cfg.fotos_encabezado.length) document.querySelector('.hero').innerHTML = st.cfg.fotos_encabezado.filter(f => /^(img\/|https:\/\/)/.test(f)).map((f, i) => `<i class="${i ? '' : 'on'}" style="background-image:url('${S.esc(f)}')"></i>`).join('');
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setInterval(() => { const h = document.querySelectorAll('.hero i'); if (h.length < 2) return; const k = [...h].findIndex(x => x.classList.contains('on')); h[k].classList.remove('on'); h[(k + 1) % h.length].classList.add('on'); }, 7000);
    if (st.cfg.enlace_facultad && /^https:\/\//.test(st.cfg.enlace_facultad)) { const a = document.createElement('a'); a.href = st.cfg.enlace_facultad; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Página de la facultad'; $('footCred').after(a); }
    return st.cfg;
  }

  /* =============== mapa =============== */
  let map, bases = {}, lyr = {};
  function initMap(cfg) {
    map = L.map('map', { zoomControl: true, preferCanvas: true, worldCopyJump: true, doubleClickZoom: false, maxZoom: 21 }).setView([cfg.mapa_inicio.lat, cfg.mapa_inicio.lon], cfg.mapa_inicio.zoom);
    map.zoomControl.setPosition('bottomright');
    L.control.scale({ imperial: false, position: 'bottomright' }).addTo(map);
    // imagen satelital con el mayor detalle disponible: pide el nivel más fino y, si Esri no lo tiene en ese lugar,
    // usa el último nivel existente ampliado con interpolación de alta calidad y un leve realce de nitidez
    const SatLayer = L.TileLayer.extend({
      createTile(co, done) {
        const tile = document.createElement('canvas'); tile.width = tile.height = 256; const ctx = tile.getContext('2d');
        const url = (z, x, y) => `https://clarity.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${x}?blankTile=false`;
        const tryZ = (dz) => {
          const z = co.z - dz, f = 2 ** dz, x = Math.floor(co.x / f), y = Math.floor(co.y / f), img = new Image(); img.crossOrigin = 'anonymous';
          img.onload = () => {
            const sz = 256 / f, sx = (co.x - x * f) * sz, sy = (co.y - y * f) * sz;
            ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, sx, sy, sz, sz, 0, 0, 256, 256);
            if (dz > 0) sharpen(ctx, Math.min(0.55, 0.25 + 0.12 * dz));
            done(null, tile);
          };
          img.onerror = () => { if (dz < 6 && z > 1) tryZ(dz + 1); else done(null, tile); };
          img.src = url(z, x, y);
        };
        tryZ(0); return tile;
      }
    });
    function sharpen(ctx, a) { // máscara de enfoque 3×3
      const im = ctx.getImageData(0, 0, 256, 256), s = im.data, o = new Uint8ClampedArray(s);
      for (let y = 1; y < 255; y++) for (let x = 1; x < 255; x++) { const i = (y * 256 + x) * 4; for (let c = 0; c < 3; c++) { const v = s[i + c], b = (s[i - 4 + c] + s[i + 4 + c] + s[i - 1024 + c] + s[i + 1024 + c]) / 4; o[i + c] = v + a * 4 * (v - b) * 0.5; } }
      im.data.set(o); ctx.putImageData(im, 0, 0);
    }
    bases.sat = L.layerGroup([
      new SatLayer('', { maxZoom: 21, maxNativeZoom: 20, attribution: 'Imágenes © Esri, Maxar, Earthstar Geographics' }),
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 17, opacity: 0.85 })]);
    bases.topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 17, attribution: '© OpenStreetMap, SRTM · estilo © OpenTopoMap (CC-BY-SA)' });
    bases.osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© colaboradores de OpenStreetMap' });
    bases.sat.addTo(map);
    map.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    $('baseSw').onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      Object.values(bases).forEach(l => map.removeLayer(l)); bases[b.dataset.b].addTo(map);
      [...$('baseSw').children].forEach(x => x.classList.toggle('on', x === b));
    };
    lyr.dem = null; lyr.basin = L.featureGroup().addTo(map); lyr.streams = L.featureGroup().addTo(map); lyr.marks = L.featureGroup().addTo(map); lyr.w = null; lyr.poi = L.layerGroup().addTo(map); lyr.rect = L.layerGroup().addTo(map);
    map.on('mousemove', e => {
      const { lat, lng } = e.latlng; const u = S.toUTM(lat, lng);
      let z = ''; if (st.grid) { const [r, c] = G.rcFromLL(st.grid, lat, lng); if (r >= 0 && c >= 0 && r < st.grid.ny && c < st.grid.nx) { const v = st.grid.z[r * st.grid.nx + c]; if (v === v) z = ` · cota ${S.fmt(v, 1)} m`; } }
      $('coords').textContent = `${lat.toFixed(5)}, ${lng.toFixed(5)} · UTM ${u.zone} ${S.fmtInt(u.e)} E ${S.fmtInt(u.n)} N${z}`;
    });
    map.on('click', onMapClick);
    // atajo como Global Watersheds: doble clic sobre un río = punto de salida + delimitación automática
    map.on('dblclick', e => {
      if (clickMode || !$('busy').hidden || !$('simView').hidden || !$('v3View').hidden) return;
      map.closePopup(); const tip = $('dblTip'); if (tip) tip.remove();
      setOutlet(e.latlng.lat, e.latlng.lng); runBasin();
    });
  }
  function hint(t) { const h = $('hint'); h.textContent = t || ''; h.classList.toggle('on', !!t); }
  function renderOvl() {
    const items = [];
    if (lyr.dem) items.push(['dem', 'Relieve del DEM']);
    if (st.units.length) items.push(['basin', 'Cuenca y subcuencas'], ['streams', 'Red de drenaje']);
    if (lyr.w) items.push(['w', 'Mapa de producción W']);
    const box = $('ovl'); box.hidden = !items.length;
    box.innerHTML = items.map(([k, t]) => `<label><input type="checkbox" data-l="${k}" ${lyr[k] && map.hasLayer(lyr[k]) ? 'checked' : ''}>${t}</label>`).join('');
    box.querySelectorAll('input').forEach(i => i.onchange = () => { const l = lyr[i.dataset.l]; if (!l) return; i.checked ? l.addTo(map) : map.removeLayer(l); if (i.dataset.l === 'w') $('cbar').classList.toggle('on', i.checked); });
  }

  /* =============== pestañas =============== */
  const TABS = ['terreno', 'cuenca', 'clima', 'epm', 'sens', 'sim', 'rep', 'met'];
  function showTab(t) {
    if (!TABS.includes(t)) t = 'terreno';
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('.pane').forEach(p => p.classList.toggle('on', p.id === 'p-' + t));
    if (location.hash.slice(1) !== t) history.replaceState(null, '', '#' + t);
    if (t === 'met') S.Method.render($('p-met'));
    if (t === 'clima') { S.Clima.render(st); S.Pisco && S.Pisco.render(st); S.Caudal && S.Caudal.render(st); if (!S.Wx.userClosed && !S.Wx.active) setTimeout(() => { S.Wx.toggle(true); S.Wx.auto = true; }, 120); }
    else if (S.Wx && S.Wx.active && S.Wx.auto) { S.Wx.toggle(false); S.Wx.auto = false; }
    setTimeout(() => map && map.invalidateSize(), 50);
  }
  S.showTab = showTab;

  /* =============== búsqueda =============== */
  function parseCoord(q) {
    q = q.trim().replace(/[°º]/g, ' ');
    let m = q.match(/^(-?\d+(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d+(?:[.,]\d+)?)$/);
    if (m) { const a = S.num(m[1]), b = S.num(m[2]); if (Math.abs(a) <= 90 && Math.abs(b) <= 180 && (Math.abs(a) < 100)) return { lat: a, lon: b }; }
    m = q.match(/^(\d{1,2})\s*([a-zA-Z])?\s+(\d{5,7}(?:[.,]\d+)?)\s*[,;\s]\s*(\d{6,8}(?:[.,]\d+)?)$/);
    if (m) {
      const zone = +m[1], band = (m[2] || 'S').toUpperCase(), south = band < 'N' || band === 'S';
      const p = `+proj=utm +zone=${zone}${south ? ' +south' : ''} +datum=WGS84 +units=m +no_defs`;
      const [lon, lat] = proj4(p, S.CRS.GEO, [S.num(m[3]), S.num(m[4])]); return { lat, lon, utm: true };
    }
    m = q.match(/^(\d{5,7}(?:[.,]\d+)?)\s*[,;\s]\s*(\d{6,8}(?:[.,]\d+)?)$/);
    if (m) { const c = map.getCenter(); const p = S.utmProj(c.lat, c.lng); const [lon, lat] = proj4(p, S.CRS.GEO, [S.num(m[1]), S.num(m[2])]); return { lat, lon, utm: true, guess: true }; }
    return null;
  }
  let sAbort = null, sItems = [], sSel = -1;
  async function geocode(q) {
    if (sAbort) sAbort.abort(); sAbort = new AbortController(); const sig = sAbort.signal;
    const c = map.getCenter();
    const nom = fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=es&q=${encodeURIComponent(q)}`, { signal: sig, headers: { 'Accept': 'application/json' } })
      .then(r => r.ok ? r.json() : []).then(a => a.map(x => ({ name: x.name || x.display_name.split(',')[0], detail: x.display_name, lat: +x.lat, lon: +x.lon, src: 'OpenStreetMap', bb: x.boundingbox }))).catch(() => []);
    const pho = fetch(`https://photon.komoot.io/api/?limit=8&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}&q=${encodeURIComponent(q)}`, { signal: sig })
      .then(r => r.ok ? r.json() : { features: [] }).then(j => (j.features || []).map(f => { const p = f.properties; return { name: p.name || q, detail: [p.name, p.district, p.city || p.county, p.state, p.country].filter(Boolean).join(', '), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], src: 'Photon' }; })).catch(() => []);
    const all = (await Promise.all([nom, pho])).flat();
    const out = [];
    for (const r of all) if (!out.some(o => Math.abs(o.lat - r.lat) < 0.003 && Math.abs(o.lon - r.lon) < 0.003)) out.push(r);
    // primero los resultados del Perú y los más cercanos a la vista actual
    const pe = r => /Per[uú]/i.test(r.detail) ? 0 : 1, dist = r => (r.lat - c.lat) ** 2 + (r.lon - c.lng) ** 2;
    out.sort((a, b) => pe(a) - pe(b) || dist(a) - dist(b));
    return out;
  }
  async function doSearch() {
    const q = $('q').value.trim(); if (!q) return;
    const co = parseCoord(q);
    if (co) { goTo(co.lat, co.lon, 14, co.guess ? 'Coordenadas UTM (zona de la vista actual)' : 'Coordenadas'); $('qRes').classList.remove('on'); return; }
    const box = $('qRes'); box.innerHTML = '<div class="muted">Buscando…</div>'; box.classList.add('on');
    const res = await geocode(q);
    sItems = res; sSel = -1;
    if (!res.length) {
      box.innerHTML = `<div class="muted"><b>No se encontró «${S.esc(q)}».</b><small>Muchos caseríos y bocatomas no están en los mapas libres. Escribe sus coordenadas, por ejemplo <b>-14.9315, -71.5753</b> o <b>19S 222971 8347640</b>, o haz clic en el mapa.</small></div>`;
      return;
    }
    box.innerHTML = res.map((r, i) => `<div data-i="${i}"><b>${S.esc(r.name)}</b><small>${S.esc(r.detail)} · ${S.esc(r.src)}</small></div>`).join('');
  }
  // sugerencias mientras se escribe (Photon está hecho para autocompletar; Nominatim no lo permite en su política de uso)
  const TIPO = { city: 'Ciudad', town: 'Pueblo', village: 'Pueblo', hamlet: 'Caserío', locality: 'Localidad', suburb: 'Barrio', neighbourhood: 'Barrio', river: 'Río', stream: 'Quebrada', canal: 'Canal', lake: 'Laguna', water: 'Cuerpo de agua', reservoir: 'Represa', dam: 'Presa', weir: 'Barraje', peak: 'Cerro / nevado', volcano: 'Volcán', glacier: 'Glaciar', valley: 'Valle', state: 'Región', county: 'Provincia', district: 'Distrito', university: 'Universidad', school: 'Colegio', bridge: 'Puente', road: 'Vía', primary: 'Carretera', secondary: 'Carretera', trunk: 'Carretera', residential: 'Calle', administrative: 'Límite administrativo' };
  let sugT = 0, sugAbort = null;
  function suggest() {
    clearTimeout(sugT); const q = $('q').value.trim(), box = $('qRes');
    if (q.length < 3) { box.classList.remove('on'); sItems = []; sSel = -1; return; }
    const co = parseCoord(q);
    if (co) { sItems = [{ name: `${co.lat.toFixed(5)}, ${co.lon.toFixed(5)}`, detail: co.guess ? 'Coordenadas UTM (zona de la vista actual)' : co.utm ? 'Coordenadas UTM' : 'Coordenadas', lat: co.lat, lon: co.lon, src: 'coordenadas', coord: true }]; sSel = 0; renderSug(q); return; }
    sugT = setTimeout(async () => {
      if (sugAbort) sugAbort.abort(); sugAbort = new AbortController();
      const c = map.getCenter();
      try {
        const j = await (await fetch(`https://photon.komoot.io/api/?limit=8&lat=${c.lat.toFixed(3)}&lon=${c.lng.toFixed(3)}&location_bias_scale=0.3&q=${encodeURIComponent(q)}`, { signal: sugAbort.signal })).json();
        if ($('q').value.trim() !== q) return;
        const out = [];
        (j.features || []).forEach(f => { const p = f.properties, r = { name: p.name || q, tipo: TIPO[p.osm_value] || '', detail: [p.district, p.city || p.county, p.state, p.country].filter((v, k, a) => v && v !== p.name && a.indexOf(v) === k).join(', '), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], src: 'Photon' }; if (!out.some(o => Math.abs(o.lat - r.lat) < 0.003 && Math.abs(o.lon - r.lon) < 0.003)) out.push(r); });
        const pe = r => /Per[uú]/i.test(r.detail) ? 0 : 1; out.sort((a, b) => pe(a) - pe(b));
        sItems = out; sSel = -1;
        if (out.length) renderSug(q); else box.classList.remove('on');
      } catch (e) { /* abortada o sin conexión: se ignora */ }
    }, 280);
  }
  function renderSug(q) {
    const box = $('qRes'), rx = new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').split(/\s+/).filter(Boolean).join('|') + ')', 'ig');
    const hl = t => S.esc(t).replace(rx, '<mark>$1</mark>');
    box.innerHTML = sItems.map((r, i) => `<div data-i="${i}" class="${i === sSel ? 'sel' : ''}"><b>${r.coord ? '📍 ' : ''}${hl(r.name)}</b><small>${r.tipo ? `<span class="stipo">${S.esc(r.tipo)}</span> ` : ''}${S.esc(r.detail)}</small></div>`).join('') + `<div class="muted" style="cursor:default;font-size:11px;padding:4px 12px">Enter: buscar en más fuentes · ↑ ↓ para elegir</div>`;
    box.classList.add('on');
  }
  function goTo(lat, lon, zoom, label) {
    map.setView([lat, lon], zoom || 13);
    lyr.poi.clearLayers();
    L.circleMarker([lat, lon], { radius: 7, color: '#fff', weight: 2, fillColor: '#8f2236', fillOpacity: 1 }).bindTooltip(label || 'Lugar buscado', { className: 'lbl', direction: 'top' }).addTo(lyr.poi);
    S.toast('Si es tu punto de salida, pulsa «Marcar en el mapa» y haz clic sobre el río.', 'info', 6000);
  }
  function initSearch() {
    $('qGo').onclick = doSearch;
    $('q').addEventListener('input', suggest);
    $('q').addEventListener('focus', () => { if (sItems.length && $('q').value.trim().length >= 3) $('qRes').classList.add('on'); });
    $('q').addEventListener('keydown', e => {
      const box = $('qRes');
      if (e.key === 'Enter') { e.preventDefault(); if (sSel >= 0 && sItems[sSel]) pickRes(sSel); else doSearch(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (!sItems.length) return; e.preventDefault(); sSel = (sSel + (e.key === 'ArrowDown' ? 1 : -1) + sItems.length) % sItems.length; [...box.querySelectorAll('[data-i]')].forEach((d, i) => d.classList.toggle('sel', i === sSel)); }
      else if (e.key === 'Escape') box.classList.remove('on');
    });
    $('qRes').onclick = e => { const d = e.target.closest('[data-i]'); if (d) pickRes(+d.dataset.i); };
    document.addEventListener('click', e => { if (!e.target.closest('.search')) $('qRes').classList.remove('on'); });
  }
  function pickRes(i) { const r = sItems[i]; if (!r) return; clearTimeout(sugT); $('qRes').classList.remove('on'); $('q').value = r.coord ? $('q').value : r.name; goTo(r.lat, r.lon, 14, r.coord ? r.detail : r.name); }

  /* =============== punto de salida =============== */
  let clickMode = null; // 'outlet' | 'sub' | 'rect1' | 'rect2'
  function setMode(m, text) { clickMode = m; hint(text); map.getContainer().style.cursor = m ? 'crosshair' : ''; }
  S.setMode = setMode;
  function setOutlet(lat, lon) {
    st.outletLL = { lat, lon };
    lyr.marks.clearLayers();
    L.marker([lat, lon], { icon: L.divIcon({ className: 'out-ico', iconSize: [18, 18] }), zIndexOffset: 1000 }).bindTooltip('Punto de salida', { className: 'lbl', direction: 'top', offset: [0, -8] }).addTo(lyr.marks);
    const u = S.toUTM(lat, lon);
    $('outletInfo').innerHTML = `<b>Punto de salida:</b> ${lat.toFixed(5)}, ${lon.toFixed(5)} · UTM ${u.zone} ${S.fmtInt(u.e)} E, ${S.fmtInt(u.n)} N`;
  }
  async function onMapClick(e) {
    const { lat, lng } = e.latlng;
    if (clickMode === 'outlet') { setMode(null); setOutlet(lat, lng); return; }
    if (clickMode === 'sub') { setMode(null); addSubPoint(lat, lng); return; }
    if (clickMode === 'rect1') { st.rectA = [lat, lng]; setMode('rect2', 'Haz clic en la esquina opuesta del rectángulo'); return; }
    if (clickMode === 'rect2') { setMode(null); S.SimUI.fromRect(st.rectA, [lat, lng]); return; }
  }

  /* =============== terreno desde archivo =============== */
  async function loadFile(f) {
    const name = f.name, ext = name.split('.').pop().toLowerCase();
    try {
      S.busy('Leyendo ' + name + '…');
      let g;
      if (ext === 'tif' || ext === 'tiff') { const ras = await G.readTiff(await f.arrayBuffer(), name); S.busy('Preparando grilla…'); g = G.rasterToGrid(ras); g.name = name; g.source = 'archivo'; }
      else {
        const text = await f.text();
        if (/^\s*ncols/i.test(text)) { const ras = await G.readASC(text, name); g = G.rasterToGrid(ras); g.name = name; g.source = 'archivo'; }
        else { S.busy(null); g = await G.readPoints(text, name); }
      }
      const s = G.stats(g); if (!s.n) throw new Error('El archivo no tiene celdas con cota.');
      st.fileGrid = g; st.fileGrid.dir = null;
      showDEM(g);
      $('demInfo').innerHTML = `<b>${S.esc(g.name)}</b><br>${S.fmtInt(g.nx)} × ${S.fmtInt(g.ny)} celdas de ${S.fmt(G.cellSizeM(g), 2)} m · cotas ${S.fmt(s.min, 1)} a ${S.fmt(s.max, 1)} m${g.npts ? ' · ' + S.fmtInt(g.npts) + ' puntos' : ''}`;
      map.fitBounds(G.boundsLL(g), { padding: [20, 20] });
      S.toast('Terreno cargado. Marca el punto de salida y pulsa «Delimitar cuenca».', 'ok');
    } catch (e) { if (e.message !== 'Cancelado') S.toast('No se pudo leer el archivo: ' + e.message, 'err', 8000); }
    finally { S.busy(null); }
  }
  function showDEM(g, visible = true) {
    if (lyr.dem) map.removeLayer(lyr.dem);
    const ov = G.overlay(g, G.hillshadeFn(g, { alpha: 215 }), 1800);
    lyr.dem = L.imageOverlay(ov.url, ov.bounds, { opacity: 0.85, interactive: false });
    if (visible) { lyr.dem.addTo(map); lyr.dem.bringToBack(); }
    renderOvl();
  }

  // enlace compartido (?lat=…&lon=…): abre la página y delimita esa cuenca con el terreno automático
  function bootFromURL() {
    const q = new URLSearchParams(location.search), lat = parseFloat(q.get('lat')), lon = parseFloat(q.get('lon'));
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 60 || Math.abs(lon) > 180) return;
    const aj = parseFloat(q.get('ajuste')); if (isFinite(aj) && aj > 0) $('snapR').value = aj;
    const r = document.querySelector('input[name=dsrc][value=auto]'); if (r) { r.checked = true; r.dispatchEvent(new Event('change')); }
    map.setView([lat, lon], 12); setOutlet(lat, lon); S.toast('Abriendo la cuenca del enlace compartido…', 'info', 4000); runBasin();
  }
  /* =============== delimitación =============== */
  async function runBasin() {
    if (!st.outletLL) { S.toast('Primero marca el punto de salida en el mapa o escribe sus coordenadas.', 'warn'); return; }
    const src = document.querySelector('input[name=dsrc]:checked').value;
    const snapR = S.num($('snapR').value, 150);
    try {
      let g, outlet, up;
      if (src === 'file') {
        g = st.fileGrid; if (!g) { S.toast('Sube primero tu DEM o archivo de puntos.', 'warn'); return; }
        if (!g.dir) { S.busy('Calculando direcciones de flujo…', 0); await B.hydrology(g, (p, m) => S.busy(m, p)); }
        outlet = B.snap(g, st.outletLL.lat, st.outletLL.lon, snapR);
        if (outlet < 0) throw new Error('El punto de salida está fuera del DEM cargado.');
        up = B.upstream(g, outlet);
        const sd = B.edgeSides(g, up.cells);
        if (sd.n || sd.s || sd.e || sd.w) S.toast('Atención: la cuenca toca el borde del DEM, puede estar incompleta. Usa un DEM más amplio.', 'warn', 9000);
      } else {
        ({ g, outlet, up } = await autoDelineate(st.outletLL.lat, st.outletLL.lon, snapR));
      }
      if (up.cells.length < 30) S.toast('La cuenca salió muy pequeña: el punto quizá no está sobre el cauce. Acércalo al río o aumenta el radio de ajuste.', 'warn', 9000);
      st.grid = g; st.mask = up.mask; st.cells = up.cells; st.outlet = outlet;
      st.outlets = [{ cell: outlet, code: '0', name: 'Cuenca' }];
      if (src !== 'file') showDEM(g, false);
      const [la, lo] = G.cellLL(g, outlet); setOutlet(la, lo);
      const F = up.cells.length * G.cellSizeM(g) ** 2 / 1e6;
      st.thrKm2 = null; initThr(F);
      S.busy('Calculando parámetros…'); await S.sleep(20);
      relabel(true);
      showTab('cuenca');
      map.fitBounds(lyr.basin.getBounds(), { padding: [30, 30] });
      S.toast(`Cuenca delimitada: ${S.fmt(st.units[0].p.F, 2)} km².`, 'ok');
    } catch (e) { console.error(e); S.toast(e.message || String(e), 'err', 9000); }
    finally { S.busy(null); }
  }
  async function autoDelineate(lat, lon, snapR) {
    const zsel = $('zoomSel').value, auto = zsel === 'auto';
    let z = auto ? 12 : +zsel;
    const MAXT = { 13: 100, 12: 144, 11: 196, 10: 225, 9: 256 };
    let [tx, ty] = G.tileXY(lat, lon, z), win = { x0: tx - 1, x1: tx + 1, y0: ty - 1, y1: ty + 1 };
    let refined = false, useCop = true, copCrop = false, copBox = null;
    for (let it = 0; it < 14; it++) {
      const nt = (win.x1 - win.x0 + 1) * (win.y1 - win.y0 + 1);
      if (nt > (MAXT[z] || 144)) {
        if (z > 9 && (auto || z > 9)) { z--; win = { x0: Math.floor(win.x0 / 2), x1: Math.floor(win.x1 / 2), y0: Math.floor(win.y0 / 2), y1: Math.floor(win.y1 / 2) }; S.toast('Cuenca grande: se usa un DEM más grueso para que el navegador pueda procesarla.', 'info'); continue; }
        throw new Error('La cuenca es demasiado grande para el navegador. Usa un DEM propio recortado.');
      }
      S.busy(`Descargando terreno (${nt} mosaicos, z${z})…`, 0);
      let g = null;
      if (useCop) { try { S.busy('Descargando terreno Copernicus GLO-30…', 0); g = await G.fromCop30(z, win.x0, win.y0, win.x1, win.y1, p => S.busy(copBox ? 'Recortando la cuenca a 30 m (Copernicus GLO-30)…' : 'Descargando terreno Copernicus GLO-30…', p), auto ? 7.5e6 : Math.min(7.5e6, nt * 65536), copBox); } catch (e) { console.warn(e); useCop = false; S.toast('Copernicus GLO-30 no respondió: se usa SRTM (AWS Terrain Tiles).', 'warn', 8000); } }
      if (!g) g = await G.fromTiles(z, win.x0, win.y0, win.x1, win.y1, p => S.busy(`Descargando terreno (${nt} mosaicos, z${z})…`, p));
      S.busy('Calculando direcciones de flujo…', 0);
      await B.hydrology(g, (p, m) => S.busy(m + ` (${S.fmtInt(g.nx * g.ny)} celdas)`, p));
      const outlet = B.snap(g, lat, lon, snapR);
      if (outlet < 0) throw new Error('No se encontró un cauce cerca del punto.');
      const up = B.upstream(g, outlet);
      const sd = B.edgeSides(g, up.cells);
      if (!(sd.n || sd.s || sd.e || sd.w)) {
        const F = up.cells.length * G.cellSizeM(g) ** 2 / 1e6;
        if (auto && !refined && z < 13 && F < 40) { // cuenca pequeña: más detalle
          refined = true; const nz = 13;
          let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1; for (const i of up.cells) { const r = (i / g.nx) | 0, c = i - r * g.nx; r0 = Math.min(r0, r); r1 = Math.max(r1, r); c0 = Math.min(c0, c); c1 = Math.max(c1, c); }
          const tl = G.toLL(g, G.cx(g, c0), G.cy(g, r0)), br = G.toLL(g, G.cx(g, c1), G.cy(g, r1));
          const [ax, ay] = G.tileXY(tl[0], tl[1], nz), [bx, by] = G.tileXY(br[0], br[1], nz);
          z = nz; win = { x0: ax - 1, x1: bx + 1, y0: ay - 1, y1: by + 1 }; continue;
        }
        // Copernicus: si la ventana obligó a engrosar la celda, se recorta a la cuenca (+1 mosaico) y se repite a 30 m nativos
        if (useCop && !copCrop && g.source === 'cop30' && G.cellSizeM(g) > 31) {
          copCrop = true;
          let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1; for (const i of up.cells) { const r = (i / g.nx) | 0, c = i - r * g.nx; if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c; }
          const mg = 1500 / Math.cos(G.toLL(g, G.cx(g, c0), G.cy(g, (r0 + r1) >> 1))[0] * Math.PI / 180); // 1.5 km de margen
          copBox = [G.cx(g, c0) - mg, G.cy(g, r1) - mg, G.cx(g, c1) + mg, G.cy(g, r0) + mg];
          continue;
        }
        return { g, outlet, up };
      }
      const w = win.x1 - win.x0 + 1, h = win.y1 - win.y0 + 1, gx = Math.max(1, Math.ceil(w * 0.6)), gy = Math.max(1, Math.ceil(h * 0.6));
      copBox = null; if (sd.w) win.x0 -= gx; if (sd.e) win.x1 += gx; if (sd.n) win.y0 -= gy; if (sd.s) win.y1 += gy;
    }
    throw new Error('No se pudo cerrar la cuenca. Prueba con «Detalle: Rápido».');
  }

  /* =============== subcuencas =============== */
  function relabel(first) {
    const g = st.grid;
    st.clima = null; st.climaRuns = {}; st.pisco = null; st.mapas = {}; // el clima por subcuenca depende de las unidades: se vuelve a calcular
    st.labels = B.label(g, st.mask, st.outlets);
    // quitar salidas sin celdas
    const cnt = new Map(); for (let i = 0; i < st.labels.length; i++) if (st.labels[i]) cnt.set(st.labels[i], (cnt.get(st.labels[i]) || 0) + 1);
    const keep = st.outlets.filter((o, k) => cnt.get(k + 1));
    if (keep.length !== st.outlets.length) { st.outlets = keep; st.labels = B.label(g, st.mask, st.outlets); }
    const old = new Map(st.units.map(u => [u.cell, u]));
    st.units = st.outlets.map((o, k) => {
      const prev = old.get(o.cell);
      return { cell: o.cell, code: o.code, name: o.name, color: st.outlets.length === 1 ? '#f2b134' : S.palette[k % S.palette.length], inp: prev ? prev.inp : (st.units[0] ? { ...st.units[0].inp } : { t0: NaN, H: NaN, Y: NaN, Xa: NaN, phi: NaN }) };
    });
    computeStreams();
    const P = B.params(g, st.labels, st.units, st.streams);
    st.units.forEach((u, k) => u.p = P[k]);
    // parámetros de toda la cuenca
    if (st.units.length > 1) {
      const all = new Int32Array(st.labels.length); for (let i = 0; i < all.length; i++) all[i] = st.labels[i] ? 1 : 0;
      st.whole = B.params(g, all, [{ cell: st.outlet }], st.streams)[0];
    } else st.whole = st.units[0].p;
    st.dist = null; lyr.w && map.removeLayer(lyr.w); lyr.w = null; $('cbar').classList.remove('on');
    drawBasin(); renderCuenca(); renderEPM();
  }
  function drawBasin() {
    const g = st.grid; lyr.basin.clearLayers(); lyr.marks.clearLayers();
    st.units.forEach(u => {
      const outer = B.geometryLL(g, u.p.rings.filter(r => r.area > 0).slice(0, 30), 0.5);
      const holes = B.geometryLL(g, u.p.rings.filter(r => r.area < 0).slice(0, 30), 0.5);
      const parts = [[outer[0], ...holes], ...outer.slice(1).map(o => [o])];
      const poly = L.polygon(parts.length === 1 ? parts[0] : parts, { color: st.units.length > 1 ? '#fff' : u.color, weight: st.units.length > 1 ? 1.6 : 3, fillColor: u.color, fillOpacity: st.units.length > 1 ? 0.32 : 0.12 });
      poly.bindTooltip(`<b>${S.esc(u.name)}</b><br>${S.fmt(u.p.F, 2)} km²`, { sticky: true, className: 'lbl' });
      poly.addTo(lyr.basin);
      if (st.units.length > 1) L.tooltip({ permanent: true, direction: 'center', className: 'ulbl', interactive: false }).setLatLng(poly.getCenter()).setContent(S.esc(u.code)).addTo(lyr.basin);
      if (u.p.path.length > 1 && st.units.length === 1) L.polyline(u.p.path.filter((_, i) => i % 2 === 0 || i === u.p.path.length - 1).map(i => G.cellLL(g, i)), { color: '#ffffff', weight: 2, dashArray: '6 5' }).bindTooltip('Cauce principal (recorrido más largo)', { sticky: true }).addTo(lyr.basin);
    });
    if (st.units.length > 1) {
      const all = []; st.units.forEach(u => all.push(...B.geometryLL(g, u.p.rings.filter(r => r.area > 0).slice(0, 1), 0.5)));
      st.whole && L.polygon(B.geometryLL(g, st.whole.rings.filter(r => r.area > 0).slice(0, 5), 0.5), { color: '#f2b134', weight: 3.5, fill: false, interactive: false }).addTo(lyr.basin);
      st.units.forEach((u, k) => { if (k === 0 && u.code === '0') return; const [la, lo] = G.cellLL(g, u.cell); L.marker([la, lo], { icon: L.divIcon({ className: 'sub-ico', iconSize: [20, 20], html: S.esc(u.code.length <= 3 ? u.code : k + 1) }) }).bindTooltip('Salida de ' + S.esc(u.name), { className: 'lbl' }).addTo(lyr.marks); });
    }
    const [la, lo] = G.cellLL(g, st.outlet);
    L.marker([la, lo], { icon: L.divIcon({ className: 'out-ico', iconSize: [18, 18] }), zIndexOffset: 1000 }).bindTooltip('Punto de salida', { className: 'lbl', direction: 'top', offset: [0, -8] }).addTo(lyr.marks);
    renderOvl();
  }
  function thrToKm2(v) { return Math.exp(Math.log(st.thrMin) + (Math.log(st.thrMax) - Math.log(st.thrMin)) * v / 100); }
  function initThr(F) {
    const ca = G.cellSizeM(st.grid) ** 2 / 1e6;
    st.thrMin = Math.max(ca * 15, F / 20000); st.thrMax = Math.max(st.thrMin * 2, F / 4);
    const target = Math.max(st.thrMin, F / 250);
    $('thr').value = Math.round(100 * (Math.log(target) - Math.log(st.thrMin)) / (Math.log(st.thrMax) - Math.log(st.thrMin)));
    st.thrKm2 = thrToKm2(+$('thr').value);
  }
  function computeStreams() {
    const g = st.grid, ca = G.cellSizeM(g) ** 2 / 1e6;
    st.streams = B.streams(g, st.mask, st.cells, st.thrKm2 / ca);
    lyr.streams.clearLayers();
    const mo = st.streams.maxOrder || 1;
    st.streams.segs.forEach(s => {
      const pts = s.cells.length > 6 ? s.cells.filter((_, i) => i % 2 === 0 || i === s.cells.length - 1) : s.cells;
      L.polyline(pts.map(i => G.cellLL(g, i)), { color: '#4fd2ff', weight: 0.8 + 2.6 * s.order / mo, opacity: 0.95, interactive: false }).addTo(lyr.streams);
    });
    $('thrLab').textContent = S.fmt(st.thrKm2, st.thrKm2 < 1 ? 3 : 2);
  }

  async function addSubPoint(lat, lon) {
    const g = st.grid; const c = B.snap(g, lat, lon, S.num($('snapR').value, 150));
    if (c < 0 || !st.mask[c]) { S.toast('El punto está fuera de la cuenca.', 'warn'); return; }
    if (st.outlets.some(o => o.cell === c)) return;
    if (st.outlets.length === 1) { st.outlets[0].code = '1'; st.outlets[0].name = 'Subcuenca 1'; }
    const n = st.outlets.length + 1;
    st.outlets.push({ cell: c, code: String(n), name: 'Subcuenca ' + n });
    S.busy('Recalculando subcuencas…'); await S.sleep(20); relabel(); S.busy(null);
  }
  async function pfafstetter(unitIdx) {
    const g = st.grid;
    if (unitIdx == null) {
      const { outs } = B.pfafstetter(g, st.outlet, i => st.mask[i] === 1);
      if (outs.length < 3) { S.toast('La red no tiene afluentes suficientes para Pfafstetter con este DEM.', 'warn'); return; }
      st.outlets = outs.map(o => ({ cell: o.cell, code: String(o.suf), name: 'Unidad ' + o.suf }));
    } else {
      const u = st.units[unitIdx], L = unitIdx + 1;
      const { outs } = B.pfafstetter(g, u.cell, i => st.labels[i] === L);
      if (outs.length < 3) { S.toast('Esta unidad no tiene afluentes suficientes para subdividirla.', 'warn'); return; }
      const base = u.code === '0' ? '' : u.code;
      const add = outs.map(o => ({ cell: o.cell, code: base + o.suf, name: 'Unidad ' + base + o.suf }));
      st.outlets.splice(unitIdx, 1, ...add);
    }
    S.busy('Calculando unidades hidrográficas…'); await S.sleep(20); relabel(); S.busy(null);
    S.toast('Unidades de Pfafstetter calculadas: ' + st.units.length, 'ok');
  }

  /* =============== pestaña Cuenca =============== */
  function renderCuenca() {
    const has = st.units.length > 0; $('basinEmpty').hidden = has; $('basinBox').hidden = !has; S.Suelos && S.Suelos.render(st); if (!has) return;
    const w = st.whole;
    $('kpis').innerHTML = [
      ['big', S.fmt(w.F, 2) + ' km²', 'Área de la cuenca (F)'], ['', S.fmt(w.O, 2) + ' km', 'Perímetro (O)'], ['', S.fmt(w.Lv, 2) + ' km', 'Cauce principal (Lv)'],
      ['', S.fmt(w.Kc, 2), 'Índice de compacidad (Kc)'], ['', S.fmtInt(w.Hmin) + ' m', 'Cota mínima'], ['', S.fmtInt(w.Hmax) + ' m', 'Cota máxima'],
      ['', S.fmtInt(w.Hsr) + ' m', 'Altitud media'], ['', S.fmt(w.Isr * 100, 1) + ' %', 'Pendiente media'], ['', S.fmt(w.Dd, 2) + ' km/km²', 'Densidad de drenaje']]
      .map(([c, v, l]) => `<div class="kpi ${c}"><b>${v}</b><span>${l}</span></div>`).join('');
    const multi = st.units.length > 1;
    $('unitTab').innerHTML = `<thead><tr><th>Unidad</th><th>Código</th><th>F km²</th><th>O km</th><th>Lv km</th><th>Hmín</th><th>Hmáx</th><th>Hmed</th><th>D m</th><th>Isr</th><th>Kc</th><th></th></tr></thead><tbody>` +
      st.units.map((u, k) => `<tr><td><i style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${u.color};margin-right:6px"></i><input class="name" data-k="${k}" value="${S.esc(u.name)}" aria-label="Nombre">${multi && u.p.F < 0.005 * w.F ? ' <span class="chip" style="background:#f6e7e9;color:#7a1b2f" title="Unidad muy pequeña: sus resultados no son representativos">pequeña</span>' : ''}</td><td>${S.esc(u.code)}</td><td>${S.fmt(u.p.F, 3)}</td><td>${S.fmt(u.p.O, 2)}</td><td>${S.fmt(u.p.Lv, 2)}</td><td>${S.fmtInt(u.p.Hmin)}</td><td>${S.fmtInt(u.p.Hmax)}</td><td>${S.fmtInt(u.p.Hsr)}</td><td>${S.fmtInt(u.p.D)}</td><td>${S.fmt(u.p.Isr, 3)}</td><td>${S.fmt(u.p.Kc, 2)}</td><td><button class="mini" data-sub="${k}" title="Subdividir por Pfafstetter">⊞</button></td></tr>`).join('') +
      (multi ? `<tr class="tot"><td>Total</td><td></td><td>${S.fmt(st.units.reduce((s, u) => s + u.p.F, 0), 3)}</td><td colspan="9"></td></tr>` : '') + '</tbody>';
    $('unitTab').querySelectorAll('input.name').forEach(i => i.onchange = () => { st.units[+i.dataset.k].name = i.value; st.outlets[+i.dataset.k].name = i.value; drawBasin(); renderEPM(); });
    $('unitTab').querySelectorAll('[data-sub]').forEach(b => b.onclick = () => pfafstetter(+b.dataset.sub));
    S.lineChart($('chHyps'), (multi ? st.units.slice(0, 10) : [{ name: 'Cuenca', color: '#8f2236', p: w }]).map(u => ({ name: u.name, color: u.color || '#1d8aa6', pts: u.p.hyps }))
      .concat(multi ? [{ name: 'Cuenca total', color: '#2a1a1d', pts: w.hyps, w: 3 }] : []), { xlab: 'Área por encima de la cota (%)', ylab: 'Cota (m s. n. m.)', h: 240 });
    const cls = ['0–3 %', '3–7 %', '7–12 %', '12–25 %', '25–50 %', '> 50 %'], tot = w.slopeHist.reduce((a, b) => a + b, 0) || 1;
    S.barChart($('chSlope'), w.slopeHist.map((v, i) => ({ label: cls[i], value: v / tot * 100, color: S.ramps.erosion(i / 5).map(Math.round).reduce((s, c, j) => s + (j ? ',' : 'rgb(') + c, '') + ')' })), { fmt: v => S.fmt(v, 1) + ' %' });
    renderBands();
    try { S.Perfil && S.Perfil.render(st); } catch (e) { console.error(e); }
    $('demCredit').innerHTML = 'Terreno: ' + S.esc(st.grid.name || '') + (st.grid.source === 'srtm' ? ' · SRTM (NASA/USGS) distribuido por AWS Terrain Tiles (Mapzen).' : st.grid.source === 'cop30' ? ' · Copernicus GLO-30 (ESA, Airbus, DLR) distribuido por OpenTopography (doi:10.5069/G9028PQB).' : '.') + ` Celda ≈ ${S.fmt(G.cellSizeM(st.grid), 1)} m.`;
  }
  function renderBands() {
    const step = +$('bandStep').value; const all = new Int32Array(st.labels.length); for (let i = 0; i < all.length; i++) all[i] = st.labels[i] ? 1 : 0;
    const b = B.altBands(st.grid, all, step); const tot = b.reduce((s, x) => s + x.A, 0);
    S.barChart($('chBands'), b.reverse().map(x => ({ label: `${x.from}–${x.to}`, value: x.A, color: 'rgb(' + S.ramps.terrain((x.from - b[b.length - 1].from) / ((b[0].from - b[b.length - 1].from) || 1)).map(Math.round).join(',') + ')' })), { fmt: v => S.fmt(v, 1) + ' km² · ' + S.fmt(v / tot * 100, 0) + ' %' });
  }

  /* =============== pestaña Gavrilović =============== */
  const IN = [['t0', 't₀ °C'], ['H', 'H mm/año'], ['Y', 'Y'], ['Xa', 'Xa'], ['phi', 'φ']];
  function renderEPM() {
    const has = st.units.length > 0; $('epmEmpty').hidden = has; $('epmBox').hidden = !has; if (!has) return;
    $('inTab').innerHTML = `<thead><tr><th>Unidad</th>${IN.map(([k, l]) => `<th>${l}</th>`).join('')}</tr></thead><tbody>` + st.units.map((u, k) => `<tr><td>${S.esc(u.name)}</td>` +
      IN.map(([key]) => `<td><input data-k="${k}" data-f="${key}" inputmode="decimal" value="${isFinite(u.inp[key]) ? +(+u.inp[key]).toFixed(4) : ''}">${['Y', 'Xa', 'phi'].includes(key) ? ` <button class="mini" data-k="${k}" data-a="${key}" title="Asistente por clases">⋯</button>` : ''}</td>`).join('') + '</tr>').join('') + '</tbody>';
    $('inTab').querySelectorAll('input').forEach(i => i.onchange = () => { st.units[+i.dataset.k].inp[i.dataset.f] = S.num(i.value); });
    $('inTab').querySelectorAll('[data-a]').forEach(b => b.onclick = () => assistant(+b.dataset.k, b.dataset.a));
    renderLayers();
    S.Clima && S.Clima.renderMini(st);
    S.Capas && S.Capas.render(st);
    if (st.units.some(u => u.r)) renderEPMRes();
  }
  async function assistant(k, key) {
    const t = E.TAB[key], u = st.units[k]; const prev = (u.cls && u.cls[key]) || [];
    const html = `<p class="small">Indica qué porcentaje de <b>${S.esc(u.name)}</b> corresponde a cada clase. El coeficiente se pondera por área.</p><div class="scroll"><table><thead><tr><th>Clase</th><th>Coef.</th><th>% del área</th></tr></thead><tbody>` +
      t.rows.map((r, i) => `<tr><td style="white-space:normal">${S.esc(r[0])}</td><td>${r[1]}</td><td><input data-i="${i}" class="pc" inputmode="decimal" value="${prev[i] ?? ''}"></td></tr>`).join('') + `</tbody></table></div><p>Suma: <b id="pcSum">0</b> % · Coeficiente ponderado: <b id="pcVal">—</b></p>`;
    let val = null;
    const upd = () => { const v = [...document.querySelectorAll('.pc')].map(i => S.num(i.value, 0)); const s = v.reduce((a, b) => a + b, 0); $('pcSum').textContent = S.fmt(s, 1); val = s > 0 ? v.reduce((a, x, i) => a + x * t.rows[i][1], 0) / s : null; $('pcVal').textContent = val == null ? '—' : S.fmt(val, 3); };
    const p = S.dialog(t.name, html, [{ label: 'Cancelar', value: null }, { label: 'Aplicar', primary: true, value: 'ok' }]);
    document.querySelectorAll('.pc').forEach(i => i.oninput = upd); upd();
    if (await p === 'ok' && val != null) { u.inp[key] = +val.toFixed(4); u.cls = u.cls || {}; u.cls[key] = [...document.querySelectorAll('.pc')].map(i => i.value); renderEPM(); }
  }
  function calcEPM() {
    let bad = 0;
    st.units.forEach(u => { u.r = E.calc(u.p, u.inp); if (!u.r) bad++; });
    if (bad === st.units.length) { S.toast('Completa t₀, H, Y, Xa y φ (al menos en una fila).', 'warn'); return; }
    if (bad) S.toast(`${bad} unidad(es) sin datos completos no se calcularon.`, 'warn');
    renderEPMRes(); renderSensBox();
    S.SimUI && S.SimUI.syncG();
  }
  function renderEPMRes() {
    const ok = st.units.filter(u => u.r); $('epmRes').hidden = !ok.length; if (!ok.length) return;
    const W = ok.reduce((s, u) => s + u.r.W, 0), Gt = ok.reduce((s, u) => s + u.r.G, 0), F = ok.reduce((s, u) => s + u.p.F, 0), Z = ok.reduce((s, u) => s + u.r.Z * u.p.F, 0) / F;
    const cat = E.category(Z);
    $('epmKpis').innerHTML = `<div class="kpi big"><b>${S.fmtInt(Gt)} m³/año</b><span>Producción de sedimentos que llega a la salida (G)</span></div>
      <div class="kpi"><b>${S.fmtInt(W)}</b><span>Erosión bruta W (m³/año)</span></div><div class="kpi"><b>${S.fmt(Gt / F, 1)}</b><span>G específica (m³/km²/año)</span></div><div class="kpi"><b>${S.fmt(Z, 3)}</b><span>Z medio · ${cat[0]} ${cat[1]}</span></div>`;
    $('resTab').innerHTML = `<thead><tr><th>Unidad</th><th>F km²</th><th>T</th><th>Z</th><th>Categoría</th><th>W m³/año</th><th>Ru</th><th>G m³/año</th><th>G/km²</th></tr></thead><tbody>` +
      st.units.map(u => u.r ? `<tr><td>${S.esc(u.name)}</td><td>${S.fmt(u.p.F, 2)}</td><td>${S.fmt(u.r.T, 3)}</td><td>${S.fmt(u.r.Z, 3)}</td><td><span class="chip" style="background:${E.catColor[u.r.cat[0]]};color:${'III IV V'.includes(u.r.cat[0]) ? '#333' : '#fff'}">${u.r.cat[0]} · ${u.r.cat[1]}</span></td><td>${S.fmtInt(u.r.W)}</td><td>${S.fmt(u.r.Ru, 3)}</td><td><b>${S.fmtInt(u.r.G)}</b></td><td>${S.fmt(u.r.Gk, 1)}</td></tr>` : `<tr><td>${S.esc(u.name)}</td><td colspan="8" class="muted">Faltan datos</td></tr>`).join('') +
      (ok.length > 1 ? `<tr class="tot"><td>Total</td><td>${S.fmt(F, 2)}</td><td></td><td>${S.fmt(Z, 3)}</td><td></td><td>${S.fmtInt(W)}</td><td></td><td>${S.fmtInt(Gt)}</td><td>${S.fmt(Gt / F, 1)}</td></tr>` : '') + '</tbody>';
    S.barChart($('chG'), ok.map(u => ({ label: u.name, value: u.r.G, color: u.color })), { fmt: v => S.fmtInt(v) + ' m³' });
    st.epmTot = { W, G: Gt, F, Z };
  }
  const LAYERS = [['H', 'Precipitación media anual H (mm)', 'PISCO o SENAMHI convertido a GeoTIFF'], ['t0', 'Temperatura media anual t₀ (°C)', 'PISCO temperatura'], ['Y', 'Coeficiente Y (geología/suelos)', 'Mapa INGEMMET reclasificado'], ['Xa', 'Coeficiente Xa o ESA WorldCover', 'WorldCover 10 m se convierte solo'], ['phi', 'Coeficiente φ (erosión observada)', 'Mapa de erosión reclasificado']];
  function renderLayers() {
    $('layerBox').innerHTML = LAYERS.map(([k, n, h]) => { const L = st.layers[k]; return `<div class="card" style="padding:8px 10px"><div class="row" style="justify-content:space-between"><div><b style="font-size:14px">${n}</b><br><span class="small muted">${L ? '✓ ' + S.esc(L.ras.label) + (L.mode === 'worldcover' ? ' (clases WorldCover)' : '') : h}</span></div>
      <div class="row">${L && L.table ? `<button class="btn" data-wc="${k}" style="min-height:34px">Tabla de clases</button>` : ''}${L ? `<button class="btn" data-rm="${k}" style="min-height:34px">Quitar</button>` : ''}<label class="btn" style="min-height:34px">${L ? 'Cambiar' : 'Subir GeoTIFF'}<input type="file" accept=".tif,.tiff" data-up="${k}" hidden></label></div></div></div>`; }).join('');
    $('layerBox').querySelectorAll('[data-up]').forEach(i => i.onchange = async () => {
      const f = i.files[0]; if (!f) return; const k = i.dataset.up;
      try {
        S.busy('Leyendo ' + f.name + '…'); const ras = await G.readTiff(await f.arrayBuffer(), f.name);
        let mode = 'value';
        if (k === 'Xa') { const vals = new Set(); for (let j = 0; j < ras.data.length; j += 97) { const v = ras.data[j]; if (v === v) vals.add(v); } if ([...vals].every(v => E.WORLDCOVER.some(w => w[0] === v))) mode = 'worldcover'; }
        st.layers[k] = { ras, mode, table: E.WORLDCOVER.map(r => r.slice()), factor: 1 };
        S.toast(mode === 'worldcover' ? 'Se reconoció ESA WorldCover: las clases se convierten a Xa con la tabla editable.' : 'Ráster cargado.', 'ok');
      } catch (e) { S.toast('No se pudo leer: ' + e.message, 'err'); } finally { S.busy(null); renderLayers(); }
    });
    $('layerBox').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { delete st.layers[b.dataset.rm]; renderLayers(); });
    $('layerBox').querySelectorAll('[data-wc]').forEach(b => b.onclick = () => wcTable(b.dataset.wc));
  }
  async function wcTable(k = 'Xa') {
    const L = st.layers[k];
    const html = `<p class="small">Valores sugeridos según las clases de Gavrilović; ajústalos a tu cuenca.</p><table><thead><tr><th>Clase ${k === 'Y' ? 'de suelo (WRB)' : 'WorldCover'}</th><th>Equivale a</th><th>${k === 'Y' ? 'Y' : 'Xa'}</th></tr></thead><tbody>` + L.table.map((r, i) => `<tr><td>${r[0]} · ${S.esc(r[1])}</td><td style="white-space:normal">${S.esc(r[3])}</td><td><input class="wcv" data-i="${i}" value="${r[2]}" inputmode="decimal"></td></tr>`).join('') + '</tbody></table>';
    const p = S.dialog(k === 'Y' ? 'SoilGrids (WRB) → Y' : 'ESA WorldCover → Xa', html, [{ label: 'Cancelar', value: null }, { label: 'Guardar', primary: true, value: 'ok', onClick: () => { document.querySelectorAll('.wcv').forEach(i => L.table[+i.dataset.i][2] = S.num(i.value, 0)); } }]);
    if (await p === 'ok' && L.auto && S.Capas) { S.Capas.fillTable(st, [k]); renderEPM(); S.toast('Tabla de clases guardada: se actualizaron los promedios de ' + k + ' por subcuenca.', 'ok'); }
  }
  async function calcDist() {
    if (!st.units.some(u => E.calc(u.p, u.inp))) { S.toast('Completa primero la tabla de datos (se usa donde no hay ráster).', 'warn'); return; }
    S.busy('Calculando celda por celda…'); await S.sleep(30);
    try {
      st.dist = E.distributed(st, st.layers);
      const r = st.dist.res, tot = r.reduce((s, x) => s + x.G, 0);
      const aggTot = st.units.reduce((s, u) => s + (u.r ? u.r.G : 0), 0);
      $('distRes').innerHTML = `<div class="kpis"><div class="kpi big"><b>${S.fmtInt(tot)} m³/año</b><span>G celda por celda (capas usadas: ${st.dist.used.length ? st.dist.used.join(', ') : 'solo pendiente por celda'})</span></div></div>
        <div class="scroll"><table><thead><tr><th>Unidad</th><th>W m³/año</th><th>G m³/año</th><th>G/km²</th><th>Agregado G</th><th>Dif.</th></tr></thead><tbody>${st.units.map((u, k) => `<tr><td>${S.esc(u.name)}</td><td>${S.fmtInt(r[k].W)}</td><td><b>${S.fmtInt(r[k].G)}</b></td><td>${S.fmt(r[k].Gk, 1)}</td><td>${u.r ? S.fmtInt(u.r.G) : '—'}</td><td>${u.r ? S.fmt((r[k].G - u.r.G) / u.r.G * 100, 1) + ' %' : '—'}</td></tr>`).join('')}</tbody></table></div>
        <p class="note">El cálculo celda por celda usa la pendiente de cada celda: como Z entra elevado a 1.5, el total suele diferir del cálculo con la pendiente media${aggTot ? ` (aquí ${S.fmt((tot - aggTot) / aggTot * 100, 1)} %)` : ''}.</p>`;
      drawWMap();
    } catch (e) { console.error(e); S.toast('Error: ' + e.message, 'err'); } finally { S.busy(null); }
  }
  function drawWMap() {
    const w = st.dist.wSpec; const vals = []; for (let i = 0; i < w.length; i += 7) if (w[i] === w[i] && w[i] > 0) vals.push(w[i]);
    vals.sort((a, b) => a - b); const lo = vals[Math.floor(vals.length * 0.02)] || 1, hi = vals[Math.floor(vals.length * 0.98)] || 10;
    const l0 = Math.log(lo), l1 = Math.log(hi);
    const ov = G.overlay(st.grid, i => { const v = w[i]; if (!(v === v)) return null; const c = S.ramps.erosion((Math.log(Math.max(v, 1e-6)) - l0) / (l1 - l0 || 1)); return [c[0], c[1], c[2], 215]; }, 1600);
    if (lyr.w) map.removeLayer(lyr.w);
    lyr.w = L.imageOverlay(ov.url, ov.bounds, { opacity: 0.9 }).addTo(map);
    const cb = $('cbar'); cb.innerHTML = `<b>Erosión bruta específica W</b><div class="grad" style="background:linear-gradient(90deg,${[0, .25, .5, .75, 1].map(t => 'rgb(' + S.ramps.erosion(t).map(Math.round).join(',') + ')').join(',')})"></div><div class="ends"><span>${S.fmt(lo, 0)}</span><span>m³/km²/año (escala log.)</span><span>${S.fmt(hi, 0)}</span></div>`;
    cb.classList.add('on'); renderOvl(); st.wRange = [lo, hi];
  }

  /* =============== pestaña Sensibilidad =============== */
  function renderSensBox() {
    const has = st.units.some(u => u.r); $('sensEmpty').hidden = has; $('sensBox').hidden = !has; if (!has) return;
    if (!$('pctBox').children.length) {
      $('pctBox').innerHTML = [-30, -20, -10, 10, 20, 30].map(p => `<label class="btn on" style="min-height:34px;flex:0 0 auto"><input type="checkbox" value="${p}" checked hidden>${p > 0 ? '+' : ''}${p} %</label>`).join('');
      $('parBox').innerHTML = S.Sens.PARAMS.map(p => `<label class="btn on" style="min-height:34px;flex:0 0 auto"><input type="checkbox" value="${p.k}" checked hidden>${S.esc(p.name)}</label>`).join('');
      for (const box of [$('pctBox'), $('parBox')]) box.querySelectorAll('label').forEach(l => l.onclick = e => { e.preventDefault(); const i = l.querySelector('input'); i.checked = !i.checked; l.classList.toggle('on', i.checked); });
    }
    renderSpearman();
  }
  function runSens() {
    const pcts = [...$('pctBox').querySelectorAll('input:checked')].map(i => +i.value).sort((a, b) => a - b);
    const params = S.Sens.PARAMS.filter(p => $('parBox').querySelector(`input[value="${p.k}"]`).checked);
    if (!pcts.length || !params.length) { S.toast('Elige al menos una variación y un parámetro.', 'warn'); return; }
    const mode = document.querySelector('input[name=smode]:checked').value;
    if (mode === 'dist' && !st.dist) { S.toast('Calcula primero el modo celda por celda en la pestaña Gavrilović.', 'warn'); return; }
    S.busy('Analizando sensibilidad…');
    setTimeout(() => {
      try { st.sens = S.Sens.run(st, pcts, params, mode, st.layers); renderSensRes(); } catch (e) { console.error(e); S.toast(e.message, 'err'); } finally { S.busy(null); }
    }, 30);
  }
  function renderSensRes() {
    const s = st.sens, pmax = Math.max(...s.pcts.map(Math.abs));
    const items = s.params.map(P => { const lo = s.rows.find(r => r.k === P.k && r.pc === -pmax), hi = s.rows.find(r => r.k === P.k && r.pc === pmax); return { label: P.name, lo: lo ? lo.dTot : 0, hi: hi ? hi.dTot : 0 }; })
      .sort((a, b) => Math.max(Math.abs(b.lo), Math.abs(b.hi)) - Math.max(Math.abs(a.lo), Math.abs(a.hi)));
    const p10 = s.pcts.includes(10) ? 10 : s.pcts.find(p => p > 0) || s.pcts[s.pcts.length - 1];
    let h = `<div class="kpis"><div class="kpi big"><b>${S.fmtInt(s.baseTot)} m³/año</b><span>G base de la cuenca (${s.mode === 'dist' ? 'celda por celda' : 'por subcuenca'})</span></div></div>
      <h3>Diagrama de tornado (±${pmax} %)</h3><div id="tor"></div><h3>Variación de G según el cambio del parámetro</h3><div id="spider"></div>
      <h3>Índice de sensibilidad (Lenhart et al., 2002)</h3><div class="scroll"><table><thead><tr><th>Parámetro</th>${s.pcts.map(p => `<th>${p > 0 ? '+' : ''}${p} %</th>`).join('')}<th>ΔG con ${p10 > 0 ? '+' : ''}${p10} %</th><th>Clase</th></tr></thead><tbody>` +
      s.params.map(P => { const rs = s.pcts.map(pc => s.rows.find(r => r.k === P.k && r.pc === pc)); const r10 = s.rows.find(r => r.k === P.k && r.pc === p10);
        return `<tr><td>${S.esc(P.name)}</td>${rs.map(r => `<td>${S.fmt(r.IS, 3)}</td>`).join('')}<td><b>${S.fmt(r10.dTot, 2)} %</b></td><td>${S.Sens.classify(r10.IS)}</td></tr>`; }).join('') + `</tbody></table></div>
      <p class="small muted">IS = (ΔG/G) / (ΔP/P). Clases: I despreciable (&lt; 0.05), II media (0.05–0.2), III alta (0.2–1), IV muy alta (≥ 1).</p>`;
    if (st.units.length > 1) {
      h += `<h3>IS por subcuenca (${p10 > 0 ? '+' : ''}${p10} %)</h3><div class="scroll"><table><thead><tr><th>Unidad</th>${s.params.map(P => `<th>${P.k === 'phi' ? 'φ' : P.k}</th>`).join('')}</tr></thead><tbody>` +
        st.units.map((u, k) => `<tr><td>${S.esc(u.name)}</td>${s.params.map(P => { const r = s.rows.find(x => x.k === P.k && x.pc === p10); const v = r.units[k].IS; const a = Math.min(1, Math.abs(v) / 1.6); return `<td style="background:rgba(255,90,54,${(a * 0.55).toFixed(2)})">${S.fmt(v, 3)}</td>`; }).join('')}</tr>`).join('') + '</tbody></table></div>';
    }
    $('sensRes').innerHTML = h;
    S.tornado($('tor'), items, { cap: 'Cambio de G total (%) al disminuir (azul) o aumentar (naranja) cada parámetro' });
    S.lineChart($('spider'), s.params.map((P, i) => ({ name: P.name, color: S.palette[i], dots: true, pts: [[0, 0], ...s.pcts.map(pc => [pc, s.rows.find(r => r.k === P.k && r.pc === pc).dTot])].sort((a, b) => a[0] - b[0]) })), { xlab: 'Variación del parámetro (%)', ylab: 'Variación de G (%)', h: 260 });
  }
  function renderSpearman() {
    const target = document.querySelector('input[name=spt]:checked').value;
    const n = st.units.filter(u => u.r).length;
    if (n < 3) { $('spRes').innerHTML = '<p class="small muted">Necesitas al menos 3 subcuencas con resultados (usa Pfafstetter o agrega puntos de subcuenca).</p>'; return; }
    const rows = S.Sens.spearman(st, target);
    st.spear = { target, rows };
    $('spRes').innerHTML = `<div class="scroll"><table><thead><tr><th>Variable</th><th>rₛ</th><th>p</th><th>Interpretación</th></tr></thead><tbody>${rows.map(r => `<tr><td>${S.esc(r.name)}</td><td><b>${S.fmt(r.rs, 3)}</b></td><td>${isFinite(r.p) ? S.fmt(r.p, 3) + (r.p < 0.05 ? ' *' : '') : '—'}</td><td style="white-space:normal">${S.Sens.strength(r.rs)}</td></tr>`).join('')}</tbody></table></div>
      <p class="small muted">n = ${n} subcuencas. * significativo al 5 % (aproximación t de Student). Con pocas subcuencas la prueba tiene poca potencia; interprétala con cuidado.</p>`;
  }

  /* =============== proyecto =============== */
  function saveProj() {
    const data = { app: 'sedimentos-fic-unsaac', v: 1, fecha: new Date().toISOString(), nombre: $('projName').value, autor: $('projAuthor').value,
      outlet: st.outletLL, fuente: document.querySelector('input[name=dsrc]:checked').value, snapR: $('snapR').value, zoom: $('zoomSel').value,
      subdiv: st.outlets ? st.outlets.map(o => { const [la, lo] = G.cellLL(st.grid, o.cell); return { lat: la, lon: lo, code: o.code, name: o.name }; }) : [],
      entradas: st.units.map(u => ({ code: u.code, name: u.name, inp: u.inp, cls: u.cls || null })) };
    S.download(($('projName').value || 'proyecto').replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]/g, '') + '.json', JSON.stringify(data, null, 1), 'application/json');
  }
  async function openProj(f) {
    try {
      const d = JSON.parse(await f.text()); if (d.app !== 'sedimentos-fic-unsaac') throw new Error('No es un proyecto de esta herramienta');
      $('projName').value = d.nombre || ''; $('projAuthor').value = d.autor || ''; $('snapR').value = d.snapR || 150; $('zoomSel').value = d.zoom || 'auto';
      if (d.fuente === 'file' && !st.fileGrid) S.toast('El proyecto usaba un DEM propio: súbelo de nuevo en Terreno y pulsa Delimitar.', 'warn', 9000);
      setOutlet(d.outlet.lat, d.outlet.lon); map.setView([d.outlet.lat, d.outlet.lon], 12);
      if (d.fuente !== 'file' || st.fileGrid) {
        await runBasin();
        if (d.subdiv && d.subdiv.length > 1 && st.grid) {
          st.outlets = d.subdiv.map(s => ({ cell: B.snap(st.grid, s.lat, s.lon, G.cellSizeM(st.grid) * 1.5), code: s.code, name: s.name })).filter(o => o.cell >= 0 && st.mask[o.cell]);
          relabel();
        }
        st.units.forEach(u => { const m = d.entradas.find(e => e.code === u.code) || d.entradas[0]; if (m) { u.inp = { ...m.inp }; u.cls = m.cls; if (m.name && d.entradas.find(e => e.code === u.code)) u.name = m.name; } });
        renderEPM(); renderCuenca(); calcEPM();
      }
    } catch (e) { S.toast('No se pudo abrir: ' + e.message, 'err'); }
  }

  /* =============== arranque =============== */
  async function start() {
    const cfg = await loadCfg();
    initMap(cfg); initSearch();
    document.querySelectorAll('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
    $('wxBtn').onclick = () => { S.Wx.auto = false; S.Wx.userClosed = false; S.Wx.toggle(); };
    addEventListener('hashchange', () => showTab(location.hash.slice(1)));
    showTab(location.hash.slice(1) || 'terreno');
    $('inCRS').innerHTML = Object.keys(S.CRS).filter(k => k !== 'GEO').map(k => `<option value="${k}" ${k === 'WGS84-19S' ? 'selected' : ''}>${S.CRS_NAMES[k]}</option>`).join('');
    $('pickOutlet').onclick = () => setMode('outlet', 'Haz clic sobre el río, en el punto de salida');
    $('toggleCoord').onclick = () => { $('coordBox').hidden = !$('coordBox').hidden; };
    document.querySelectorAll('input[name=cmode]').forEach(r => r.onchange = () => { const u = r.value === 'utm' && r.checked; $('cUTM').hidden = !u; $('cLL').hidden = u; });
    $('setCoord').onclick = () => {
      let lat, lon;
      if (document.querySelector('input[name=cmode]:checked').value === 'll') { lat = S.num($('inLat').value); lon = S.num($('inLon').value); }
      else { const e = S.num($('inE').value), n = S.num($('inN').value); if (isFinite(e) && isFinite(n)) [lon, lat] = proj4(S.CRS[$('inCRS').value], S.CRS.GEO, [e, n]); }
      if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 85) { S.toast('Coordenadas no válidas.', 'warn'); return; }
      setOutlet(lat, lon); map.setView([lat, lon], 14);
    };
    document.querySelectorAll('input[name=dsrc]').forEach(r => r.onchange = () => { const f = document.querySelector('input[name=dsrc]:checked').value === 'file'; $('srcFile').hidden = !f; $('srcAuto').hidden = f; });
    const drop = $('drop');
    $('demFile').onchange = e => e.target.files[0] && loadFile(e.target.files[0]);
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('hover'); }));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('hover'); }));
    drop.addEventListener('drop', e => { const f = e.dataTransfer.files[0]; if (f) loadFile(f); });
    $('runBasin').onclick = runBasin;
    $('shareLink').onclick = async () => {
      if (!st.outletLL) return;
      const u = new URL(location.href.split('#')[0]); u.search = ''; u.searchParams.set('lat', st.outletLL.lat.toFixed(6)); u.searchParams.set('lon', st.outletLL.lon.toFixed(6));
      const sr = S.num($('snapR').value, 150); if (sr !== 150) u.searchParams.set('ajuste', sr);
      const link = u.toString() + '#cuenca';
      try { await navigator.clipboard.writeText(link); S.toast('Enlace copiado: quien lo abra verá esta misma cuenca delimitada.', 'ok', 6000); }
      catch (e) { S.dialog('Enlace de esta cuenca', `<p>Copia este enlace:</p><input style="width:100%" value="${S.esc(link)}" onclick="this.select()" readonly>`, [{ label: 'Cerrar', primary: true, value: 1 }]); }
    };
    setTimeout(bootFromURL, 700);
    $('thr').oninput = () => { st.thrKm2 = thrToKm2(+$('thr').value); $('thrLab').textContent = S.fmt(st.thrKm2, st.thrKm2 < 1 ? 3 : 2); };
    $('thr').onchange = () => { if (!st.grid) return; computeStreams(); const P = B.params(st.grid, st.labels, st.units, st.streams); st.units.forEach((u, k) => { const old = u.p; u.p = P[k]; }); if (st.units.length > 1) { const all = new Int32Array(st.labels.length); for (let i = 0; i < all.length; i++) all[i] = st.labels[i] ? 1 : 0; st.whole = B.params(st.grid, all, [{ cell: st.outlet }], st.streams)[0]; } else st.whole = st.units[0].p; renderCuenca(); };
    $('pfaf').onclick = () => pfafstetter(null);
    $('addSub').onclick = () => setMode('sub', 'Haz clic sobre un cauce dentro de la cuenca');
    $('clrSub').onclick = () => { st.outlets = [{ cell: st.outlet, code: '0', name: 'Cuenca' }]; relabel(); };
    $('bandStep').onchange = renderBands;
    $('dlKMZ').onclick = $('repKMZ').onclick = async e => { e.preventDefault(); if (!st.units.length) return S.toast('Primero delimita la cuenca.', 'warn'); await S.need('jszip.min.js'); const z = new JSZip(); z.file('doc.kml', B.toKML(st, $('projName').value || 'Cuenca')); S.download(($('projName').value || 'cuenca') + '.kmz', await z.generateAsync({ type: 'blob', compression: 'DEFLATE' }), 'application/vnd.google-earth.kmz'); };
    $('dlGeo').onclick = () => S.download(($('projName').value || 'cuenca') + '.json', JSON.stringify(B.toGeoJSON(st)), 'application/geo+json');
    $('dlCSV').onclick = () => { const h = 'unidad;codigo;F_km2;O_km;Lv_km;Hmin_m;Hmax_m;Hmed_m;D_m;Isr;Kc;Dd_km_km2\n'; S.download('parametros_cuenca.csv', '\ufeff' + h + st.units.map(u => [u.name, u.code, u.p.F, u.p.O, u.p.Lv, u.p.Hmin, u.p.Hmax, u.p.Hsr, u.p.D, u.p.Isr, u.p.Kc, u.p.Dd].map(v => typeof v === 'number' ? v.toFixed(4).replace('.', ',') : v).join(';')).join('\n'), 'text/csv'); };
    $('calcEPM').onclick = calcEPM; $('calcDist').onclick = calcDist;
    $('exEPM').onclick = () => { st.units.forEach(u => u.inp = { t0: 6, H: 700, Y: 0.8, Xa: 0.6, phi: 0.5 }); renderEPM(); S.toast('Se cargaron valores de ejemplo. Reemplázalos por los de tu cuenca antes de usar los resultados.', 'warn', 8000); };
    $('copyFirst').onclick = () => { const f = st.units[0]; st.units.forEach(u => u.inp = { ...f.inp }); renderEPM(); };
    $('srcLinks').innerHTML = (Array.isArray(st.cfg.enlaces_datos) && st.cfg.enlaces_datos.length ? st.cfg.enlaces_datos.map(e => [e.url, e.nombre, e.uso]) : [
      ['https://www.senamhi.gob.pe/?p=descarga-datos-hidrometeorologicos', 'SENAMHI · datos de estaciones', 'H y t₀'], ['https://iridl.ldeo.columbia.edu/SOURCES/.SENAMHI/.HSR/.PISCO/', 'PISCO (SENAMHI) · grillas de lluvia y temperatura', 'rásteres H y t₀'],
      ['https://geocatmin.ingemmet.gob.pe/geocatmin/', 'GEOCATMIN (INGEMMET) · geología', 'coeficiente Y'], ['https://esa-worldcover.org/es', 'ESA WorldCover 10 m · cobertura', 'coeficiente Xa'],
      ['https://search.asf.alaska.edu/', 'ASF · DEM ALOS PALSAR 12.5 m', 'terreno detallado'], ['https://mghydro.com/watersheds/', 'Global Watersheds (M. Heberger)', 'comparar la delimitación']])
      .filter(([u]) => /^https:\/\//.test(u)).map(([u, t, s]) => `<a href="${u}" target="_blank" rel="noopener">${t}<span>${s}</span></a>`).join('');
    $('runSens').onclick = runSens;
    document.querySelectorAll('input[name=spt]').forEach(r => r.onchange = renderSpearman);
    $('saveProj').onclick = saveProj; $('openProj').onchange = e => e.target.files[0] && openProj(e.target.files[0]);
    $('repXLS').onclick = e => { e.preventDefault(); S.Report.excel(st); };
    $('repPDF').onclick = e => { e.preventDefault(); S.Report.pdf(st); };
    $('footCred').onclick = e => { e.preventDefault(); showTab('met'); setTimeout(() => { const c = document.getElementById('creditos'); c && c.scrollIntoView({ behavior: 'smooth' }); }, 80); };
    S.SimUI.init(map, lyr);
    let v3ready = false;
    $('open3d').onclick = async () => {
      try { S.busy('Preparando el modelo 3D…'); await S.need('three.min.js'); await S.need('OrbitControls.js'); } catch (e) { S.toast(e.message, 'err'); return; } finally { S.busy(null); }
      if (!v3ready) { S.V3.init(); v3ready = true; }
      S.V3.openBasin();
    };
    if (!window.L || !window.proj4) S.toast('No se cargaron las librerías del mapa. Revisa tu conexión a internet.', 'err', 12000);
  }
  S.app = { relabel, renderCuenca, renderEPM, calcEPM, map: () => map, lyr };
  setTimeout(() => { try { S.Campo && S.Campo.init(); } catch (e) { console.error(e); } }, 0);
  if (document.readyState === 'complete') start(); else document.addEventListener('DOMContentLoaded', start);
})(window.SED);
// el título se achica lo justo para verse completo (sin "…") en cualquier ancho de pantalla
(function () {
  const fit = () => { const h = document.getElementById('appTitle'); if (!h) return; h.style.fontSize = ''; let f = parseFloat(getComputedStyle(h).fontSize); while (h.scrollWidth > h.clientWidth + 1 && f > 17) { f -= 1; h.style.fontSize = f + 'px'; } };
  window.addEventListener('resize', () => { clearTimeout(fit.t); fit.t = setTimeout(fit, 120); });
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(fit); window.addEventListener('load', fit); setTimeout(fit, 1500);
})();
