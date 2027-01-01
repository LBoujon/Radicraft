import type { Atom3D } from '../types.ts';
import { ATOMIC_NUMBERS } from '../chemistry/elements.ts';
import { coords3DToMolfile } from '../chemistry/zmatrix.ts';

export function parsePdbToMolfile(pdbText: string): string {
  const atoms3D: Atom3D[] = [];
  for (const line of pdbText.split(/\r?\n/)) {
    if (!line.startsWith('ATOM  ') && !line.startsWith('HETATM')) continue;
    const x = parseFloat(line.slice(30, 38).trim());
    const y = parseFloat(line.slice(38, 46).trim());
    const z = parseFloat(line.slice(46, 54).trim());
    const rawEl = (line.slice(76, 78).trim() || line.slice(12, 16).trim()).replace(/[^A-Za-z]/g, '');
    const el = rawEl ? rawEl.charAt(0).toUpperCase() + rawEl.slice(1, 2).toLowerCase() : 'C';
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      atoms3D.push({ element: el in ATOMIC_NUMBERS ? el : el.charAt(0), x, y, z });
    }
  }
  if (!atoms3D.length) throw new Error('No se encontraron átomos en el archivo PDB.');
  return coords3DToMolfile(atoms3D);
}
