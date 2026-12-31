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
  <a href="./README.md">Read in English</a> · <a href="https://lboujon.github.io/Radicraft/">Abrir versión Web</a>
</p>

**Radicraft** es un editor químico 2D y un espacio de trabajo de química computacional que funciona 100% en local, en tu navegador o como aplicación nativa en Linux y Windows. Sin cuentas, sin suscripciones y sin depender de la nube.

<p align="center">
  <img src="./assets/radicraft-demo-v3.gif" alt="Demostración animada construyendo 2-amino-4-fluorofenol en Radicraft con atajos de teclado (A, 1, O, N, F), puntero visible y fórmula, masa exacta, aductos MS, SMILES y análisis elemental en vivo" width="100%" />
</p>

| Glicosilación de Koenigs-Knorr en modo oscuro | Constructor de inputs Gaussian 16 / ORCA |
| :---: | :---: |
| <img src="./assets/koenigs-knorr-dark-v2.png" alt="Espacio de trabajo de Radicraft mostrando una glicosilación de Koenigs-Knorr en modo oscuro con propiedades en vivo, aductos MS, nombre IUPAC e InChIKey" width="100%" /> | <img src="./assets/gaussian-orca-builder.png" alt="Constructor de inputs para Gaussian 16 y ORCA 5/6 en Radicraft" width="100%" /> |

| Importación inteligente desde PubChem | Ciclo catalítico de Mizoroki-Heck |
| :---: | :---: |
| <img src="./assets/smart-import-light.png" alt="Importación inteligente con autocompletado de PubChem en modo claro" width="100%" /> | <img src="./assets/mizoroki-heck-cycle.jpg" alt="Ciclo catalítico de Mizoroki-Heck en Radicraft con arcos circulares, flechas de entrada/salida, flechas curvas electrónicas y cuadrícula hexagonal" width="100%" /> |

| Simulador de RMN ¹H / ¹³C con recuadro ABX arrastrable | Vista previa de figura RMN lista para publicación |
| :---: | :---: |
| <img src="./assets/nmr-simulator-dark.png" alt="Espectro de RMN 1H a 600 MHz de 1-fenoxipropan-2-ol en modo oscuro con recuadro ABX 4.35–3.65 ppm arrastrable, estructura 2D interactiva y tabla de señales" width="100%" /> | <img src="./assets/nmr-figure-export-dark.png" alt="Vista previa de figura de RMN lista para publicación mostrando 1-fenoxipropan-2-ol con recuadro de ampliación, integrales agrupadas y pie en formato ACS" width="100%" /> |

<p align="center">
  <img src="./assets/peptide-sequence-demo.gif" alt="Demostración animada generando un péptido en local (pep:YGGFL, Leu-encefalina) en Radicraft con Ctrl+K en modo avión, mostrando vista previa en vivo, esqueleto en zigzag horizontal y propiedades moleculares" width="100%" />
</p>

---

## ¿Por qué Radicraft?

La mayoría de los editores químicos tienen licencias caras, barras de herramientas recargadas y de aspecto anticuado, y ninguna conexión con la química computacional.

Radicraft es open source y ligero, con una interfaz moderna e intuitiva. La pantalla se mantiene despejada y las herramientas para el trabajo computacional vienen integradas, así que puedes pasar de un boceto 2D a archivos de entrada y figuras de publicación sin salir de la aplicación.

---

## Qué puedes hacer con él

### Figuras listas para publicar

Radicraft trae estilos calibrados con las métricas oficiales de las revistas: **ACS Document 1996**, **RSC**, **Wiley** y **Nature Portfolio**, además de **Presentación**, **Oscuro**, **Compacto** y **Libro de texto**, y también puedes guardar tus propios presets de estilo personalizados. Las longitudes de enlace, los grosores de línea y de cuña y el peso de la tipografía se fijan en `pt` físicos exactos. Sobre tus estructuras puedes añadir anotaciones LaTeX (`\ce{}`), cargas y símbolos, y orbitales atómicos o moleculares (incluidos orbitales *p* y *sp*³ con pares solitarios).

No hace falta dibujarlo todo desde cero. Hay 182 plantillas integradas, desde los 20 L-aminoácidos hasta organometálicos y ligandos, fullerenos y otros nanocarbonos, o macromoléculas. También puedes guardar tus propios esqueletos.

