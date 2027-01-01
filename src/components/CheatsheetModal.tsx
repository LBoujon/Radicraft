import { type AppLang, bi } from '../i18n';

type Props = {
  lang: AppLang;
  onClose: () => void;
};

export function CheatsheetModal({ lang, onClose }: Props) {
  const L = (es: string, en: string) => bi(lang, es, en);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog cheatsheet-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{L('MANUAL RÁPIDO · RADICRAFT', 'QUICK REFERENCE · RADICRAFT')}</span>
            <h2>{L('Atajos de teclado y trucos', 'Keyboard shortcuts & tips')}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>
        <div className="cheatsheet-grid">
          <div className="cs-section">
            <h3>{L('Herramientas y dibujo', 'Tools & drawing')}</h3>
            <div className="cs-row"><span><kbd>V</kbd> / <kbd>Z</kbd> / <kbd>M</kbd> / <kbd>X</kbd></span><span>{L('Selección / Lazo / Arrastrar lienzo / Borrador continuo', 'Select / Lasso / Pan canvas / Continuous eraser')}</span></div>
            <div className="cs-row"><span><kbd>Q</kbd> / <kbd>E</kbd></span><span>{L('Barra izquierda / derecha (también Ctrl+B)', 'Left / right sidebar (also Ctrl+B)')}</span></div>
            <div className="cs-row"><span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd></span><span>{L('Enlace sencillo / doble / triple', 'Single / double / triple bond')}</span></div>
            <div className="cs-row"><span><kbd>W</kbd> / <kbd>D</kbd> / <kbd>U</kbd></span><span>{L('Cuña sólida / discontinua / ondulada', 'Solid / hashed / wavy wedge')}</span></div>
            <div className="cs-row"><span><kbd>A</kbd> · <kbd>6</kbd> <kbd>5</kbd> <kbd>4</kbd></span><span>{L('Benceno · Ciclohexano / 5 / 4', 'Benzene · Cyclohexane / 5 / 4')}</span></div>
            <div className="cs-row"><span><kbd>G</kbd> / <kbd>T</kbd></span><span>{L('Cadena 2 clics (F/R cis/trans) / Texto', '2-click chain (F/R cis/trans) / Text')}</span></div>
            <div className="cs-row"><span><kbd>R</kbd> / <kbd>[</kbd> <kbd>]</kbd></span><span>{L('Rotar anillo, flecha, ciclo, orbital o espejo (+30° · Shift 15°)', 'Rotate ring, arrow, cycle, orbital or mirror (+30° · Shift 15°)')}</span></div>
            <div className="cs-row"><span><kbd>F</kbd></span><span>{L('Invertir flecha catalítica (lado/curvatura) o cis/trans', 'Flip catalytic arrow side/curvature or chain cis/trans')}</span></div>
            <div className="cs-row"><span><kbd>Tab</kbd></span><span>{L('Ángulo personalizado (anillo, flecha, orbital, espejo o selección)', 'Custom angle dialog (ring, arrow, orbital, mirror or selection)')}</span></div>
            <div className="cs-row"><span><kbd>Alt+C</kbd></span><span>{L('Alternar colocación continua (repetir flechas/símbolos)', 'Toggle continuous placement (repeat arrows/symbols)')}</span></div>
          </div>
          <div className="cs-section">
            <h3>{L('Sobre átomo o enlace (Hover)', 'Hover atom or bond')}</h3>
            <div className="cs-row"><span><kbd>C</kbd> <kbd>N</kbd> <kbd>O</kbd> <kbd>F</kbd> <kbd>S</kbd> <kbd>P</kbd> <kbd>B</kbd> <kbd>I</kbd> <kbd>H</kbd></span><span>{L('Cambiar elemento sin salir de herramienta', 'Change element without switching tools')}</span></div>
            <div className="cs-row"><span><kbd>L</kbd> / <kbd>R</kbd></span><span>{L('Cloro (Cl) / Bromo (Br)', 'Chlorine (Cl) / Bromine (Br)')}</span></div>
            <div className="cs-row"><span><kbd>K</kbd></span><span>{L('Añadir carbonilo (=O)', 'Add carbonyl (=O)')}</span></div>
            <div className="cs-row"><span><kbd>+</kbd> / <kbd>-</kbd></span><span>{L('Carga +1 / −1', 'Charge +1 / −1')}</span></div>
            <div className="cs-row"><span><kbd>Enter</kbd> / {L('Doble clic', 'Double-click')}</span><span>{L('Escribir grupo libre (COOH, Boc, Ph…)', 'Type custom group (COOH, Boc, Ph…)')}</span></div>
            <div className="cs-row"><span><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> · <kbd>W</kbd> <kbd>D</kbd> <kbd>U</kbd></span><span>{L('Cambiar orden o cuña del enlace', 'Change bond order or stereo wedge')}</span></div>
            <div className="cs-row"><span><kbd>{L('Supr', 'Del')}</kbd></span><span>{L('Borrar elemento bajo el cursor', 'Delete element under cursor')}</span></div>
          </div>
          <div className="cs-section">
            <h3>{L('Edición y navegación', 'Editing & navigation')}</h3>
            <div className="cs-row"><span><kbd>Ctrl+Z</kbd> / <kbd>Ctrl+Y</kbd></span><span>{L('Deshacer / Rehacer', 'Undo / Redo')}</span></div>
            <div className="cs-row"><span><kbd>Ctrl+C</kbd> / <kbd>Ctrl+V</kbd></span><span>{L('Copiar / Pegar (o añadir SMILES/MOL)', 'Copy / Paste (or append SMILES/MOL)')}</span></div>
            <div className="cs-row"><span><kbd>Ctrl+D</kbd> / <kbd>Ctrl+A</kbd></span><span>{L('Duplicar / Seleccionar todo', 'Duplicate / Select all')}</span></div>
            <div className="cs-row"><span><kbd>Ctrl+Shift+K</kbd></span><span>{L('Limpiar / optimizar estructura 2D', 'Clean / optimize 2D structure')}</span></div>
            <div className="cs-row"><span><kbd>Alt</kbd> + {L('mover', 'move')}</span><span>{L('Desactivar imán (ciclos, orbitales, fusión)', 'Bypass magnetic snap (cycles, orbitals, fusion)')}</span></div>
            <div className="cs-row"><span><kbd>Space</kbd> + {L('arrastrar', 'drag')}</span><span>{L('Mover el lienzo (Pan) · Ctrl+0 centrar 100%', 'Pan canvas · Ctrl+0 reset 100%')}</span></div>
            <div className="cs-row"><span><kbd>Ctrl+,</kbd> / <kbd>Esc</kbd></span><span>{L('Opciones (temas/idioma) / Cancelar herramienta o 3D', 'Settings (themes/language) / Cancel tool or 3D')}</span></div>
            <div className="cs-row"><span>{L('Clic en número', 'Click any number')}</span><span>{L('Teclear valor exacto (px, %, °) · Esquinas escalan', 'Type exact value (px, %, °) · Corners resize')}</span></div>
          </div>
          <div className="cs-section">
            <h3>{L('Química computacional y flujo pro', 'Comp-chem & pro workflow')}</h3>
            <div className="cs-row"><span><kbd>Ctrl+K</kbd></span><span>{L('Importar Nombre, CAS, SMILES, InChI, PDB, CIF, CDXML', 'Import Name, CAS, SMILES, InChI, PDB, CIF, CDXML')}</span></div>
            <div className="cs-row"><span>{L('Gaussian / ORCA', 'Gaussian / ORCA')}</span><span>{L('Generar inputs .com/.inp desde tu dibujo 2D', 'Generate .com/.inp inputs from your 2D sketch')}</span></div>
            <div className="cs-row"><span>{L('Doble clic elemento', 'Double-click item')}</span><span>{L('Editar flecha, orbital, texto enriquecido o LaTeX (\\ce{})', 'Edit arrow, orbital, rich text or LaTeX (\\ce{})')}</span></div>
            <div className="cs-row"><span><kbd>Ctrl+Shift+C</kbd></span><span>{L('Copiar PNG 600 DPI transparente', 'Copy transparent 600 DPI PNG')}</span></div>
            <div className="cs-row"><span>{L('Arrastrar imagen', 'Drop image')}</span><span>{L('Calco de fondo (no se exporta) · Doble clic pestaña renombra', 'Tracing overlay (not exported) · Double-click tab renames')}</span></div>
            <div className="cs-row"><span><kbd>?</kbd> / <kbd>F1</kbd></span><span>{L('Abrir / cerrar este manual', 'Toggle this guide')}</span></div>
          </div>
        </div>
        <div className="dialog-actions">
          <button className="primary-btn" onClick={onClose}>{L('Entendido', 'Got it')}</button>
        </div>
      </div>
    </div>
  );
}
