/* Obras hidráulicas paramétricas para la simulación: bocatoma (barraje fijo con perfil Creager, colchón disipador,
   barraje móvil con compuerta de limpia, muros de encauzamiento y toma lateral), presa, muro de encauzamiento y laguna o cocha.
   Cada obra modifica el terreno de cálculo (celdas de concreto no erosionables) y guarda su definición para dibujarla en 3D. */
'use strict';
(function (S) {
  const O = S.Obras = {};

  O.TYPES = {
    bocatoma: { name: 'Bocatoma', clicks: 2, hint: 'Haz dos clics de una orilla a la otra, sobre el eje del barraje', prm: [
      ['Hb', 'Altura del barraje sobre el lecho (m)', 1.6], ['bc', 'Ancho de la cresta (m)', 1.0], ['Lc', 'Longitud del colchón disipador (m)', 8], ['dc', 'Profundidad del colchón (m)', 0.3],
      ['bg', 'Ancho de la compuerta de limpia (m)', 3.0], ['gate', 'Compuerta', 'abierta', ['abierta', 'cerrada']], ['side', 'Lado de la toma y la compuerta (mirando aguas abajo)', 'izquierda', ['izquierda', 'derecha']],
      ['Hm', 'Altura de los muros sobre la cresta (m)', 1.2], ['Lu', 'Muros: longitud aguas arriba (m)', 8], ['Qt', 'Caudal de captación de la toma (m³/s)', 2.5]] },
    presa: { name: 'Presa', clicks: 2, hint: 'Haz dos clics de una ladera a la otra, sobre el eje de la presa', prm: [
      ['H', 'Altura de la presa sobre el lecho (m)', 6], ['bk', 'Ancho de la corona (m)', 4], ['tu', 'Talud aguas arriba (H:V)', 2.5], ['td', 'Talud aguas abajo (H:V)', 2.0],
      ['ba', 'Ancho del aliviadero (m)', 6], ['da', 'Profundidad del aliviadero bajo la corona (m)', 1.2], ['mat', 'Material', 'concreto', ['concreto', 'tierra']]] },
    muro: { name: 'Muro de encauzamiento', clicks: 2, hint: 'Haz dos clics: inicio y fin del muro', prm: [['Hm', 'Altura sobre el terreno (m)', 1.5], ['tm', 'Espesor (m)', 0.6]] },
    laguna: { name: 'Laguna o cocha', clicks: 1, hint: 'Haz un clic en el centro de la laguna', prm: [['R', 'Radio (m)', 15], ['D', 'Profundidad máxima (m)', 2], ['lleno', 'Estado inicial', 'llena', ['llena', 'vacía']]] }
  };

  // marco local: s a lo largo del eje (m), q perpendicular (m, positivo aguas abajo)
  function frame(d, P0, P1) {
    const dr = P1[0] - P0[0], dc = P1[1] - P0[1], Lc = Math.hypot(dr, dc) || 1, t = [dr / Lc, dc / Lc]; let n = [-t[1], t[0]];
    const zAt = (r, c) => { r = Math.round(S.clamp(r, 0, d.ny - 1)); c = Math.round(S.clamp(c, 0, d.nx - 1)); return d.z0[r * d.nx + c]; };
    const mr = (P0[0] + P1[0]) / 2, mc = (P0[1] + P1[1]) / 2, k = 12 / d.dx;
    let up = 0, dn = 0; for (let a = -0.4; a <= 0.4; a += 0.2) { const r = mr + t[0] * a * Lc, c = mc + t[1] * a * Lc; up += zAt(r - n[0] * k, c - n[1] * k); dn += zAt(r + n[0] * k, c + n[1] * k); }
    if (dn > up) n = [-n[0], -n[1]]; // q positivo hacia aguas abajo
    return { P0, P1, t, n, L: Lc * d.dx };
  }
  const loc = (F, d, r, c) => { const vr = r - F.P0[0], vc = c - F.P0[1]; return [(vr * F.t[0] + vc * F.t[1]) * d.dx, (vr * F.n[0] + vc * F.n[1]) * d.dx]; };
  // cota del lecho: mínimo del terreno a lo largo del eje
  function bedLevel(d, F) { let m = Infinity; const n = Math.max(2, Math.ceil(F.L / d.dx)); for (let k = 0; k <= n; k++) { const r = Math.round(F.P0[0] + (F.P1[0] - F.P0[0]) * k / n), c = Math.round(F.P0[1] + (F.P1[1] - F.P0[1]) * k / n); if (r < 0 || c < 0 || r >= d.ny || c >= d.nx) continue; const i = r * d.nx + c; if (!d.wall[i]) m = Math.min(m, d.z0[i]); } return m; }
  const setStr = (d, i, z, nStr) => { d.z0[i] = z; d.struct[i] = 1; d.zfix[i] = z; d.nman[i] = nStr; };

  // aplica una obra al dominio; devuelve la definición (con lo necesario para deshacer y para el 3D)
  O.apply = (d, type, prm, pts, nStr = 0.015) => {
    const prev = { z0: d.z0.slice(), struct: d.struct.slice(), zfix: d.zfix.slice(), nman: d.nman.slice(), capt: d.capt, hInit: d.hInit ? d.hInit.slice() : null };
    const ob = { type, prm: { ...prm }, pts: pts.map(p => p.slice()), prev };
    const { nx, ny } = d;
    if (type === 'laguna') {
      const [cr, cc] = pts[0], R = prm.R / d.dx; let rim = Infinity;
      for (let a = 0; a < 64; a++) { const r = Math.round(cr + R * Math.sin(a / 64 * 2 * Math.PI)), c = Math.round(cc + R * Math.cos(a / 64 * 2 * Math.PI)); if (r >= 0 && c >= 0 && r < ny && c < nx && !d.wall[r * nx + c]) rim = Math.min(rim, d.z0[r * nx + c]); }
      if (!isFinite(rim)) rim = d.z0[Math.round(cr) * nx + Math.round(cc)];
      if (!d.hInit) d.hInit = new Float32Array(d.N);
      for (let r = Math.floor(cr - R - 1); r <= cr + R + 1; r++) for (let c = Math.floor(cc - R - 1); c <= cc + R + 1; c++) {
        if (r < 0 || c < 0 || r >= ny || c >= nx) continue; const i = r * nx + c; if (d.wall[i]) continue;
        const q = Math.hypot(r - cr, c - cc) / R; if (q > 1) continue;
        const zb = rim - prm.D * (1 - q * q); if (zb < d.z0[i]) d.z0[i] = zb;
        if (prm.lleno === 'llena') d.hInit[i] = Math.max(d.hInit[i], rim - 0.05 - d.z0[i]);
      }
      ob.rim = rim; return ob;
    }
    let F = frame(d, pts[0], pts[1]); ob.F = F;
    const zb = bedLevel(d, F); ob.zb = zb;
    if (type === 'bocatoma') {
      // empotramiento: los muros se llevan hasta donde la ladera supera su corona (si no, el agua rodea el muro por detrás)
      const wTop = zb + prm.Hb + prm.Hm, zAt = (r, c) => { const rr = Math.round(r), cc = Math.round(c); if (rr < 0 || cc < 0 || rr >= ny || cc >= nx) return NaN; const i = rr * nx + cc; return d.wall[i] ? 1e9 : d.z0[i]; };
      const tie = (P, dir) => { let e = 0; const st = d.dx * 0.5;
        for (; e <= 60; e += st) { const r = P[0] + F.t[0] * dir * e / d.dx, c = P[1] + F.t[1] * dir * e / d.dx, za = zAt(r, c); if (!(za === za)) return { P: [r - F.t[0] * dir * st / d.dx, c - F.t[1] * dir * st / d.dx], e, ok: false };
          let ok = za >= wTop; for (let q = -prm.Lu; ok && q <= 0; q += Math.max(1, prm.Lu / 4)) { const zq = zAt(r + F.n[0] * q / d.dx, c + F.n[1] * q / d.dx); if (zq === zq && zq < wTop) ok = false; }
          if (ok) return { P: [r, c], e, ok: true }; }
        return { P: [P[0] + F.t[0] * dir * 60 / d.dx, P[1] + F.t[1] * dir * 60 / d.dx], e: 60, ok: false }; };
      const a = tie(pts[0], -1), b = tie(pts[1], 1), n0 = F.n;
      F = frame(d, a.P, b.P); if (F.n[0] * n0[0] + F.n[1] * n0[1] < 0) F.n = [-F.n[0], -F.n[1]];
      ob.F = F; ob.ext = [a.e, b.e]; ob.tied = a.ok && b.ok;
    }
    const box = (padM) => { const pad = padM / d.dx, rs = [F.P0[0], F.P1[0]], cs = [F.P0[1], F.P1[1]]; return [Math.max(0, Math.floor(Math.min(...rs) - pad)), Math.min(ny - 1, Math.ceil(Math.max(...rs) + pad)), Math.max(0, Math.floor(Math.min(...cs) - pad)), Math.min(nx - 1, Math.ceil(Math.max(...cs) + pad))]; };
    if (type === 'muro') {
      const [r0, r1, c0, c1] = box(prm.tm + d.dx);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { const [s, q] = loc(F, d, r, c); if (s < 0 || s > F.L || Math.abs(q) > Math.max(prm.tm / 2, d.dx * 0.5)) continue; const i = r * nx + c; if (!d.wall[i]) setStr(d, i, d.z0[i] + prm.Hm, nStr); }
      return ob;
    }
    if (type === 'presa') {
      const crest = zb + prm.H, half = prm.bk / 2, ext = prm.H * 6; ob.crest = crest;
      const [r0, r1, c0, c1] = box(ext + prm.H * Math.max(prm.tu, prm.td) + 5);
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const i = r * nx + c; if (d.wall[i]) continue; const [s, q] = loc(F, d, r, c); if (s < -ext || s > F.L + ext) continue;
        let top = crest; if (Math.abs(s - F.L / 2) <= prm.ba / 2) top = crest - prm.da; // aliviadero
        const z = q < -half ? top - (-q - half) / prm.tu : q > half ? top - (q - half) / prm.td : top;
        if (z > d.z0[i]) setStr(d, i, z, prm.mat === 'tierra' ? 0.03 : nStr);
      }
      return ob;
    }
    // bocatoma
    const crest = zb + prm.Hb, half = prm.bc / 2, Lf = 1.5 * prm.Hb, z1 = zb - prm.dc, tw = Math.max(0.6, d.dx), wallTop = crest + prm.Hm;
    ob.crest = crest; ob.z1 = z1; ob.wallTop = wallTop; ob.tw = tw;
    const gs0 = prm.side === 'izquierda' ? 0 : F.L - prm.bg, gs1 = gs0 + prm.bg; ob.gate = [gs0, gs1];
    const Ld = half + Lf + prm.Lc;
    const [r0, r1, c0, c1] = box(Math.max(prm.Lu, Ld) + tw + 2);
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const i = r * nx + c; if (d.wall[i]) continue; const [s, q] = loc(F, d, r, c);
      // muros de encauzamiento en los dos extremos
      if (((s >= -tw && s < 0) || (s > F.L && s <= F.L + tw)) && q >= -prm.Lu && q <= Ld + 1) { setStr(d, i, Math.max(d.z0[i], wallTop), nStr); continue; }
      if (s < 0 || s > F.L) continue;
      // tramo de aproximación entre muros: se excava la ladera hasta el nivel del lecho (con transición hacia aguas arriba)
      if (q >= -prm.Lu && q < -half) { const fl = zb + 0.1; if (d.z0[i] > fl) { const w = S.clamp((q + prm.Lu) / (0.4 * prm.Lu), 0, 1); d.z0[i] -= (d.z0[i] - fl) * w; } continue; }
      const inGate = s >= gs0 && s <= gs1;
      if (q >= -half && q <= half) setStr(d, i, inGate ? (prm.gate === 'cerrada' ? crest : zb) : crest, nStr);
      else if (q > half && q <= half + Lf) { const x = (q - half) / Lf; setStr(d, i, inGate ? zb - prm.dc * x : crest - (crest - z1) * Math.pow(x, 0.85), nStr); }
      else if (q > half + Lf && q <= Ld) setStr(d, i, z1, nStr);
    }
    // toma lateral (captación) junto al muro, aguas arriba del barraje
    const sT = prm.side === 'izquierda' ? 0.6 : F.L - 0.6, qT = -Math.min(3, prm.Lu * 0.5);
    const cr = Math.round(F.P0[0] + (F.t[0] * sT + F.n[0] * qT) / d.dx), cc = Math.round(F.P0[1] + (F.t[1] * sT + F.n[1] * qT) / d.dx);
    if (cr >= 0 && cc >= 0 && cr < ny && cc < nx) d.capt = cr * nx + cc;
    ob.toma = [sT, qT];
    return ob;
  };
  O.undo = (d) => { const ob = (d.obras || []).pop(); if (!ob) return false; const p = ob.prev; d.z0.set(p.z0); d.struct.set(p.struct); d.zfix.set(p.zfix); d.nman.set(p.nman); d.capt = p.capt; d.hInit = p.hInit; return true; };

  // diálogo para elegir la obra y sus dimensiones
  O.dialog = async () => {
    const types = Object.entries(O.TYPES);
    const form = (k) => O.TYPES[k].prm.map(([id, lab, def, opts]) => `<label class="fld"><span>${S.esc(lab)}</span>${opts ? `<select data-p="${id}">${opts.map(o => `<option ${o === def ? 'selected' : ''}>${o}</option>`).join('')}</select>` : `<input data-p="${id}" inputmode="decimal" value="${def}">`}</label>`).join('');
    const html = `<div class="obsel">${types.map(([k, t], i) => `<label class="obt"><input type="radio" name="obT" value="${k}" ${i ? '' : 'checked'}><span>${ICON[k]}<b>${t.name}</b></span></label>`).join('')}</div><div id="obForm" class="grid2">${form('bocatoma')}</div><p class="small muted" id="obHint">${O.TYPES.bocatoma.hint}.</p>`;
    let sel = 'bocatoma';
    setTimeout(() => document.querySelectorAll('input[name=obT]').forEach(r => r.onchange = () => { sel = r.value; S.$('obForm').innerHTML = form(sel); S.$('obHint').textContent = O.TYPES[sel].hint + '.'; }), 0);
    let prm = null;
    const v = await S.dialog('Agregar una obra hidráulica', html, [{ label: 'Cancelar', value: null }, { label: 'Ubicar en el visor', primary: true, value: 'ok', onClick: () => { prm = {}; document.querySelectorAll('#obForm [data-p]').forEach(e => { const n = S.num(e.value); prm[e.dataset.p] = e.tagName === 'SELECT' || !isFinite(n) ? e.value : n; }); } }]);
    return v === 'ok' ? { type: sel, prm } : null;
  };
  const ICON = {
    bocatoma: '<svg viewBox="0 0 48 32"><path d="M2 26h44" stroke="#3f7cc0" stroke-width="3"/><path d="M8 26V14h4v12M36 26V12h4v14" fill="#9aa3ab"/><path d="M12 26l2-8h18l6 8z" fill="#cfd3d7" stroke="#6b7480"/><rect x="18" y="10" width="8" height="10" fill="#5b6b7a"/></svg>',
    presa: '<svg viewBox="0 0 48 32"><path d="M4 28L18 6h8l16 22z" fill="#cfd3d7" stroke="#6b7480"/><path d="M2 14h14" stroke="#3f7cc0" stroke-width="3"/><path d="M20 6h4v4h-4z" fill="#3f7cc0"/></svg>',
    muro: '<svg viewBox="0 0 48 32"><rect x="6" y="10" width="36" height="14" fill="#cfd3d7" stroke="#6b7480"/><path d="M6 17h36M18 10v7M30 17v7" stroke="#8a929a"/></svg>',
    laguna: '<svg viewBox="0 0 48 32"><ellipse cx="24" cy="18" rx="20" ry="10" fill="#8c7a5a"/><ellipse cx="24" cy="18" rx="16" ry="7" fill="#3f8cc0"/></svg>'
  };
})(window.SED);
