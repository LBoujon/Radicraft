<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./public/logo-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="./public/favicon.svg" />
    <img src="./public/favicon.svg" alt="Logo de Radicraft" width="88" />
  </picture>
</p>

<h1 align="center">Radicraft</h1>

<p align="center">
  <strong>Libre como un radical.</strong><br />
  <a href="./README.md">Read in English</a> · <a href="https://lboujon.github.io/Radicraft/">Abrir versión Web</a> · <a href="https://github.com/LBoujon/Radicraft/releases">Descargar</a> · <a href="./docs/NMR_ENGINE.md">Docs RMN</a>
</p>

**Radicraft** es un editor químico 2D gratuito y open source y un espacio de trabajo de química computacional para navegador, Linux y Windows. Pasa de un boceto 2D a figuras listas para publicación, predicciones locales de RMN y archivos de entrada para Gaussian/ORCA. Es local-first, sin cuentas ni suscripciones.

<p align="center">
  <img src="./assets/radicraft-demo-v3.gif" alt="Demostración animada construyendo 2-amino-4-fluorofenol en Radicraft con atajos de teclado (A, 1, O, N, F), puntero visible y fórmula, masa exacta, aductos MS, SMILES y análisis elemental en vivo" width="100%" />
</p>

| Glicosilación de Koenigs-Knorr en modo oscuro | Ciclo catalítico de Mizoroki-Heck |
| :---: | :---: |
| <img src="./assets/koenigs-knorr-dark-v2.png" alt="Espacio de trabajo de Radicraft mostrando una glicosilación de Koenigs-Knorr en modo oscuro con colores CPK y condiciones de reacción" width="100%" /> | <img src="./assets/mizoroki-heck-cycle.jpg" alt="Ciclo catalítico de Mizoroki-Heck en Radicraft con arcos circulares, flechas de entrada/salida, flechas curvas electrónicas y cuadrícula hexagonal" width="100%" /> |

---

## Qué puedes hacer con él

### Figuras listas para publicar

Radicraft trae estilos calibrados con las métricas oficiales de las revistas: **ACS Document 1996**, **RSC**, **Wiley** y **Nature Portfolio**, además de **Presentación**, **Oscuro**, **Compacto** y **Libro de texto**, y también puedes guardar tus propios presets de estilo personalizados. Las longitudes de enlace, los grosores de línea y de cuña y el peso de la tipografía se fijan en `pt` físicos exactos. Sobre tus estructuras puedes añadir anotaciones LaTeX (`\ce{}`), cargas y símbolos, ciclos catalíticos (con presets propios guardables) y orbitales atómicos o moleculares (incluidos orbitales *p* y *sp*³ con pares solitarios).

No hace falta dibujarlo todo desde cero. Hay 182 plantillas integradas, desde los 20 L-aminoácidos hasta organometálicos y ligandos, fullerenos y otros nanocarbonos, o macromoléculas. También puedes guardar tus propios esqueletos.

Cuando la figura esté lista, revísala en la vista previa y expórtala a SVG (con dimensiones exactas en `pt`), PDF vectorial, PNG a 300/600 DPI, CDXML (con flechas de reacción, equilibrio, corchetes de polímero y enlaces extendidos) o SMILES. Los PNG incluyen metadatos `pHYs` de resolución para que Word, PowerPoint y LaTeX los coloquen a la escala correcta de la revista, y tanto PNG como SVG pueden incrustar el dibujo fuente de Radicraft para reabrirlo y editarlo más tarde con solo arrastrarlo al lienzo.

### Importación y calco

Pulsa `Ctrl+K` para buscar un compuesto por nombre, número CAS, SMILES o InChI (con autocompletado de PubChem mientras escribes). También puedes arrastrar archivos MOL, SDF, PDB, CIF, XYZ, CDXML (no `.cdx` binario) o PNG/SVG editables de Radicraft a tu espacio de trabajo.

¿Tienes que redibujar un esquema borroso de un artículo antiguo o la foto de una pizarra? Usa `Calcar` para poner la imagen debajo como guía semitransparente y dibuja encima. No aparecerá al exportar.

<p align="center">
  <img src="./assets/smart-import-light.png" alt="Importación inteligente con autocompletado de PubChem en modo claro" width="85%" />
</p>

### Generador de péptidos offline

