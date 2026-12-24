import * as OCL from 'openchemlib';

export type Atom = {
  id: string;
  x: number;
  y: number;
  element: string;
  charge?: number;
  radical?: boolean;
  lonePair?: boolean;
  cip?: string;
};

export type Bond = {
  id: string;
  a: string;
  b: string;
  kind: string;
};

export type Note = {
  id: string;
  x: number;
  y: number;
  kind: 'arrow' | 'equilibrium' | 'retro' | 'plus' | 'bracket' | 'polymer' | 'text' | 'curved' | 'fishhook';
  text?: string;
  subscript?: string;
  cx?: number;
  cy?: number;
};

export type Drawing = {
  atoms: Atom[];
  bonds: Bond[];
  notes: Note[];
};

export type DocumentStyle = {
  id: string;
  name: string;
  font: string;
  labelSize: number;
  bondWidth: number;
  doubleGap: number;
  cpk: boolean;
  darkCanvas: boolean;
  transparent: boolean;
  pngResolution: 1 | 300 | 600;
  showMethyl: boolean;
};

export type Atom3D = {
  element: string;
  x: number;
  y: number;
  z: number;
};

export const ATOMIC_NUMBERS: Record<string, number> = {
  H: 1, B: 5, C: 6, N: 7, O: 8, F: 9, Si: 14, P: 15, S: 16, Cl: 17, Br: 35, I: 53,
};

export const STANDARD_ATOMIC_WEIGHT: Record<string, number> = {
  H: 1.008, B: 10.81, C: 12.011, N: 14.007, O: 15.999, F: 18.998,
  Si: 28.085, P: 30.974, S: 32.06, Cl: 35.45, Br: 79.904, I: 126.904,
};

// Cordero et al. (Dalton Trans., 2008, 2832) covalent radii in Angstroms
export const COVALENT_RADII: Record<string, number> = {
  H: 0.31, B: 0.84, C: 0.76, N: 0.71, O: 0.66, F: 0.57,
  Si: 1.11, P: 1.07, S: 1.05, Cl: 1.02, Br: 1.20, I: 1.39,
};

export const CPK_COLORS: Record<string, string> = {
  C: '#333b48', H: '#d8dee9', N: '#3b66d4', O: '#d94848', F: '#4fb85e',
  Cl: '#2d9b63', Br: '#9e4c32', I: '#7653a8', S: '#d4b235', P: '#d4822a',
  B: '#e08989', Si: '#c29c78',
};

// Abbreviation expansion templates (relative coordinates at ~40px bond length, anchored at attachment point)
export const GROUP_DEFINITIONS: Record<string, {
  label: string;
  formulaDelta: Record<string, number>;
  smiles: string;
}> = {
  'OH': { label: 'OH', formulaDelta: { O: 1, H: 1 }, smiles: 'O' },
  'NH2': { label: 'NH₂', formulaDelta: { N: 1, H: 2 }, smiles: 'N' },
  'OMe': { label: 'OMe', formulaDelta: { C: 1, H: 3, O: 1 }, smiles: 'OC' },
  'OEt': { label: 'OEt', formulaDelta: { C: 2, H: 5, O: 1 }, smiles: 'OCC' },
  'NO2': { label: 'NO₂', formulaDelta: { N: 1, O: 2 }, smiles: '[N+](=O)[O-]' },
  'COOH': { label: 'COOH', formulaDelta: { C: 1, H: 1, O: 2 }, smiles: 'C(=O)O' },
  'COOMe': { label: 'COOMe', formulaDelta: { C: 2, H: 3, O: 2 }, smiles: 'C(=O)OC' },
  'CF3': { label: 'CF₃', formulaDelta: { C: 1, F: 3 }, smiles: 'C(F)(F)F' },
  'CN': { label: 'CN', formulaDelta: { C: 1, N: 1 }, smiles: 'C#N' },
  'Ph': { label: 'Ph', formulaDelta: { C: 6, H: 5 }, smiles: 'c1ccccc1' },
  'Ac': { label: 'Ac', formulaDelta: { C: 2, H: 3, O: 1 }, smiles: 'C(=O)C' },
  'Me': { label: 'Me', formulaDelta: { C: 1, H: 3 }, smiles: 'C' },
  'Et': { label: 'Et', formulaDelta: { C: 2, H: 5 }, smiles: 'CC' },
  'iPr': { label: 'iPr', formulaDelta: { C: 3, H: 7 }, smiles: 'C(C)C' },
  'tBu': { label: 'tBu', formulaDelta: { C: 4, H: 9 }, smiles: 'C(C)(C)C' },
  'Boc': { label: 'Boc', formulaDelta: { C: 5, H: 9, O: 2 }, smiles: 'C(=O)OC(C)(C)C' },
  'SO2Me': { label: 'SO₂Me', formulaDelta: { S: 1, O: 2, C: 1, H: 3 }, smiles: 'S(=O)(=O)C' },
};

