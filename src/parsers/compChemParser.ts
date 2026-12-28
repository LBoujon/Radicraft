import type { Atom3D } from '../types';
import { Z_TO_ELEMENT } from '../chemistry/elements';

/**
 * Extracts the final Cartesian geometry from a Gaussian (.com/.gjf)
 * or ORCA (.inp) file.
 */
export function parseCompChemOutputTo3D(text: string): Atom3D[] {
  const lines = text.split(/\r?\n/);

  // 1. Try ORCA output: last "CARTESIAN COORDINATES (ANGSTROEM)" block
  let lastOrcaBlock: Atom3D[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].includes('CARTESIAN COORDINATES (ANGSTROEM)')) {
      const block: Atom3D[] = [];
      let j = i + 2;
      while (j < lines.length) {
        const row = lines[j].trim();
        if (!row || row.startsWith('-')) break;
        const parts = row.split(/\s+/);
        if (parts.length >= 4) {
          const el = parts[0].replace(/[^A-Za-z]/g, '');
          const x = parseFloat(parts[1]), y = parseFloat(parts[2]), z = parseFloat(parts[3]);
          if (el && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
            block.push({ element: el, x, y, z });
          }
        }
        j += 1;
      }
      if (block.length) lastOrcaBlock = block;
    }
  }
  if (lastOrcaBlock.length) return lastOrcaBlock;

  // 2. Try Gaussian output: last "Standard orientation:" or "Input orientation:"
  let lastGaussBlock: Atom3D[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].includes('Standard orientation:') || lines[i].includes('Input orientation:')) {
      const block: Atom3D[] = [];
      let j = i + 5;
      while (j < lines.length) {
        const row = lines[j].trim();
        if (!row || row.startsWith('---')) break;
        const parts = row.split(/\s+/);
        if (parts.length >= 6) {
          const zNum = parseInt(parts[1], 10);
          const x = parseFloat(parts[3]), y = parseFloat(parts[4]), z = parseFloat(parts[5]);
          const el = Z_TO_ELEMENT[zNum];
          if (el && Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
            block.push({ element: el, x, y, z });
          }
        }
        j += 1;
      }
      if (block.length) lastGaussBlock = block;
    }
  }
  if (lastGaussBlock.length) return lastGaussBlock;

  // 3. Fallback: Gaussian .com/.gjf or ORCA .inp coordinate lines
  const fallback: Atom3D[] = [];
  for (const raw of lines) {
    const parts = raw.trim().split(/\s+/);
    if (parts.length === 4 && /^[A-Z][a-z]?$/.test(parts[0])) {
      const x = parseFloat(parts[1]), y = parseFloat(parts[2]), z = parseFloat(parts[3]);
      if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
        fallback.push({ element: parts[0], x, y, z });
      }
    }
  }
  if (fallback.length) return fallback;
  throw new Error('No se encontraron coordenadas 3D en el archivo de Gaussian/ORCA.');
}