Crea L-péptidos lineales (2–20 residuos estándar) a partir de secuencias de una letra (`pep:YGGFL`) o de tres letras (`H-Tyr-Gly-Gly-Phe-Leu-OH`). Radicraft los dibuja en un zigzag horizontal limpio con enlaces amida *trans*.

<p align="center">
  <img src="./assets/peptide-sequence-demo.gif" alt="Demostración animada generando un péptido en local (pep:YGGFL, Leu-encefalina) en Radicraft con Ctrl+K en modo offline, mostrando vista previa en vivo, esqueleto en zigzag horizontal y propiedades moleculares" width="100%" />
</p>

### Propiedades, MS, estequiometría y estereoquímica

Mientras dibujas, Radicraft actualiza en local la fórmula, la masa exacta, los aductos ESI-MS y las etiquetas CIP (*R*/*S*, *E*/*Z*). También puedes abrir el **simulador de patrón isotópico de MS** (con selección de aductos `[M+H]⁺`, `[M+Na]⁺`, `[M+K]⁺`, `[M−H]⁻`, `[M+Cl]⁻` y `[M+2H]²⁺`, vista de barras o perfil gaussiano y exportación en CSV, SVG y PNG) o consultar el nombre IUPAC y el InChIKey en PubChem bajo demanda.

Para esquemas de reacción, la **tabla de estequiometría** clasifica automáticamente reactivos y productos alrededor de una flecha, identifica el reactivo limitante, calcula `mmol`, `mg` y `mL` teniendo en cuenta pureza (`%`), densidad y rendimiento esperado, y exporta a Markdown o CSV.

Refleja una molécula para obtener su enantiómero, o selecciona dos estructuras para saber si son idénticas, enantiómeros, diastereómeros o isómeros constitucionales.

### Simulador de RMN de ¹H, ¹³C (DEPT) y mapas 2D

Simula espectros de ¹H y ¹³C directamente desde tu dibujo o desde una selección. Por defecto todo corre en local: sin peticiones de red, sin esperas.