export function normalizeGroupKey(raw: string): string {
  const subToAscii: Record<string, string> = {
    '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
    '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  };
  return raw.replace(/^[–—-]\s*/, '').replace(/[₀-₉]/g, (c) => subToAscii[c] ?? c).trim();
}

export function calcElementalAnalysis(counts: Record<string, number>): {
  text: string;
  entries: Array<{ element: string; percent: number }>;
} {
  let total = 0;
  for (const [el, n] of Object.entries(counts)) {
    if (n > 0) total += (STANDARD_ATOMIC_WEIGHT[el] ?? 0) * n;
  }
  if (total <= 0) return { text: '—', entries: [] };
  const order = ['C', 'H', ...Object.keys(counts).filter((e) => e !== 'C' && e !== 'H').sort()];
  const entries = order
    .filter((el) => (counts[el] ?? 0) > 0 && STANDARD_ATOMIC_WEIGHT[el])
    .map((el) => ({
      element: el,
      percent: ((STANDARD_ATOMIC_WEIGHT[el] * counts[el]) / total) * 100,
    }));
  const text = entries.map((e) => `${e.element}, ${e.percent.toFixed(2)}%`).join('; ');
  return { text, entries };
}

export function calcPhysChemProperties(molecule: object | null): {
  cLogP?: number;
  tpsa?: number;
  hbd?: number;
  hba?: number;
  rotatableBonds?: number;
} {
  if (!molecule) return {};
  try {
    const MP = Reflect.get(OCL, 'MoleculeProperties');
    if (typeof MP !== 'function') return {};
    const props = new (MP as new (m: object) => Record<string, unknown>)(molecule);
    const num = (key: string) => {
      const v = Reflect.get(props, key);
      return typeof v === 'number' && Number.isFinite(v) ? v : undefined;
    };
    return {
      cLogP: num('logP'),
      tpsa: num('polarSurfaceArea'),
      hbd: num('donorCount'),
      hba: num('acceptorCount'),
      rotatableBonds: num('rotatableBondCount'),
    };
  } catch {
    return {};
  }
}

export function buildGaussianCom(atoms3D: Atom3D[], totalCharge = 0, title = 'Molecula Studio 3D'): string {
  const totalElectrons = atoms3D.reduce((sum, a) => sum + (ATOMIC_NUMBERS[a.element] ?? 6), 0) - totalCharge;
  const multiplicity = totalElectrons % 2 === 0 ? 1 : 2;
  const coords = atoms3D
    .map((a) => ` ${a.element.padEnd(2)}  ${a.x.toFixed(6).padStart(12)}  ${a.y.toFixed(6).padStart(12)}  ${a.z.toFixed(6).padStart(12)}`)
    .join('\n');
  return `#p B3LYP/6-311G(d,p) Opt\n\n${title}\n\n${totalCharge} ${multiplicity}\n${coords}\n\n`;
}

// Convert 3D coordinates + elements to a MOL V2000 string by inferring covalent bonds
function coords3DToMolfile(atoms3D: Atom3D[]): string {
  const heavyIndices: number[] = [];
  atoms3D.forEach((a, idx) => {
    if (a.element !== 'H') heavyIndices.push(idx);
  });
  const keepIndices = heavyIndices.length > 0 ? heavyIndices : atoms3D.map((_, i) => i);
  const kept = keepIndices.map((i) => atoms3D[i]);
  const bonds: Array<[number, number, number]> = [];
  for (let i = 0; i < kept.length; i += 1) {
    for (let j = i + 1; j < kept.length; j += 1) {
      const a = kept[i], b = kept[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      const rSum = (COVALENT_RADII[a.element] ?? 0.77) + (COVALENT_RADII[b.element] ?? 0.77);
      if (dist > 0.4 && dist <= rSum + 0.42) {
        // Rough double/triple heuristic for C-C, C-O, C-N
        let order = 1;
        const pair = [a.element, b.element].sort().join('-');
        if (pair === 'C-C' && dist < 1.24) order = 3;
        else if (pair === 'C-N' && dist < 1.20) order = 3;
        else if (pair === 'C-O' && dist < 1.27) order = 2;
        else if (pair === 'C-C' && dist < 1.38) order = 2;
        else if (pair === 'C-N' && dist < 1.34) order = 2;
        else if (pair === 'N-O' && dist < 1.28) order = 2;
        else if (pair === 'O-S' && dist < 1.50) order = 2;
        bonds.push([i + 1, j + 1, order]);
      }
    }
  }
  const lines = [
    'Imported 3D',
    '  Molecula Studio',
    '',
    `${String(kept.length).padStart(3)}${String(bonds.length).padStart(3)}  0  0  0  0            999 V2000`,
  ];
  kept.forEach((a) => {
    lines.push(
      `${a.x.toFixed(4).padStart(10)}${a.y.toFixed(4).padStart(10)}${a.z.toFixed(4).padStart(10)} ${a.element.padEnd(3)} 0  0  0  0  0  0  0  0  0  0  0  0`,
    );
  });
  bonds.forEach(([i, j, order]) => {
    lines.push(`${String(i).padStart(3)}${String(j).padStart(3)}${String(order).padStart(3)}  0  0  0  0`);
  });
  return `${lines.join('\n')}\nM  END\n`;
}

export function parseXyzToMolfile(xyzText: string): string {
  const lines = xyzText.trim().split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length < 3) throw new Error('Archivo XYZ demasiado corto.');
  const declared = parseInt(lines[0], 10);
  const startIdx = Number.isInteger(declared) ? 2 : 0;
  const atoms3D: Atom3D[] = [];
  for (let i = startIdx; i < lines.length; i += 1) {
    const parts = lines[i].split(/\s+/);
    if (parts.length < 4) continue;
    const el = parts[0].replace(/[^A-Za-z]/g, '');
    const x = parseFloat(parts[1]), y = parseFloat(parts[2]), z = parseFloat(parts[3]);
    if (el && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      atoms3D.push({ element: el.charAt(0).toUpperCase() + el.slice(1).toLowerCase(), x, y, z });
    }
  }
  if (!atoms3D.length) throw new Error('No se encontraron coordenadas atómicas en el XYZ.');
  return coords3DToMolfile(atoms3D);
}

function cleanCifNumber(token: string): number {
  return parseFloat(token.replace(/\([^)]*\)/g, ''));
}

