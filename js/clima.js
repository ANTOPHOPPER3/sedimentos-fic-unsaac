/* Clima automático: temperatura (t0) y precipitación (H) por subcuenca desde NASA POWER.
   Los años se configuran en config.json (clima.anio_inicio / clima.anio_fin; "auto" = último año completo). */
'use strict';
(function (S) {
  const C = S.Clima = {};
  const G = S.G, $ = S.$;
  const MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  const dim = (y, m) => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

  C.cfg = () => Object.assign({ fuente: 'NASA POWER', anio_inicio: 1991, anio_fin: 'auto', gradiente_temperatura_C_por_km: -6.5 }, (S.st.cfg || {}).clima || {});
  C.lastYear = () => new Date().getFullYear() - 1;

  // puntos de muestreo por unidad (centros de celdas repartidos en la unidad)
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

  async function powerPoint(p, y0, y1, signal) {
    const url = `https://power.larc.nasa.gov/api/temporal/monthly/point?parameters=T2M,PRECTOTCORR&community=AG&longitude=${p.lon}&latitude=${p.lat}&start=${y0}&end=${y1}&format=JSON`;
    for (let t = 0; t < 3; t++) {
      try {
        const r = await fetch(url, { signal });
        if (r.status === 422 && y1 > y0) { y1--; continue; } // el año pedido aún no está publicado
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const j = await r.json(); const P = j.properties.parameter;
        const Tm = Array.from({ length: 12 }, () => []), Pm = Array.from({ length: 12 }, () => []), Ty = [], Py = [];
        for (let y = y0; y <= y1; y++) {
          let ok = true, pt = 0, tt = 0;
          for (let m = 0; m < 12; m++) {
            const k = y + String(m + 1).padStart(2, '0'), tv = P.T2M[k], pv = P.PRECTOTCORR[k];
            if (tv == null || pv == null || tv === -999 || pv === -999) { ok = false; continue; }
            Tm[m].push(tv); Pm[m].push(pv * dim(y, m)); tt += tv; pt += pv * dim(y, m);
          }
          if (ok) { Ty.push(tt / 12); Py.push(pt); }
        }
        const mean = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN;
        return { ...p, elev: j.geometry.coordinates[2], y0, y1, years: Ty.length, T: mean(Ty), P: mean(Py), Tm: Tm.map(mean), Pm: Pm.map(mean), Ty, Py };
      } catch (e) { if (signal && signal.aborted) throw e; if (t === 2) throw e; await S.sleep(800 * (t + 1)); }
    }
  }

  C.run = async (st, y0, y1) => {
    const cfg = C.cfg(), grad = cfg.gradiente_temperatura_C_por_km / 1000;
    const pts = samplePoints(st);
    let done = 0; S.busy(`Descargando clima de NASA POWER (${pts.length} puntos)…`, 0);
    const res = [];
    const queue = pts.slice();
    const worker = async () => { while (queue.length) { const p = queue.shift(); const r = await powerPoint(p, y0, y1); res.push(r); S.busy(`Descargando clima de NASA POWER (${pts.length} puntos)…`, ++done / pts.length); } };
    await Promise.all(Array.from({ length: Math.min(4, pts.length) }, worker));
    const units = st.units.map((u, k) => {
      const ps = res.filter(r => r.unit === k);
      if (!ps.length) return null;
      const t0 = ps.reduce((s, r) => s + r.T + grad * (u.p.Hsr - r.elev), 0) / ps.length;
      const H = ps.reduce((s, r) => s + r.P, 0) / ps.length;
      return { t0, H, n: ps.length, elev: ps.reduce((s, r) => s + r.elev, 0) / ps.length };
    });
    // climatología de la cuenca (promedio ponderado por área de las unidades)
    const F = st.units.reduce((s, u, k) => s + (units[k] ? u.p.F : 0), 0);
    const Tm = Array(12).fill(0), Pm = Array(12).fill(0);
    st.units.forEach((u, k) => { const ps = res.filter(r => r.unit === k); if (!ps.length) return; for (let m = 0; m < 12; m++) { Tm[m] += u.p.F / F * ps.reduce((s, r) => s + r.Tm[m] + grad * (u.p.Hsr - r.elev), 0) / ps.length; Pm[m] += u.p.F / F * ps.reduce((s, r) => s + r.Pm[m], 0) / ps.length; } });
    const yrs = res.length ? res[0].y1 : y1;
    S.busy(null);
    return { fuente: 'NASA POWER (MERRA-2 / IMERG), parámetros T2M y PRECTOTCORR', y0, y1: yrs, grad: cfg.gradiente_temperatura_C_por_km, pts: res, units, Tm, Pm, fecha: S.today() };
  };

  C.render = (st) => {
    const box = $('climaBox'); if (!box) return;
    const cfg = C.cfg(), y1 = cfg.anio_fin === 'auto' ? C.lastYear() : +cfg.anio_fin;
    box.innerHTML = `<div class="card"><div class="row" style="justify-content:space-between"><b style="color:var(--deep)">Clima automático (t₀ y H)</b><span class="small muted">${S.esc(cfg.fuente)}</span></div>
      <p class="small muted">Descarga la temperatura y la precipitación mensual de cada subcuenca y calcula sus promedios anuales. La temperatura se corrige a la altitud media de cada unidad (${cfg.gradiente_temperatura_C_por_km} °C/km).</p>
      <div class="grid2"><label class="fld"><span>Desde el año</span><input id="clY0" inputmode="numeric" value="${cfg.anio_inicio}"></label><label class="fld"><span>Hasta el año</span><input id="clY1" inputmode="numeric" value="${y1}"></label></div>
      <button class="btn primary" id="clRun" style="width:100%">Descargar clima y llenar t₀ y H</button><div id="clRes"></div></div>`;
    $('clRun').onclick = async () => {
      const a = parseInt($('clY0').value), b = parseInt($('clY1').value);
      if (!(a >= 1981 && b >= a)) { S.toast('NASA POWER tiene datos mensuales desde 1981. Revisa los años.', 'warn'); return; }
      try {
        st.clima = await C.run(st, a, Math.min(b, C.lastYear() + 1));
        st.units.forEach((u, k) => { const c = st.clima.units[k]; if (c) { u.inp.t0 = +c.t0.toFixed(2); u.inp.H = Math.round(c.H); } });
        S.app.renderEPM(); C.renderRes(st);
        S.toast(`Clima ${st.clima.y0}–${st.clima.y1} aplicado a t₀ y H de cada unidad.`, 'ok');
      } catch (e) { S.busy(null); console.error(e); S.toast('No se pudo descargar el clima (' + e.message + '). Revisa tu conexión o inténtalo en un minuto.', 'err', 9000); }
    };
    if (st.clima) C.renderRes(st);
  };
  C.renderRes = (st) => {
    const c = st.clima, el = $('clRes'); if (!c || !el) return;
    el.innerHTML = `<div class="scroll" style="margin-top:8px"><table><thead><tr><th>Unidad</th><th>t₀ °C</th><th>H mm/año</th><th>Puntos</th></tr></thead><tbody>${st.units.map((u, k) => { const x = c.units[k]; return `<tr><td>${S.esc(u.name)}</td><td>${x ? S.fmt(x.t0, 2) : '—'}</td><td>${x ? S.fmtInt(x.H) : '—'}</td><td>${x ? x.n : 0}</td></tr>`; }).join('')}</tbody></table></div>
      <h3 style="margin-top:12px">Clima medio mensual de la cuenca (${c.y0}–${c.y1})</h3><div id="clChart"></div>
      <p class="small muted">Fuente: ${S.esc(c.fuente)}, consultada el ${c.fecha}. NASA POWER tiene celdas de unos 50 km: para la tesis, contrasta con PISCO o con las estaciones del SENAMHI (puedes subir PISCO como ráster abajo).</p>`;
    const W = $('clChart').clientWidth || 400, H = 220, m = { l: 44, r: 44, t: 12, b: 34 }, pmax = Math.max(...c.Pm, 1), tmin = Math.min(...c.Tm, 0), tmax = Math.max(...c.Tm, 1);
    const bw = (W - m.l - m.r) / 12, Yp = v => H - m.b - v / pmax * (H - m.t - m.b), Yt = v => H - m.b - (v - tmin) / (tmax - tmin || 1) * (H - m.t - m.b);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" class="chart">`;
    c.Pm.forEach((p, i) => s += `<rect x="${m.l + i * bw + bw * 0.15}" y="${Yp(p)}" width="${bw * 0.7}" height="${H - m.b - Yp(p)}" rx="3" fill="#5c7fa3"/><text x="${m.l + i * bw + bw / 2}" y="${H - m.b + 14}" text-anchor="middle" fill="#6f5e61" font-size="11">${MES[i]}</text>`);
    s += `<path d="${c.Tm.map((t, i) => (i ? 'L' : 'M') + (m.l + i * bw + bw / 2) + ' ' + Yt(t)).join('')}" fill="none" stroke="#c0392b" stroke-width="2.5"/>`;
    c.Tm.forEach((t, i) => s += `<circle cx="${m.l + i * bw + bw / 2}" cy="${Yt(t)}" r="3" fill="#c0392b"/>`);
    s += `<text x="6" y="12" fill="#5c7fa3" font-size="11">mm</text><text x="${W - 6}" y="12" text-anchor="end" fill="#c0392b" font-size="11">°C</text>`;
    [0, pmax / 2, pmax].forEach(v => s += `<text x="${m.l - 6}" y="${Yp(v) + 4}" text-anchor="end" fill="#6f5e61" font-size="10">${Math.round(v)}</text>`);
    [tmin, (tmin + tmax) / 2, tmax].forEach(v => s += `<text x="${W - m.r + 6}" y="${Yt(v) + 4}" fill="#6f5e61" font-size="10">${v.toFixed(1)}</text>`);
    s += '</svg><div class="legend"><span><i style="background:#5c7fa3"></i>Precipitación mensual</span><span><i style="background:#c0392b"></i>Temperatura media</span></div>';
    $('clChart').innerHTML = s;
  };
})(window.SED);
