export type ShortcutCategory =
  | 'tools'
  | 'bonds'
  | 'rings'
  | 'reaction'
  | 'atoms'
  | 'extra';

export type ShortcutDef = {
  id: string;
  category: ShortcutCategory;
  labelEs: string;
  labelEn: string;
  defaultKey: string; // normalized combo e.g. 'v', 'shift+s', '' for unassigned
};

export const SHORTCUT_CATEGORIES: Array<{ id: ShortcutCategory; es: string; en: string }> = [
  { id: 'tools', es: 'Selección y herramientas', en: 'Selection & tools' },
  { id: 'bonds', es: 'Enlaces', en: 'Bonds' },
  { id: 'rings', es: 'Anillos y ciclos base', en: 'Rings & templates' },
  { id: 'reaction', es: 'Flechas y ciclos catalíticos', en: 'Arrows & catalytic cycles' },
  { id: 'atoms', es: 'Átomos y grupos', en: 'Atoms & groups' },
  { id: 'extra', es: 'Estereoquímica, orbitales y acciones', en: 'Stereochemistry, orbitals & actions' },
];

export const SHORTCUT_CATALOG: ShortcutDef[] = [
  // Selection & tools
  { id: 'select', category: 'tools', labelEs: 'Selección / Mover', labelEn: 'Select / Move', defaultKey: 'v' },
  { id: 'lasso', category: 'tools', labelEs: 'Lazo a mano alzada', labelEn: 'Freehand lasso', defaultKey: 'z' },
  { id: 'pan', category: 'tools', labelEs: 'Mano (mover lienzo)', labelEn: 'Pan canvas', defaultKey: 'm' },
  { id: 'erase', category: 'tools', labelEs: 'Borrador continuo', labelEn: 'Continuous eraser', defaultKey: 'x' },
  { id: 'chain', category: 'tools', labelEs: 'Cadena alifática (2 clics)', labelEn: 'Aliphatic chain (2 clicks)', defaultKey: 'g' },
  { id: 'text', category: 'tools', labelEs: 'Texto enriquecido', labelEn: 'Rich text', defaultKey: 't' },
  { id: 'latex', category: 'tools', labelEs: 'Ecuación LaTeX (\\ce{})', labelEn: 'LaTeX equation (\\ce{})', defaultKey: '' },
  { id: 'polymer', category: 'tools', labelEs: 'Corchete de polímero', labelEn: 'Polymer bracket', defaultKey: '' },

  // Bonds
  { id: 'bond', category: 'bonds', labelEs: 'Enlace sencillo', labelEn: 'Single bond', defaultKey: '1' },
  { id: 'double', category: 'bonds', labelEs: 'Enlace doble', labelEn: 'Double bond', defaultKey: '2' },
  { id: 'triple', category: 'bonds', labelEs: 'Enlace triple', labelEn: 'Triple bond', defaultKey: '3' },
  { id: 'wedge', category: 'bonds', labelEs: 'Cuña sólida (hacia delante)', labelEn: 'Solid wedge (up)', defaultKey: 'w' },
  { id: 'hash', category: 'bonds', labelEs: 'Cuña discontinua (hacia atrás)', labelEn: 'Hashed wedge (down)', defaultKey: 'd' },
  { id: 'wavy', category: 'bonds', labelEs: 'Enlace ondulado (racémico)', labelEn: 'Wavy bond (unspecified)', defaultKey: 'u' },
  { id: 'aromatic', category: 'bonds', labelEs: 'Enlace aromático', labelEn: 'Aromatic bond', defaultKey: '' },
  { id: 'dative', category: 'bonds', labelEs: 'Enlace dativo / coordinado', labelEn: 'Dative / coordinate bond', defaultKey: '' },
  { id: 'hbond', category: 'bonds', labelEs: 'Puente de hidrógeno', labelEn: 'Hydrogen bond', defaultKey: '' },

  // Rings
  { id: 'ring_benzene', category: 'rings', labelEs: 'Benceno', labelEn: 'Benzene', defaultKey: 'a' },
  { id: 'ring_cyclohexane', category: 'rings', labelEs: 'Ciclohexano (6)', labelEn: 'Cyclohexane (6)', defaultKey: '6' },
  { id: 'ring_chair', category: 'rings', labelEs: 'Ciclohexano (silla)', labelEn: 'Cyclohexane (chair)', defaultKey: '' },
  { id: 'ring_5', category: 'rings', labelEs: 'Ciclopentano (5)', labelEn: 'Cyclopentane (5)', defaultKey: '5' },
  { id: 'ring_4', category: 'rings', labelEs: 'Ciclobutano (4)', labelEn: 'Cyclobutane (4)', defaultKey: '4' },
  { id: 'ring_3', category: 'rings', labelEs: 'Ciclopropano (3)', labelEn: 'Cyclopropane (3)', defaultKey: '' },

  // Reaction & catalytic cycles
  { id: 'arrow', category: 'reaction', labelEs: 'Flecha de reacción', labelEn: 'Reaction arrow', defaultKey: '' },
  { id: 'arc_arrow', category: 'reaction', labelEs: 'Arco circular / divergente', labelEn: 'Circular / divergent arc arrow', defaultKey: '' },
  { id: 'arc_converge', category: 'reaction', labelEs: 'Flecha convergente de ciclo', labelEn: 'Convergent cycle arrow', defaultKey: '' },
  { id: 'arc_inout', category: 'reaction', labelEs: 'Flecha de entrada/salida de ciclo', labelEn: 'Cycle entry/exit arrow', defaultKey: '' },
  { id: 'curved', category: 'reaction', labelEs: 'Flecha curva (2 e⁻)', labelEn: 'Curved arrow (2 e⁻)', defaultKey: '' },
  { id: 'fishhook', category: 'reaction', labelEs: 'Flecha anzuelo radical (1 e⁻)', labelEn: 'Fishhook radical arrow (1 e⁻)', defaultKey: '' },
  { id: 'equilibrium', category: 'reaction', labelEs: 'Flecha de equilibrio', labelEn: 'Equilibrium arrow', defaultKey: '' },
  { id: 'retro', category: 'reaction', labelEs: 'Flecha de retrosíntesis', labelEn: 'Retrosynthesis arrow', defaultKey: '' },
  { id: 'cycle_suzuki', category: 'reaction', labelEs: 'Ciclo Suzuki–Miyaura', labelEn: 'Suzuki–Miyaura cycle', defaultKey: '' },
  { id: 'cycle_heck', category: 'reaction', labelEs: 'Ciclo Mizoroki–Heck', labelEn: 'Mizoroki–Heck cycle', defaultKey: '' },
  { id: 'plus', category: 'reaction', labelEs: 'Signo más (+)', labelEn: 'Plus sign (+)', defaultKey: '' },
  { id: 'bracket', category: 'reaction', labelEs: 'Corchetes [ ]', labelEn: 'Brackets [ ]', defaultKey: '' },

  // Atoms & groups
  { id: 'atom_C', category: 'atoms', labelEs: 'Átomo C (Carbono)', labelEn: 'Atom C (Carbon)', defaultKey: 'c' },
  { id: 'atom_H', category: 'atoms', labelEs: 'Átomo H (Hidrógeno)', labelEn: 'Atom H (Hydrogen)', defaultKey: 'h' },
  { id: 'atom_N', category: 'atoms', labelEs: 'Átomo N (Nitrógeno)', labelEn: 'Atom N (Nitrogen)', defaultKey: 'n' },
  { id: 'atom_O', category: 'atoms', labelEs: 'Átomo O (Oxígeno)', labelEn: 'Atom O (Oxygen)', defaultKey: 'o' },
  { id: 'atom_F', category: 'atoms', labelEs: 'Átomo F (Flúor)', labelEn: 'Atom F (Fluorine)', defaultKey: 'f' },
  { id: 'atom_S', category: 'atoms', labelEs: 'Átomo S (Azufre)', labelEn: 'Atom S (Sulfur)', defaultKey: 's' },
  { id: 'atom_P', category: 'atoms', labelEs: 'Átomo P (Fósforo)', labelEn: 'Atom P (Phosphorus)', defaultKey: 'p' },
  { id: 'atom_B', category: 'atoms', labelEs: 'Átomo B (Boro)', labelEn: 'Atom B (Boron)', defaultKey: 'b' },
  { id: 'atom_I', category: 'atoms', labelEs: 'Átomo I (Yodo)', labelEn: 'Atom I (Iodine)', defaultKey: 'i' },
  { id: 'atom_Cl', category: 'atoms', labelEs: 'Átomo Cl (Cloro)', labelEn: 'Atom Cl (Chlorine)', defaultKey: 'l' },
  { id: 'atom_Br', category: 'atoms', labelEs: 'Átomo Br (Bromo)', labelEn: 'Atom Br (Bromine)', defaultKey: 'r' },
  { id: 'atom_Si', category: 'atoms', labelEs: 'Átomo Si (Silicio)', labelEn: 'Atom Si (Silicon)', defaultKey: '' },
  { id: 'atom_OH', category: 'atoms', labelEs: 'Grupo –OH', labelEn: 'Group –OH', defaultKey: '' },
  { id: 'atom_NH2', category: 'atoms', labelEs: 'Grupo –NH₂', labelEn: 'Group –NH₂', defaultKey: '' },
  { id: 'atom_OMe', category: 'atoms', labelEs: 'Grupo –OMe', labelEn: 'Group –OMe', defaultKey: '' },
  { id: 'atom_COOH', category: 'atoms', labelEs: 'Grupo –COOH', labelEn: 'Group –COOH', defaultKey: '' },

  // Stereochemistry, orbitals & actions
  { id: 'mirror', category: 'extra', labelEs: 'Plano espejo (enantiómero)', labelEn: 'Mirror plane (enantiomer)', defaultKey: '' },
  { id: 'cip', category: 'extra', labelEs: 'Etiquetas CIP (R/S)', labelEn: 'CIP labels (R/S)', defaultKey: '' },
  { id: 'orbital_p', category: 'extra', labelEs: 'Orbital p', labelEn: 'p orbital', defaultKey: '' },
  { id: 'orbital_sp3', category: 'extra', labelEs: 'Orbital sp³', labelEn: 'sp³ orbital', defaultKey: '' },
  { id: 'lone_pair', category: 'extra', labelEs: 'Par solitario (··)', labelEn: 'Lone pair (··)', defaultKey: '' },
  { id: 'radical', category: 'extra', labelEs: 'Radical libre (•)', labelEn: 'Free radical (•)', defaultKey: '' },
  { id: 'action_clean', category: 'extra', labelEs: 'Limpiar / optimizar 2D', labelEn: 'Clean / optimize 2D', defaultKey: 'ctrl+shift+k' },
  { id: 'action_import', category: 'extra', labelEs: 'Importar estructura', labelEn: 'Import structure', defaultKey: 'ctrl+k' },
  { id: 'action_new_tab', category: 'extra', labelEs: 'Nueva pestaña', labelEn: 'New tab', defaultKey: '' },
  { id: 'action_toggle_left_panel', category: 'extra', labelEs: 'Mostrar / ocultar barra izquierda', labelEn: 'Toggle left sidebar', defaultKey: 'q' },
  { id: 'action_toggle_right_panel', category: 'extra', labelEs: 'Mostrar / ocultar barra derecha', labelEn: 'Toggle right sidebar', defaultKey: 'e' },
  { id: 'action_toggle_continuous', category: 'extra', labelEs: 'Alternar colocación continua (flechas/símbolos)', labelEn: 'Toggle continuous placement (arrows/symbols)', defaultKey: 'alt+c' },
];

