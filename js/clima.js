/* Clima e hidrología de la cuenca.
   Precipitación, temperatura (media, máxima, mínima), viento a 2 m y 10 m con su dirección, radiación solar,
   humedad relativa y evapotranspiración de referencia (FAO-56 Penman-Monteith), año por año y mes a mes.
   Fuentes: NASA POWER (por defecto), ERA5 por Open-Meteo, o la serie de una estación subida en CSV (SENAMHI, PISCO…).
   Los años se configuran en config.json (clima.anio_inicio / clima.anio_fin; "auto" = último año completo). */
'use strict';
(function (S) {
  const C = S.Clima = {};
  const G = S.G, $ = S.$;
  const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  const dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const mean = a => { const v = a.filter(x => x != null && isFinite(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN; };
  const sd = a => { const v = a.filter(x => isFinite(x)), m = mean(v); return v.length > 1 ? Math.sqrt(v.reduce((s, x) => s + (x - m) ** 2, 0) / (v.length - 1)) : NaN; };
  const VARS = ['P', 'T', 'Tx', 'Tn', 'V2', 'V10', 'D10', 'Rs', 'RH', 'ET0'];
  const VNAME = { P: 'Precipitación (mm)', T: 'Temperatura media (°C)', Tx: 'Temperatura máxima (°C)', Tn: 'Temperatura mínima (°C)', V2: 'Viento a 2 m (m/s)', V10: 'Viento a 10 m (m/s)', D10: 'Dirección del viento a 10 m (°)', Rs: 'Radiación solar (MJ/m²/día)', RH: 'Humedad relativa (%)', ET0: 'Evapotranspiración ET₀ (mm)', Pmax: 'Lluvia máxima diaria (mm)' };
  const SRC = {
    power: { name: 'NASA POWER', long: 'NASA POWER (MERRA-2, GEOS e IMERG), datos mensuales', desde: 1981, url: 'https://power.larc.nasa.gov/' },
    era5: { name: 'ERA5 (Open-Meteo)', long: 'Reanálisis ERA5 del ECMWF / Copernicus, servido por Open-Meteo (datos diarios)', desde: 1950, url: 'https://open-meteo.com/en/docs/historical-weather-api' },
    csv: { name: 'Mi estación (CSV)', long: 'Serie de estación subida por el usuario', desde: 1900 }
  };
  C.SRC = SRC;
  C.cfg = () => Object.assign({ fuente: 'NASA POWER', anio_inicio: 1991, anio_fin: 'auto', gradiente_temperatura_C_por_km: -6.5, era5_max_anios: 30 }, (S.st.cfg || {}).clima || {});
  C.lastYear = () => new Date().getFullYear() - 1;

  /* ---------- física ---------- */
  const e0 = T => 0.6108 * Math.exp(17.27 * T / (T + 237.3));
  // radiación extraterrestre Ra (MJ/m²/día) a mitad de mes (FAO-56, ec. 21)
  const Ra = (lat, m) => {
    const J = Math.round(30.4 * (m + 1) - 15), phi = lat * Math.PI / 180;
    const dr = 1 + 0.033 * Math.cos(2 * Math.PI * J / 365), dl = 0.409 * Math.sin(2 * Math.PI * J / 365 - 1.39);
    const ws = Math.acos(S.clamp(-Math.tan(phi) * Math.tan(dl), -1, 1));
    return 24 * 60 / Math.PI * 0.082 * dr * (ws * Math.sin(phi) * Math.sin(dl) + Math.cos(phi) * Math.cos(dl) * Math.sin(ws));
  };
  // ET0 FAO-56 Penman-Monteith en mm/día (G = 0 a escala mensual)
  C.et0PM = (Tx, Tn, RH, u2, Rs, z, lat, m) => {
    if (![Tx, Tn, RH, u2, Rs].every(isFinite)) return NaN;
    const T = (Tx + Tn) / 2, es = (e0(Tx) + e0(Tn)) / 2, ea = S.clamp(RH, 1, 100) / 100 * es;
    const D = 4098 * e0(T) / (T + 237.3) ** 2, P = 101.3 * ((293 - 0.0065 * z) / 293) ** 5.26, g = 0.000665 * P;
    const ra = Ra(lat, m), Rso = (0.75 + 2e-5 * z) * ra, Rns = 0.77 * Rs;
    const Rnl = 4.903e-9 * ((Tx + 273.16) ** 4 + (Tn + 273.16) ** 4) / 2 * (0.34 - 0.14 * Math.sqrt(ea)) * (1.35 * Math.min(Rs / Rso, 1) - 0.35);
    const et = (0.408 * D * (Rns - Rnl) + g * 900 / (T + 273) * u2 * (es - ea)) / (D + g * (1 + 0.34 * u2));
    return Math.max(0, et);
  };
  const u10to2 = u => u * 4.87 / Math.log(67.8 * 10 - 5.42); // FAO-56 ec. 47

  /* ---------- estadística de series ---------- */
  const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x >= 0 ? y : -y; };
  C.trend = (xs, ys) => {
    const p = xs.map((x, i) => [x, ys[i]]).filter(q => isFinite(q[1])), n = p.length;
    if (n < 4) return null;
    let s = 0; const sl = [];
    for (let i = 0; i < n - 1; i++) for (let j = i + 1; j < n; j++) { s += Math.sign(p[j][1] - p[i][1]); if (p[j][0] !== p[i][0]) sl.push((p[j][1] - p[i][1]) / (p[j][0] - p[i][0])); }
    const v = n * (n - 1) * (2 * n + 5) / 18, z = s > 0 ? (s - 1) / Math.sqrt(v) : s < 0 ? (s + 1) / Math.sqrt(v) : 0;
    sl.sort((a, b) => a - b); const sen = sl.length % 2 ? sl[(sl.length - 1) / 2] : (sl[sl.length / 2 - 1] + sl[sl.length / 2]) / 2;
    const xm = p.map(q => q[0]).sort((a, b) => a - b)[(n / 2) | 0], ym = p.map(q => q[1]).sort((a, b) => a - b)[(n / 2) | 0];
    return { sen, z, p: 2 * (1 - 0.5 * (1 + erf(Math.abs(z) / Math.SQRT2))), b: ym - sen * xm, n };
  };

  /* ---------- puntos de muestreo ---------- */
  function samplePoints(st) {
    const g = st.grid, lab = st.labels, nx = g.nx, pts = [];
    st.units.forEach((u, k) => {
      const L = k + 1; let r0 = Infinity, r1 = -1, c0 = Infinity, c1 = -1; const cells = [];
      for (let i = 0; i < lab.length; i++) if (lab[i] === L) { const r = (i / nx) | 0, c = i - r * nx; if (r < r0) r0 = r; if (r > r1) r1 = r; if (c < c0) c0 = c; if (c > c1) c1 = c; if ((cells.length < 20000) || Math.random() < 0.05) cells.push(i); }
      const n = S.clamp(Math.ceil(u.p.F / 150), 1, 5), side = Math.ceil(Math.sqrt(n));
      const seen = new Set();
      for (let a = 0; a < side; a++) for (let b = 0; b < side; b++) {
        const tr = r0 + (a + 0.5) / side * (r1 - r0), tc = c0 + (b + 0.5) / side * (c1 - c0);
        let best = -1, bd = Infinity; for (const i of cells) { const r = (i / nx) | 0, c = i - r * nx, d = (r - tr) ** 2 + (c - tc) ** 2; if (d < bd) { bd = d; best = i; } }
        if (best < 0) continue;
        const [lat, lon] = G.cellLL(g, best);
        const key = Math.round(lat / 0.5) + ':' + Math.round(lon / 0.625); // celda de NASA POWER (0.5° × 0.625°)
        if (seen.has(key)) continue; seen.add(key);
        pts.push({ unit: k, lat: +lat.toFixed(4), lon: +lon.toFixed(4) });
      }
    });
    return pts;
  }
  function centroid(st) {
    if (st.units && st.units.length && st.labels) {
      const g = st.grid, lab = st.labels; let sr = 0, sc = 0, n = 0;
      for (let i = 0; i < lab.length; i += 7) if (lab[i] > 0) { sr += (i / g.nx) | 0; sc += i % g.nx; n++; }
      if (n) { const r = Math.round(sr / n), c = Math.round(sc / n); const [lat, lon] = G.cellLL(g, r * g.nx + c); return { lat: +lat.toFixed(4), lon: +lon.toFixed(4), basin: true }; }
    }
    const m = S.app.map(), c = m.getCenter(); return { lat: +c.lat.toFixed(4), lon: +c.lng.toFixed(4), basin: false };
  }

  /* ---------- descarga: NASA POWER ---------- */
  async function getJSON(url, signal, tries = 3) {
    for (let t = 0; t < tries; t++) {
      try {
        const r = await fetch(url, { signal });
        if (r.status === 429) { S.busy('El servidor pide esperar un momento (límite de consultas)…'); await S.sleep(20000 + 10000 * t); continue; }
        if (!r.ok) { const e = new Error('HTTP ' + r.status); e.status = r.status; throw e; }
        return await r.json();
      } catch (e) { if (e.status === 422) throw e; if (signal && signal.aborted) throw e; if (t === tries - 1) throw e; await S.sleep(900 * (t + 1)); }
    }
    throw new Error('sin respuesta');
  }
  // devuelve rec[y][m] = {P,T,Tx,Tn,V2,V10,D10,Rs,RH,ET0}
  async function powerMonthly(p, y0, y1) {
    let j;
    for (;;) {
      try { j = await getJSON(`https://power.larc.nasa.gov/api/temporal/monthly/point?parameters=PRECTOTCORR,T2M,T2M_MAX,T2M_MIN,WS2M,WS10M,WD10M,ALLSKY_SFC_SW_DWN,RH2M&community=AG&longitude=${p.lon}&latitude=${p.lat}&start=${y0}&end=${y1}&format=JSON`); break; }
      catch (e) { if (e.status === 422 && y1 > y0) { y1--; continue; } throw e; } // el año pedido aún no está publicado
    }
    const P = j.properties.parameter, z = j.geometry.coordinates[2], rec = {};
    const v = (k, key) => { const x = P[k] && P[k][key]; return x == null || x === -999 ? NaN : x; };
    for (let y = y0; y <= y1; y++) {
      rec[y] = [];
      for (let m = 0; m < 12; m++) {
        const key = y + String(m + 1).padStart(2, '0');
        const o = { P: v('PRECTOTCORR', key) * dim(y, m), T: v('T2M', key), Tx: v('T2M_MAX', key), Tn: v('T2M_MIN', key), V2: v('WS2M', key), V10: v('WS10M', key), D10: v('WD10M', key), Rs: v('ALLSKY_SFC_SW_DWN', key), RH: v('RH2M', key) };
        o.ET0 = C.et0PM(o.Tx, o.Tn, o.RH, o.V2, o.Rs, z, p.lat, m) * dim(y, m);
        rec[y].push(o);
      }
    }
    return { ...p, elev: z, y0, y1, rec };
  }
  // serie diaria de un punto: rosa de vientos y lluvia máxima diaria
  async function powerDaily(p, y0, y1) {
    let j;
    for (;;) {
      try { j = await getJSON(`https://power.larc.nasa.gov/api/temporal/daily/point?parameters=WS10M,WD10M,PRECTOTCORR&community=AG&longitude=${p.lon}&latitude=${p.lat}&start=${y0}0101&end=${y1}1231&format=JSON`); break; }
      catch (e) { if (e.status === 422 && y1 > y0) { y1--; continue; } throw e; }
    }
    const P = j.properties.parameter, out = [];
    for (const k in P.WS10M) { const s = P.WS10M[k], d = P.WD10M[k], r = P.PRECTOTCORR[k]; out.push({ y: +k.slice(0, 4), m: +k.slice(4, 6) - 1, v: s === -999 ? NaN : s, d: d === -999 ? NaN : d, p: r === -999 ? NaN : r }); }
    return out;
  }

  /* ---------- descarga: ERA5 por Open-Meteo ---------- */
  async function era5(p, y0, y1, onProg) {
    const days = [], last = new Date(); last.setUTCDate(last.getUTCDate() - 7);
    const endY = Math.min(y1, last.getUTCFullYear());
    let elev = NaN;
    for (let a = y0; a <= endY; a += 10) {
      const b = Math.min(a + 9, endY), endD = b === last.getUTCFullYear() ? last.toISOString().slice(0, 10) : b + '-12-31';
      const j = await getJSON(`https://archive-api.open-meteo.com/v1/archive?latitude=${p.lat}&longitude=${p.lon}&start_date=${a}-01-01&end_date=${endD}&daily=precipitation_sum,temperature_2m_mean,temperature_2m_max,temperature_2m_min,wind_speed_10m_mean,wind_direction_10m_dominant,shortwave_radiation_sum,et0_fao_evapotranspiration,relative_humidity_2m_mean&models=era5&wind_speed_unit=ms&timezone=auto`, null, 4);
      elev = j.elevation; const d = j.daily;
      d.time.forEach((t, i) => days.push({ y: +t.slice(0, 4), m: +t.slice(5, 7) - 1, p: d.precipitation_sum[i], t: d.temperature_2m_mean[i], tx: d.temperature_2m_max[i], tn: d.temperature_2m_min[i], v: d.wind_speed_10m_mean[i], d: d.wind_direction_10m_dominant[i], rs: d.shortwave_radiation_sum[i], et: d.et0_fao_evapotranspiration[i], rh: d.relative_humidity_2m_mean[i] }));
      onProg && onProg((b - y0 + 1) / (endY - y0 + 1));
    }
    const rec = {};
    for (let y = y0; y <= endY; y++) rec[y] = Array.from({ length: 12 }, (_, m) => {
      const ds = days.filter(q => q.y === y && q.m === m); if (ds.length < dim(y, m) - 2) return { P: NaN, T: NaN, Tx: NaN, Tn: NaN, V2: NaN, V10: NaN, D10: NaN, Rs: NaN, RH: NaN, ET0: NaN };
      const sum = k => ds.reduce((s, q) => s + (q[k] ?? 0), 0), avg = k => mean(ds.map(q => q[k]));
      const v10 = avg('v');
      return { P: sum('p') * dim(y, m) / ds.length, T: avg('t'), Tx: avg('tx'), Tn: avg('tn'), V10: v10, V2: u10to2(v10), D10: vecDir(ds.map(q => [q.v, q.d])), Rs: avg('rs'), RH: avg('rh'), ET0: sum('et') * dim(y, m) / ds.length };
    });
    return { ...p, elev, y0, y1: endY, rec, daily: days.map(q => ({ y: q.y, m: q.m, v: q.v, d: q.d, p: q.p })) };
  }
  const vecDir = arr => { let u = 0, v = 0; arr.forEach(([s, d]) => { if (!isFinite(s) || !isFinite(d)) return; u += s * Math.sin(d * Math.PI / 180); v += s * Math.cos(d * Math.PI / 180); }); return (Math.atan2(u, v) * 180 / Math.PI + 360) % 360; };

  /* ---------- CSV de estación ---------- */
  C.parseCSV = (text, elev, lat) => {
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
    if (lines.length < 3) throw new Error('El archivo tiene muy pocas filas.');
    const sep = [';', '\t', ','].find(s => lines[0].split(s).length > 2) || ',';
    const head = lines[0].split(sep).map(h => h.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
    const find = (...re) => head.findIndex(h => re.some(r => r.test(h)));
    const col = { y: find(/^(ano|anio|year|yyyy)$/), m: find(/^(mes|month|mm)$/), date: find(/^(fecha|date|dia|day)$/), P: find(/^(p|pp|prec|precip|precipitacion|lluvia|rain|pr)\b/), T: find(/^(t|tmed|tmean|temp|temperatura|t2m)\b/), Tx: find(/^(tmax|tx|t_max|temperatura max)/), Tn: find(/^(tmin|tn|t_min|temperatura min)/), V: find(/^(v|ws|viento|vel|wind|v10|ws10)/), V2: find(/^(v2|ws2|u2)\b/), D: find(/^(dir|wd|direccion)/), RH: find(/^(hr|rh|humedad)/), Rs: find(/^(rs|rad|radiacion)/) };
    if (col.P < 0 && col.T < 0) throw new Error('No encontré columnas de precipitación (P) ni de temperatura (T). Revisa la fila de encabezados.');
    const daily = col.date >= 0;
    if (!daily && (col.y < 0 || col.m < 0)) throw new Error('Necesito las columnas AÑO y MES (datos mensuales) o FECHA (datos diarios).');
    const rows = lines.slice(1).map(l => l.split(sep).map(x => x.trim()));
    const num = (r, k) => col[k] >= 0 ? S.num(r[col[k]]) : NaN;
    const acc = {}, dly = [];
    rows.forEach(r => {
      let y, m;
      if (daily) { const d = r[col.date]; let mm = d.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/); if (mm) { y = +mm[1]; m = +mm[2] - 1; } else { mm = d.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/); if (!mm) return; y = +mm[3]; m = +mm[2] - 1; } }
      else { y = parseInt(r[col.y]); m = parseInt(r[col.m]) - 1; }
      if (!(y > 1800 && m >= 0 && m < 12)) return;
      const k = y + ':' + m, a = acc[k] || (acc[k] = { y, m, n: 0, P: [], T: [], Tx: [], Tn: [], V: [], V2: [], D: [], RH: [], Rs: [] });
      a.n++; ['P', 'T', 'Tx', 'Tn', 'V', 'V2', 'D', 'RH', 'Rs'].forEach(q => { const v = num(r, q); if (isFinite(v) && v > -90) a[q].push(v); });
      if (daily) dly.push({ y, m, v: num(r, 'V'), d: num(r, 'D'), p: num(r, 'P') });
    });
    const ks = Object.values(acc); if (!ks.length) throw new Error('No pude leer ninguna fila con fecha válida.');
    const y0 = Math.min(...ks.map(a => a.y)), y1 = Math.max(...ks.map(a => a.y)), rec = {};
    for (let y = y0; y <= y1; y++) rec[y] = Array.from({ length: 12 }, (_, m) => {
      const a = acc[y + ':' + m], nd = dim(y, m);
      if (!a) return Object.fromEntries(VARS.map(v => [v, NaN]));
      const okP = daily ? a.P.length >= nd - 2 : a.P.length > 0;
      const P = okP ? (daily ? a.P.reduce((s, x) => s + x, 0) * nd / a.P.length : a.P[0]) : NaN;
      const Tx = mean(a.Tx), Tn = mean(a.Tn), T = a.T.length ? mean(a.T) : (isFinite(Tx) && isFinite(Tn) ? (Tx + Tn) / 2 : NaN);
      const V10 = mean(a.V), V2 = a.V2.length ? mean(a.V2) : (isFinite(V10) ? u10to2(V10) : NaN);
      const o = { P, T, Tx, Tn, V2, V10, D10: a.D.length ? vecDir(a.D.map((d, i) => [a.V[i] ?? 1, d])) : NaN, Rs: mean(a.Rs), RH: mean(a.RH) };
      o.ET0 = isFinite(elev) && isFinite(lat) ? C.et0PM(Tx, Tn, o.RH, V2, o.Rs, elev, lat, m) * nd : NaN;
      return o;
    });
    return { y0, y1, rec, daily: daily ? dly : null, n: rows.length, kind: daily ? 'diaria' : 'mensual' };
  };

  /* ---------- agregación ---------- */
  function annualOf(rec, y0, y1) {
    const out = [];
    for (let y = y0; y <= y1; y++) {
      const ms = rec[y]; if (!ms) continue;
      const a = { y };
      VARS.forEach(v => {
        const vals = ms.map(o => o[v]);
        if (v === 'P' || v === 'ET0') a[v] = vals.every(isFinite) ? vals.reduce((s, x) => s + x, 0) : NaN;
        else if (v === 'D10') a[v] = vecDir(ms.map(o => [o.V10, o.D10]));
        else a[v] = vals.filter(isFinite).length >= 10 ? mean(vals) : NaN;
      });
      out.push(a);
    }
    return out;
  }
  function monthlyOf(rec, y0, y1) {
    const o = {}; VARS.forEach(v => o[v] = Array(12).fill(NaN));
    for (let m = 0; m < 12; m++) VARS.forEach(v => {
      const vals = []; for (let y = y0; y <= y1; y++) if (rec[y]) vals.push(rec[y][m][v]);
      o[v][m] = v === 'D10' ? NaN : mean(vals);
    });
    return o;
  }
  // combina varias series (promedio simple o ponderado) en una sola
  function combine(list, weights, Tshift) {
    const y0 = Math.min(...list.map(r => r.y0)), y1 = Math.max(...list.map(r => r.y1)), rec = {};
    for (let y = y0; y <= y1; y++) rec[y] = Array.from({ length: 12 }, (_, m) => {
      const o = {};
      VARS.forEach(v => {
        let s = 0, w = 0;
        list.forEach((r, i) => { const x = r.rec[y] && r.rec[y][m] ? r.rec[y][m][v] : NaN; if (isFinite(x)) { const sh = (v === 'T' || v === 'Tx' || v === 'Tn') ? (Tshift ? Tshift[i] : 0) : 0; s += (x + sh) * weights[i]; w += weights[i]; } });
        o[v] = w ? s / w : NaN;
      });
      o.D10 = vecDir(list.map(r => r.rec[y] && r.rec[y][m] ? [r.rec[y][m].V10, r.rec[y][m].D10] : [NaN, NaN]));
      return o;
    });
    return { y0, y1, rec };
  }
  const SECT = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];
  const VCLS = [0, 1, 2, 3, 4, 6];
  function rose(daily) {
    const f = Array.from({ length: 16 }, () => Array(VCLS.length).fill(0)); let n = 0, calm = 0;
    daily.forEach(q => { if (!isFinite(q.v) || !isFinite(q.d)) return; n++; if (q.v < 0.5) { calm++; return; } const s = Math.round(((q.d % 360) + 360) % 360 / 22.5) % 16; let c = VCLS.length - 1; while (c > 0 && q.v < VCLS[c]) c--; f[s][c]++; });
    return { f: f.map(r => r.map(x => n ? x / n * 100 : 0)), calm: n ? calm / n * 100 : 0, n };
  }
  function pmax(daily, y0, y1) {
    const byY = {}, byM = Array(12).fill(-Infinity);
    daily.forEach(q => { if (!isFinite(q.p) || q.y < y0 || q.y > y1) return; byY[q.y] = Math.max(byY[q.y] ?? -Infinity, q.p); byM[q.m] = Math.max(byM[q.m], q.p); });
    const hb = byM.every(isFinite) ? byM.reduce((s, x) => s + x, 0) / 12 : NaN; // definición de IntErO: promedio de las máximas diarias de cada mes
    return { byY, byM, hb };
  }
  function stats(annual) {
    const ys = annual.map(a => a.y), out = {};
    ['P', 'T', 'Tx', 'Tn', 'V2', 'V10', 'Rs', 'RH', 'ET0', 'Pmax'].forEach(v => {
      const vals = annual.map(a => a[v]), ok = vals.filter(isFinite);
      if (!ok.length) return;
      const m = mean(ok), s = sd(ok), iMax = vals.indexOf(Math.max(...ok)), iMin = vals.indexOf(Math.min(...ok));
      out[v] = { mean: m, sd: s, cv: s / m, max: vals[iMax], yMax: ys[iMax], min: vals[iMin], yMin: ys[iMin], n: ok.length, tr: C.trend(ys, vals) };
    });
    return out;
  }

  /* ---------- análisis completo ---------- */
  C.run = async (st, src, y0, y1, csv) => {
    const cfg = C.cfg(), grad = cfg.gradiente_temperatura_C_por_km / 1000;
    const hasB = !!(st.units && st.units.length), cen = centroid(st);
    let pts = [], series = [], daily = null, fuente = '', zRef = NaN;
    if (src === 'power') {
      pts = hasB ? samplePoints(st) : [{ unit: -1, lat: cen.lat, lon: cen.lon }];
      let done = 0; const tot = pts.length + 1;
      S.busy(`Descargando NASA POWER (${pts.length} puntos + serie diaria)…`, 0);
      const q = pts.slice(), res = [];
      const worker = async () => { while (q.length) { const p = q.shift(); res.push(await powerMonthly(p, y0, y1)); S.busy(`Descargando NASA POWER (${pts.length} puntos + serie diaria)…`, ++done / tot); } };
      const dl = powerDaily(cen, y0, y1).then(d => { daily = d; S.busy(`Descargando NASA POWER (${pts.length} puntos + serie diaria)…`, ++done / tot); }).catch(e => { console.warn('serie diaria', e); });
      await Promise.all([...Array.from({ length: Math.min(4, pts.length) }, worker), dl]);
      series = res; fuente = 'NASA POWER (NASA Langley Research Center): PRECTOTCORR, T2M, T2M_MAX, T2M_MIN, WS2M, WS10M, WD10M, ALLSKY_SFC_SW_DWN y RH2M mensuales; ET₀ por FAO-56 Penman-Monteith';
    } else if (src === 'era5') {
      const maxY = cfg.era5_max_anios || 30;
      if (y1 - y0 + 1 > maxY) { y0 = y1 - maxY + 1; S.toast(`ERA5 se descarga como serie diaria: se usan los últimos ${maxY} años (${y0}–${y1}) para no exceder el límite gratuito.`, 'warn', 7000); }
      S.busy('Descargando ERA5 (Open-Meteo)…', 0);
      const r = await era5({ unit: -1, lat: cen.lat, lon: cen.lon }, y0, y1, f => S.busy('Descargando ERA5 (Open-Meteo)…', f));
      series = [r]; pts = [{ unit: -1, lat: cen.lat, lon: cen.lon }]; daily = r.daily; y1 = r.y1;
      fuente = 'ERA5 (ECMWF, Copernicus Climate Change Service) vía Open-Meteo Historical Weather API: precipitación, temperatura, viento a 10 m y dirección dominante, radiación, humedad y ET₀ FAO diarios';
    } else {
      if (!csv) throw new Error('Primero sube el archivo CSV de la estación.');
      series = [{ unit: -1, lat: csv.lat, lon: csv.lon, elev: csv.elev, ...csv.data }]; daily = csv.data.daily; pts = [{ unit: -1, lat: csv.lat, lon: csv.lon }];
      y0 = Math.max(y0, csv.data.y0); y1 = Math.min(y1, csv.data.y1);
      if (y1 < y0) { y0 = csv.data.y0; y1 = csv.data.y1; }
      fuente = `Estación ${csv.name || ''} (${csv.data.kind}, archivo ${csv.file})`.replace(/\s+/g, ' ');
    }
    S.busy('Calculando el análisis hidrológico…');
    const y1r = Math.min(...series.map(s => s.y1));
    // por unidad
    const units = hasB ? st.units.map((u, k) => {
      const ps = src === 'power' ? series.filter(r => r.unit === k) : series;
      if (!ps.length) return null;
      const comb = combine(ps, ps.map(() => 1), ps.map(r => isFinite(r.elev) ? grad * (u.p.Hsr - r.elev) : 0));
      const ann = annualOf(comb.rec, y0, y1r);
      const o = { n: ps.length, elev: mean(ps.map(r => r.elev)), comb };
      ['P', 'T', 'Tx', 'Tn', 'V2', 'V10', 'Rs', 'RH', 'ET0'].forEach(v => o[v] = mean(ann.map(a => a[v])));
      o.t0 = o.T; o.H = o.P;
      return o;
    }) : [];
    // cuenca: ponderado por área de las unidades (o el punto central)
    let basin;
    if (hasB) { const ok = st.units.map((u, k) => units[k] ? k : -1).filter(k => k >= 0); basin = combine(ok.map(k => units[k].comb), ok.map(k => st.units[k].p.F)); zRef = st.whole ? st.whole.Hsr : NaN; }
    else { basin = combine(series, series.map(() => 1)); zRef = mean(series.map(s => s.elev)); }
    const annual = annualOf(basin.rec, y0, y1r), monthly = monthlyOf(basin.rec, y0, y1r);
    let ro = null, pm = null;
    if (daily && daily.length) { const dd = daily.filter(q => q.y >= y0 && q.y <= y1r); ro = rose(dd); pm = pmax(dd, y0, y1r); annual.forEach(a => a.Pmax = pm.byY[a.y] ?? NaN); }
    units.forEach(u => { if (u) delete u.comb; });
    S.busy(null);
    return { src, srcName: SRC[src].name, fuente, url: SRC[src].url || '', y0, y1: y1r, grad: cfg.gradiente_temperatura_C_por_km, basinArea: hasB, center: cen, zRef,
      pts: series.map(r => ({ unit: r.unit, lat: r.lat, lon: r.lon, elev: r.elev, P: mean(annualOf(r.rec, y0, y1r).map(a => a.P)), T: mean(annualOf(r.rec, y0, y1r).map(a => a.T)) })),
      units, annual, monthly, rose: ro, pmax: pm, stats: stats(annual),
      Tm: monthly.T, Pm: monthly.P, fecha: S.today() };
  };

  /* ---------- gráficos SVG con degradados (estilos en línea para que se exporten a PDF) ---------- */
  const FT = 'font-family="Inter,Arial,sans-serif"';
  const axis = (lo, hi, n = 5) => { const t = S.niceTicks(lo, hi, n); if (t.length < 2) return [lo, hi]; const st = t[1] - t[0]; while (t[t.length - 1] < hi - 1e-9) t.push(+(t[t.length - 1] + st).toPrecision(12)); while (t[0] > lo + 1e-9) t.unshift(+(t[0] - st).toPrecision(12)); return t; };
  const tx = (x, y, t, o = '') => `<text x="${x}" y="${y}" fill="#7a6a6d" font-size="11" ${FT} ${o}>${t}</text>`;
  const tf = v => Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('es-PE') : (+v.toPrecision(4)).toLocaleString('es-PE');
  const mix = (h, w, f) => { const a = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), b = [1, 3, 5].map(i => parseInt(w.slice(i, i + 2), 16)); return '#' + a.map((x, i) => Math.round(x + (b[i] - x) * f).toString(16).padStart(2, '0')).join(''); };
  const RAMP_P = [[0, '#c7ecf7'], [0.25, '#6cc3e8'], [0.5, '#2f8fd3'], [0.75, '#2852a8'], [1, '#4a2a8f']];
  const RAMP_E = [[0, '#fde9a8'], [0.4, '#f6c14e'], [0.75, '#e8862a'], [1, '#c2462a']];
  // degradado vertical en coordenadas del gráfico: el color depende de la altura (como la escala de Windy)
  const rampGrad = (id, ramp, yBot, yTop) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="0" y1="${yBot}" x2="0" y2="${yTop}">${ramp.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  let gid = 0;
  const uid = () => 'g' + (++gid);
  const vgrad = (id, top, bot, o1 = 1, o2 = 1) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}" stop-opacity="${o1}"/><stop offset="1" stop-color="${bot}" stop-opacity="${o2}"/></linearGradient>`;
  const barG = (id, c) => vgrad(id, mix(c, '#ffffff', 0.35), mix(c, '#000000', 0.12));
  function open(W, H, m) {
    const bg = uid(), sh = uid();
    return { bg, sh, s: `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img"><defs>${vgrad(bg, '#fbf4f5', '#ffffff')}<filter id="${sh}" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="1.2" stdDeviation="1.2" flood-color="#5c1323" flood-opacity="0.18"/></filter></defs><rect width="${W}" height="${H}" fill="#fff"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" rx="6" fill="url(#${bg})"/>` };
  }
  function frame(W, H, m, yt, Y, ylab) {
    let s = '';
    yt.forEach(v => s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eadcdf" stroke-dasharray="${v === yt[0] ? '0' : '2 3'}"/>` + tx(m.l - 6, Y(v) + 4, tf(v), 'text-anchor="end"'));
    if (ylab) s += `<text transform="translate(12 ${(H - m.b + m.t) / 2}) rotate(-90)" text-anchor="middle" fill="#5c1323" font-size="11.5" font-weight="600" ${FT}>${S.esc(ylab)}</text>`;
    return s;
  }
  const leg = (items) => '<div class="legend">' + items.map(([c, t, k]) => `<span><i style="background:${c};${k || ''}"></i>${t}</span>`).join('') + '</div>';
  // registro anual: barras con degradado, media, banda ±σ y tendencia de Sen
  C.annualBars = (el, ann, key, o = {}) => {
    const W = el.clientWidth || 440, H = o.h || 270, m = { l: 54, r: 12, t: 16, b: 46 };
    const d = ann.filter(a => isFinite(a[key])); if (!d.length) { el.innerHTML = '<p class="muted small">Sin datos.</p>'; return; }
    const vals = d.map(a => a[key]), mu = mean(vals), s = sd(vals), lo = o.zero ? 0 : Math.min(...vals) * 0.9;
    const yt = axis(lo, Math.max(...vals, mu + (s || 0)), 5), y0 = yt[0], y1 = yt[yt.length - 1];
    const n = ann.length, bw = (W - m.l - m.r) / n, X = i => m.l + i * bw, Y = v => H - m.b - (v - y0) / (y1 - y0 || 1) * (H - m.t - m.b);
    const cols = o.colors || [o.color || '#5c7fa3', o.color || '#5c7fa3', o.color || '#5c7fa3'], bandId = uid(), vg = uid(), ramp = o.ramp || RAMP_P;
    const fr = open(W, H, m);
    let g = fr.s.replace('</defs>', rampGrad(vg, ramp, Y(y0), Y(y1)) + vgrad(bandId, '#5c7fa3', '#5c7fa3', 0.16, 0.05) + '</defs>') + frame(W, H, m, yt, Y, o.ylab);
    if (isFinite(s)) g += `<rect x="${m.l}" y="${Y(Math.min(mu + s, y1))}" width="${W - m.l - m.r}" height="${Y(Math.max(mu - s, y0)) - Y(Math.min(mu + s, y1))}" fill="url(#${bandId})"/>`;
    ann.forEach((a, i) => {
      const v = a[key]; if (!isFinite(v)) return;
      const z = s ? (v - mu) / s : 0, k = z > 1 ? 2 : z < -1 ? 0 : 1;
      g += `<rect x="${(X(i) + bw * 0.13).toFixed(1)}" y="${Y(v).toFixed(1)}" width="${(bw * 0.74).toFixed(1)}" height="${(H - m.b - Y(v)).toFixed(1)}" rx="${Math.min(4, bw * 0.25).toFixed(1)}" fill="url(#${vg})" filter="url(#${fr.sh})"><title>${a.y}: ${S.fmt(v, o.dec ?? 0)} ${o.unit || ''}</title></rect>`;
      if (o.colors && k !== 1) g += `<circle cx="${(X(i) + bw / 2).toFixed(1)}" cy="${(Y(v) - 6).toFixed(1)}" r="${Math.min(3.6, bw * 0.3).toFixed(1)}" fill="${cols[k]}" stroke="#fff" stroke-width="1"/>`;
    });
    // todos los años en el eje (verticales); si no caben, uno sí y uno no, siempre con el primero y el último
    const step = bw >= 9 ? 1 : 2, fs = Math.min(10.5, Math.max(8, bw * 0.95));
    ann.forEach((a, i) => { if (i % step === 0 || i === n - 1) { const x = X(i) + bw / 2 + fs * 0.35; g += `<text x="${x.toFixed(1)}" y="${H - m.b + 6}" fill="#7a6a6d" font-size="${fs.toFixed(1)}" ${FT} text-anchor="end" transform="rotate(-90 ${x.toFixed(1)} ${H - m.b + 6})">${a.y}</text>`; } });
    g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(mu)}" y2="${Y(mu)}" stroke="#8f2236" stroke-width="1.8" stroke-dasharray="7 4"/><rect x="${W - m.r - 92}" y="${Y(mu) - 19}" width="88" height="16" rx="8" fill="#8f2236"/><text x="${W - m.r - 48}" y="${Y(mu) - 7.5}" text-anchor="middle" fill="#fff" font-size="10.5" font-weight="700" ${FT}>media ${S.fmt(mu, o.dec ?? 0)}</text>`;
    const tr = C.trend(ann.map(a => a.y), ann.map(a => a[key]));
    if (tr && o.trend !== false) { const ya = ann[0].y, yb = ann[n - 1].y; g += `<line x1="${X(0) + bw / 2}" x2="${X(n - 1) + bw / 2}" y1="${Y(tr.b + tr.sen * ya)}" y2="${Y(tr.b + tr.sen * yb)}" stroke="#2a1a1d" stroke-width="1.6" opacity="0.7"/>`; }
    g += '</svg>';
    const lab = o.lab || ['Bajo media − σ', 'Normal', 'Sobre media + σ'];
    el.innerHTML = g + leg([[`linear-gradient(90deg,${ramp.map(r => r[1]).join(',')})`, 'Escala de color según el valor', 'width:34px'], ...(o.colors ? [[cols[2], lab[2], 'border-radius:50%'], [cols[0], lab[0], 'border-radius:50%']] : []), ['#8f2236', 'Media', 'height:3px;vertical-align:3px'], ['#5c7fa333', '±1 desviación estándar'], ...(tr && o.trend !== false ? [['#2a1a1d', 'Tendencia (Sen)', 'height:2px;vertical-align:4px;opacity:.7']] : [])]);
  };
  // líneas por año con área en degradado
  C.annualLines = (el, ann, series, o = {}) => {
    const W = el.clientWidth || 440, H = o.h || 250, m = { l: 50, r: 12, t: 14, b: 44 };
    const all = series.flatMap(s => ann.map(a => a[s.k])).filter(isFinite); if (!all.length) { el.innerHTML = '<p class="muted small">Sin datos.</p>'; return; }
    const span = Math.max(...all) - Math.min(...all), pad = span ? span * 0.08 : Math.abs(all[0]) * 0.05 + 0.1;
    const yt = axis(Math.min(...all) - pad, Math.max(...all) + pad, 5), y0 = yt[0], y1 = yt[yt.length - 1];
    const xa = ann[0].y, xb = ann[ann.length - 1].y, X = v => m.l + (v - xa) / (xb - xa || 1) * (W - m.l - m.r), Y = v => H - m.b - (v - y0) / (y1 - y0 || 1) * (H - m.t - m.b);
    const ids = series.map(() => uid()), fr = open(W, H, m);
    let g = fr.s.replace('</defs>', series.map((s, i) => vgrad(ids[i], s.color, s.color, 0.34, 0.02)).join('') + '</defs>') + frame(W, H, m, yt, Y, o.ylab);
    { const n = xb - xa + 1, px = (W - m.l - m.r) / Math.max(1, n - 1), step = px >= 9 ? 1 : 2, fs = Math.min(10.5, Math.max(8, px * 0.95));
      for (let y = xa; y <= xb; y++) if ((y - xa) % step === 0 || y === xb) { const x = X(y) + fs * 0.35; g += `<text x="${x.toFixed(1)}" y="${H - m.b + 6}" fill="#7a6a6d" font-size="${fs.toFixed(1)}" ${FT} text-anchor="end" transform="rotate(-90 ${x.toFixed(1)} ${H - m.b + 6})">${y}</text>`; } }
    series.forEach((s, i) => {
      const pts = ann.filter(a => isFinite(a[s.k])); if (!pts.length) return;
      const path = pts.map((a, j) => (j ? 'L' : 'M') + X(a.y).toFixed(1) + ' ' + Y(a[s.k]).toFixed(1)).join('');
      if (s.area !== false) g += `<path d="${path}L${X(pts[pts.length - 1].y)} ${Y(y0)}L${X(pts[0].y)} ${Y(y0)}Z" fill="url(#${ids[i]})"/>`;
      g += `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="2.4" stroke-linejoin="round" filter="url(#${fr.sh})" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`;
      if (pts.length <= 45) pts.forEach(a => g += `<circle cx="${X(a.y).toFixed(1)}" cy="${Y(a[s.k]).toFixed(1)}" r="2.8" fill="#fff" stroke="${s.color}" stroke-width="1.6"><title>${a.y}: ${S.fmt(a[s.k], 2)}</title></circle>`);
      if (s.mean) { const mu = mean(pts.map(a => a[s.k])); g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(mu)}" y2="${Y(mu)}" stroke="${s.color}" stroke-dasharray="3 4" opacity="0.8"/>`; }
    });
    el.innerHTML = g + '</svg>' + leg(series.map(s => [`linear-gradient(90deg,${mix(s.color, '#ffffff', .4)},${s.color})`, S.esc(s.name)]));
  };
  // climatología mensual: barras P y ET0 con degradado, línea de temperatura con banda Tmín–Tmáx
  C.monthlyChart = (el, mo) => {
    const W = el.clientWidth || 440, H = 250, m = { l: 46, r: 42, t: 14, b: 30 };
    const pm = Math.max(...mo.P.filter(isFinite), ...mo.ET0.filter(isFinite), 1), yt = axis(0, pm, 5), ymax = yt[yt.length - 1];
    const tv = mo.T.filter(isFinite), tmin = Math.floor(Math.min(...tv, ...mo.Tn.filter(isFinite)) - 1), tmax = Math.ceil(Math.max(...tv, ...mo.Tx.filter(isFinite)) + 1);
    const bw = (W - m.l - m.r) / 12, Yp = v => H - m.b - v / ymax * (H - m.t - m.b), Yt = v => H - m.b - (v - tmin) / (tmax - tmin || 1) * (H - m.t - m.b), cx = i => m.l + i * bw + bw / 2;
    const gP = uid(), gE = uid(), gT = uid(), fr = open(W, H, m);
    let g = fr.s.replace('</defs>', rampGrad(gP, RAMP_P, Yp(0), Yp(ymax)) + rampGrad(gE, RAMP_E, Yp(0), Yp(ymax)) + vgrad(gT, '#e0554a', '#e0554a', 0.22, 0.06) + '</defs>') + frame(W, H, m, yt, Yp);
    const hasE = mo.ET0.some(isFinite);
    if (mo.Tx.some(isFinite) && mo.Tn.some(isFinite)) g += `<path d="${mo.Tx.map((t, i) => (i ? 'L' : 'M') + cx(i) + ' ' + Yt(t)).join('')}${mo.Tn.map((t, i) => 'L' + cx(11 - i) + ' ' + Yt(mo.Tn[11 - i])).join('')}Z" fill="url(#${gT})"/>`;
    mo.P.forEach((p, i) => {
      const w = hasE ? bw * 0.36 : bw * 0.66, x = hasE ? m.l + i * bw + bw * 0.12 : m.l + i * bw + bw * 0.17;
      if (isFinite(p)) g += `<rect x="${x.toFixed(1)}" y="${Yp(p).toFixed(1)}" width="${w.toFixed(1)}" height="${(H - m.b - Yp(p)).toFixed(1)}" rx="3" fill="url(#${gP})" filter="url(#${fr.sh})"><title>${MES[i]}: P ${S.fmt(p, 1)} mm</title></rect>`;
      if (hasE && isFinite(mo.ET0[i])) g += `<rect x="${(x + w + bw * 0.04).toFixed(1)}" y="${Yp(mo.ET0[i]).toFixed(1)}" width="${w.toFixed(1)}" height="${(H - m.b - Yp(mo.ET0[i])).toFixed(1)}" rx="3" fill="url(#${gE})" filter="url(#${fr.sh})"><title>${MES[i]}: ET₀ ${S.fmt(mo.ET0[i], 1)} mm</title></rect>`;
      g += tx(cx(i), H - m.b + 15, MES[i], 'text-anchor="middle"');
    });
    g += `<path d="${mo.T.map((t, i) => (i ? 'L' : 'M') + cx(i) + ' ' + Yt(t)).join('')}" fill="none" stroke="#c0392b" stroke-width="2.6" stroke-linejoin="round"/>`;
    mo.T.forEach((t, i) => g += `<circle cx="${cx(i)}" cy="${Yt(t)}" r="3.4" fill="#fff" stroke="#c0392b" stroke-width="2"><title>${MES[i]}: ${S.fmt(t, 1)} °C</title></circle>`);
    S.niceTicks(tmin, tmax, 5).forEach(v => { if (v >= tmin && v <= tmax) g += tx(W - m.r + 6, Yt(v) + 4, v); });
    g += `<text x="6" y="11" fill="#2457a0" font-size="11" font-weight="700" ${FT}>mm</text><text x="${W - 4}" y="11" text-anchor="end" fill="#c0392b" font-size="11" font-weight="700" ${FT}>°C</text></svg>`;
    el.innerHTML = g + leg([[`linear-gradient(90deg,${RAMP_P.map(r => r[1]).join(',')})`, 'Precipitación', 'width:30px'], ...(hasE ? [[`linear-gradient(90deg,${RAMP_E.map(r => r[1]).join(',')})`, 'ET₀ (Penman-Monteith)', 'width:30px']] : []), ['#c0392b', 'Temperatura media'], ['#e0554a33', 'Rango Tmín–Tmáx']]);
  };
  // radiación y humedad mensual (dos ejes)
  C.radChart = (el, mo) => {
    const W = el.clientWidth || 440, H = 210, m = { l: 44, r: 40, t: 14, b: 28 };
    if (!mo.Rs.some(isFinite) && !mo.RH.some(isFinite)) { el.innerHTML = '<p class="muted small">Esta fuente no trae radiación ni humedad.</p>'; return; }
    const r = mo.Rs.filter(isFinite), yt = axis(Math.floor(Math.min(...r, 30) - 1), Math.ceil(Math.max(...r, 0) + 1), 4), a = yt[0], b = yt[yt.length - 1];
    const bw = (W - m.l - m.r) / 12, cx = i => m.l + i * bw + bw / 2, Y = v => H - m.b - (v - a) / (b - a || 1) * (H - m.t - m.b), Yh = v => H - m.b - v / 100 * (H - m.t - m.b);
    const gH = uid(), gR = uid(), fr = open(W, H, m);
    let g = fr.s.replace('</defs>', vgrad(gH, '#2fa4a0', '#2fa4a0', 0.32, 0.03) + `<linearGradient id="${gR}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#f2b134"/><stop offset="0.5" stop-color="#e0761e"/><stop offset="1" stop-color="#f2b134"/></linearGradient></defs>`) + frame(W, H, m, yt, Y);
    MES.forEach((t, i) => g += tx(cx(i), H - m.b + 15, t, 'text-anchor="middle"'));
    if (mo.RH.some(isFinite)) { g += `<path d="M${cx(0)} ${Yh(0)}${mo.RH.map((v, i) => `L${cx(i)} ${Yh(v)}`).join('')}L${cx(11)} ${Yh(0)}Z" fill="url(#${gH})"/><path d="${mo.RH.map((v, i) => (i ? 'L' : 'M') + cx(i) + ' ' + Yh(v)).join('')}" fill="none" stroke="#2fa4a0" stroke-width="2"/>`; [0, 50, 100].forEach(v => g += tx(W - m.r + 6, Yh(v) + 4, v)); }
    if (r.length) { g += `<path d="${mo.Rs.map((v, i) => (i ? 'L' : 'M') + cx(i) + ' ' + Y(v)).join('')}" fill="none" stroke="url(#${gR})" stroke-width="3" stroke-linejoin="round" filter="url(#${fr.sh})"/>`; mo.Rs.forEach((v, i) => g += `<circle cx="${cx(i)}" cy="${Y(v)}" r="3.4" fill="#fff" stroke="#e0761e" stroke-width="2"><title>${MES[i]}: ${S.fmt(v, 2)} MJ/m²/día</title></circle>`); }
    g += `<text x="6" y="11" fill="#e0761e" font-size="10.5" font-weight="700" ${FT}>MJ/m²/d</text><text x="${W - 4}" y="11" text-anchor="end" fill="#2fa4a0" font-size="10.5" font-weight="700" ${FT}>HR %</text></svg>`;
    el.innerHTML = g + leg([['linear-gradient(90deg,#f2b134,#e0761e)', 'Radiación solar'], ['linear-gradient(#2fa4a0,#2fa4a022)', 'Humedad relativa']]);
  };
  // rosa de vientos con degradado radial
  const RCOL = ['#bfe0f3', '#7cc0e6', '#3a99d3', '#2667b2', '#5a3fa8', '#8f2236'];
  C.roseChart = (el, ro) => {
    const W = Math.min(el.clientWidth || 380, 420), H = W, c = W / 2, R = W / 2 - 34;
    const tot = ro.f.map(r => r.reduce((s, x) => s + x, 0)), mx = Math.max(...tot, 1), rings = axis(0, mx, 4).filter(v => v > 0), rmax = rings[rings.length - 1] || mx;
    const bgI = uid(), ids = RCOL.map(() => uid()), sh = uid();
    let g = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img" style="display:block;margin:auto"><defs><radialGradient id="${bgI}" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#f4e9eb"/></radialGradient>${RCOL.map((col, k) => `<radialGradient id="${ids[k]}" gradientUnits="userSpaceOnUse" cx="${c}" cy="${c}" r="${R}"><stop offset="0" stop-color="${mix(col, '#ffffff', 0.45)}"/><stop offset="1" stop-color="${mix(col, '#000000', 0.1)}"/></radialGradient>`).join('')}<filter id="${sh}"><feDropShadow dx="0" dy="1" stdDeviation="1.4" flood-color="#2a1a1d" flood-opacity="0.25"/></filter></defs><rect width="${W}" height="${H}" fill="#fff"/><circle cx="${c}" cy="${c}" r="${R}" fill="url(#${bgI})" stroke="#e2d2d5"/>`;
    rings.forEach(v => g += `<circle cx="${c}" cy="${c}" r="${v / rmax * R}" fill="none" stroke="#e2d2d5" stroke-dasharray="2 3"/>` + tx(c + 3, c - v / rmax * R - 2, v + ' %', 'font-size="9.5"'));
    for (let s = 0; s < 16; s++) { const a = s * 22.5 * Math.PI / 180; g += `<line x1="${c}" y1="${c}" x2="${c + R * Math.sin(a)}" y2="${c - R * Math.cos(a)}" stroke="#eadcdf"/>`; if (s % 2 === 0) g += `<text x="${c + (R + 16) * Math.sin(a)}" y="${c - (R + 16) * Math.cos(a) + 4}" text-anchor="middle" fill="${s === 0 ? '#8f2236' : '#2a1a1d'}" font-size="12" font-weight="700" ${FT}>${SECT[s]}</text>`; }
    g += `<g filter="url(#${sh})">`;
    for (let s = 0; s < 16; s++) {
      let acc = 0; const a0 = (s * 22.5 - 9.5) * Math.PI / 180, a1 = (s * 22.5 + 9.5) * Math.PI / 180;
      ro.f[s].forEach((f, k) => {
        if (f <= 0) return; const r0 = acc / rmax * R, r1 = (acc + f) / rmax * R; acc += f;
        const P = (r, a) => `${(c + r * Math.sin(a)).toFixed(1)} ${(c - r * Math.cos(a)).toFixed(1)}`;
        g += `<path d="M${P(r0, a0)} L${P(r1, a0)} A${r1} ${r1} 0 0 1 ${P(r1, a1)} L${P(r0, a1)} A${r0} ${r0} 0 0 0 ${P(r0, a0)}Z" fill="url(#${ids[k]})" stroke="#fff" stroke-width="0.7"><title>${SECT[s]} · ${VCLS[k]}${k < VCLS.length - 1 ? '–' + VCLS[k + 1] : '+'} m/s: ${f.toFixed(1)} %</title></path>`;
      });
    }
    g += `</g><circle cx="${c}" cy="${c}" r="10" fill="#fff" stroke="#c9b9bc"/><text x="${c}" y="${c + 3.5}" text-anchor="middle" fill="#8f2236" font-size="9" font-weight="700" ${FT}>${ro.calm.toFixed(0)}%</text></svg>`;
    el.innerHTML = g + `<div class="legend" style="justify-content:center">${VCLS.map((v, k) => `<span><i style="background:linear-gradient(${mix(RCOL[k], '#ffffff', .45)},${RCOL[k]})"></i>${v}${k < VCLS.length - 1 ? '–' + VCLS[k + 1] : '+'} m/s</span>`).join('')}<span>Centro: calmas (&lt; 0.5 m/s) ${ro.calm.toFixed(1)} %</span></div>`;
  };
  C.compareChart = (el, runs) => {
    const cols = { power: '#e08a1e', era5: '#3f7cc0', csv: '#8f2236' }, ks = Object.keys(runs);
    const ys = [...new Set(ks.flatMap(k => runs[k].annual.map(a => a.y)))].sort((a, b) => a - b);
    const ann = ys.map(y => { const o = { y }; ks.forEach(k => { const a = runs[k].annual.find(q => q.y === y); o[k] = a ? a.P : NaN; }); return o; });
    C.annualLines(el, ann, ks.map(k => ({ k, name: SRC[k].name, color: cols[k], mean: true, area: false })), { ylab: 'P anual (mm)' });
  };

  /* ---------- fuentes académicas de cada gráfico ---------- */
  const BIB = {
    power: ['NASA Langley Research Center. (2026). <i>POWER Project: Prediction of Worldwide Energy Resources</i> [Base de datos]. https://power.larc.nasa.gov/',
      'Gelaro, R., McCarty, W., Suárez, M. J., Todling, R., Molod, A., Takacs, L., ... Zhao, B. (2017). The Modern-Era Retrospective Analysis for Research and Applications, Version 2 (MERRA-2). <i>Journal of Climate, 30</i>(14), 5419–5454. https://doi.org/10.1175/JCLI-D-16-0758.1',
      'Reichle, R. H., Liu, Q., Koster, R. D., Draper, C. S., Mahanama, S. P. P., & Partyka, G. S. (2017). Land surface precipitation in MERRA-2. <i>Journal of Climate, 30</i>(5), 1643–1664. https://doi.org/10.1175/JCLI-D-16-0570.1'],
    era5: ['Hersbach, H., Bell, B., Berrisford, P., Hirahara, S., Horányi, A., Muñoz-Sabater, J., ... Thépaut, J.-N. (2020). The ERA5 global reanalysis. <i>Quarterly Journal of the Royal Meteorological Society, 146</i>(730), 1999–2049. https://doi.org/10.1002/qj.3803',
      'Zippenfenig, P. (2023). <i>Open-Meteo.com Weather API</i> [Software]. Zenodo. https://doi.org/10.5281/ZENODO.7970649'],
    fao: 'Allen, R. G., Pereira, L. S., Raes, D., & Smith, M. (1998). <i>Crop evapotranspiration: Guidelines for computing crop water requirements</i> (FAO Irrigation and Drainage Paper 56). FAO.',
    mk: ['Mann, H. B. (1945). Nonparametric tests against trend. <i>Econometrica, 13</i>(3), 245–259. https://doi.org/10.2307/1907187', 'Kendall, M. G. (1975). <i>Rank correlation methods</i> (4.ª ed.). Charles Griffin.', 'Sen, P. K. (1968). Estimates of the regression coefficient based on Kendall’s tau. <i>Journal of the American Statistical Association, 63</i>(324), 1379–1389. https://doi.org/10.1080/01621459.1968.10480934'],
    intero: 'Spalevic, V. (2011). <i>Impact of land use on runoff and soil erosion in Polimlje</i> [Tesis doctoral, Universidad de Belgrado].'
  };
  const datos = c => c.src === 'power' ? 'NASA POWER (NASA Langley Research Center, 2026), reanálisis MERRA-2 (Gelaro et al., 2017) con precipitación corregida con observaciones (Reichle et al., 2017)'
    : c.src === 'era5' ? 'el reanálisis ERA5 (Hersbach et al., 2020), obtenido mediante Open-Meteo (Zippenfenig, 2023)'
      : `la estación ${S.esc(c.fuente.replace(/^Estación\s*/, ''))}`;
  const fsrc = (c, extra) => `<p class="fsrc"><b>Fuente:</b> elaboración propia con datos de ${datos(c)}, período ${c.y0}–${c.y1}${extra ? '. ' + extra : ''}.</p>`;

  /* ---------- interfaz ---------- */
  let csvData = null;
  const sel = () => (document.querySelector('input[name=clSrc]:checked') || {}).value || 'power';
  C.render = (st) => {
    const box = $('climaPane'); if (!box) return;
    const cfg = C.cfg(), y1 = cfg.anio_fin === 'auto' ? C.lastYear() : +cfg.anio_fin;
    const has = !!(st.units && st.units.length), c = has ? null : S.app.map().getCenter();
    const key = has ? st.units.length + ':' + st.whole.F.toFixed(3) : 'none';
    if (box.dataset.k === key && box.firstChild) { if (!has) $('clArea').innerHTML = `Aún no hay cuenca: se analizará el <b>punto central del mapa</b> (${c.lat.toFixed(3)}, ${c.lng.toFixed(3)}). Delimita una cuenca para obtener valores por subcuenca.`; return; }
    box.dataset.k = key;
    box.innerHTML = `
      <p class="muted small" id="clArea">${has ? `Se analiza la <b>cuenca delimitada</b> (${S.fmt(st.whole.F, 1)} km², ${st.units.length} unidades), con varios puntos de muestreo por subcuenca.` : `Aún no hay cuenca: se analizará el <b>punto central del mapa</b> (${c.lat.toFixed(3)}, ${c.lng.toFixed(3)}). Delimita una cuenca para obtener valores por subcuenca.`}</p>
      <h3><span class="step">1</span> Fuente de datos</h3>
      <div class="seg"><label><input type="radio" name="clSrc" value="power" checked>NASA POWER</label><label><input type="radio" name="clSrc" value="era5">ERA5</label><label><input type="radio" name="clSrc" value="csv">Mi estación</label></div>
      <p class="small muted" id="clSrcNote"></p>
      <div id="clCsv" hidden>
        <label class="drop" id="clDrop"><input type="file" id="clFile" accept=".csv,.txt" hidden><b>Sube la serie de tu estación (CSV)</b><br><span class="small">Mensual: AÑO, MES, P, T… · Diaria: FECHA, P, T… (SENAMHI, PISCO, ANA)</span></label>
        <div class="grid3"><label class="fld"><span>Nombre de la estación</span><input id="clStN" placeholder="p. ej. Yauri"></label><label class="fld"><span>Altitud (m)</span><input id="clStZ" inputmode="decimal" placeholder="3927"></label><label class="fld"><span>Latitud</span><input id="clStLat" inputmode="decimal" placeholder="-14.82"></label></div>
        <p class="small"><a href="#" id="clTpl">Descargar plantilla CSV</a> · columnas reconocidas: P, T, TMAX, TMIN, V (viento 10 m), V2, DIR, HR, RS.</p><p class="small" id="clCsvInfo"></p>
      </div>
      <h3><span class="step">2</span> Período de registro</h3>
      <div class="grid2"><label class="fld"><span>Desde el año</span><input id="clY0" inputmode="numeric" value="${cfg.anio_inicio}"></label><label class="fld"><span>Hasta el año</span><input id="clY1" inputmode="numeric" value="${y1}"></label></div>
      <button class="btn primary" id="clRun" style="width:100%">Descargar y analizar el clima</button>
      <div id="clRes"></div>`;
    const note = () => {
      const s = sel(); $('clCsv').hidden = s !== 'csv';
      $('clSrcNote').innerHTML = s === 'power' ? 'Datos satelitales y de reanálisis de la NASA desde 1981, celdas de 0.5° × 0.625° (unos 55 km). Incluye viento a 2 y 10 m, radiación y humedad. <b>Suele subestimar la lluvia en los Andes</b>: contrástala con SENAMHI.'
        : s === 'era5' ? `Reanálisis ERA5 (ECMWF) desde 1950, celdas de 0.25° (unos 28 km), serie diaria (máximo ${cfg.era5_max_anios} años por consulta). <b>Suele sobrestimar la lluvia en la sierra</b>: úsalo como comparación.`
          : 'Sube los datos de una estación del SENAMHI, de PISCO o de tu propio registro. Es la fuente recomendada para una tesis.';
    };
    box.querySelectorAll('input[name=clSrc]').forEach(r => r.onchange = note); note();
    $('clTpl').onclick = e => { e.preventDefault(); S.download('plantilla_estacion_mensual.csv', 'ANIO;MES;P;T;TMAX;TMIN;V;HR\n2020;1;120.5;9.8;16.2;3.1;2.4;71\n2020;2;135.2;9.6;15.8;3.4;2.2;76\n', 'text/csv'); };
    const loadCsv = async f => {
      try {
        const text = await f.text();
        const lat = S.num($('clStLat').value, st.outletLL ? st.outletLL.lat : NaN), z = S.num($('clStZ').value);
        const data = C.parseCSV(text, z, lat);
        csvData = { file: f.name, name: $('clStN').value.trim(), elev: z, lat, lon: st.outletLL ? st.outletLL.lon : NaN, data, text };
        $('clCsvInfo').innerHTML = `<span class="ok">✓ ${S.esc(f.name)}: serie ${data.kind} ${data.y0}–${data.y1} (${data.n} filas).</span>${isFinite(z) ? '' : ' <span class="err">Indica la altitud de la estación para corregir la temperatura y calcular ET₀.</span>'}`;
        $('clY0').value = data.y0; $('clY1').value = data.y1;
      } catch (e) { csvData = null; $('clCsvInfo').innerHTML = `<span class="err">${S.esc(e.message)}</span>`; }
    };
    $('clFile').onchange = e => e.target.files[0] && loadCsv(e.target.files[0]);
    ['dragover', 'dragenter'].forEach(ev => $('clDrop').addEventListener(ev, e => { e.preventDefault(); $('clDrop').classList.add('hover'); }));
    ['dragleave', 'drop'].forEach(ev => $('clDrop').addEventListener(ev, e => { e.preventDefault(); $('clDrop').classList.remove('hover'); }));
    $('clDrop').addEventListener('drop', e => e.dataTransfer.files[0] && loadCsv(e.dataTransfer.files[0]));
    ['clStZ', 'clStLat'].forEach(id => $(id).onchange = () => { if (csvData) { const f = new File([csvData.text], csvData.file); loadCsv(f); } });
    $('clRun').onclick = async () => {
      const s = sel(), a = parseInt($('clY0').value), b = parseInt($('clY1').value);
      if (!(a >= SRC[s].desde && b >= a)) { S.toast(`${SRC[s].name} tiene datos desde ${SRC[s].desde}. Revisa los años.`, 'warn'); return; }
      if (s === 'csv' && csvData) { csvData.name = $('clStN').value.trim(); }
      try {
        const r = await C.run(st, s, a, Math.min(b, C.lastYear() + 1), csvData);
        st.clima = r; st.climaRuns = st.climaRuns || {}; st.climaRuns[s] = r;
        if (has) { C.apply(st); }
        C.renderRes(st); S.Pisco && S.Pisco.render(st);
        S.toast(`Clima ${r.y0}–${r.y1} (${r.srcName}) listo${has ? ': t₀ y H aplicados a cada subcuenca' : ''}.`, 'ok');
      } catch (e) { S.busy(null); console.error(e); S.toast('No se pudo obtener el clima (' + e.message + '). Revisa tu conexión o inténtalo en un minuto.', 'err', 9000); }
    };
    if (st.clima) C.renderRes(st);
  };
  C.apply = (st) => {
    const c = st.clima; if (!c || !c.units.length) return;
    st.units.forEach((u, k) => { const x = c.units[k]; if (x && isFinite(x.t0)) u.inp.t0 = +x.t0.toFixed(2); if (x && isFinite(x.H)) u.inp.H = Math.round(x.H); });
    S.app.renderEPM && S.app.renderEPM();
  };
  const kpi = (v, d, l) => `<div class="kpi"><b>${S.fmt(v, d)}</b><span>${l}</span></div>`;
  const trTxt = (t, u, d = 1) => t ? `${t.sen >= 0 ? '+' : ''}${S.fmt(t.sen * 10, d)} ${u}/década (Mann-Kendall p = ${S.fmt(t.p, 3)}${t.p < 0.05 ? ', significativa' : ', no significativa'})` : '—';
  C.renderRes = (st) => {
    const c = st.clima, el = $('clRes'); if (!c || !el) return;
    const s = c.stats, mo = c.monthly, has = c.units.length > 0;
    const bal = mean(c.annual.map(a => a.P)) - mean(c.annual.map(a => a.ET0));
    el.innerHTML = `
      <div class="kpis" style="margin-top:14px">
        <div class="kpi big"><b>${S.fmtInt(s.P ? s.P.mean : NaN)} mm/año</b><span>Precipitación media anual · ${S.esc(c.srcName)} ${c.y0}–${c.y1}</span></div>
        ${kpi(s.T ? s.T.mean : NaN, 1, 'Temperatura media °C')}${kpi(s.V10 ? s.V10.mean : NaN, 2, 'Viento a 10 m (m/s)')}${kpi(s.V2 ? s.V2.mean : NaN, 2, 'Viento a 2 m (m/s)')}
        ${kpi(s.ET0 ? s.ET0.mean : NaN, 0, 'ET₀ mm/año')}${kpi(s.Rs ? s.Rs.mean : NaN, 1, 'Radiación MJ/m²/día')}${kpi(s.RH ? s.RH.mean : NaN, 0, 'Humedad relativa %')}
      </div>
      ${c.runsNote || ''}
      <h3>Registro anual de precipitación</h3><div id="clAnnP" class="chartbox"></div>${fsrc(c, 'Media, desviación estándar y tendencia de Sen (1968) con prueba de Mann-Kendall (Mann, 1945; Kendall, 1975)')}
      <p class="small">Media <b>${S.fmtInt(s.P && s.P.mean)} mm</b> · desviación estándar ${S.fmtInt(s.P && s.P.sd)} mm · CV ${S.fmt(s.P && s.P.cv * 100, 1)} % · año más lluvioso <b>${s.P ? s.P.yMax : '—'}</b> (${S.fmtInt(s.P && s.P.max)} mm) · más seco <b>${s.P ? s.P.yMin : '—'}</b> (${S.fmtInt(s.P && s.P.min)} mm) · tendencia ${trTxt(s.P && s.P.tr, 'mm', 0)}.</p>
      ${s.Pmax ? `<p class="small">Lluvia máxima diaria (serie de ${c.src === 'power' ? 'un punto central' : 'la fuente'}): media de los máximos anuales ${S.fmt(s.Pmax.mean, 1)} mm; récord ${S.fmt(s.Pmax.max, 1)} mm en ${s.Pmax.yMax}${s.Pmax.max > 120 ? ' <span class="err">(valor atípico propio del reanálisis: verifícalo con una estación antes de usarlo)</span>' : ''}. hb para IntErO (promedio de las máximas diarias de cada mes; Spalevic, 2011) = <b>${S.fmt(c.pmax.hb, 1)} mm</b>.</p>` : ''}
      <h3>Velocidad media anual del viento</h3><div id="clAnnV" class="chartbox"></div>${fsrc(c, c.src === 'power' ? 'Viento a 2 m (WS2M) y a 10 m (WS10M) de NASA POWER' : 'Viento a 2 m estimado del de 10 m con el perfil logarítmico de FAO-56 (Allen et al., 1998)')}
      <p class="small">A 10 m: ${S.fmt(s.V10 && s.V10.mean, 2)} m/s (${S.fmt(s.V10 && s.V10.min, 2)} en ${s.V10 ? s.V10.yMin : '—'} a ${S.fmt(s.V10 && s.V10.max, 2)} en ${s.V10 ? s.V10.yMax : '—'}), tendencia ${trTxt(s.V10 && s.V10.tr, 'm/s', 3)}. A 2 m: ${S.fmt(s.V2 && s.V2.mean, 2)} m/s, la altura que usa la evapotranspiración FAO-56.</p>
      ${c.rose ? `<h3>Rosa de vientos</h3><div id="clRose" class="chartbox"></div>${fsrc(c, 'Serie diaria de velocidad y dirección del viento a 10 m')}<p class="small muted">Frecuencia de la dirección de donde sopla el viento a 10 m, por clases de velocidad (${S.fmtInt(c.rose.n)} días${c.src === 'power' ? ', punto central de la cuenca' : ''}).</p>` : ''}
      <h3>Temperatura anual</h3><div id="clAnnT" class="chartbox"></div>${fsrc(c, c.src !== 'csv' ? 'Temperatura corregida por altitud con ' + c.grad + ' °C/km' : '')}
      <p class="small">Media ${S.fmt(s.T && s.T.mean, 2)} °C, tendencia ${trTxt(s.T && s.T.tr, '°C', 2)}.${c.src !== 'csv' ? ` Corregida a la altitud media de cada subcuenca con ${c.grad} °C/km.` : ''}</p>
      <h3>Clima medio mensual (${c.y0}–${c.y1})</h3><div id="clMon" class="chartbox"></div>${fsrc(c, 'Evapotranspiración de referencia ET₀ por el método FAO-56 Penman-Monteith (Allen et al., 1998)')}
      <p class="small">Balance hídrico climático P − ET₀ = <b class="${bal < 0 ? 'err' : 'ok'}">${S.fmtInt(bal)} mm/año</b>${bal < 0 ? ' (déficit: la demanda atmosférica supera a la lluvia en el año)' : ' (superávit anual)'}. Meses húmedos: ${MES.filter((m, i) => mo.P[i] > mo.ET0[i]).join(', ') || 'ninguno'}.</p>
      <h3>Radiación solar y humedad relativa</h3><div id="clRad" class="chartbox"></div>${fsrc(c)}
      ${has ? `<h3>Valores por subcuenca</h3><div class="scroll"><table><thead><tr><th>Unidad</th><th>t₀ °C</th><th>H mm</th><th>ET₀ mm</th><th>V10 m/s</th><th>Rs</th><th>HR %</th></tr></thead><tbody>${st.units.map((u, k) => { const x = c.units[k]; return `<tr><td>${S.esc(u.name)}</td><td>${x ? S.fmt(x.t0, 2) : '—'}</td><td>${x ? S.fmtInt(x.H) : '—'}</td><td>${x ? S.fmtInt(x.ET0) : '—'}</td><td>${x ? S.fmt(x.V10, 2) : '—'}</td><td>${x ? S.fmt(x.Rs, 1) : '—'}</td><td>${x ? S.fmt(x.RH, 0) : '—'}</td></tr>`; }).join('')}</tbody></table></div>
        <div class="row" style="margin-top:8px"><button class="btn primary" id="clApply">Aplicar t₀ y H a Gavrilović</button><button class="btn" id="clGoEPM">Ir a Gavrilović →</button></div>` : ''}
      <h3>Registro anual completo</h3>
      <div class="scroll" style="max-height:280px;overflow:auto"><table><thead><tr><th>Año</th><th>P mm</th><th>Pmáx día</th><th>T °C</th><th>Tmáx</th><th>Tmín</th><th>V2 m/s</th><th>V10 m/s</th><th>Dir °</th><th>Rs</th><th>HR %</th><th>ET₀ mm</th></tr></thead><tbody>${c.annual.map(a => `<tr><td>${a.y}</td><td>${S.fmtInt(a.P)}</td><td>${S.fmt(a.Pmax, 1)}</td><td>${S.fmt(a.T, 2)}</td><td>${S.fmt(a.Tx, 1)}</td><td>${S.fmt(a.Tn, 1)}</td><td>${S.fmt(a.V2, 2)}</td><td>${S.fmt(a.V10, 2)}</td><td>${S.fmtInt(a.D10)}</td><td>${S.fmt(a.Rs, 1)}</td><td>${S.fmt(a.RH, 0)}</td><td>${S.fmtInt(a.ET0)}</td></tr>`).join('')}</tbody></table></div>
      <div class="row" style="margin-top:8px"><button class="btn" id="clCsvA">Registro anual CSV</button><button class="btn" id="clCsvM">Mensual CSV</button></div>
      ${Object.keys(st.climaRuns || {}).length > 1 ? '<h3>Comparación de fuentes: precipitación anual</h3><div id="clCmp" class="chartbox"></div><p class="fsrc"><b>Fuente:</b> elaboración propia con datos de NASA POWER (NASA Langley Research Center, 2026) y ERA5 (Hersbach et al., 2020; Zippenfenig, 2023).</p><p class="small muted">Las fuentes globales difieren mucho en la sierra. Para la tesis, valida con estaciones del SENAMHI o con PISCO.</p>' : ''}
      <div class="biblio"><h4>Referencias bibliográficas</h4><ol>${[...(c.src === 'power' ? BIB.power : c.src === 'era5' ? BIB.era5 : []), ...(Object.keys(st.climaRuns || {}).length > 1 ? [...BIB.power, ...BIB.era5] : []), BIB.fao, ...BIB.mk, ...(c.pmax ? [BIB.intero] : [])].filter((x, i, a) => a.indexOf(x) === i).sort((a, b) => a.localeCompare(b, 'es')).map(r => `<li>${r.replace(/(https:\/\/\S+)$/, '<a href="$1" target="_blank" rel="noopener">$1</a>')}</li>`).join('')}</ol></div>
      <p class="small muted" style="margin-top:8px">Detalle de la consulta: ${S.esc(c.fuente)}, consultada el ${c.fecha}. ${c.src === 'power' ? 'NASA POWER tiene celdas de unos 55 km y subestima la lluvia en la sierra peruana.' : c.src === 'era5' ? 'ERA5 tiende a sobrestimar la lluvia en los Andes.' : ''} ET₀ calculada con FAO-56 Penman-Monteith (Allen et al., 1998).</p>`;
    C.annualBars($('clAnnP'), c.annual, 'P', { ylab: 'P anual (mm)', unit: 'mm', zero: true, colors: ['#e07b24', '#5c8fc4', '#5a2a9a'], lab: ['Año seco (< media − σ)', 'Normal', 'Año húmedo (> media + σ)'] });
    C.annualLines($('clAnnV'), c.annual, [{ k: 'V10', name: 'Viento a 10 m', color: '#3f7cc0', mean: true, area: true }, { k: 'V2', name: 'Viento a 2 m', color: '#2fa4a0', mean: true }], { ylab: 'm/s' });
    if (c.rose) C.roseChart($('clRose'), c.rose);
    C.annualLines($('clAnnT'), c.annual, [{ k: 'Tx', name: 'Máxima', color: '#d9503c' }, { k: 'T', name: 'Media', color: '#8f2236', mean: true }, { k: 'Tn', name: 'Mínima', color: '#3f7cc0' }], { ylab: '°C' });
    C.monthlyChart($('clMon'), mo); C.radChart($('clRad'), mo);
    if ($('clCmp')) C.compareChart($('clCmp'), st.climaRuns);
    if ($('clApply')) { $('clApply').onclick = () => { C.apply(st); S.toast('t₀ y H aplicados a cada subcuenca.', 'ok'); }; $('clGoEPM').onclick = () => S.showTab('epm'); }
    const csvRows = (rows) => rows.map(r => r.map(v => typeof v === 'number' ? (isFinite(v) ? +v.toFixed(3) : '') : v).join(';')).join('\n');
    $('clCsvA').onclick = () => S.download(`clima_anual_${c.src}_${c.y0}-${c.y1}.csv`, csvRows([['ANIO', 'P_mm', 'Pmax_diaria_mm', 'T_C', 'Tmax_C', 'Tmin_C', 'V2_ms', 'V10_ms', 'DIR10_grados', 'Rs_MJm2d', 'HR_pct', 'ET0_mm'], ...c.annual.map(a => [a.y, a.P, a.Pmax, a.T, a.Tx, a.Tn, a.V2, a.V10, a.D10, a.Rs, a.RH, a.ET0])]) + `\n\nFuente: ${c.fuente}`, 'text/csv');
    $('clCsvM').onclick = () => S.download(`clima_mensual_${c.src}_${c.y0}-${c.y1}.csv`, csvRows([['MES', 'P_mm', 'T_C', 'Tmax_C', 'Tmin_C', 'V2_ms', 'V10_ms', 'Rs_MJm2d', 'HR_pct', 'ET0_mm'], ...MES.map((m, i) => [m, mo.P[i], mo.T[i], mo.Tx[i], mo.Tn[i], mo.V2[i], mo.V10[i], mo.Rs[i], mo.RH[i], mo.ET0[i]])]) + `\n\nFuente: ${c.fuente}`, 'text/csv');
  };
  // tarjeta breve dentro de la pestaña Gavrilović
  C.renderMini = (st) => {
    const box = $('climaBox'); if (!box) return;
    const c = st.clima;
    box.innerHTML = `<div class="card row" style="justify-content:space-between;gap:10px"><div style="flex:1 1 220px"><b style="color:var(--deep)">Clima de la cuenca (t₀ y H)</b><br><span class="small muted">${c && c.units.length ? `Llenados con ${S.esc(c.srcName)} ${c.y0}–${c.y1}: P media ${S.fmtInt(c.stats.P && c.stats.P.mean)} mm/año, T media ${S.fmt(c.stats.T && c.stats.T.mean, 1)} °C.` : 'Descárgalos en la pestaña Clima (NASA POWER, ERA5 o tu estación) o escríbelos en la tabla.'}</span></div><button class="btn ${c ? '' : 'primary'}" id="clGo">${c ? 'Ver análisis' : 'Ir a Clima'}</button></div>`;
    $('clGo').onclick = () => S.showTab('clima');
  };
  C.MES = MES; C.VNAME = VNAME;
})(window.SED);
