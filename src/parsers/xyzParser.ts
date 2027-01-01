import type { Atom3D } from '../types.ts';
import { coords3DToMolfile } from '../chemistry/zmatrix.ts';

export function parseXyzTo3D(xyzText: string): Atom3D[] {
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
  return atoms3D;
}

export function parseXyzToMolfile(xyzText: string): string {
  return coords3DToMolfile(parseXyzTo3D(xyzText));
}
