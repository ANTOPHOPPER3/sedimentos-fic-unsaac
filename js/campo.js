/* Datos de campo: puntos GPS (CSV, GPX, KML, KMZ, GeoJSON), fotos con ubicación GPS (EXIF) y aforos de caudal.
   Todo se muestra en el mapa, se guarda en este navegador y se compara con GloFAS (aforos). */
'use strict';
(function (S) {
  const C = S.Campo = {};
  const $ = S.$, KEY = 'sed_fic_campo_v1';
  let layer = null;
  const data = { pts: [], fotos: [], aforos: [] };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) Object.assign(data, s); } catch (e) { /* almacenamiento no disponible */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { S.toast('No se pudo guardar en este navegador (memoria llena): exporta tus datos.', 'warn', 7000); } };
  C.data = data;

  /* ---------- lectores ---------- */
  // ZIP mínimo (para KMZ): busca el primer .kml y lo descomprime con DecompressionStream
  async function unzipKml(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf); let p = 0;
    while (p + 30 < u8.length && dv.getUint32(p, true) === 0x04034b50) {
      const meth = dv.getUint16(p + 8, true), csz = dv.getUint32(p + 18, true), nlen = dv.getUint16(p + 26, true), xlen = dv.getUint16(p + 28, true);
      const name = new TextDecoder().decode(u8.subarray(p + 30, p + 30 + nlen)), start = p + 30 + nlen + xlen, chunk = u8.subarray(start, start + csz);
      if (/\.kml$/i.test(name)) {
        if (meth === 0) return new TextDecoder().decode(chunk);
        const ds = new Blob([chunk]).stream().pipeThrough(new DecompressionStream('deflate-raw')); return await new Response(ds).text();
      }
      p = start + csz;
    }
    throw new Error('el KMZ no contiene un archivo .kml');
  }
  function parseXmlPts(text, kind) {
    const doc = new DOMParser().parseFromString(text, 'application/xml'), out = [];
    if (kind === 'gpx') doc.querySelectorAll('wpt, trkpt, rtept').forEach((n, k) => { const lat = +n.getAttribute('lat'), lon = +n.getAttribute('lon'); if (!isFinite(lat) || !isFinite(lon)) return; const nm = n.querySelector('name'), el = n.querySelector('ele'), tm = n.querySelector('time'); if (n.tagName === 'trkpt' && k % 10) return; out.push({ name: nm ? nm.textContent : (n.tagName === 'wpt' ? 'Punto ' + (out.length + 1) : 'Track'), lat, lon, z: el ? +el.textContent : NaN, note: tm ? tm.textContent : '' }); });
    else doc.querySelectorAll('Placemark').forEach(pm => { const co = pm.querySelector('Point coordinates'); if (!co) return; const [lon, lat, z] = co.textContent.trim().split(/[,\s]+/).map(Number); const nm = pm.querySelector('name'), ds = pm.querySelector('description'); out.push({ name: nm ? nm.textContent.trim() : 'Punto', lat, lon, z: isFinite(z) ? z : NaN, note: ds ? ds.textContent.replace(/<[^>]+>/g, ' ').trim().slice(0, 200) : '' }); });
    return out;
  }
  function parseCSV(text) {
    const rows = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l.split(/\s*[;,\t]\s*/));
    const head = rows[0].map(h => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    const fi = arr => head.findIndex(h => arr.some(a => h === a || (a.length > 2 && h.startsWith(a))));
    const iN = fi(['nombre', 'name', 'punto', 'id', 'cod']), iLa = fi(['lat']), iLo = fi(['lon', 'lng']), iE = fi(['este', 'east', 'x', 'e']), iNo = fi(['norte', 'north', 'y', 'n']), iZ = fi(['z', 'cota', 'alt', 'elev']), iNt = fi(['nota', 'desc', 'obs', 'comentario']), iZn = fi(['zona', 'zone']);
    const hasHead = rows[0].some(v => isNaN(parseFloat(v)));
    const body = hasHead ? rows.slice(1) : rows, out = [];
    for (const r of body) {
      let lat = NaN, lon = NaN;
      if (iLa >= 0 && iLo >= 0) { lat = parseFloat(r[iLa]); lon = parseFloat(r[iLo]); }
      else if (iE >= 0 && iNo >= 0) { const e = parseFloat(r[iE]), n = parseFloat(r[iNo]), zn = iZn >= 0 ? parseInt(r[iZn]) : 19; [lon, lat] = proj4(`+proj=utm +zone=${zn || 19} +south +datum=WGS84 +units=m +no_defs`, S.CRS.GEO, [e, n]); }
      else { const nums = r.map(parseFloat).filter(isFinite); if (nums.length >= 2) { const [a, b] = nums; if (Math.abs(a) <= 90 && Math.abs(b) <= 180) { if (Math.abs(a) > Math.abs(b)) { lat = b; lon = a; } else { lat = a; lon = b; } } else if (a > 1e5 && b > 1e6) { [lon, lat] = proj4('+proj=utm +zone=19 +south +datum=WGS84 +units=m +no_defs', S.CRS.GEO, [a, b]); } } }
      if (!isFinite(lat) || !isFinite(lon)) continue;
      out.push({ name: iN >= 0 ? r[iN] : 'Punto ' + (out.length + 1), lat, lon, z: iZ >= 0 ? parseFloat(r[iZ]) : NaN, note: iNt >= 0 ? (r[iNt] || '') : '' });
    }
    return out;
  }
  // EXIF: posición GPS y fecha de la foto
  function exifGPS(buf) {
    const dv = new DataView(buf); if (dv.getUint16(0) !== 0xFFD8) return null;
    let p = 2;
    while (p < dv.byteLength - 4) {
      const mk = dv.getUint16(p), len = dv.getUint16(p + 2);
      if (mk === 0xFFE1 && dv.getUint32(p + 4) === 0x45786966) {
        const t = p + 10, le = dv.getUint16(t) === 0x4949, u16 = o => dv.getUint16(t + o, le), u32 = o => dv.getUint32(t + o, le);
        const ifd = (o, cb) => { const n = u16(o); for (let k = 0; k < n; k++) { const e = o + 2 + k * 12; cb(u16(e), u16(e + 2), u32(e + 4), e + 8); } };
        const rat = (o, n) => Array.from({ length: n }, (_, k) => u32(o + k * 8) / (u32(o + k * 8 + 4) || 1));
        const str = (o, n) => { let s = ''; for (let k = 0; k < n - 1; k++) s += String.fromCharCode(dv.getUint8(t + o + k)); return s; };
        let gpsO = 0, exO = 0, date = '';
        // vo: posición (relativa al encabezado TIFF) del campo de valor de 4 bytes de cada entrada
        ifd(u32(4), (tag, type, cnt, vo) => { if (tag === 0x8825) gpsO = u32(vo); if (tag === 0x8769) exO = u32(vo); if (tag === 0x0132) date = str(u32(vo), cnt); });
        if (exO) ifd(exO, (tag, type, cnt, vo) => { if (tag === 0x9003) date = str(u32(vo), cnt); });
        if (!gpsO) return { date };
        const g = {}; ifd(gpsO, (tag, type, cnt, vo) => { if (tag === 1 || tag === 3) g[tag] = String.fromCharCode(dv.getUint8(t + vo)); if (tag === 2 || tag === 4) g[tag] = rat(u32(vo), 3); if (tag === 6) g[6] = rat(u32(vo), 1)[0]; });
        if (!g[2] || !g[4]) return { date };
        const dms = a => a[0] + a[1] / 60 + a[2] / 3600;
        return { lat: dms(g[2]) * (g[1] === 'S' ? -1 : 1), lon: dms(g[4]) * (g[3] === 'W' ? -1 : 1), z: g[6], date };
      }
      if ((mk & 0xFF00) !== 0xFF00) break; p += 2 + len;
    }
    return null;
  }
  async function thumb(file, max = 360) {
    const url = URL.createObjectURL(file), img = new Image(); img.src = url; await img.decode();
    const k = Math.min(1, max / Math.max(img.width, img.height)), cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); URL.revokeObjectURL(url); return cv.toDataURL('image/jpeg', 0.78);
  }

  /* ---------- mapa ---------- */
  C.draw = () => {
    const map = S.app && S.app.map(); if (!map) { setTimeout(C.draw, 600); return; }
    if (layer) layer.remove(); layer = L.layerGroup().addTo(map);
    const ic = (bg, txt) => L.divIcon({ className: 'cmpi', html: `<span style="background:${bg}">${txt}</span>`, iconSize: [26, 26], iconAnchor: [13, 13] });
    data.pts.forEach(p => L.marker([p.lat, p.lon], { icon: ic('#2a7a3a', '●') }).bindPopup(`<b>${S.esc(p.name)}</b><br>${S.fmt(p.lat, 6)}, ${S.fmt(p.lon, 6)}${isFinite(p.z) ? `<br>Cota ${S.fmt(p.z, 2)} m` : ''}${p.note ? `<br><i>${S.esc(p.note)}</i>` : ''}`).addTo(layer));
    data.fotos.forEach(f => { if (isFinite(f.lat)) L.marker([f.lat, f.lon], { icon: ic('#1f6fb4', '📷') }).bindPopup(`<b>${S.esc(f.name)}</b><br><img src="${f.img}" style="width:240px;border-radius:8px;margin-top:4px"><br><span style="font-size:11px;color:#777">${S.esc(f.date || '')} · ${S.fmt(f.lat, 6)}, ${S.fmt(f.lon, 6)}</span>`, { maxWidth: 260 }).addTo(layer); });
    data.aforos.forEach(a => { if (isFinite(a.lat)) L.marker([a.lat, a.lon], { icon: ic('#8f2236', 'Q') }).bindPopup(`<b>Aforo ${S.esc(a.fecha)}</b><br>Q = <b>${S.fmt(a.q, 3)} m³/s</b>${a.metodo ? ' · ' + S.esc(a.metodo) : ''}${a.lugar ? '<br>' + S.esc(a.lugar) : ''}`).addTo(layer); });
  };
  const fitAll = () => { const ll = [...data.pts, ...data.fotos.filter(f => isFinite(f.lat)), ...data.aforos.filter(a => isFinite(a.lat))].map(p => [p.lat, p.lon]); if (ll.length) S.app.map().fitBounds(L.latLngBounds(ll).pad(0.3), { maxZoom: 16 }); };

  /* ---------- comparación de aforos con GloFAS ---------- */
  C.compare = () => {
    const c = S.st.caudal; if (!c || !c.days) return null;
    const v = S.Caudal.view(c), byT = new Map(c.days.map(d => [d.t, d.q])), byTc = new Map(v.days.map(d => [d.t, d.q]));
    return data.aforos.map(a => ({ ...a, g: byT.get(a.fecha), gc: c.corr ? byTc.get(a.fecha) : null }));
  };

  /* ---------- interfaz ---------- */
  C.render = () => {
    const box = $('campoBox'); if (!box) return;
    const cmp = C.compare(), okC = cmp && cmp.some(x => isFinite(x.g));
    const ratio = okC ? cmp.filter(x => isFinite(x.g) && x.g > 0).map(x => x.q / x.g) : [], fac = ratio.length ? ratio.reduce((s, x) => s + x, 0) / ratio.length : NaN;
    box.innerHTML = `<h3>Datos de campo</h3>
      <p class="small muted">Sube lo que levantes en la salida: puntos GPS, fotos (con la ubicación del celular) y aforos. Se muestran en el mapa y quedan guardados en este navegador.</p>
      <div class="grid2">
        <label class="fld"><span>Puntos GPS (CSV, GPX, KML, KMZ, GeoJSON)</span><input type="file" id="cpPts" accept=".csv,.txt,.gpx,.kml,.kmz,.geojson,.json" multiple></label>
        <label class="fld"><span>Fotos con GPS (JPG del celular)</span><input type="file" id="cpFot" accept="image/jpeg,.jpg,.jpeg" multiple></label>
      </div>
      <p class="small muted">CSV: columnas nombre, latitud, longitud (o este, norte en UTM 19 S), cota y nota. Si una foto no trae GPS, haz clic en el mapa para ubicarla.</p>
      <details class="card" ${data.aforos.length ? 'open' : ''}><summary>Aforos de caudal (${data.aforos.length})</summary>
        <div class="grid3"><label class="fld"><span>Fecha</span><input type="date" id="afF" value="${new Date().toISOString().slice(0, 10)}"></label><label class="fld"><span>Q medido (m³/s)</span><input id="afQ" inputmode="decimal"></label><label class="fld"><span>Método</span><select id="afM"><option>Correntómetro</option><option>Flotador</option><option>ADCP</option><option>Volumétrico</option><option>Otro</option></select></label></div>
        <div class="grid2"><label class="fld"><span>Lugar (opcional)</span><input id="afL" placeholder="p. ej. 200 m aguas arriba de la bocatoma"></label><label class="fld"><span>Ubicación</span><select id="afP"><option value="out">Salida de la cuenca / bocatoma</option><option value="map">Centro del mapa</option></select></label></div>
        <button class="btn primary" id="afAdd">Agregar aforo</button>
        ${data.aforos.length ? `<div class="scroll" style="margin-top:8px"><table><thead><tr><th>Fecha</th><th>Q aforo</th><th>GloFAS ese día</th>${cmp && cmp.some(x => x.gc != null) ? '<th>GloFAS corregido</th>' : ''}<th>Método</th><th></th></tr></thead><tbody>${(cmp || data.aforos).map((a, k) => `<tr><td>${S.esc(a.fecha)}</td><td><b>${S.fmt(a.q, 3)}</b></td><td>${a.g != null ? S.fmt(a.g, 2) : '—'}</td>${cmp && cmp.some(x => x.gc != null) ? `<td>${a.gc != null ? S.fmt(a.gc, 2) : '—'}</td>` : ''}<td>${S.esc(a.metodo || '')}</td><td><button class="btn" data-del-af="${k}" style="min-height:26px">✕</button></td></tr>`).join('')}</tbody></table></div>
          ${okC ? `<p class="small">Promedio aforo / GloFAS = <b>${S.fmt(fac, 3)}</b> (${ratio.length} aforo${ratio.length > 1 ? 's' : ''}). <button class="btn" id="afUse" style="min-height:28px">Usar este factor como referencia de GloFAS</button></p>` : `<p class="small muted">${S.st.caudal ? 'Los aforos no coinciden con fechas del registro de GloFAS (llega hasta ayer).' : 'Descarga los caudales GloFAS (pestaña Clima) para compararlos con tus aforos.'}</p>`}` : ''}
      </details>
      <div class="row" style="margin-top:8px"><span class="small">${data.pts.length} puntos · ${data.fotos.length} fotos · ${data.aforos.length} aforos</span><button class="btn" id="cpFit">Ver en el mapa</button><button class="btn" id="cpCsv">Exportar CSV</button><button class="btn" id="cpClr">Borrar todo</button></div>
      ${data.fotos.length ? `<div class="cpgal">${data.fotos.map((f, k) => `<figure><img src="${f.img}" alt="${S.esc(f.name)}" data-foto="${k}"><figcaption>${S.esc(f.name)}${isFinite(f.lat) ? '' : ' · <b class="err">sin GPS: clic en el mapa</b>'}</figcaption></figure>`).join('')}</div>` : ''}`;
    $('cpPts').onchange = async e => {
      let n = 0;
      for (const f of e.target.files) {
        try {
          const ext = f.name.toLowerCase().split('.').pop(); let pts = [];
          if (ext === 'kmz') pts = parseXmlPts(await unzipKml(await f.arrayBuffer()), 'kml');
          else if (ext === 'kml' || ext === 'gpx') pts = parseXmlPts(await f.text(), ext);
          else if (ext === 'geojson' || ext === 'json') { const gj = JSON.parse(await f.text()); (gj.features || [gj]).forEach(ft => { if (ft.geometry && ft.geometry.type === 'Point') { const [lon, lat, z] = ft.geometry.coordinates; pts.push({ name: (ft.properties && (ft.properties.name || ft.properties.nombre)) || 'Punto', lat, lon, z: z ?? NaN, note: '' }); } }); }
          else pts = parseCSV(await f.text());
          pts = pts.filter(p => Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180); data.pts.push(...pts); n += pts.length;
        } catch (err) { S.toast(`No se pudo leer ${f.name}: ${err.message}`, 'err', 7000); }
      }
      save(); C.draw(); C.render(); if (n) { fitAll(); S.toast(`${n} puntos agregados.`, 'ok'); } else S.toast('No se encontraron puntos con coordenadas.', 'warn');
    };
    $('cpFot').onchange = async e => {
      let n = 0, sin = 0; S.busy('Leyendo fotos…', 0.2);
      for (const f of e.target.files) {
        try { const g = exifGPS(await f.arrayBuffer()) || {}; data.fotos.push({ name: f.name, lat: g.lat ?? NaN, lon: g.lon ?? NaN, z: g.z, date: (g.date || '').replace(/^(\d{4}):(\d\d):(\d\d)/, '$3/$2/$1'), img: await thumb(f) }); n++; if (!isFinite(g.lat)) sin++; }
        catch (err) { S.toast(`No se pudo leer ${f.name}`, 'err'); }
      }
      S.busy(null); save(); C.draw(); C.render(); fitAll();
      S.toast(`${n} fotos agregadas${sin ? `; ${sin} sin GPS (ubícalas con un clic en el mapa)` : ''}.`, sin ? 'warn' : 'ok', 7000);
    };
    box.querySelectorAll('[data-foto]').forEach(im => im.onclick = () => { const f = data.fotos[+im.dataset.foto]; if (isFinite(f.lat)) { S.app.map().setView([f.lat, f.lon], 17); return; } S.toast('Haz clic en el mapa donde se tomó la foto.', 'info'); S.app.map().once('click', ev => { f.lat = ev.latlng.lat; f.lon = ev.latlng.lng; save(); C.draw(); C.render(); }); });
    $('afAdd').onclick = () => {
      const q = S.num($('afQ').value), fecha = $('afF').value; if (!(q >= 0) || !fecha) { S.toast('Escribe la fecha y el caudal medido.', 'warn'); return; }
      let lat = NaN, lon = NaN; if ($('afP').value === 'out' && S.st.grid && S.st.outlet != null) [lat, lon] = S.G.cellLL(S.st.grid, S.st.outlet); else { const c = S.app.map().getCenter(); lat = c.lat; lon = c.lng; }
      data.aforos.push({ fecha, q, metodo: $('afM').value, lugar: $('afL').value.trim(), lat, lon }); data.aforos.sort((a, b) => a.fecha.localeCompare(b.fecha)); save(); C.draw(); C.render(); S.Caudal && S.st.caudal && S.Caudal.render(S.st);
    };
    box.querySelectorAll('[data-del-af]').forEach(b => b.onclick = () => { data.aforos.splice(+b.dataset.delAf, 1); save(); C.draw(); C.render(); });
    if ($('afUse')) $('afUse').onclick = () => { const c = S.st.caudal; c.ref = { name: `Aforos de campo (factor ${fac.toFixed(3)} sobre GloFAS)`, q: c.mon.map(v => +(v * fac).toFixed(3)) }; c.corr = true; S.Caudal.render(S.st); C.render(); S.toast('GloFAS corregido con tus aforos (factor uniforme). Revisa la pestaña Clima.', 'ok', 7000); };
    $('cpFit').onclick = fitAll;
    $('cpClr').onclick = async () => { const ok = await S.dialog('Borrar datos de campo', '<p>Se borrarán los puntos, fotos y aforos guardados en este navegador. ¿Continuar?</p>', [{ label: 'Cancelar', value: null }, { label: 'Borrar', primary: true, value: 'ok' }]); if (ok !== 'ok') return; data.pts = []; data.fotos = []; data.aforos = []; save(); C.draw(); C.render(); };
    $('cpCsv').onclick = () => S.download('datos_de_campo.csv', ['TIPO;NOMBRE_FECHA;LATITUD;LONGITUD;COTA_O_Q;NOTA', ...data.pts.map(p => `punto;${p.name};${p.lat};${p.lon};${isFinite(p.z) ? p.z : ''};${(p.note || '').replace(/;/g, ',')}`), ...data.fotos.map(f => `foto;${f.name};${f.lat};${f.lon};${f.z ?? ''};${f.date || ''}`), ...data.aforos.map(a => `aforo;${a.fecha};${a.lat};${a.lon};${a.q};${a.metodo} ${a.lugar || ''}`)].join('\n'), 'text/csv');
  };
  C.init = () => { C.draw(); C.render(); };
})(window.SED);