Cuando la figura esté lista, revísala en la vista previa y expórtala a SVG (con dimensiones exactas en `pt`), PDF vectorial, PNG a 300/600 DPI, CDXML (con flechas de reacción, equilibrio, corchetes de polímero y enlaces extendidos) o SMILES. Los PNG incluyen metadatos `pHYs` de resolución para que Word, PowerPoint y LaTeX los coloquen a la escala correcta de la revista, y tanto PNG como SVG pueden incrustar el dibujo fuente de Radicraft para reabrirlo y editarlo más tarde con solo arrastrarlo al lienzo.

### Importación y calco

Pulsa `Ctrl+K` para buscar un compuesto por nombre, número CAS, SMILES o InChI (con autocompletado de PubChem mientras escribes), o genera péptidos directamente por secuencia (`pep:AGV` o `H-Tyr-Gly-Gly-Phe-Leu-OH`). También puedes arrastrar archivos MOL, SDF, PDB, CIF, XYZ, CDXML (no `.cdx` binario) o PNG/SVG editables de Radicraft a tu espacio de trabajo.

¿Tienes que redibujar un esquema borroso de un artículo antiguo o la foto de una pizarra? Usa `Calcar` para poner la imagen debajo como guía semitransparente y dibuja encima. No aparecerá al exportar.

### Propiedades, MS, estequiometría y estereoquímica

Mientras dibujas, Radicraft actualiza en local la fórmula, la masa exacta, los aductos ESI-MS y las etiquetas CIP (*R*/*S*, *E*/*Z*). También puedes abrir el **simulador de patrón isotópico de MS** (con selección de aductos `[M+H]⁺`, `[M+Na]⁺`, `[M+K]⁺`, `[M−H]⁻`, `[M+Cl]⁻` y `[M+2H]²⁺`, vista de barras o perfil gaussiano y exportación en CSV, SVG y PNG) o consultar el nombre IUPAC y el InChIKey en PubChem bajo demanda.

Para esquemas de reacción, la **tabla de estequiometría** clasifica automáticamente reactivos y productos alrededor de una flecha, identifica el reactivo limitante, calcula `mmol`, `mg` y `mL` teniendo en cuenta pureza (`%`), densidad y rendimiento esperado, y exporta a Markdown o CSV.

Refleja una molécula para obtener su enantiómero, o selecciona dos estructuras para saber si son idénticas, enantiómeros, diastereómeros o isómeros constitucionales.

### Simulador de RMN de ¹H, ¹³C (DEPT) y mapas 2D

Simula espectros de ¹H y ¹³C directamente a partir de tu dibujo o de una selección. Por defecto todo se calcula en local: sin peticiones de red y sin esperas.