export function parseCifToMolfile(cifText: string): string {
  const lines = cifText.split(/\r?\n/);
  let a = 10, b = 10, c = 10, alpha = 90, beta = 90, gamma = 90;
  for (const raw of lines) {
    const line = raw.trim();
    const m = line.match(/^(_cell_length_[abc]|_cell_angle_(?:alpha|beta|gamma))\s+(\S+)/);
    if (m) {
      const val = cleanCifNumber(m[2]);
      if (Number.isFinite(val)) {
        if (m[1] === '_cell_length_a') a = val;
        if (m[1] === '_cell_length_b') b = val;
        if (m[1] === '_cell_length_c') c = val;
        if (m[1] === '_cell_angle_alpha') alpha = val;
        if (m[1] === '_cell_angle_beta') beta = val;
        if (m[1] === '_cell_angle_gamma') gamma = val;
      }
    }
  }
  const ar = (alpha * Math.PI) / 180, br = (beta * Math.PI) / 180, gr = (gamma * Math.PI) / 180;
  const cosA = Math.cos(ar), cosB = Math.cos(br), cosG = Math.cos(gr), sinG = Math.sin(gr) || 1;
  const volFactor = Math.sqrt(Math.max(1e-6, 1 - cosA * cosA - cosB * cosB - cosG * cosG + 2 * cosA * cosB * cosG));

  const atoms3D: Atom3D[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].trim() !== 'loop_') continue;
    const cols: string[] = [];
    let j = i + 1;
    while (j < lines.length && lines[j].trim().startsWith('_')) {
      cols.push(lines[j].trim());
      j += 1;
    }
    const ix = cols.indexOf('_atom_site_fract_x');
    const iy = cols.indexOf('_atom_site_fract_y');
    const iz = cols.indexOf('_atom_site_fract_z');
    if (ix === -1 || iy === -1 || iz === -1) continue;
    const itype = cols.indexOf('_atom_site_type_symbol');
    const ilabel = cols.indexOf('_atom_site_label');
    while (j < lines.length) {
      const row = lines[j].trim();
      if (!row || row.startsWith('loop_') || row.startsWith('_') || row.startsWith('data_') || row.startsWith('#')) break;
      const parts = row.split(/\s+/);
      if (parts.length > Math.max(ix, iy, iz)) {
        const rawEl = parts[itype !== -1 ? itype : ilabel] ?? 'C';
        const elMatch = rawEl.match(/^([A-Z][a-z]?)/);
        const fx = cleanCifNumber(parts[ix]), fy = cleanCifNumber(parts[iy]), fz = cleanCifNumber(parts[iz]);
        if (elMatch && Number.isFinite(fx) && Number.isFinite(fy) && Number.isFinite(fz)) {
          const x = a * fx + b * cosG * fy + c * cosB * fz;
          const y = b * sinG * fy + (c * (cosA - cosB * cosG) / sinG) * fz;
          const z = (c * volFactor / sinG) * fz;
          atoms3D.push({ element: elMatch[1], x, y, z });
        }
      }
      j += 1;
    }
    if (atoms3D.length) break;
  }
  if (!atoms3D.length) throw new Error('No se encontraron sitios atómicos fraccionarios en el CIF.');
  return coords3DToMolfile(atoms3D);
}

