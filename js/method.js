/* Pestaña Método y créditos */
'use strict';
(function (S) {
  const M = S.Method = {};
  M.REFS = [
    'Huffman, G. J., Stocker, E. F., Bolvin, D. T., Nelkin, E. J., & Tan, J. (2023). GPM IMERG Early Precipitation L3 Half Hourly 0.1 degree x 0.1 degree V07 [Conjunto de datos]. Goddard Earth Sciences Data and Information Services Center. https://doi.org/10.5067/GPM/IMERG/3B-HH-E/07',
    'Taylor, A. B., & Schwarz, H. E. (1952). Unit-hydrograph lag and peak flow related to basin characteristics. Transactions, American Geophysical Union, 33(2), 235–246. https://doi.org/10.1029/TR033i002p00235',
    'Riggs, H. C. (1972). Low-flow investigations. En Techniques of Water-Resources Investigations of the United States Geological Survey (Libro 4, Cap. B1). U.S. Geological Survey. https://doi.org/10.3133/twri04B1',
    'Ries, K. G., III, Newson, J. K., Smith, M. J., Guthrie, J. D., Steeves, P. A., Haluska, T. L., Kolb, K. R., Thompson, R. F., Santoro, R. D., & Vraga, H. W. (2017). StreamStats, version 4 (Fact Sheet 2017–3046). U.S. Geological Survey. https://doi.org/10.3133/fs20173046',
    'Huerta, A., Aybar, C., Imfeld, N., Correa, K., Felipe-Obando, O., Rau, P., Drenkhan, F., & Lavado-Casimiro, W. (2023). High-resolution grids of daily air temperature for Peru - the new PISCOt v1.2 dataset. Scientific Data, 10, 847. https://doi.org/10.1038/s41597-023-02777-w',
    'Bielski, C., López-Vázquez, C., Grohmann, C. H., Guth, P. L., Hawker, L., Gesch, D., Trevisani, S., Herrera-Cruz, V., Riazanoff, S., Corseaux, A., Reuter, H., & Strobl, P. (2024). Novel approach for ranking DEMs: Copernicus DEM improves one arc second open global topography. IEEE Transactions on Geoscience and Remote Sensing, 62, 1–22. https://doi.org/10.1109/TGRS.2024.3368015',
    'European Space Agency. (2021). Copernicus Global Digital Elevation Model GLO-30 [Conjunto de datos]. Distribuido por OpenTopography. https://doi.org/10.5069/G9028PQB',
    'Guth, P. L., & Geoffroy, T. M. (2021). LiDAR point cloud and ICESat-2 evaluation of 1 second global digital elevation models: Copernicus wins. Transactions in GIS, 25(5), 2245–2261. https://doi.org/10.1111/tgis.12825',
    'Instituto Geológico, Minero y Metalúrgico. (2026). Carta Geológica Nacional a escala 1:100 000, integrada [Servicio de mapas SERV_GEOLOGIA_100K_INTEGRADA]. GEOCATMIN. https://geocatmin.ingemmet.gob.pe/',
    'Ministerio de Agricultura. (2009). Reglamento de Clasificación de Tierras por su Capacidad de Uso Mayor (Decreto Supremo N.° 017-2009-AG). Diario Oficial El Peruano.',
    'Soil Science Division Staff. (2017). Soil survey manual (USDA Handbook 18). United States Department of Agriculture.',
    'Williams, J. R. (1995). The EPIC model. En V. P. Singh (Ed.), Computer models of watershed hydrology (pp. 909–1000). Water Resources Publications.',
    'Agua y Agro Asesores Asociados S.A.C. (2005). Confrontación de oferta y demanda de la cuenca del Apurímac al río Salado. Resumen ejecutivo. Gobierno Regional de Arequipa, Gobierno Regional de Cusco y Autoridad Nacional del Agua. https://repositorio.ana.gob.pe/handle/20.500.12543/2398',
    'Alfieri, L., Burek, P., Dutra, E., Krzeminski, B., Muraro, D., Thielen, J., & Pappenberger, F. (2013). GloFAS – global ensemble streamflow forecasting and flood early warning. Hydrology and Earth System Sciences, 17(3), 1161–1175. https://doi.org/10.5194/hess-17-1161-2013',
    'Aybar, C., Fernández, C., Huerta, A., Lavado, W., Vega, F., & Felipe-Obando, O. (2020). Construction of a high-resolution gridded rainfall dataset for Peru from 1981 to the present day. Hydrological Sciences Journal, 65(5), 770–785. https://doi.org/10.1080/02626667.2019.1649411',
    'Chow, V. T. (1959). Open-channel hydraulics. McGraw-Hill.',
    'Chow, V. T., Maidment, D. R., & Mays, L. W. (1988). Applied hydrology. McGraw-Hill.',
    'Harrigan, S., Zsoter, E., Cloke, H., Salamon, P., & Prudhomme, C. (2023). Daily ensemble river discharge reforecasts and real-time forecasts from the operational Global Flood Awareness System. Hydrology and Earth System Sciences, 27(1), 1–19. https://doi.org/10.5194/hess-27-1-2023',
    'Lacey, G. (1930). Stable channels in alluvium. Minutes of Proceedings of the Institution of Civil Engineers, 229, 259–292.',
    'Morris, G. L., & Fan, J. (1998). Reservoir sedimentation handbook: Design and management of dams, reservoirs, and watersheds for sustainable use. McGraw-Hill.',
    'Allen, R. G., Pereira, L. S., Raes, D., & Smith, M. (1998). Crop evapotranspiration: Guidelines for computing crop water requirements (FAO Irrigation and Drainage Paper 56). FAO.',
    'Barnes, R., Lehman, C., & Mulla, D. (2014). Priority-flood: An optimal depression-filling and watershed-labeling algorithm for digital elevation models. Computers & Geosciences, 62, 117–127. https://doi.org/10.1016/j.cageo.2013.04.024',
    'Bates, P. D., Horritt, M. S., & Fewtrell, T. J. (2010). A simple inertial formulation of the shallow water equations for efficient two-dimensional flood inundation modelling. Journal of Hydrology, 387(1–2), 33–45. https://doi.org/10.1016/j.jhydrol.2010.03.027',
    'de Almeida, G. A. M., Bates, P., Freer, J. E., & Souvignet, M. (2012). Improving the stability of a simple formulation of the shallow water equations for 2-D flood modeling. Water Resources Research, 48(5), W05528. https://doi.org/10.1029/2011WR011570',
    'Gavrilović, S. (1988). The use of an empirical method (Erosion Potential Method) for calculating sediment production and transportation in unstudied or torrential streams. En W. R. White (Ed.), International Conference on River Regime (pp. 411–422). Hydraulics Research Limited, Wallingford.',
    'Gelaro, R., McCarty, W., Suárez, M. J., Todling, R., Molod, A., Takacs, L., ... Zhao, B. (2017). The Modern-Era Retrospective Analysis for Research and Applications, Version 2 (MERRA-2). Journal of Climate, 30(14), 5419–5454. https://doi.org/10.1175/JCLI-D-16-0758.1',
    'Hersbach, H., Bell, B., Berrisford, P., Hirahara, S., Horányi, A., Muñoz-Sabater, J., ... Thépaut, J.-N. (2020). The ERA5 global reanalysis. Quarterly Journal of the Royal Meteorological Society, 146(730), 1999–2049. https://doi.org/10.1002/qj.3803',
    'Horn, B. K. P. (1981). Hill shading and the reflectance map. Proceedings of the IEEE, 69(1), 14–47. https://doi.org/10.1109/PROC.1981.11918',
    'Karger, D. N., Conrad, O., Böhner, J., Kawohl, T., Kreft, H., Soria-Auza, R. W., Zimmermann, N. E., Linder, H. P., & Kessler, M. (2017). Climatologies at high resolution for the earth’s land surface areas. Scientific Data, 4, 170122. https://doi.org/10.1038/sdata.2017.122',
    'Kendall, M. G. (1975). Rank correlation methods (4.ª ed.). Charles Griffin.',
    'Lenhart, T., Eckhardt, K., Fohrer, N., & Frede, H.-G. (2002). Comparison of two different approaches of sensitivity analysis. Physics and Chemistry of the Earth, 27(9–10), 645–654. https://doi.org/10.1016/S1474-7065(02)00049-9',
    'Mann, H. B. (1945). Nonparametric tests against trend. Econometrica, 13(3), 245–259. https://doi.org/10.2307/1907187',
    'Meyer-Peter, E., & Müller, R. (1948). Formulas for bed-load transport. En Proceedings of the 2nd Meeting of the International Association for Hydraulic Structures Research (pp. 39–64). IAHR.',
    'NASA Langley Research Center. (2026). POWER Project: Prediction of Worldwide Energy Resources [Base de datos]. https://power.larc.nasa.gov/',
    'O’Callaghan, J. F., & Mark, D. M. (1984). The extraction of drainage networks from digital elevation data. Computer Vision, Graphics, and Image Processing, 28(3), 323–344. https://doi.org/10.1016/S0734-189X(84)80011-0',
    'Poggio, L., de Sousa, L. M., Batjes, N. H., Heuvelink, G. B. M., Kempen, B., Ribeiro, E., & Rossiter, D. (2021). SoilGrids 2.0: Producing soil information for the globe with quantified spatial uncertainty. SOIL, 7(1), 217–240. https://doi.org/10.5194/soil-7-217-2021',
    'Reichle, R. H., Liu, Q., Koster, R. D., Draper, C. S., Mahanama, S. P. P., & Partyka, G. S. (2017). Land surface precipitation in MERRA-2. Journal of Climate, 30(5), 1643–1664. https://doi.org/10.1175/JCLI-D-16-0570.1',
    'Roelvink, J. A. (2006). Coastal morphodynamic evolution techniques. Coastal Engineering, 53(2–3), 277–287. https://doi.org/10.1016/j.coastaleng.2005.10.015',
    'Sen, P. K. (1968). Estimates of the regression coefficient based on Kendall’s tau. Journal of the American Statistical Association, 63(324), 1379–1389. https://doi.org/10.1080/01621459.1968.10480934',
    'Spalevic, V. (2011). Impact of land use on runoff and soil erosion in Polimlje [Tesis doctoral, Universidad de Belgrado].',
    'Spearman, C. (1904). The proof and measurement of association between two things. The American Journal of Psychology, 15(1), 72–101. https://doi.org/10.2307/1412159',
    'Strahler, A. N. (1957). Quantitative analysis of watershed geomorphology. Transactions, American Geophysical Union, 38(6), 913–920. https://doi.org/10.1029/TR038i006p00913',
    'Turowski, J. M., Rickenmann, D., & Dadson, S. J. (2010). The partitioning of the total sediment load of a river into suspended load and bedload: A review of empirical data. Sedimentology, 57(4), 1126–1146. https://doi.org/10.1111/j.1365-3091.2009.01140.x',
    'Zanaga, D., Van De Kerchove, R., Daems, D., De Keersmaecker, W., Brockmann, C., Kirches, G., ... Arino, O. (2022). ESA WorldCover 10 m 2021 v200. Zenodo. https://doi.org/10.5281/zenodo.7254221',
    'Zippenfenig, P. (2023). Open-Meteo.com Weather API [Software]. Zenodo. https://doi.org/10.5281/ZENODO.7970649',
  ];
  M.CREDITS = [
    ['Terreno automático', 'Copernicus GLO-30 (ESA; WorldDEM © DLR y Airbus), distribuido por OpenTopography; respaldo: SRTM (NASA/USGS/JPL) como AWS Terrain Tiles.', 'https://doi.org/10.5069/G9028PQB'],
    ['DEM ALOS PALSAR 12.5 m', 'Alaska Satellite Facility (ASF DAAC); © JAXA/METI. Lo descarga el usuario.', 'https://search.asf.alaska.edu/'],
    ['Imágenes satelitales', 'Esri World Imagery (Esri, Maxar, Earthstar Geographics).', 'https://www.arcgis.com/home/item.html?id=10df2279f9684e4a9f6a7f08febac2a9'],
    ['Mapas base y búsqueda', 'OpenStreetMap y sus colaboradores; Nominatim; Photon (Komoot); OpenTopoMap.', 'https://www.openstreetmap.org/copyright'],
    ['Inspiración de la delimitación con un clic', 'Global Watersheds, de Matthew Heberger (2022).', 'https://mghydro.com/watersheds/'],
    ['Método de Gavrilović como software', 'IntErO, de Velibor Spalevic (Universidad de Montenegro).', ''],
    ['Clima automático', 'NASA POWER (NASA Langley Research Center): precipitación, temperatura, viento a 2 y 10 m, radiación solar y humedad, mensuales y diarios.', 'https://power.larc.nasa.gov/'],
    ['Capas automáticas de Gavrilović', 'CHELSA V2.1 (WSL, Suiza) para H y t₀; ESA WorldCover 2021 vía Microsoft Planetary Computer para Xa; SoilGrids 2.0 (ISRIC) para Y.', 'https://chelsa-climate.org/'],
    ['Reanálisis ERA5', 'ERA5 del ECMWF (Copernicus Climate Change Service), servido por Open-Meteo Historical Weather API (CC BY 4.0).', 'https://open-meteo.com/en/docs/historical-weather-api'],
    ['Pronóstico del tiempo', 'Open-Meteo Forecast API: modelos ECMWF IFS, GFS (NOAA) e ICON (DWD), CC BY 4.0. Visualización inspirada en Windy.com.', 'https://open-meteo.com/'],
    ['Lluvia de referencia', 'PISCOp v2.1 del SENAMHI (Aybar et al., 2020), servido por el IRI/LDEO Climate Data Library (Columbia University).', 'https://iridl.ldeo.columbia.edu/SOURCES/.SENAMHI/.HSR/.PISCO/'],
    ['Caudales del río', 'GloFAS v4 (Copernicus Emergency Management Service, ECMWF), servido por la Flood API de Open-Meteo.', 'https://open-meteo.com/en/docs/flood-api'],
    ['Modelo 3D', 'three.js; imagen satelital Esri World Imagery.', 'https://threejs.org/'],
    ['Geología', 'INGEMMET, GEOCATMIN: Carta Geológica Nacional 1:100 000 integrada (servicio SERV_GEOLOGIA_100K_INTEGRADA).', 'https://geocatmin.ingemmet.gob.pe/geocatmin/'],
    ['Propiedades del suelo', 'SoilGrids 2.0 (ISRIC): arcilla, arena, limo, carbono orgánico, pH y grupo WRB, 250 m, servicio WCS.', 'https://soilgrids.org/'],
    ['Cobertura del suelo', 'ESA WorldCover 10 m (Agencia Espacial Europea).', 'https://esa-worldcover.org/'],
    ['Unidades hidrográficas', 'Método Pfafstetter, como lo aplica la Autoridad Nacional del Agua (ANA).', 'https://www.ana.gob.pe/'],
    ['Librerías', 'Leaflet, proj4js, geotiff.js, Delaunator, JSZip, SheetJS, jsPDF.', 'https://leafletjs.com/']
  ];
  M.REFS.sort((a, b) => a.localeCompare(b, 'es'));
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
    <h3>Clima e hidrología</h3>
    <p>La pestaña <b>Clima</b> descarga, para cada subcuenca, la precipitación, la temperatura media, máxima y mínima, el viento a 2 m y a 10 m con su dirección, la radiación solar y la humedad relativa, mes a mes, desde <b>NASA POWER</b> (desde 1981), <b>ERA5</b> (desde 1950, por Open-Meteo) o una <b>serie de estación</b> subida en CSV (SENAMHI, PISCO). La temperatura se corrige a la altitud media de cada unidad con el gradiente configurado y los valores de la cuenca se ponderan por área. La evapotranspiración de referencia se calcula con <b>FAO-56 Penman-Monteith</b> (Allen et al., 1998). Las tendencias de las series anuales se estiman con la pendiente de <b>Sen</b> (1968) y la prueba de <b>Mann-Kendall</b> (Mann, 1945; Kendall, 1975). Los años húmedos y secos son los que se alejan más de una desviación estándar de la media. La rosa de vientos usa la serie diaria de velocidad y dirección a 10 m.</p>
    <p>El botón <b>Viento y lluvia</b> del mapa muestra el pronóstico hora por hora (un día atrás y seis adelante) con partículas de viento animadas y un campo de color de velocidad del viento, lluvia o temperatura, interpolado de una grilla de 15 × 15 puntos sobre la vista del mapa.</p>
    <p class="note">NASA POWER suele subestimar la lluvia en la sierra peruana y ERA5 suele sobrestimarla. Para una tesis, contrasta siempre con estaciones del SENAMHI o con PISCO.</p>
    <p><b>Caudal del río.</b> Serie diaria de GloFAS v4 (modelo LISFLOOD forzado con ERA5, celdas de 0.05°; Alfieri et al., 2013; Harrigan et al., 2023) en la celda que lleva el río principal junto a la salida. Se calculan los caudales medios mensuales, la curva de duración, los máximos anuales y las crecidas con Gumbel por el método de momentos (Chow et al., 1988). Como GloFAS puede tener sesgo en la sierra, se compara con caudales de referencia (por defecto, la transposición desde La Angostura del estudio de 2005) o con aforos de campo, y se puede corregir mes a mes con el cociente de los caudales medios.</p>
    <p><b>Lluvia PISCO.</b> Se promedian las celdas de 0.1° de PISCOp v2.1 (Aybar et al., 2020) ponderadas por su área dentro de la cuenca y de cada subcuenca, para validar la fuente de clima y obtener H.</p>
    <p><b>Mapas temáticos.</b> Geología de la Carta Geológica Nacional 1:100 000 del INGEMMET (polígonos recortados a la cuenca, con sus colores oficiales); grupos de suelo WRB, textura USDA (Soil Science Division Staff, 2017), materia orgánica (carbono orgánico × 1.724), pH y erodabilidad K de la USLE con la ecuación del modelo EPIC (Williams, 1995), todo de SoilGrids 2.0 entre 0 y 30 cm (Poggio et al., 2021); cobertura ESA WorldCover; pendiente del DEM con las clases del Reglamento de Clasificación de Tierras por su Capacidad de Uso Mayor (Ministerio de Agricultura, 2009).</p>
    <h3>4. Sensibilidad y correlación</h3>
    <p>Se varía un parámetro a la vez (±10, ±20, ±30 %) y se calcula el índice IS = (ΔG/G)/(ΔP/P), clasificado según Lenhart et al. (2002). Entre subcuencas se calcula la correlación por rangos de <b>Spearman</b> (1904) con su valor p aproximado.</p>
    <h3>5. Simulación 2D básica</h3>
    <p>El flujo se resuelve con la <b>aproximación inercial local</b> de las ecuaciones de aguas someras (Bates et al., 2010; de Almeida et al., 2012) sobre la grilla del terreno, con fricción de Manning. El arrastre de fondo usa <b>Meyer-Peter y Müller</b> (1948), q_b = α·√((s−1)·g·d³)·(θ − θc)^1.5, y el cambio del lecho la <b>ecuación de Exner</b> con porosidad. Para recorrer un año en minutos se usa un factor de aceleración morfológica (MORFAC; Roelvink, 2006), con un límite de cambio del lecho por paso para mantener la estabilidad. Las estructuras se marcan como fondo fijo (no erosionable).</p>
    <p><b>Batimetría.</b> El DEM satelital ve la superficie del agua. La opción automática traza el talweg y excava una sección parabólica con ancho de régimen B = 4.75·√Q (Lacey, 1930) y profundidad de Manning para el caudal de cauce lleno (Chow, 1959); por defecto Q es el Q2 de GloFAS. También se puede subir una batimetría medida (puntos, GeoTIFF o ASCII Grid), que se interpola sobre las celdas del tramo.</p>
    <p><b>Vida útil del barraje.</b> El arrastre de fondo que llega (la fracción de G indicada) queda atrapado aguas arriba como una cuña cuya superficie tiene la mitad de la pendiente original del río (Morris y Fan, 1998). Años de vida = volumen de la cuña llena hasta la cresta / aporte anual. Si la cuña es más larga que el tramo modelado, se usa la estimación prismática V = ½·H·L·B con L = H/(S − S/2).</p>
    <p class="note">La simulación es didáctica: no tiene turbulencia, transporte en suspensión ni flujo vertical, y con un MORFAC alto los resultados son solo orientativos. Para un diseño, usa un modelo calibrado como BASEMENT o HEC-RAS.</p>
    <h3>Referencias</h3>
    <ol class="small" style="padding-left:18px">${M.REFS.map(r => `<li style="margin:4px 0">${S.esc(r)}</li>`).join('')}</ol>
    <h3 id="creditos">Créditos y fuentes de datos</h3>
    <div class="links">${M.CREDITS.map(([t, d, u]) => u ? `<a href="${u}" target="_blank" rel="noopener"><span style="color:var(--ink)"><b>${S.esc(t)}</b><br>${S.esc(d)}</span></a>` : `<a><span style="color:var(--ink)"><b>${S.esc(t)}</b><br>${S.esc(d)}</span></a>`).join('')}</div>
    <div class="card" style="text-align:center"><img src="img/unsaac.png" alt="" style="height:64px"> <img src="img/fic.png" alt="" style="height:64px"><p class="small">${S.esc(cfg.autores || '')}</p>
    ${cfg.cita ? `<p class="small muted">Cómo citar: ${S.esc(cfg.cita)}</p>` : ''}</div>`;
  };
})(window.SED);
