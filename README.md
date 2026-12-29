# Análisis y simulación de producción de sedimentos

Aplicación web de libre acceso para los estudiantes de la **Facultad de Ingeniería Civil de la UNSAAC**. Todo el cálculo se hace en el navegador, sin servidor.

**Qué hace:**

- **Delimitación de cuencas con un clic.** Usa un DEM automático SRTM de 30 m, o el que suba el estudiante: GeoTIFF (ALOS PALSAR 12.5 m del ASF o dron), ASCII Grid o puntos E, N, Z de un levantamiento.
- **Subcuencas** por el método Pfafstetter (ANA) o por puntos que marca el usuario.
- **Parámetros morfométricos:** curva hipsométrica, pendientes, pisos altitudinales y red de drenaje con orden de Strahler.
- **Modelo 3D de la cuenca** con imagen satelital, para girar, capturar o grabar en video.
- **Clima automático:** temperatura y precipitación por subcuenca desde NASA POWER, con los años configurables.
- **Método de Gavrilović (EPM):** por subcuenca, como IntErO, y celda por celda con rásteres de precipitación, temperatura, geología y ESA WorldCover.
- **Análisis de sensibilidad** (Lenhart et al., 2002) y correlación de Spearman.
- **Simulación 2D básica** de flujo y arrastre de fondo, con time-lapse de un año y grabación de video.
- **Descargas:** KMZ, GeoJSON, CSV, Excel, PDF y GeoTIFF.

## Cómo editar textos sin programar

Abre `config.json` en GitHub, pulsa el lápiz (Edit), cambia el texto entre comillas y pulsa **Commit changes**. La página se actualiza sola en uno o dos minutos.

| Campo | Qué cambia |
|---|---|
| `titulo`, `subtitulo` | Encabezado de la página y de los reportes |
| `pie` | Frase del pie de página |
| `pie_ingenieros`, `pie_autores` | Segunda y tercera línea del pie (nombres) |
| `autores`, `cita` | Créditos y forma de citar |
| `enlace_facultad` | Enlace a la página de la facultad (opcional) |
| `mapa_inicio` | Punto y zoom con que abre el mapa |
| `aviso` | Nota que aparece en la pestaña Método |
| `clima.anio_inicio`, `clima.anio_fin` | Años del clima automático (NASA POWER). Con `"auto"` se usa siempre el último año completo; también puedes poner un año fijo, por ejemplo `2026` |
| `clima.gradiente_temperatura_C_por_km` | Corrección de la temperatura por altitud (por defecto −6.5) |
| `enlaces_datos` | Lista de páginas de datos (SENAMHI, PISCO, INGEMMET…) que aparecen en «¿De dónde saco estos datos?». Para agregar una nueva, copia un bloque `{ "nombre": …, "url": …, "uso": … }` |

Si la página deja de funcionar después de un cambio, revisa que no falte una coma o unas comillas en `config.json`. También puedes volver a la versión anterior desde el historial (**History**).

## Estructura

```
index.html          interfaz y estilos
config.json         textos editables
js/core.js          utilidades, proyecciones, gráficos y descargas
js/dem.js           DEM automático, lectura de GeoTIFF/ASC/puntos
js/hydro-worker.js  relleno de depresiones, D8 y acumulación (en segundo plano)
js/basin.js         cuenca, Pfafstetter, parámetros, red de drenaje, KMZ
js/epm.js           método de Gavrilović
js/sens.js          sensibilidad y Spearman
js/sim.js, simui.js simulación 2D y su visor
js/report.js        Excel y PDF
js/clima.js         clima automático (NASA POWER)
js/view3d.js        modelo 3D (three.js)
js/method.js        método, referencias y créditos
img/, fonts/        logos y fuente para el PDF
```

## Créditos

Desarrollado por Bach. Luis Antonio Yupayccana Puma y Bach. Alex Rodrigo Palacin La Torre (EP de Ingeniería Civil, UNSAAC, 2026).

**Datos y servicios:**

- SRTM (NASA/USGS) vía AWS Terrain Tiles
- ASF (ALOS PALSAR)
- Esri World Imagery
- OpenStreetMap, Nominatim, Photon y OpenTopoMap
- NASA POWER (clima mensual)
- SENAMHI/PISCO
- INGEMMET
- ESA WorldCover

**Inspiración:** Global Watersheds (M. Heberger) e IntErO (V. Spalevic).

**Librerías:** Leaflet, proj4js, geotiff.js, Delaunator, JSZip, SheetJS, jsPDF y three.js.

## Licencia

Código bajo licencia MIT. Los logos son propiedad de la UNSAAC y de la Facultad de Ingeniería Civil.