export const DEFAULT_SHORTCUTS: Record<string, string> = Object.fromEntries(
  SHORTCUT_CATALOG.map((d) => [d.id, d.defaultKey]),
);

const MODIFIER_KEYS = new Set([
  'control',
  'shift',
  'alt',
  'meta',
  'os',
  'altgraph',
  'capslock',
  'numlock',
  'scrolllock',
]);

export function eventToShortcutCombo(e: KeyboardEvent): string | null {
  const raw = e.key.toLowerCase();
  if (MODIFIER_KEYS.has(raw)) return null;
  if (raw === 'escape' || raw === 'tab' || raw === 'enter' || raw === ' ' || raw === 'backspace' || raw === 'delete') {
    return null;
  }
  if (e.key.length !== 1) return null;

  const isAltGraph = typeof e.getModifierState === 'function' && e.getModifierState('AltGraph');
  const ctrl = e.ctrlKey || e.metaKey;
  const alt = e.altKey;
  const shift = e.shiftKey;

  if (raw === '?' && !ctrl && !alt) return null;

  const isAlphaNum = /^[a-z0-9]$/.test(raw);
  // On Spanish/ISO layouts, AltGr produces symbols like '[' and ']' with synthetic ctrl+alt flags
  const treatAsPlainSymbol = isAltGraph && !isAlphaNum;
  const includeCtrl = treatAsPlainSymbol ? false : ctrl;
  const includeAlt = treatAsPlainSymbol ? false : alt;
  const includeShift = shift && isAlphaNum;

  const parts: string[] = [];
  if (includeCtrl) parts.push('ctrl');
  if (includeAlt) parts.push('alt');
  if (includeShift) parts.push('shift');
  parts.push(raw);
  return parts.join('+');
}

export function rebindCustomShortcuts(
  customShortcuts: Record<string, string>,
  actionId: string,
  combo: string,
): Record<string, string> {
  const next: Record<string, string> = { ...customShortcuts };
  const prevCombo = next[actionId] !== undefined ? next[actionId] : (DEFAULT_SHORTCUTS[actionId] ?? '');
  if (combo) {
    // Swap with any other action currently using this combo instead of silently unbinding it
    for (const def of SHORTCUT_CATALOG) {
      if (def.id === actionId) continue;
      const cur = next[def.id] !== undefined ? next[def.id] : def.defaultKey;
      if (cur === combo) {
        if (prevCombo === def.defaultKey) delete next[def.id];
        else next[def.id] = prevCombo;
      }
    }
  }
  if (combo === (DEFAULT_SHORTCUTS[actionId] ?? '')) delete next[actionId];
  else next[actionId] = combo;
  return next;
}

export function formatShortcutCombo(combo: string): string {
  if (!combo) return '';
  return combo
    .split('+')
    .map((p) => {
      if (p === 'ctrl') return 'Ctrl';
      if (p === 'alt') return 'Alt';
      if (p === 'shift') return 'Shift';
      return p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1);
    })
    .join('+');
}
