/* Contraste de la lluvia con PISCOp v2.1 (SENAMHI, celdas de 0.1°), servido por el IRI Climate Data Library.
   Se descargan las celdas de PISCO que tocan la cuenca y se promedian con su fracción de área dentro de la cuenca
   (y dentro de cada subcuenca, para el H de Gavrilović). */
'use strict';
(function (S) {
  const P = S.Pisco = {};
  const $ = S.$, MES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic'];
  const ROOT = 'https://iridl.ldeo.columbia.edu/SOURCES/.SENAMHI/.HSR/.PISCO/';
  // «stable»: versión oficial con control de calidad (1981–2016); «unstable»: extendida hasta ~2 meses atrás con menos estaciones
  const PATH = { P_stable: '.Prec/.v2p1/.stable/.monthly/.Prec/', P_unstable: '.Prec/.v2p1/.unstable/.monthly/.Prec/', Tx: '.Temp/.v1p1/.tmax/.stable/.monthly/.tmax/', Tn: '.Temp/.v1p1/.tmin/.stable/.monthly/.tmin/' };
  P.ver = 'stable';
  const X0 = -81.25, Y0 = 0.95, D = 0.1; // centros de celda de la grilla PISCO
  const BIB = 'Aybar, C., Fernández, C., Huerta, A., Lavado, W., Vega, F., & Felipe-Obando, O. (2020). Construction of a high-resolution gridded rainfall dataset for Peru from 1981 to the present day. <i>Hydrological Sciences Journal, 65</i>(5), 770–785. https://doi.org/10.1080/02626667.2019.1649411';
  const BIB2 = 'International Research Institute for Climate and Society. (2026). <i>IRI/LDEO Climate Data Library: SENAMHI HSR PISCO</i> [Base de datos]. Columbia University. https://iridl.ldeo.columbia.edu/SOURCES/.SENAMHI/.HSR/.PISCO/';
  const BIB3 = 'Huerta, A., Aybar, C., Imfeld, N., Correa, K., Felipe-Obando, O., Rau, P., Drenkhan, F., & Lavado-Casimiro, W. (2023). High-resolution grids of daily air temperature for Peru - the new PISCOt v1.2 dataset. <i>Scientific Data, 10</i>, 847. https://doi.org/10.1038/s41597-023-02777-w';
  const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
  const mean = a => { const v = a.filter(Number.isFinite); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN; };
  const key = (i, j) => i + ':' + j;

  // celdas PISCO dentro de la cuenca y su peso (número de píxeles del DEM de la cuenca que caen en cada una), total y por subcuenca
  function cellsOf(st) {
    const g = st.grid, out = new Map(), nU = st.units ? st.units.length : 0;
    if (g && st.mask) {
      const lab = st.labels, sc = S.G.rowScale(g);
      for (let i = 0; i < st.mask.length; i++) {
        if (st.mask[i] !== 1) continue;
        const a = (g.res * sc[(i / g.nx) | 0]) ** 2; // área real de la celda del DEM (m²)
        const [lat, lon] = S.G.cellLL(g, i), ci = Math.round((lon - X0) / D), cj = Math.round((Y0 - lat) / D), k = key(ci, cj);
        let o = out.get(k); if (!o) { o = { ci, cj, lon: +(X0 + ci * D).toFixed(2), lat: +(Y0 - cj * D).toFixed(2), n: 0, nu: new Float64Array(nU) }; out.set(k, o); }
        o.n += a;
        if (lab && nU) { const u = lab[i] - 1; if (u >= 0 && u < nU) o.nu[u] += a; }
      }
    } else {
      const c = S.app.map().getCenter(), ci = Math.round((c.lng - X0) / D), cj = Math.round((Y0 - c.lat) / D);
      out.set(key(ci, cj), { ci, cj, lon: +(X0 + ci * D).toFixed(2), lat: +(Y0 - cj * D).toFixed(2), n: 1, nu: new Float64Array(0) });
    }
    return [...out.values()];
  }

  // caché por celda en este navegador: la primera descarga tarda (el servidor arma cada serie), las siguientes son instantáneas
  const CK = (c, v) => (v === 'P_unstable' ? 'sed_pisco_' : 'sed_pisco_' + v + '_') + c.lon + '_' + c.lat;
  function cacheGet(c, v) { try { const x = JSON.parse(localStorage.getItem(CK(c, v)) || 'null'); if (x && (v !== 'P_unstable' || Date.now() - x.t < 20 * 86400e3)) return x.rec.map(([y, m, p]) => ({ y, m, p: p == null ? NaN : p })); } catch (e) { } return null; }
  function cachePut(c, v, rec) { try { localStorage.setItem(CK(c, v), JSON.stringify({ t: Date.now(), rec: rec.map(r => [r.y, r.m, isFinite(r.p) ? +r.p.toFixed(3) : null]) })); } catch (e) { } }
  async function fetchCell(c, v) {
    const hit = cacheGet(c, v); if (hit) return hit;
    const url = `${ROOT}${PATH[v]}X/${c.lon}/VALUE/Y/${c.lat}/VALUE/T+exch+table-+text+text+-table+.tsv`;
    for (let k = 0; k < 3; k++) {
      try {
        const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status);
        const t = await r.text(), rec = [];
        t.split('\n').forEach(line => { const m = line.trim().match(/^([A-Z][a-z]{2})\s+(\d{4})\s+([-\d.eE+]+)/); if (m) { const v = +m[3]; rec.push({ y: +m[2], m: MON[m[1]], p: v > -1e30 && isFinite(v) ? v : NaN }); } });
        if (!rec.length) throw new Error('sin datos en la celda');
        cachePut(c, v, rec); return rec;
      } catch (e) { if (k === 2) throw e; await S.sleep(1500 * (k + 1)); }
    }
  }

  const prog = (t, f) => { const e = $('psProg'); if (e) { e.hidden = !t; e.innerHTML = t ? `<div class="small">${t}</div><div style="height:6px;border-radius:3px;background:#f0e4e6;overflow:hidden;margin-top:4px"><div style="height:100%;width:${Math.round((f || 0) * 100)}%;background:linear-gradient(90deg,#8f2236,#d9a23a);transition:width .4s"></div></div>` : ''; } const b = $('psGet'); if (b) b.disabled = !!t; };
  P.running = false;
  P.run = async (st) => {
    if (P.running) return; P.running = true;
    let cells = cellsOf(st); if (!cells.length) return;
    // las celdas que tocan apenas el borde (< 1 % del área) no cambian el promedio y alargan la descarga
    // sólo se omiten las celdas que tocan un borde mínimo (< 0.2 % del área): su efecto en el promedio es despreciable
    const tot = cells.reduce((a, c) => a + c.n, 0); if (cells.length > 4) cells = cells.filter(c => c.n / tot >= 0.002);
    const ver = P.ver, PV = 'P_' + ver, jobs = []; cells.forEach(c => [PV, 'Tx', 'Tn'].forEach(v => jobs.push([c, v])));
    const t0 = Date.now();
    prog(`Descargando PISCO (SENAMHI): lluvia y temperatura de ${cells.length} celdas de 0.1°…`, 0.05);
    try {
      let done = 0; const queue = jobs.slice(), workers = Array.from({ length: Math.min(6, jobs.length) }, async () => { while (queue.length) { const [c, v] = queue.shift(); let r = null; try { r = await fetchCell(c, v); } catch (e) { if (v === PV) throw e; } if (v === PV) c.rec = r; else c[v] = r; done++; const el = (Date.now() - t0) / 1000, eta = done < jobs.length ? Math.round(el / done * (jobs.length - done)) : 0; prog(`Descargando PISCO (SENAMHI): ${done} de ${jobs.length} series${eta > 5 ? ` · faltan ≈ ${eta > 90 ? Math.round(eta / 60) + ' min' : eta + ' s'}` : ''}…`, 0.05 + 0.85 * done / jobs.length); } });
      await Promise.all(workers);
      // serie mensual ponderada de la cuenca y de cada subcuenca
      const months = new Map(); // "y-m" -> {y, m, s, w, su[], wu[]}
      const nU = st.units ? st.units.length : 0;
      cells.forEach(c => c.rec.forEach(r => { if (!isFinite(r.p)) return; const k = r.y * 12 + r.m; let o = months.get(k); if (!o) { o = { y: r.y, m: r.m, s: 0, w: 0, su: new Float64Array(nU), wu: new Float64Array(nU) }; months.set(k, o); } o.s += r.p * c.n; o.w += c.n; for (let u = 0; u < nU; u++) if (c.nu[u]) { o.su[u] += r.p * c.nu[u]; o.wu[u] += c.nu[u]; } }));
      const ser = [...months.values()].sort((a, b) => a.y * 12 + a.m - b.y * 12 - b.m);
      const byY = {}; ser.forEach(o => (byY[o.y] = byY[o.y] || []).push(o));
      const years = Object.keys(byY).map(Number).filter(y => byY[y].length === 12).sort((a, b) => a - b);
      const annual = years.map(y => ({ y, P: byY[y].reduce((s, o) => s + o.s / o.w, 0) }));
      const monthly = MES.map((_, m) => mean(ser.filter(o => o.m === m && byY[o.y].length === 12).map(o => o.s / o.w)));
      const unitsH = Array.from({ length: nU }, (_, u) => { const v = years.map(y => byY[y].reduce((s, o) => s + (o.wu[u] ? o.su[u] / o.wu[u] : NaN), 0)); return mean(v); });
      // temperatura media (PISCOt: (Tmáx + Tmín)/2), ponderada por área, total y por subcuenca
      const tCell = c => { if (!c.Tx || !c.Tn) return null; const mx = new Map(c.Tx.map(r => [r.y * 12 + r.m, r.p])); const out = []; c.Tn.forEach(r => { const a = mx.get(r.y * 12 + r.m); if (isFinite(a) && isFinite(r.p)) out.push({ y: r.y, m: r.m, t: (a + r.p) / 2 }); }); return out; };
      let T = null;
      const tc = cells.map(c => ({ c, s: tCell(c) })).filter(x => x.s && x.s.length);
      if (tc.length) {
        const wt = tc.reduce((a, x) => a + x.c.n, 0), wtU = Array.from({ length: nU }, (_, u) => tc.reduce((a, x) => a + x.c.nu[u], 0));
        const cm = x => MES.map((_, m) => mean(x.s.filter(r => r.m === m).map(r => r.t)));
        const mons = tc.map(cm), monthlyT = MES.map((_, m) => tc.reduce((a, x, k) => a + mons[k][m] * x.c.n, 0) / wt);
        const cellT = tc.map((x, k) => mean(mons[k]));
        T = { mean: tc.reduce((a, x, k) => a + cellT[k] * x.c.n, 0) / wt, monthly: monthlyT, units: wtU.map((w, u) => w ? tc.reduce((a, x, k) => a + cellT[k] * x.c.nu[u], 0) / w : NaN), y0: Math.min(...tc.map(x => x.s[0].y)), y1: Math.max(...tc.map(x => x.s[x.s.length - 1].y)), cells: tc.length, byCell: new Map(tc.map((x, k) => [x.c.lat + ',' + x.c.lon, cellT[k]])) };
      }
      st.pisco = { ver, cells: cells.map(c => ({ lat: c.lat, lon: c.lon, n: c.n, P: mean(years.map(y => c.rec.filter(r => r.y === y).reduce((s, r) => s + r.p, 0))), T: T && T.byCell.get(c.lat + ',' + c.lon) })), annual, monthly, years, y0: years[0], y1: years[years.length - 1], unitsH, T, fecha: S.today(), basin: !!st.mask, last: ser.length ? `${MES[ser[ser.length - 1].m]} ${ser[ser.length - 1].y}` : '' };
      if (T) delete T.byCell;
      prog(null); P.running = false; P.render(st);
      S.toast(`PISCO: ${cells.length} celdas, ${years.length} años completos (${st.pisco.y0}–${st.pisco.y1})${T ? `; t₀ = ${S.fmt(T.mean, 1)} °C` : ''}.`, 'ok');
    } catch (e) { prog(null); P.running = false; console.error(e); S.toast('No se pudo descargar PISCO: ' + e.message + '. El servidor del IRI a veces está lento: intenta de nuevo.', 'err', 9000); }
  };

  P.render = (st) => {
    const box = $('piscoPane'); if (!box) return;
    const p = st.pisco, c = st.clima, ok = p && p.basin === !!st.mask;
    let h = `<h3><span class="step">⚖</span>Contraste de la lluvia con PISCO (SENAMHI)</h3>
      <p class="small muted">PISCOp v2.1 es la grilla oficial de precipitación del Perú (0.1°, ≈ 10 km), construida con los pluviómetros del SENAMHI, radar y satélite (Aybar et al., 2020). Sirve para validar la lluvia de NASA POWER o ERA5 y para obtener H en Gavrilović. ${st.mask ? 'Se promedian las celdas que tocan la cuenca, ponderadas por su área dentro de ella.' : 'Sin cuenca: se usa la celda del centro del mapa.'} La primera descarga puede tardar algunos minutos (el servidor arma cada serie); luego queda guardada en este navegador.</p>
      <label class="fld"><span>Versión de PISCOp</span><select id="psVer"><option value="stable" ${P.ver === 'stable' ? 'selected' : ''}>Estable (oficial, con control de calidad) · 1981–2016</option><option value="unstable" ${P.ver === 'unstable' ? 'selected' : ''}>No estable (extendida) · 1981 hasta ~2 meses atrás</option></select></label>
      <button class="btn ${ok ? '' : 'primary'}" id="psGet" style="width:100%">${ok ? 'Volver a descargar PISCO' : 'Descargar lluvia PISCO de la cuenca'}</button><div id="psProg" hidden style="margin-top:8px"></div>`;
    if (ok) {
      const mP = mean(p.annual.map(a => a.P));
      let cmp = '';
      if (c && c.annual && c.annual.length) {
        const ys = p.annual.map(a => a.y).filter(y => c.annual.some(b => b.y === y && isFinite(b.P)));
        const a1 = ys.map(y => p.annual.find(a => a.y === y).P), a2 = ys.map(y => c.annual.find(b => b.y === y).P);
        const r = ys.length > 2 ? S.pearson(a1, a2) : NaN, bias = (mean(a2) / mean(a1) - 1) * 100;
        cmp = `<p class="small">En los años comunes (${ys[0] || '—'}–${ys[ys.length - 1] || '—'}, ${ys.length} años), <b>${S.esc(c.srcName)}</b> da en promedio <b>${S.fmtInt(mean(a2))} mm/año</b> frente a <b>${S.fmtInt(mean(a1))} mm/año</b> de PISCO: sesgo <b class="${Math.abs(bias) > 20 ? 'err' : 'ok'}">${bias >= 0 ? '+' : ''}${S.fmt(bias, 0)} %</b>; correlación de los totales anuales r = <b>${S.fmt(r, 2)}</b>.</p>`;
      }
      h += `<div class="kpis" style="margin-top:12px"><div class="kpi big"><b>${S.fmtInt(mP)} mm/año</b><span>Precipitación media anual PISCO · ${p.y0}–${p.y1}</span></div>${p.T ? `<div class="kpi big"><b>${S.fmt(p.T.mean, 1)} °C</b><span>Temperatura media anual PISCOt · ${p.T.y0}–${p.T.y1}</span></div>` : ''}<div class="kpi"><b>${p.cells.length}</b><span>celdas de 0.1°</span></div><div class="kpi"><b>${S.esc(p.last)}</b><span>último mes · versión ${p.ver === 'stable' ? 'estable' : 'no estable'}</span></div></div>
        <h3>Registro anual de precipitación (PISCO)</h3><div id="psAnn" class="chartbox"></div><p class="fsrc"><b>Fuente:</b> elaboración propia con PISCOp v2.1 (Aybar et al., 2020) del IRI Climate Data Library, promedio ponderado por área de ${p.cells.length} celdas, ${p.y0}–${p.y1}.</p>
        ${c && c.annual ? `<h3>PISCO frente a ${S.esc(c.srcName)}</h3><div id="psCmp" class="chartbox"></div><p class="fsrc"><b>Fuente:</b> elaboración propia con PISCOp v2.1 (Aybar et al., 2020) y ${S.esc(c.srcName)}.</p>${cmp}<h3>Lluvia media mensual</h3><div id="psMon" class="chartbox"></div><p class="fsrc"><b>Fuente:</b> elaboración propia con PISCOp v2.1 (Aybar et al., 2020) y ${S.esc(c.srcName)}.</p>` : '<p class="small muted">Descarga también el clima (paso 1) para comparar PISCO con NASA POWER o ERA5.</p><h3>Lluvia media mensual</h3><div id="psMon" class="chartbox"></div>'}
        ${st.units && st.units.length && p.unitsH.length === st.units.length ? `<h3>H por subcuenca según PISCO</h3><div class="scroll"><table><thead><tr><th>Unidad</th><th>H PISCO (mm/año)</th>${c && c.units && c.units.length ? `<th>H ${S.esc(c.srcName)}</th>` : ''}<th>H actual en Gavrilović</th></tr></thead><tbody>${st.units.map((u, k) => `<tr><td>${S.esc(u.name)}</td><td>${S.fmtInt(p.unitsH[k])}</td>${c && c.units && c.units.length ? `<td>${S.fmtInt(c.units[k] && c.units[k].H)}</td>` : ''}<td>${S.fmtInt(u.inp && u.inp.H)}</td></tr>`).join('')}</tbody></table></div><button class="btn primary" id="psApply" style="margin-top:8px">Usar H de PISCO en Gavrilović</button>
        ${p.T ? `<h3>t₀ por subcuenca según PISCOt</h3><div class="scroll"><table><thead><tr><th>Unidad</th><th>t₀ PISCOt (°C)</th>${c && c.units && c.units.length ? `<th>t₀ ${S.esc(c.srcName)}</th>` : ''}<th>t₀ actual en Gavrilović</th></tr></thead><tbody>${st.units.map((u, k) => `<tr><td>${S.esc(u.name)}</td><td>${S.fmt(p.T.units[k], 2)}</td>${c && c.units && c.units.length ? `<td>${S.fmt(c.units[k] && c.units[k].t0, 2)}</td>` : ''}<td>${S.fmt(u.inp && u.inp.t0, 2)}</td></tr>`).join('')}</tbody></table></div><button class="btn primary" id="psApplyT" style="margin-top:8px">Usar t₀ de PISCOt en Gavrilović</button>` : ''}` : ''}
        <div class="scroll" style="margin-top:8px"><table><thead><tr><th>Celda PISCO</th><th>Peso en la cuenca</th><th>P media mm/año</th><th>T media °C</th></tr></thead><tbody>${p.cells.slice().sort((a, b) => b.n - a.n).map(x => `<tr><td>${S.fmt(x.lat, 2)}, ${S.fmt(x.lon, 2)}</td><td>${S.fmt(x.n / p.cells.reduce((s, y) => s + y.n, 0) * 100, 1)} %</td><td>${S.fmtInt(x.P)}</td><td>${S.fmt(x.T, 2)}</td></tr>`).join('')}</tbody></table></div>
        <div class="row" style="margin-top:8px"><button class="btn" id="psCsv">PISCO anual y mensual CSV</button></div>
        <div class="biblio"><h4>Referencias bibliográficas</h4><ol>${[BIB, BIB2, BIB3].sort((a, b) => a.localeCompare(b, 'es')).map(r => `<li>${r.replace(/(https:\/\/\S+)$/, '<a href="$1" target="_blank" rel="noopener">$1</a>')}</li>`).join('')}</ol></div>
        <p class="small muted">PISCOp v2.1 versión ${p.ver === 'stable' ? '«stable» (oficial, 1981–2016)' : '«unstable» (1981 al presente, con unas 8 semanas de retraso)'} y PISCOt v1.1 «stable» (1981–2016), consultadas el ${p.fecha}. Pesos: área real de la cuenca dentro de cada celda de 0.1°.</p>`;
    }
    box.innerHTML = h;
    $('psGet').onclick = () => P.run(st);
    $('psVer').onchange = e => { P.ver = e.target.value; };
    if (P.running) prog('Descargando PISCO (SENAMHI)…', 0.1);
    if (!ok) return;
    S.Clima.annualBars($('psAnn'), p.annual, 'P', { ylab: 'P anual (mm)', unit: 'mm', zero: true, colors: ['#e07b24', '#5c8fc4', '#5a2a9a'], lab: ['Año seco (< media − σ)', 'Normal', 'Año húmedo (> media + σ)'] });
    if ($('psCmp')) {
      const ys = [...new Set([...p.annual.map(a => a.y), ...c.annual.map(a => a.y)])].sort((a, b) => a - b);
      const ann = ys.map(y => ({ y, pi: (p.annual.find(a => a.y === y) || {}).P ?? NaN, ot: (c.annual.find(a => a.y === y) || {}).P ?? NaN }));
      S.Clima.annualLines($('psCmp'), ann, [{ k: 'pi', name: 'PISCO (SENAMHI)', color: '#2a7a3a', mean: true, area: false }, { k: 'ot', name: c.srcName, color: c.src === 'era5' ? '#3f7cc0' : '#e08a1e', mean: true, area: false }], { ylab: 'P anual (mm)' });
    }
    monthChart($('psMon'), p.monthly, c && c.monthly ? c.monthly.P : null, c ? c.srcName : '');
    if ($('psApply')) $('psApply').onclick = () => { st.units.forEach((u, k) => { if (isFinite(p.unitsH[k])) u.inp.H = Math.round(p.unitsH[k]); }); S.app.renderEPM && S.app.renderEPM(); S.toast('H de PISCO aplicado a cada subcuenca.', 'ok'); P.render(st); };
    if ($('psApplyT')) $('psApplyT').onclick = () => { st.units.forEach((u, k) => { if (isFinite(p.T.units[k])) u.inp.t0 = +p.T.units[k].toFixed(2); }); S.app.renderEPM && S.app.renderEPM(); S.toast('t₀ de PISCOt aplicado a cada subcuenca.', 'ok'); P.render(st); };
    $('psCsv').onclick = () => S.download(`pisco_${p.y0}-${p.y1}.csv`, ['ANIO;P_PISCO_mm', ...p.annual.map(a => `${a.y};${a.P.toFixed(1)}`), '', 'MES;P_PISCO_mm;T_PISCOt_C', ...MES.map((n, i) => `${n};${p.monthly[i].toFixed(1)};${p.T ? p.T.monthly[i].toFixed(2) : ''}`)].join('\n') + `\n\nFuente: PISCOp v2.1 ${p.ver} (Aybar et al., 2020) y PISCOt v1.1 (SENAMHI; descrito en Huerta et al., 2023), IRI Climate Data Library, consultado el ${p.fecha}.`, 'text/csv');
  };
  function monthChart(el, a, b, nameB) {
    const W = el.clientWidth || 460, H = 230, m = { l: 46, r: 12, t: 14, b: 30 }, vmax = Math.max(...a, ...(b || []).filter(isFinite), 1), yt = S.niceTicks(0, vmax, 5), ymax = Math.max(yt[yt.length - 1], vmax);
    const bw = (W - m.l - m.r) / 12, Y = v => H - m.b - v / ymax * (H - m.t - m.b), id = 'ps' + Math.random().toString(36).slice(2, 7);
    let s = `<svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" xmlns="http://www.w3.org/2000/svg" role="img"><defs><linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3f9a55"/><stop offset="1" stop-color="#b9e2c2"/></linearGradient><linearGradient id="${id}b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e08a1e"/><stop offset="1" stop-color="#f8d7a6"/></linearGradient></defs><rect width="${W}" height="${H}" fill="#fff"/><rect x="${m.l}" y="${m.t}" width="${W - m.l - m.r}" height="${H - m.t - m.b}" rx="6" fill="#fbf6f7"/>`;
    yt.forEach(v => s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" stroke="#eadcdf" stroke-dasharray="2 3"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" fill="#7a6a6d" font-size="11" font-family="Inter,Arial,sans-serif">${v}</text>`);
    a.forEach((v, i) => { const w = b ? bw * 0.36 : bw * 0.6, x = m.l + i * bw + (b ? bw * 0.12 : bw * 0.2); s += `<rect x="${x.toFixed(1)}" y="${Y(v).toFixed(1)}" width="${w.toFixed(1)}" height="${(Y(0) - Y(v)).toFixed(1)}" rx="3" fill="url(#${id}a)"><title>${MES[i]} PISCO: ${S.fmt(v, 1)} mm</title></rect>`; if (b && isFinite(b[i])) s += `<rect x="${(x + w + bw * 0.04).toFixed(1)}" y="${Y(b[i]).toFixed(1)}" width="${w.toFixed(1)}" height="${(Y(0) - Y(b[i])).toFixed(1)}" rx="3" fill="url(#${id}b)"><title>${MES[i]} ${S.esc(nameB)}: ${S.fmt(b[i], 1)} mm</title></rect>`; s += `<text x="${m.l + i * bw + bw / 2}" y="${H - m.b + 15}" text-anchor="middle" fill="#7a6a6d" font-size="11" font-family="Inter,Arial,sans-serif">${MES[i]}</text>`; });
    el.innerHTML = s + '</svg><div class="legend"><span><i style="background:linear-gradient(#3f9a55,#b9e2c2)"></i>PISCO (SENAMHI)</span>' + (b ? `<span><i style="background:linear-gradient(#e08a1e,#f8d7a6)"></i>${S.esc(nameB)}</span>` : '') + '</div>';
  }
  P.inPeru = (st) => { const c = cellsOf(st); return c.length && c.every(x => x.lon >= -81.25 && x.lon <= -68.05 && x.lat >= -18.75 && x.lat <= 0.95); };
  // capas por celda del DEM para el cálculo celda por celda: H = lluvia de la celda PISCO; t₀ = PISCOt de la celda
  // corregida por altitud con el gradiente térmico (−6.5 °C/km por defecto) respecto a la altitud media de esa celda dentro de la cuenca
  P.layers = (st) => {
    const p = st.pisco, g = st.grid; if (!p || !g || !st.mask) return null;
    const grad = ((S.Clima && S.Clima.cfg ? S.Clima.cfg().gradiente_temperatura_C_por_km : -6.5)) / 1000;
    const byK = new Map(p.cells.map(c => [Math.round((c.lon - X0) / D) + ':' + Math.round((Y0 - c.lat) / D), c]));
    const N = g.nx * g.ny, kOf = new Int32Array(N).fill(-1), keys = [...byK.keys()], kIdx = new Map(keys.map((k, i) => [k, i])), zs = new Float64Array(keys.length), zn = new Float64Array(keys.length);
    for (let i = 0; i < N; i++) { if (st.mask[i] !== 1) continue; const [lat, lon] = S.G.cellLL(g, i), k = Math.round((lon - X0) / D) + ':' + Math.round((Y0 - lat) / D), j = kIdx.get(k); if (j == null) continue; kOf[i] = j; const z = g.z[i]; if (z === z) { zs[j] += z; zn[j]++; } }
    const H = new Float32Array(N).fill(NaN), T = new Float32Array(N).fill(NaN);
    for (let i = 0; i < N; i++) { const j = kOf[i]; if (j < 0) continue; const c = byK.get(keys[j]); H[i] = c.P; if (isFinite(c.T)) { const z = g.z[i]; T[i] = c.T + (z === z && zn[j] ? grad * (z - zs[j] / zn[j]) : 0); } }
    const base = g.kind === 'merc' ? { proj: '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +no_defs' } : { proj: g.proj };
    const mk = (d, label) => Object.assign({ w: g.nx, h: g.ny, ox: g.x0, oy: g.y0, rx: g.res, ry: g.res, data: d, geo: false, label }, base);
    return { H: mk(H, `PISCOp v2.1 ${p.ver} (SENAMHI), precipitación media anual ${p.y0}–${p.y1}, celdas de 0.1°`), t0: p.T ? mk(T, `PISCOt v1.1 (SENAMHI), temperatura media ${p.T.y0}–${p.T.y1}, corregida por altitud (${(grad * 1000).toFixed(1)} °C/km)`) : null };
  };
  P.BIB = [BIB, BIB2, BIB3];
})(window.SED);
