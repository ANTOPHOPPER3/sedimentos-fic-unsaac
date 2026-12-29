/* Análisis de sensibilidad (uno a la vez, Lenhart et al., 2002) y correlación de Spearman entre subcuencas. */
'use strict';
(function (S) {
  const X = S.Sens = {};
  X.PARAMS = [
    { k: 'Y', name: 'Resistencia del suelo (Y)' }, { k: 'Xa', name: 'Uso y protección del suelo (Xa)' }, { k: 'phi', name: 'Erosión observada (φ)' },
    { k: 't0', name: 'Temperatura media (t₀)' }, { k: 'H', name: 'Precipitación media (H)' }, { k: 'Isr', name: 'Pendiente media (Isr)' }];
  X.classify = is => { const a = Math.abs(is); return a < 0.05 ? 'I · Despreciable' : a < 0.2 ? 'II · Media' : a < 1 ? 'III · Alta' : 'IV · Muy alta'; };

  // mode: 'agg' (por subcuenca) o 'dist' (celda por celda, requiere estado distribuido)
  X.run = (st, pcts, params, mode, layers) => {
    const units = st.units.filter(u => u.p && u.r);
    const gOf = mod => {
      if (mode === 'dist') { const r = S.E.distributed(st, layers, mod); return r.res.map(x => x.G); }
      return st.units.map(u => { const r = u.p && E.calc(u.p, u.inp, mod); return r ? r.G : NaN; });
    };
    const E = S.E;
    const base = gOf({}); const baseTot = base.reduce((s, v) => s + (isFinite(v) ? v : 0), 0);
    const rows = [];
    for (const P of params) for (const pc of pcts) {
      const mod = { [P.k]: 1 + pc / 100 };
      const g = gOf(mod), tot = g.reduce((s, v) => s + (isFinite(v) ? v : 0), 0);
      const dTot = (tot - baseTot) / baseTot * 100;
      rows.push({ k: P.k, name: P.name, pc, units: g.map((v, i) => ({ G: v, d: (v - base[i]) / base[i] * 100, IS: ((v - base[i]) / base[i]) / (pc / 100) })),
        tot, dTot, IS: (dTot / 100) / (pc / 100) });
    }
    return { base, baseTot, rows, pcts, params, n: units.length, mode };
  };

  X.ATTR = [
    { k: 'F', name: 'Área F (km²)', get: u => u.p.F }, { k: 'O', name: 'Perímetro O (km)', get: u => u.p.O }, { k: 'Lv', name: 'Longitud del cauce Lv (km)', get: u => u.p.Lv },
    { k: 'Hsr', name: 'Altitud media (m)', get: u => u.p.Hsr }, { k: 'D', name: 'Desnivel medio D (m)', get: u => u.p.D }, { k: 'Isr', name: 'Pendiente media Isr', get: u => u.p.Isr },
    { k: 'Kc', name: 'Índice de compacidad Kc', get: u => u.p.Kc }, { k: 't0', name: 'Temperatura t₀ (°C)', get: u => u.inp.t0 }, { k: 'H', name: 'Precipitación H (mm)', get: u => u.inp.H },
    { k: 'Y', name: 'Coeficiente Y', get: u => u.inp.Y }, { k: 'Xa', name: 'Coeficiente Xa', get: u => u.inp.Xa }, { k: 'phi', name: 'Coeficiente φ', get: u => u.inp.phi },
    { k: 'Z', name: 'Coeficiente de erosión Z', get: u => u.r.Z }];
  X.spearman = (st, target = 'Gk') => {
    const units = st.units.filter(u => u.p && u.r && isFinite(u.r[target]));
    const y = units.map(u => u.r[target]);
    return X.ATTR.map(a => {
      const x = units.map(a.get);
      const constant = x.every(v => v === x[0]);
      const rs = constant ? NaN : S.spearman(x, y);
      return { ...a, rs, p: S.pSpearman(rs, units.length), n: units.length, constant };
    });
  };
  X.strength = r => { const a = Math.abs(r); if (!isFinite(a)) return 'No calculable (valor igual en todas)'; return (a >= 0.9 ? 'Muy fuerte' : a >= 0.7 ? 'Fuerte' : a >= 0.4 ? 'Moderada' : a >= 0.2 ? 'Débil' : 'Muy débil') + (r > 0 ? ' positiva' : r < 0 ? ' negativa' : ''); };
})(window.SED);
