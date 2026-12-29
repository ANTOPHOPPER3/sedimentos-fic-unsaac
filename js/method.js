/* Pestaña Método y créditos */
'use strict';
(function (S) {
  const M = S.Method = {};
  M.REFS = [
    'Barnes, R., Lehman, C., & Mulla, D. (2014). Priority-flood: An optimal depression-filling and watershed-labeling algorithm for digital elevation models. Computers & Geosciences, 62, 117–127. https://doi.org/10.1016/j.cageo.2013.04.024',
    'Bates, P. D., Horritt, M. S., & Fewtrell, T. J. (2010). A simple inertial formulation of the shallow water equations for efficient two-dimensional flood inundation modelling. Journal of Hydrology, 387(1–2), 33–45. https://doi.org/10.1016/j.jhydrol.2010.03.027',
    'de Almeida, G. A. M., Bates, P., Freer, J. E., & Souvignet, M. (2012). Improving the stability of a simple formulation of the shallow water equations for 2-D flood modeling. Water Resources Research, 48(5), W05528. https://doi.org/10.1029/2011WR011570',
    'Gavrilović, S. (1988). The use of an empirical method (Erosion Potential Method) for calculating sediment production and transportation in unstudied or torrential streams. En W. R. White (Ed.), International Conference on River Regime (pp. 411–422). Hydraulics Research Limited, Wallingford.',
    'Horn, B. K. P. (1981). Hill shading and the reflectance map. Proceedings of the IEEE, 69(1), 14–47. https://doi.org/10.1109/PROC.1981.11918',
    'Lenhart, T., Eckhardt, K., Fohrer, N., & Frede, H.-G. (2002). Comparison of two different approaches of sensitivity analysis. Physics and Chemistry of the Earth, 27(9–10), 645–654. https://doi.org/10.1016/S1474-7065(02)00049-9',
    'Meyer-Peter, E., & Müller, R. (1948). Formulas for bed-load transport. En Proceedings of the 2nd Meeting of the International Association for Hydraulic Structures Research (pp. 39–64). IAHR.',
    'O’Callaghan, J. F., & Mark, D. M. (1984). The extraction of drainage networks from digital elevation data. Computer Vision, Graphics, and Image Processing, 28(3), 323–344. https://doi.org/10.1016/S0734-189X(84)80011-0',
    'Roelvink, J. A. (2006). Coastal morphodynamic evolution techniques. Coastal Engineering, 53(2–3), 277–287. https://doi.org/10.1016/j.coastaleng.2005.10.015',
    'Spalevic, V. (2011). Impact of land use on runoff and soil erosion in Polimlje [Tesis doctoral, Universidad de Belgrado].',
    'Spearman, C. (1904). The proof and measurement of association between two things. The American Journal of Psychology, 15(1), 72–101. https://doi.org/10.2307/1412159',
    'Strahler, A. N. (1957). Quantitative analysis of watershed geomorphology. Transactions, American Geophysical Union, 38(6), 913–920. https://doi.org/10.1029/TR038i006p00913'
  ];
  M.CREDITS = [
    ['Terreno automático', 'SRTM (NASA/USGS/JPL), distribuido como AWS Terrain Tiles (Mapzen, Amazon Open Data).', 'https://registry.opendata.aws/terrain-tiles/'],
    ['DEM ALOS PALSAR 12.5 m', 'Alaska Satellite Facility (ASF DAAC); © JAXA/METI. Lo descarga el usuario.', 'https://search.asf.alaska.edu/'],
    ['Imágenes satelitales', 'Esri World Imagery (Esri, Maxar, Earthstar Geographics).', 'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9'],
    ['Mapas base y búsqueda', 'OpenStreetMap y sus colaboradores; Nominatim; Photon (Komoot); OpenTopoMap.', 'https://www.openstreetmap.org/copyright'],
    ['Inspiración de la delimitación con un clic', 'Global Watersheds, de Matthew Heberger (2022).', 'https://mghydro.com/watersheds/'],
    ['Método de Gavrilović como software', 'IntErO, de Velibor Spalevic (Universidad de Montenegro).', ''],
    ['Clima automático', 'NASA POWER (NASA Langley Research Center), datos mensuales T2M y PRECTOTCORR.', 'https://power.larc.nasa.gov/'],
    ['Clima de referencia', 'SENAMHI y el producto PISCO (precipitación y temperatura).', 'https://www.senamhi.gob.pe/'],
    ['Modelo 3D', 'three.js; imagen satelital Esri World Imagery.', 'https://threejs.org/'],
    ['Geología', 'INGEMMET, GEOCATMIN.', 'https://geocatmin.ingemmet.gob.pe/geocatmin/'],
    ['Cobertura del suelo', 'ESA WorldCover 10 m (Agencia Espacial Europea).', 'https://esa-worldcover.org/'],
    ['Unidades hidrográficas', 'Método Pfafstetter, como lo aplica la Autoridad Nacional del Agua (ANA).', 'https://www.ana.gob.pe/'],
    ['Librerías', 'Leaflet, proj4js, geotiff.js, Delaunator, JSZip, SheetJS, jsPDF.', 'https://leafletjs.com/']
  ];
  M.render = (el) => {
    if (el.dataset.done) return; el.dataset.done = 1;
    const cfg = S.st.cfg || {};
    el.innerHTML = `<h2>Método, fuentes y créditos</h2>
    <p class="muted">${S.esc(cfg.aviso || '')}</p>
    <h3>1. Delimitación de la cuenca</h3>
    <p>El DEM se rellena con <b>Priority-Flood + ε</b> (Barnes et al., 2014), que quita los hoyos falsos sin aplanar el terreno. Luego cada celda drena hacia su vecina más baja (<b>D8</b>; O’Callaghan y Mark, 1984) y se acumula el flujo. El punto de salida se ajusta a la celda de mayor acumulación dentro del radio elegido, y la cuenca es el conjunto de celdas que drenan hacia él. Con el DEM automático, si la cuenca toca el borde del área descargada, se descarga más terreno y se repite el cálculo hasta cerrarla.</p>
    <p>La red de drenaje son las celdas con acumulación mayor al umbral, ordenadas según <b>Strahler</b> (1957). Las subcuencas se forman con el criterio de <b>Pfafstetter</b> (los 4 afluentes de mayor área definen las unidades pares 2, 4, 6 y 8, y los tramos del río principal las impares 1, 3, 5, 7 y 9) o con puntos que marca el usuario.</p>
    <h3>2. Parámetros morfométricos</h3>
    <p><b>F</b> área; <b>O</b> perímetro del contorno suavizado; <b>Lv</b> recorrido de flujo más largo hasta la salida; <b>Hmín</b> cota de la salida; <b>Hsr</b> altitud media ponderada por área; <b>D = Hsr − Hmín</b>; <b>Isr</b> pendiente media de las celdas (método de Horn, 1981); <b>Kc = 0.282·O/√F</b>; <b>Dd</b> longitud de cauces / F.</p>
    <p class="note">IntErO calcula Isr con las curvas de nivel; aquí sale del DEM, celda por celda. Los dos valores pueden diferir.</p>
    <h3>3. Método de Gavrilović (EPM)</h3>
    <div class="card" style="font-family:Montserrat,Inter,sans-serif;font-size:16px;font-weight:600;line-height:1.7">
      T = √(t₀/10 + 0.1)<br>Z = Y · Xa · (φ + √Isr)<br>W = T · H · π · √Z³ · F <span class="small muted" style="font-family:Inter,sans-serif;font-weight:400">[m³/año]</span><br>
      Ru = √(O · D) / [0.25 · (Lv + 10)] <span class="small muted" style="font-family:Inter,sans-serif;font-weight:400">[O, D y Lv en km]</span><br>G = W · Ru <span class="small muted" style="font-family:Inter,sans-serif;font-weight:400">[m³/año que llegan a la salida]</span></div>
    <p>t₀: temperatura media anual (°C); H: precipitación media anual (mm); Y, Xa, φ: coeficientes de las tablas de Gavrilović (1988). Categorías de Z: I excesiva (&gt; 1.0), II fuerte (0.71–1.0), III media (0.41–0.70), IV débil (0.20–0.40), V muy débil (&lt; 0.20).</p>
    <p>En el <b>cálculo distribuido</b>, cada celda usa su propia pendiente y, si se suben rásteres, su propio H, t₀, Y, Xa o φ: Wᵢ = Tᵢ·Hᵢ·π·Zᵢ^1.5·Aᵢ, y W es la suma de las celdas.</p>
    <h3>Clima automático</h3>
    <p>La temperatura (T2M) y la precipitación corregida (PRECTOTCORR) mensuales se descargan de <b>NASA POWER</b>, en puntos repartidos en cada subcuenca (una celda de NASA POWER mide 0.5° × 0.625°). Se promedian los años elegidos y la temperatura se lleva a la altitud media de la unidad con el gradiente configurado (−6.5 °C/km por defecto). Es una estimación regional: para una tesis conviene contrastarla con PISCO o con las estaciones del SENAMHI.</p>
    <h3>4. Sensibilidad y correlación</h3>
    <p>Se varía un parámetro a la vez (±10, ±20, ±30 %) y se calcula el índice IS = (ΔG/G)/(ΔP/P), clasificado según Lenhart et al. (2002). Entre subcuencas se calcula la correlación por rangos de <b>Spearman</b> (1904) con su valor p aproximado.</p>
    <h3>5. Simulación 2D básica</h3>
    <p>El flujo se resuelve con la <b>aproximación inercial local</b> de las ecuaciones de aguas someras (Bates et al., 2010; de Almeida et al., 2012) sobre la grilla del terreno, con fricción de Manning. El arrastre de fondo usa <b>Meyer-Peter y Müller</b> (1948), q_b = α·√((s−1)·g·d³)·(θ − θc)^1.5, y el cambio del lecho la <b>ecuación de Exner</b> con porosidad. Para recorrer un año en minutos se usa un factor de aceleración morfológica (MORFAC; Roelvink, 2006), con un límite de cambio del lecho por paso para mantener la estabilidad. Las estructuras se marcan como fondo fijo (no erosionable).</p>
    <p class="note">La simulación es didáctica: no tiene turbulencia, transporte en suspensión ni flujo vertical, y con un MORFAC alto los resultados son solo orientativos. Para un diseño, usa un modelo calibrado como BASEMENT o HEC-RAS.</p>
    <h3>Referencias</h3>
    <ol class="small" style="padding-left:18px">${M.REFS.map(r => `<li style="margin:4px 0">${S.esc(r)}</li>`).join('')}</ol>
    <h3 id="creditos">Créditos y fuentes de datos</h3>
    <div class="links">${M.CREDITS.map(([t, d, u]) => u ? `<a href="${u}" target="_blank" rel="noopener"><span style="color:var(--ink)"><b>${S.esc(t)}</b><br>${S.esc(d)}</span></a>` : `<a><span style="color:var(--ink)"><b>${S.esc(t)}</b><br>${S.esc(d)}</span></a>`).join('')}</div>
    <div class="card" style="text-align:center"><img src="img/unsaac.png" alt="" style="height:64px"> <img src="img/fic.png" alt="" style="height:64px"><p class="small">${S.esc(cfg.autores || '')}</p>
    ${cfg.cita ? `<p class="small muted">Cómo citar: ${S.esc(cfg.cita)}</p>` : ''}</div>`;
  };
})(window.SED);
