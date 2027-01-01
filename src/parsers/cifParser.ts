import type { Atom3D } from '../types.ts';
import { coords3DToMolfile } from '../chemistry/zmatrix.ts';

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
