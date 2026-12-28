import type { Atom3D } from '../types';
import { Z_TO_ELEMENT } from '../chemistry/elements';

/**
 * Extracts the final Cartesian geometry from a Gaussian (.log/.out/.com/.gjf)
 * or ORCA (.out/.inp) file.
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

export type NmrShieldingEntry = {
  atomIndex: number;
  element: string;
  isotropic: number;
  anisotropy?: number;
};

export type VibrationalModeEntry = {
  freq: number;
  intensity: number;
  displacements?: Array<[number, number, number]>;
};

export type CompChemOutputAnalysis = {
  program: 'Gaussian' | 'ORCA' | 'CompChem';
  converged?: boolean;
  scfEnergyHartree?: number;
  zpeHartree?: number;
  gibbsHartree?: number;
  homoLumoGapEv?: number;
  imaginaryCount: number;
  atoms3D?: Atom3D[];
  frequencies: VibrationalModeEntry[];
  tddftStates: Array<{ label: string; energyEv: number; nm: number; osc: number }>;
  nmrShieldings: NmrShieldingEntry[];
};

export function parseCompChemOutputAnalysis(content: string): CompChemOutputAnalysis {
  const isOrca = /\* O   R   C   A \*|ORCA TERMINATED NORMALLY|FINAL SINGLE POINT ENERGY/i.test(content);
  const isGaussian = /Gaussian,\s*Inc|SCF Done:|Normal termination of Gaussian/i.test(content);
  const program: CompChemOutputAnalysis['program'] = isOrca ? 'ORCA' : isGaussian ? 'Gaussian' : 'CompChem';

  let atoms3D: Atom3D[] | undefined;
  try {
    const parsed3d = parseCompChemOutputTo3D(content);
    if (parsed3d.length > 0) atoms3D = parsed3d;
  } catch { /* optional 3D geometry */ }

  let converged: boolean | undefined;
  if (/Normal termination of Gaussian|ORCA TERMINATED NORMALLY/i.test(content)) converged = true;
  else if (/Error termination|ORCA finished by error/i.test(content)) converged = false;

  let scfEnergyHartree: number | undefined;
  if (isOrca) {
    const matches = [...content.matchAll(/FINAL SINGLE POINT ENERGY\s+(-?\d+\.\d+)/g)];
    if (matches.length) scfEnergyHartree = Number(matches[matches.length - 1][1]);
  }
  if (scfEnergyHartree === undefined) {
    const matches = [...content.matchAll(/SCF Done:\s+E\([^)]+\)\s*=\s*(-?\d+\.\d+)/g)];
    if (matches.length) scfEnergyHartree = Number(matches[matches.length - 1][1]);
  }

  let zpeHartree: number | undefined;
  let gibbsHartree: number | undefined;
  const gGibbs = content.match(/Sum of electronic and thermal Free Energies=\s*(-?\d+\.\d+)/);
  if (gGibbs) gibbsHartree = Number(gGibbs[1]);
  const oGibbs = content.match(/Final Gibbs free energy\s*\.+\s*(-?\d+\.\d+)/i);
  if (oGibbs) gibbsHartree = Number(oGibbs[1]);
  const gZpe = content.match(/Sum of electronic and zero-point Energies=\s*(-?\d+\.\d+)/);
  if (gZpe) zpeHartree = Number(gZpe[1]);
  const oZpe = content.match(/Zero point energy\s*\.+\s*(-?\d+\.\d+)/i);
  if (oZpe) zpeHartree = Number(oZpe[1]);

  // HOMO-LUMO gap (Gaussian Alpha occ / virt from the final SCF block)
  let homoLumoGapEv: number | undefined;
  const occMatches = [...content.matchAll(/Alpha\s+occ\.\s+eigenvalues\s+--\s+([^\n]+)/g)];
  if (occMatches.length) {
    const lastOcc = occMatches[occMatches.length - 1];
    const lastOccEnd = (lastOcc.index ?? 0) + lastOcc[0].length;
    const nextVirt = content.slice(lastOccEnd).match(/Alpha\s+virt\.\s+eigenvalues\s+--\s+([^\n]+)/);
    if (nextVirt) {
      const lastOccNums = (lastOcc[1].match(/-?\d+\.\d+/g) ?? []).map(Number);
      const firstVirtNums = (nextVirt[1].match(/-?\d+\.\d+/g) ?? []).map(Number);
      if (lastOccNums.length && firstVirtNums.length) {
        const gapEh = firstVirtNums[0] - lastOccNums[lastOccNums.length - 1];
        if (gapEh > 0 && gapEh < 2) homoLumoGapEv = gapEh * 27.211386;
      }
    }
  }

  // Frequencies + IR intensities + 3D normal-mode displacement vectors
  const frequencies: VibrationalModeEntry[] = [];
  if (isGaussian) {
    const lines = content.split(/\r?\n/);
    for (let i = 0; i < lines.length; i += 1) {
      if (/^\s*Frequencies --/.test(lines[i])) {
        const fs = lines[i].replace(/^\s*Frequencies --/, '').trim().split(/\s+/).map(Number).filter(Number.isFinite);
        let ints: number[] = [];
        let atomHeaderRow = -1;
        for (let k = i + 1; k < Math.min(lines.length, i + 10); k += 1) {
          if (/^\s*IR Inten\s+--/.test(lines[k])) {
            ints = lines[k].replace(/^\s*IR Inten\s+--/, '').trim().split(/\s+/).map(Number).filter(Number.isFinite);
          } else if (/^\s*Atom\s+AN\s+X\s+Y\s+Z/.test(lines[k])) {
            atomHeaderRow = k;
            break;
          }
        }
        const dispPerCol: Array<Array<[number, number, number]>> = fs.map(() => []);
        if (atomHeaderRow !== -1) {
          let r = atomHeaderRow + 1;
          while (r < lines.length) {
            const parts = lines[r].trim().split(/\s+/);
            if (parts.length < 2 + fs.length * 3 || !/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) break;
            for (let c = 0; c < fs.length; c += 1) {
              const dx = Number(parts[2 + c * 3]);
              const dy = Number(parts[3 + c * 3]);
              const dz = Number(parts[4 + c * 3]);
              if (Number.isFinite(dx) && Number.isFinite(dy) && Number.isFinite(dz)) {
                dispPerCol[c].push([dx, dy, dz]);
              }
            }
            r += 1;
          }
        }
        fs.forEach((f, idx) =>
          frequencies.push({
            freq: f,
            intensity: ints[idx] ?? 10,
            ...(dispPerCol[idx]?.length ? { displacements: dispPerCol[idx] } : {}),
          }),
        );
      }
    }
  } else if (isOrca) {
    // Parse all vibrational frequencies (including imaginary modes < 0 which ORCA omits from IR SPECTRUM)
    const allOrcaModes: Array<{ modeIdx: number; freq: number; intensity: number; displacements?: Array<[number, number, number]> }> = [];
    const vibBlock = content.match(/VIBRATIONAL FREQUENCIES[\s\S]*?-+\s*\n([\s\S]*?)\n\s*\n/);
    if (vibBlock) {
      for (const line of vibBlock[1].split(/\r?\n/)) {
        const m = line.match(/^\s*(\d+):\s+(-?\d+\.\d+)\s+cm\*\*-1/);
        if (m) {
          const idx = Number(m[1]);
          const fq = Number(m[2]);
          if (Math.abs(fq) > 0.5) allOrcaModes.push({ modeIdx: idx, freq: fq, intensity: fq < 0 ? 0 : 8 });
        }
      }
    }
    const irBlock = content.match(/IR SPECTRUM[\s\S]*?-+\s*\n([\s\S]*?)(?:\n\s*\n|The first frequency)/);
    if (irBlock) {
      for (const line of irBlock[1].split(/\r?\n/)) {
        // ORCA 5/6 IR SPECTRUM lines: "  6:   412.34   0.00123   24.56  ..."
        const m = line.match(/^\s*(\d+):\s+(-?\d+\.\d+)\s+(?:\d+\.\d+\s+)?(\d+\.\d+)/);
        if (m) {
          const mIdx = Number(m[1]);
          const fq = Number(m[2]);
          const inten = Number(m[3]);
          const existing = allOrcaModes.find((x) => x.modeIdx === mIdx || Math.abs(x.freq - fq) < 0.15);
          if (existing) existing.intensity = inten;
          else allOrcaModes.push({ modeIdx: mIdx, freq: fq, intensity: inten });
        }
      }
    }
    // Parse ORCA NORMAL MODES matrix if present
    const nmMatch = content.match(/NORMAL MODES[\s\S]*?these modes are the cartesian displacements[\s\S]*?\n\s*\n([\s\S]*?)\n\s*\n(?:-|[A-Z])/i);
    if (nmMatch && atoms3D && atoms3D.length > 0) {
      const nAtoms = atoms3D.length;
      const modeCols = new Map<number, number[]>();
      const nmLines = nmMatch[1].split(/\r?\n/);
      let curColIds: number[] = [];
      for (const raw of nmLines) {
        const trim = raw.trim();
        if (!trim) continue;
        const toks = trim.split(/\s+/);
        if (toks.every((t) => /^\d+$/.test(t))) {
          curColIds = toks.map(Number);
          curColIds.forEach((cid) => { if (!modeCols.has(cid)) modeCols.set(cid, []); });
        } else if (curColIds.length > 0 && /^\d+$/.test(toks[0]) && toks.length >= 1 + curColIds.length) {
          const rowIdx = Number(toks[0]);
          for (let c = 0; c < curColIds.length; c += 1) {
            const arr = modeCols.get(curColIds[c]);
            if (arr) arr[rowIdx] = Number(toks[1 + c]);
          }
        }
      }
      for (const m of allOrcaModes) {
        const flat = modeCols.get(m.modeIdx);
        if (flat && flat.length >= nAtoms * 3) {
          const vecs: Array<[number, number, number]> = [];
          for (let a = 0; a < nAtoms; a += 1) {
            vecs.push([flat[a * 3] ?? 0, flat[a * 3 + 1] ?? 0, flat[a * 3 + 2] ?? 0]);
          }
          m.displacements = vecs;
        }
      }
    }
    allOrcaModes.forEach((m) => frequencies.push({ freq: m.freq, intensity: m.intensity, displacements: m.displacements }));
  }
  const imaginaryCount = frequencies.filter((f) => f.freq < -5).length;

  // TD-DFT Excited states
  const tddftStates: Array<{ label: string; energyEv: number; nm: number; osc: number }> = [];
  if (isGaussian) {
    for (const m of content.matchAll(/Excited State\s+(\d+):\s+([^\s]+)\s+(\d+\.\d+)\s+eV\s+(\d+\.\d+)\s+nm\s+f=(\d+\.\d+)/g)) {
      tddftStates.push({
        label: `S${m[1]} (${m[2].split('-')[0]})`,
        energyEv: Number(m[3]),
        nm: Number(m[4]),
        osc: Number(m[5]),
      });
    }
  } else if (isOrca) {
    const absBlock = content.match(/ABSORPTION SPECTRUM VIA TRANSITION ELECTRIC DIPOLE MOMENTS[\s\S]*?-+\s*\n([\s\S]*?)(?:\n\s*\n|$)/);
    if (absBlock) {
      for (const line of absBlock[1].split(/\r?\n/)) {
        // ORCA 6: " 0-1A -> 1-1A   3.52750   28451.2   351.5   0.123456 ..."
        const m6 = line.match(/^\s*(\S+\s*->\s*\S+)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+\.\d+)/);
        if (m6) {
          const energyEv = Number(m6[2]);
          const nm = Number(m6[4]);
          const osc = Number(m6[5]);
          tddftStates.push({ label: `S${tddftStates.length + 1}`, energyEv, nm, osc });
          continue;
        }
        // ORCA 5: "  1   28451.2   351.5   0.123456 ..."
        const m5 = line.match(/^\s*(\d+(?:-\d+[A-Z])?)\s+(\d+\.\d+)\s+(\d+\.\d+)\s+(\d+\.\d+)/);
        if (m5) {
          const v1 = Number(m5[2]);
          const v2 = Number(m5[3]);
          const osc = Number(m5[4]);
          const nm = v1 > 100 ? v2 : v2 > 50 ? v2 : 1239.84193 / Math.max(0.01, v1);
          const energyEv = 1239.84193 / Math.max(1, nm);
          tddftStates.push({ label: `S${tddftStates.length + 1}`, energyEv, nm, osc });
        }
      }
    }
  }

  // GIAO NMR Isotropic Chemical Shieldings (Gaussian & ORCA)
  const nmrShieldings: NmrShieldingEntry[] = [];
  if (isGaussian) {
    for (const m of content.matchAll(/^\s*(\d+)\s+([A-Z][a-z]?)\s+Isotropic\s*=\s*(-?\d+\.\d+)(?:\s+Anisotropy\s*=\s*(-?\d+\.\d+))?/gm)) {
      nmrShieldings.push({
        atomIndex: Number(m[1]),
        element: m[2],
        isotropic: Number(m[3]),
        ...(m[4] !== undefined ? { anisotropy: Number(m[4]) } : {}),
      });
    }
  } else if (isOrca) {
    const nmrBlock = content.match(/CHEMICAL SHIELDING SUMMARY \(ppm\)[\s\S]*?-+\s*\n([\s\S]*?)(?:\n\s*\n|$)/i);
    if (nmrBlock) {
      for (const line of nmrBlock[1].split(/\r?\n/)) {
        const m = line.match(/^\s*(\d+)\s+([A-Z][a-z]?)\s+(-?\d+\.\d+)(?:\s+(-?\d+\.\d+))?/);
        if (m) {
          nmrShieldings.push({
            atomIndex: Number(m[1]) + 1,
            element: m[2],
            isotropic: Number(m[3]),
            ...(m[4] !== undefined ? { anisotropy: Number(m[4]) } : {}),
          });
        }
      }
    }
  }

  return {
    program,
    converged,
    scfEnergyHartree,
    zpeHartree,
    gibbsHartree,
    homoLumoGapEv,
    imaginaryCount,
    atoms3D,
    frequencies,
    tddftStates,
    nmrShieldings,
  };
}