Las predicciones salen de fuentes documentadas, no de una caja negra. El motor busca primero en tablas curadas de códigos HOSE y heterociclos, recurre a reglas clásicas de aditividad (Grant–Paul, Pretsch, Pascual–Meier–Simon) cuando no hay coincidencia exacta y aplica correcciones por disolvente (CDCl₃, DMSO-*d*₆, D₂O, CD₃OD, acetona-*d*₆, incluido el intercambio H/D automático de protones lábiles en disolventes próticos). También tiene en cuenta grupos `CH₂` diastereotópicos (AB/ABX con efecto techo), atenuación aproximada por NOE/*T*₁ en ¹³C, edición **DEPT-135 / DEPT-90** y **mapas 2D esquemáticos (COSY, HSQC, HMBC)** con resaltado interactivo sobre la estructura. Si quieres una segunda opinión sobre un esqueleto complejo, cambia a **Online (`nmrdb.org`)** con un clic.

El **Estudio de exportación de figuras RMN** convierte el resultado en una figura de publicación: 6 estilos (ACS B/N, MestReNova, TopSpin, Nature/RSC, Editorial, Diapositiva Oscura), paneles apilados de ¹³C + DEPT, recuadros de ampliación y la estructura 2D con sus asignaciones. Puedes superponer un espectro experimental en **JCAMP-DX (`.jdx`)** y exportar a SVG, PNG de alta resolución, PDF, TIFF, JCAMP-DX, texto en formato ACS, CSV o tablas LaTeX `booktabs`.

¿Quieres consultar las ecuaciones, las fuentes de datos o los límites del modelo? Lee la [**documentación del motor RMN**](./docs/NMR_ENGINE.md).

| Simulador de RMN ¹H / ¹³C con recuadro ABX arrastrable | Vista previa de figura RMN lista para publicación |
| :---: | :---: |
| <img src="./assets/nmr-simulator-dark.png" alt="Espectro de RMN 1H a 600 MHz de 1-fenoxipropan-2-ol en modo oscuro con recuadro ABX 4.35–3.65 ppm arrastrable, estructura 2D interactiva y tabla de señales" width="100%" /> | <img src="./assets/nmr-figure-export-dark.png" alt="Vista previa de figura de RMN lista para publicación mostrando 1-fenoxipropan-2-ol con recuadro de ampliación, integrales agrupadas y pie en formato ACS" width="100%" /> |

### Del boceto al cálculo

Convierte tu dibujo 2D en un archivo de entrada para Gaussian 16 (`.com`) u ORCA 5/6 (`.inp`). Los métodos disponibles incluyen HF, DFT (incluidos dobles híbridos como B2PLYP), MP2/SCS-MP2, CCSD y CCSD(T), además de DLPNO-CCSD(T) en ORCA. Puedes añadir dispersión, solvatación, TD-DFT y corrección BSSE por fragmentos. Para revisar la geometría inicial, inspecciona los confórmeros 3D MMFF94 y las matrices Z generadas en segundo plano, o envía la estructura directamente a [**Eigenblick**](https://lboujon.github.io/Eigenblick/) con un clic.

<p align="center">
  <img src="./assets/gaussian-orca-builder.png" alt="Constructor de inputs para Gaussian 16 y ORCA 5/6 en Radicraft" width="85%" />
</p>

### Extras y personalización

- **Fotoquímica y energética:** crea diagramas de Jablonski editables y perfiles de energía de reacción en `kcal/mol`, `kJ/mol` o `eV`.
- **Espacio de trabajo y temas:** configura tus propios atajos de teclado, tema claro u oscuro y color de acento; pulsa `Q` (`Ctrl+B`) para contraer la barra izquierda y `E` para ocultar el panel derecho. Interfaz en español e inglés.

### Privacidad

Radicraft no recoge telemetría ni sube nunca tus dibujos de forma automática. Solo hay peticiones de red cuando las activas tú: al escribir un nombre en el diálogo de importación `Ctrl+K` (autocompletado de PubChem), al consultar un nombre IUPAC/InChIKey, al cambiar el simulador de RMN a Online (`nmrdb.org`) o al enviar una estructura a la web de Eigenblick. Todo lo demás funciona en local por defecto. Para garantizar cero tráfico de red, activa el modo offline (avión) integrado de Radicraft en la barra superior o en Ajustes.

---

## Instalación

### Web y macOS (sin instalación)
Abre **[https://lboujon.github.io/Radicraft/](https://lboujon.github.io/Radicraft/)** en cualquier navegador moderno (recomendado en macOS, ya que aún no hay `.dmg` nativo). Funciona sin conexión como PWA y guarda tus dibujos en local.

### iOS y iPadOS (iPhone, iPad y Apple Pencil)
Radicraft funciona a pantalla completa como aplicación independiente en iPhone y iPad, con soporte táctil, dibujo con Apple Pencil y zoom con dos dedos:
1. Abre **[https://lboujon.github.io/Radicraft/](https://lboujon.github.io/Radicraft/)** en **Safari**.
2. Pulsa **Compartir** -> **Añadir a pantalla de inicio**.
3. Abre **Radicraft** directamente desde tu pantalla de inicio.

### Linux (aplicación de escritorio nativa)
Descarga el paquete `.AppImage` o `.deb` desde [**Releases**](https://github.com/LBoujon/Radicraft/releases), o instálalo desde el código fuente (requiere **Node.js >= 18** y `npm`):

```bash
git clone https://github.com/LBoujon/Radicraft.git
cd Radicraft
./install-linux.sh
```

El script compila Radicraft, instala el comando `radicraft` en tu terminal y añade un lanzador con icono a tu menú de aplicaciones.

### Windows (instalador `.exe` o versión portable)
**Opción A — `.exe` precompilado (recomendado):**
1. Entra en [**Releases**](https://github.com/LBoujon/Radicraft/releases).
2. Descarga **`Radicraft Setup x.x.x.exe`** (instalador clásico con accesos directos en el Escritorio y el menú Inicio) o el **`.exe` portable**.
3. Ejecuta el instalador y abre **Radicraft**.

**Opción B — Compilar desde el código fuente (PowerShell):**
```powershell
git clone https://github.com/LBoujon/Radicraft.git
cd Radicraft
npm install
npm run desktop:build:win
```
Los ejecutables `.exe` aparecerán en la carpeta `release/`.

---

## Cómo citar Radicraft

Si usas Radicraft en un artículo, una tesis o material docente, puedes citarlo con el archivo [`CITATION.cff`](./CITATION.cff) de este repositorio (botón *"Cite this repository"* de GitHub).

## Licencia

Distribuido bajo licencia **MIT**. Consulta [`LICENSE`](./LICENSE) para más detalles.