// Basic ChemDraw CDXML export and import
export function exportCdxml(drawing: Drawing): string {
  const idMap = new Map<string, number>();
  let nextId = 10;
  drawing.atoms.forEach((a) => { idMap.set(a.id, nextId); nextId += 1; });
  const scale = 14.4 / 40; // ACS 1996 14.4 pt bond length
  const nodesXml = drawing.atoms.map((a) => {
    const cid = idMap.get(a.id)!;
    const x = (a.x * scale).toFixed(2), y = (a.y * scale).toFixed(2);
    const z = ATOMIC_NUMBERS[a.element];
    const elAttr = a.element !== 'C' && z ? ` Element="${z}"` : '';
    const chargeAttr = a.charge ? ` Charge="${a.charge}"` : '';
    const labelXml = a.element !== 'C'
      ? `<t p="${x} ${y}" Justification="Center"><s font="3" size="10" face="96">${a.element.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</s></t>`
      : '';
    return `      <n id="${cid}" p="${x} ${y}"${elAttr}${chargeAttr}>${labelXml}</n>`;
  }).join('\n');
  const bondsXml = drawing.bonds.map((b) => {
    const bid = nextId; nextId += 1;
    const begin = idMap.get(b.a), end = idMap.get(b.b);
    if (!begin || !end) return '';
    const orderAttr = b.kind === 'double' ? ' Order="2"' : b.kind === 'triple' ? ' Order="3"' : b.kind === 'aromatic' ? ' Order="1.5"' : '';
    const dispAttr = b.kind === 'wedge' ? ' Display="WedgeBegin"' : b.kind === 'hash' ? ' Display="WedgedHashBegin"' : b.kind === 'wavy' ? ' Display="Wavy"' : '';
    return `      <b id="${bid}" B="${begin}" E="${end}"${orderAttr}${dispAttr}/>`;
  }).filter(Boolean).join('\n');

  return `<?xml version="1.0" encoding="UTF-8" ?>
<!DOCTYPE CDXML SYSTEM "http://www.cambridgesoft.com/xml/cdxml.dtd" >
<CDXML CreationProgram="Molecula Studio" BondLength="14.40" LineWidth="0.60">
  <page id="1" BoundingBox="0 0 540 720">
    <fragment id="2">
${nodesXml}
${bondsXml}
    </fragment>
  </page>
</CDXML>
`;
}

