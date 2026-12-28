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

**Radicraft** es un editor químico 2D y espacio de trabajo de química computacional que funciona 100% en local —en tu navegador o como aplicación nativa en Linux y Windows. Sin cuentas, sin suscripciones y sin dependencia de la nube.

<p align="center">
  <img src="./assets/radicraft-demo-v3.gif" alt="Demostración animada construyendo 2-amino-4-fluorophenol en Radicraft con atajos de teclado (A, 1, O, N, F), puntero visible y fórmula, masa exacta, aductos MS, SMILES y análisis elemental en vivo" width="100%" />
</p>

| Glicosilación de Koenigs-Knorr en modo oscuro | Constructor de inputs Gaussian 16 / ORCA |
| :---: | :---: |
| <img src="./assets/koenigs-knorr-dark-v2.png" alt="Espacio de trabajo de Radicraft mostrando una glicosilación de Koenigs-Knorr en modo oscuro con propiedades en vivo, aductos MS, nombre IUPAC e InChIKey" width="100%" /> | <img src="./assets/gaussian-orca-builder.png" alt="Constructor de inputs para Gaussian 16 y ORCA 5/6 en Radicraft" width="100%" /> |

| Importación inteligente desde PubChem | Ciclo catalítico de Mizoroki-Heck |
| :---: | :---: |
| <img src="./assets/smart-import-light.png" alt="Importación inteligente con autocompletado de PubChem en modo claro" width="100%" /> | <img src="./assets/mizoroki-heck-cycle.jpg" alt="Ciclo catalítico de Mizoroki-Heck en Radicraft con arcos circulares, flechas de entrada/salida, flechas curvas electrónicas y cuadrícula hexagonal" width="100%" /> |

---

## ¿Por qué Radicraft?

La mayoría de los editores químicos tienen licencias caras, barras de herramientas recargadas de aspecto anticuado y ninguna conexión con la química computacional.

Radicraft es open source y ligero, con una interfaz moderna e intuitiva. La pantalla se mantiene despejada y las herramientas que necesitas para trabajo computacional vienen integradas, así que puedes pasar de un boceto 2D a archivos de entrada, análisis de resultados y figuras de publicación en un solo lugar.

---

## Qué puedes hacer con él

### Dibujo 2D listo para publicación
Dibuja estructuras usando los estilos ACS, RSC y Wiley incluidos. Puedes añadir anotaciones LaTeX (`\ce{}`), orbitales atómicos o moleculares y elegir entre 182 plantillas integradas —incluidos los 20 L-aminoácidos, organometálicos y ligandos, fullerenos/nanocarbono y macromoléculas— o ampliar la biblioteca con tus propios esqueletos. Exporta a SVG, PDF, PNG a 600 DPI, CDXML o SMILES, con vista previa interactiva de exportación.

### Importación inteligente y calco de fondo
Pulsa `Ctrl+K` para importar compuestos por nombre, número CAS, SMILES o InChI, con autocompletado de PubChem. También puedes soltar archivos `.mol`, `.sdf`, `.pdb`, `.cif`, `.xyz` y `.cdxml` en tu espacio de trabajo. Para redibujar un esquema borroso de un artículo antiguo o una foto de pizarra, usa `Calcar` para colocar la imagen debajo como guía semitransparente. La imagen de referencia se omite al exportar.

### Propiedades en vivo y estereoquímica
La fórmula, masa exacta, aductos ESI-MS y etiquetas CIP (*R*/*S*, *E*/*Z*) se actualizan en local mientras dibujas. También puedes consultar el nombre IUPAC y el InChIKey en PubChem bajo demanda o activando la búsqueda automática en Ajustes. Puedes reflejar una molécula respecto a un plano para obtener su enantiómero, o seleccionar dos estructuras para comprobar si son idénticas, enantiómeros, diastereómeros o isómeros constitucionales.

### Del boceto 2D a Gaussian y ORCA
Genera inputs de Gaussian 16 (`.com`) y ORCA 5/6 (`.inp`) desde tu dibujo 2D, con soporte para DFT, métodos post-HF y *coupled-cluster* (`HF`, `MP2`/`SCS-MP2`, `B2PLYP`, `CCSD`/`CCSD(T)`/`DLPNO-CCSD(T)`), dispersión, solvatación, TD-DFT y corrección BSSE por fragmento. También puedes inspeccionar los confórmeros 3D MMFF94 y matrices Z generados en segundo plano.

### Análisis de resultados y espectros vectoriales
Cuando termine un cálculo, suelta el archivo `.log` o `.out` sobre el lienzo. Puedes consultar energías SCF y de Gibbs, encontrar frecuencias imaginarias y exportar espectros IR y UV-Vis (TD-DFT) como gráficos vectoriales.

### Fotoquímica y perfiles de energía
Radicraft incluye diagramas de Jablonski editables y un generador de coordenada de reacción compatible con `kcal/mol`, `kJ/mol` y `eV`.

### Personalización
Puedes personalizar los atajos de teclado, elegir entre temas claros y oscuros con tu propio color de acento, y contraer la barra izquierda (`Q` o `Ctrl+B`) y la derecha (`E`) para ganar espacio en el lienzo. La interfaz está disponible en español e inglés.

### Privacidad
Radicraft no recopila telemetría ni realiza peticiones automáticas de red. Las búsquedas por nombre o nombre IUPAC en PubChem son opcionales. Si quieres asegurarte de que nada salga de tu equipo, activa el modo avión y trabaja 100% sin conexión.

---

## Instalación

### Web (sin instalar nada)
Abre **[https://lboujon.github.io/Radicraft/](https://lboujon.github.io/Radicraft/)** en cualquier navegador moderno. Funciona offline como PWA y guarda tus dibujos en local.

### iOS y iPadOS (iPhone, iPad y Apple Pencil)
Radicraft funciona a pantalla completa como aplicación independiente en iPhone y iPad, con soporte táctil, Apple Pencil y pellizco con dos dedos para hacer zoom:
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

Compila Radicraft, añade el comando `radicraft` a tu terminal y crea el lanzador con icono en tu menú de aplicaciones.

### Windows (instalador `.exe` o versión portable)
**Opción A — Descargar el `.exe` compilado (recomendado):**
1. Entra en [**Releases**](https://github.com/LBoujon/radicraft/releases).
2. Descarga **`Radicraft Setup x.x.x.exe`** (instalador clásico con accesos directos en Escritorio y Menú Inicio) o el **`.exe` portable**.
3. Ejecuta el instalador y abre **Radicraft**.

**Opción B — Compilar desde el código fuente (PowerShell):**
```powershell
git clone https://github.com/LBoujon/radicraft.git
cd radicraft
npm install
npm run desktop:build:win
```
Los ejecutables `.exe` aparecerán automáticamente dentro de la carpeta `release/`.

---

## Cómo citar Radicraft

Si utilizas Radicraft en un artículo, tesis o material docente, puedes citarlo mediante el archivo [`CITATION.cff`](./CITATION.cff) de este repositorio (con el botón *"Cite this repository"* de GitHub).

## Licencia

Distribuido bajo licencia **MIT** — consulta [`LICENSE`](./LICENSE) para más detalles.