Las predicciones salen de fuentes documentadas, no de una caja negra. El motor busca primero una coincidencia en tablas curadas de códigos HOSE y de heterociclos, recurre después a las reglas aditivas clásicas (Grant–Paul, Pretsch, Pascual–Meier–Simon) y, por último, corrige según el disolvente (CDCl₃, DMSO-*d*₆, D₂O, CD₃OD, acetona-*d*₆, con intercambio H/D automático de protones lábiles en disolventes próticos). También tiene en cuenta los `CH₂` diastereotópicos (AB/ABX, con efecto *roofing*), la atenuación aproximada NOE/*T*₁ en ¹³C, la edición **DEPT-135 / DEPT-90** y **mapas 2D esquemáticos (COSY, HSQC y HMBC)** con resaltado interactivo sobre la estructura. Si quieres una segunda opinión sobre una molécula compleja, cambia a **Online (`nmrdb.org`)** con un clic.

El **estudio de exportación de figuras de RMN** convierte el resultado en una figura para publicar: 6 estilos (ACS B/N, MestReNova, TopSpin, Nature/RSC, Editorial y Diapositiva oscura), paneles apilados de ¹³C + DEPT, ampliaciones (*insets*) y la estructura 2D con las asignaciones. Puedes superponer un espectro experimental en **JCAMP-DX (`.jdx`)** y exportar a SVG, PNG de alta resolución, PDF, TIFF, JCAMP-DX, texto con formato ACS, CSV o tablas LaTeX (`booktabs`).

¿Quieres ver las ecuaciones, las fuentes de datos o los límites del motor? Consulta la [**documentación del motor de RMN**](./docs/NMR_ENGINE.md) *(en inglés)*.

### Del boceto al cálculo

Tu dibujo 2D puede convertirse en un input de Gaussian 16 (`.com`) u ORCA 5/6 (`.inp`). Los métodos van desde DFT hasta post-HF y *coupled-cluster* (`HF`, `MP2`/`SCS-MP2`, `B2PLYP`, `CCSD`/`CCSD(T)`/`DLPNO-CCSD(T)`), con dispersión, solvatación, TD-DFT y corrección BSSE por fragmentos. Para revisar la geometría de partida, puedes inspeccionar los confórmeros 3D MMFF94 y las matrices Z que se generan en segundo plano, o enviar la estructura directamente a [**Eigenblick**](https://lboujon.github.io/Eigenblick/) en un clic.

### Fotoquímica y perfiles de energía

Para explicar un mecanismo o un proceso fotoquímico, puedes crear diagramas de Jablonski editables y perfiles de energía de reacción en `kcal/mol`, `kJ/mol` o `eV`.

### Personalización

Configura tus propios atajos de teclado, elige tema claro u oscuro y escoge tu color de acento. Si necesitas más espacio para dibujar, `Q` (o `Ctrl+B`) contrae la barra izquierda y `E` muestra u oculta el panel de propiedades de la derecha. La interfaz está disponible en español e inglés.

### Privacidad

Radicraft no recopila telemetría ni hace peticiones de red automáticas. Las búsquedas en PubChem y las predicciones de RMN online con `nmrdb.org` solo se realizan cuando tú las pides; el simulador de RMN funciona en local por defecto. Si quieres asegurarte de que nada sale de tu equipo, activa el modo avión en Ajustes y trabaja 100% sin conexión.

---

## Instalación

### Web (sin instalar nada)
Abre **[https://lboujon.github.io/Radicraft/](https://lboujon.github.io/Radicraft/)** en cualquier navegador moderno. Funciona sin conexión como PWA y guarda tus dibujos en local.

### iOS y iPadOS (iPhone, iPad y Apple Pencil)
Radicraft funciona a pantalla completa como aplicación independiente en iPhone y iPad, con soporte táctil, dibujo con Apple Pencil y zoom con dos dedos:
1. Abre **[https://lboujon.github.io/Radicraft/](https://lboujon.github.io/Radicraft/)** en **Safari**.
2. Pulsa **Compartir** -> **Añadir a pantalla de inicio**.
3. Abre **Radicraft** directamente desde tu pantalla de inicio.

### Linux (aplicación de escritorio nativa)
Descarga el paquete `.AppImage` o `.deb` desde [**Releases**](https://github.com/LBoujon/radicraft/releases), o instálalo desde el código fuente (requiere **Node.js >= 18** y `npm`):

```bash
git clone https://github.com/LBoujon/radicraft.git
cd radicraft
./install-linux.sh
```

El script compila Radicraft, instala el comando `radicraft` en tu terminal y añade un lanzador con icono a tu menú de aplicaciones.

### Windows (instalador `.exe` o versión portable)
**Opción A — `.exe` precompilado (recomendado):**
1. Entra en [**Releases**](https://github.com/LBoujon/radicraft/releases).
2. Descarga **`Radicraft Setup x.x.x.exe`** (instalador clásico con accesos directos en el Escritorio y el menú Inicio) o el **`.exe` portable**.
3. Ejecuta el instalador y abre **Radicraft**.

**Opción B — Compilar desde el código fuente (PowerShell):**
```powershell
git clone https://github.com/LBoujon/radicraft.git
cd radicraft
npm install
npm run desktop:build:win
```
Los ejecutables `.exe` aparecerán en la carpeta `release/`.

---

## Cómo citar Radicraft

Si usas Radicraft en un artículo, una tesis o material docente, puedes citarlo con el archivo [`CITATION.cff`](./CITATION.cff) de este repositorio (botón *"Cite this repository"* de GitHub).

## Licencia

Distribuido bajo licencia **MIT**. Consulta [`LICENSE`](./LICENSE) para más detalles.