export function parseCdxml(xmlText: string): Drawing {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('Archivo CDXML inválido.');
  const zToEl: Record<number, string> = {};
  Object.entries(ATOMIC_NUMBERS).forEach(([el, z]) => { zToEl[z] = el; });
  const scale = 40 / 14.4;
  const rawNodes = Array.from(doc.querySelectorAll('n'));
  if (!rawNodes.length) throw new Error('No se encontraron átomos en el archivo CDXML.');
  const idMap = new Map<string, string>();
  const coords = rawNodes.map((n) => {
    const [xs, ys] = (n.getAttribute('p') ?? '0 0').trim().split(/\s+/);
    return { x: parseFloat(xs) || 0, y: parseFloat(ys) || 0 };
  });
  const cx = coords.reduce((s, p) => s + p.x, 0) / coords.length;
  const cy = coords.reduce((s, p) => s + p.y, 0) / coords.length;
  const atoms: Atom[] = rawNodes.map((n, i) => {
    const cid = n.getAttribute('id') ?? String(i);
    const nid = `cdx_${i}_${Math.random().toString(36).slice(2, 6)}`;
    idMap.set(cid, nid);
    const z = parseInt(n.getAttribute('Element') ?? '', 10);
    const textEl = n.querySelector('t')?.textContent?.trim();
    const element = Number.isInteger(z) && zToEl[z] ? zToEl[z] : textEl || 'C';
    const charge = parseInt(n.getAttribute('Charge') ?? '0', 10) || undefined;
    return {
      id: nid,
      x: 450 + (coords[i].x - cx) * scale,
      y: 270 + (coords[i].y - cy) * scale,
      element,
      ...(charge ? { charge } : {}),
    };
  });
  const bonds: Bond[] = Array.from(doc.querySelectorAll('b')).flatMap((b, i) => {
    const a = idMap.get(b.getAttribute('B') ?? '');
    const end = idMap.get(b.getAttribute('E') ?? '');
    if (!a || !end) return [];
    const order = b.getAttribute('Order');
    const disp = b.getAttribute('Display') ?? '';
    let kind = 'single';
    if (disp.includes('Wedge') && disp.includes('Hash')) kind = 'hash';
    else if (disp.includes('Wedge')) kind = 'wedge';
    else if (disp.includes('Wavy')) kind = 'wavy';
    else if (order === '2') kind = 'double';
    else if (order === '3') kind = 'triple';
    else if (order === '1.5') kind = 'aromatic';
    return [{ id: `cdxb_${i}_${Math.random().toString(36).slice(2, 6)}`, a, b: end, kind }];
  });
  return { atoms, bonds, notes: [] };
}

function hexToRgbPdf(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

// Pure-TypeScript Vector PDF 1.4 generator tightly cropped to the drawing
export function generateVectorPdf(drawing: Drawing, style: DocumentStyle, cpkMode: boolean): Uint8Array {
  const atomMap = new Map(drawing.atoms.map((a) => [a.id, a]));
  const xs = [...drawing.atoms.map((a) => a.x), ...drawing.notes.map((n) => n.x)];
  const ys = [...drawing.atoms.map((a) => a.y), ...drawing.notes.map((n) => n.y)];
  const pad = 34;
  const minX = (xs.length ? Math.min(...xs) : 0) - pad;
  const maxX = (xs.length ? Math.max(...xs) : 200) + pad;
  const minY = (ys.length ? Math.min(...ys) : 0) - pad;
  const maxY = (ys.length ? Math.max(...ys) : 120) + pad;
  const scale = 0.6; // crisp publication scale (~24pt per 40px bond)
  const W = Math.max(60, (maxX - minX) * scale);
  const H = Math.max(60, (maxY - minY) * scale);
  const tx = (x: number) => ((x - minX) * scale).toFixed(2);
  const ty = (y: number) => (H - (y - minY) * scale).toFixed(2);

  const ops: string[] = [];
  if (style.darkCanvas && !style.transparent) {
    ops.push(`${hexToRgbPdf('#20222c')} rg 0 0 ${W.toFixed(2)} ${H.toFixed(2)} re f`);
  }
  const strokeHex = style.darkCanvas ? '#e8edf5' : '#000000';
  ops.push(`1 J 1 j ${(style.bondWidth * scale).toFixed(2)} w ${hexToRgbPdf(strokeHex)} RG ${hexToRgbPdf(strokeHex)} rg`);

  const labelPad = (atom: Atom) => {
    const isTermMe = style.showMethyl && atom.element === 'C' && drawing.bonds.filter((b) => b.a === atom.id || b.b === atom.id).length === 1;
    if (atom.element === 'C' && !isTermMe && !atom.charge && !atom.radical && !atom.lonePair) return 0;
    const label = isTermMe ? 'CH3' : atom.element;
    return Math.max(10, Math.min(24, label.length * 6.5 + 4));
  };

  for (const bond of drawing.bonds) {
    const a = atomMap.get(bond.a), b = atomMap.get(bond.b);
    if (!a || !b) continue;
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const ax = a.x + ux * labelPad(a), ay = a.y + uy * labelPad(a);
    const bx = b.x - ux * labelPad(b), by = b.y - uy * labelPad(b);
    const gap = Math.max(2.5, len * style.doubleGap * 0.004);
    const ox = -uy * gap, oy = ux * gap;
    if (bond.kind === 'wedge') {
      ops.push(`${tx(a.x)} ${ty(a.y)} m ${tx(b.x + ox * 1.6)} ${ty(b.y + oy * 1.6)} l ${tx(b.x - ox * 1.6)} ${ty(b.y - oy * 1.6)} l h f`);
    } else if (bond.kind === 'hash') {
      for (let k = 1; k <= 5; k += 1) {
        const f = k / 5;
        const mx = a.x + dx * f, my = a.y + dy * f;
        ops.push(`${tx(mx + ox * 1.5 * f)} ${ty(my + oy * 1.5 * f)} m ${tx(mx - ox * 1.5 * f)} ${ty(my - oy * 1.5 * f)} l S`);
      }
    } else {
      ops.push(`${tx(ax)} ${ty(ay)} m ${tx(bx)} ${ty(by)} l S`);
      if (bond.kind === 'double') {
        const inset = len * 0.14;
        ops.push(`${tx(ax + ox + ux * inset)} ${ty(ay + oy + uy * inset)} m ${tx(bx + ox - ux * inset)} ${ty(by + oy - uy * inset)} l S`);
      } else if (bond.kind === 'triple') {
        ops.push(`${tx(ax + ox)} ${ty(ay + oy)} m ${tx(bx + ox)} ${ty(by + oy)} l S`);
        ops.push(`${tx(ax - ox)} ${ty(ay - oy)} m ${tx(bx - ox)} ${ty(by - oy)} l S`);
      }
    }
  }

  const fontSize = Math.max(7, style.labelSize * scale);
  const pdfSafe = (s: string) => s
    .replace(/[₀-₉]/g, (c) => String('₀₁₂₃₄₅₆₇₈₉'.indexOf(c)))
    .replace(/[–—−]/g, '-')
    .replace(/[()\\]/g, (c) => `\\${c}`)
    .replace(/[^\x20-\x7E]/g, '');

  for (const atom of drawing.atoms) {
    const isTermMe = style.showMethyl && atom.element === 'C' && drawing.bonds.filter((b) => b.a === atom.id || b.b === atom.id).length === 1;
    if (atom.element === 'C' && !isTermMe && !atom.charge) continue;
    const text = pdfSafe(isTermMe ? 'CH3' : atom.element);
    const fillHex = (style.cpk || cpkMode) ? (CPK_COLORS[atom.element] ?? strokeHex) : strokeHex;
    const estW = text.length * fontSize * 0.56;
    const xPt = (atom.x - minX) * scale - estW / 2;
    const yPt = H - (atom.y - minY) * scale - fontSize * 0.35;
    ops.push(`BT /F1 ${fontSize.toFixed(1)} Tf ${hexToRgbPdf(fillHex)} rg ${xPt.toFixed(2)} ${yPt.toFixed(2)} Td (${text}) Tj ET`);
  }

  for (const note of drawing.notes) {
    if (note.kind === 'text' && note.text) {
      const text = pdfSafe(note.text);
      const xPt = (note.x - minX) * scale;
      const yPt = H - (note.y - minY) * scale;
      ops.push(`BT /F1 ${(fontSize * 0.9).toFixed(1)} Tf ${hexToRgbPdf(strokeHex)} rg ${xPt.toFixed(2)} ${yPt.toFixed(2)} Td (${text}) Tj ET`);
    }
  }

  const stream = ops.join('\n');
  const fontName = style.font.includes('Times') ? 'Times-Bold' : 'Helvetica-Bold';
  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W.toFixed(2)} ${H.toFixed(2)}] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`,
    `4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /${fontName} >>\nendobj\n`,
    `5 0 obj\n<< /Length ${stream.length} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) {
    pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return new TextEncoder().encode(pdf);
}
