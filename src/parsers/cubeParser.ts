import type { Atom3D } from '../types';
import { Z_TO_ELEMENT } from '../chemistry/elements';

const BOHR_TO_ANGSTROM = 0.529177210903;

export type CubeVolume = {
  title: string;
  atoms: Atom3D[];
  nx: number;
  ny: number;
  nz: number;
  origin: [number, number, number]; // Angstroms
  ax: [number, number, number];     // step vector X in Angstroms
  ay: [number, number, number];     // step vector Y in Angstroms
  az: [number, number, number];     // step vector Z in Angstroms
  data: Float32Array;
  maxAbs: number;
  hasNegative: boolean;
};

export type IsoPoint3D = {
  x: number;
  y: number;
  z: number;
  sign: 1 | -1;
};

/**
 * Parses a Gaussian 16 / ORCA 5 & 6 volumetric `.cube` file (molecular orbitals,
 * electron density, spin density, NTOs, ESP) into Cartesian Angstrom coordinates.
 */
export function parseCubeFile(text: string): CubeVolume {
  const lines = text.split(/\r?\n/);
  if (lines.length < 7) throw new Error('Archivo .cube demasiado corto.');
  const title = (lines[0]?.trim() || lines[1]?.trim() || 'Orbital .cube').slice(0, 120);

  const hdr = lines[2].trim().split(/\s+/).map(Number);
  if (hdr.length < 4 || !hdr.slice(0, 4).every(Number.isFinite)) {
    throw new Error('Cabecera de átomos/origen inválida en archivo .cube.');
  }
  const rawNAtoms = Math.trunc(hdr[0]);
  const hasMoHeader = rawNAtoms < 0;
  const nAtoms = Math.abs(rawNAtoms);

  const parseAxis = (line: string): { count: number; vec: [number, number, number] } => {
    const p = line.trim().split(/\s+/).map(Number);
    if (p.length < 4 || !p.slice(0, 4).every(Number.isFinite)) {
      throw new Error('Eje de malla inválido en archivo .cube.');
    }
    const rawCount = Math.trunc(p[0]);
    const scale = rawCount > 0 ? BOHR_TO_ANGSTROM : 1;
    return {
      count: Math.abs(rawCount),
      vec: [p[1] * scale, p[2] * scale, p[3] * scale],
    };
  };

  const xAxis = parseAxis(lines[3]);
  const yAxis = parseAxis(lines[4]);
  const zAxis = parseAxis(lines[5]);
  const originScale = parseInt(lines[3].trim().split(/\s+/)[0], 10) > 0 ? BOHR_TO_ANGSTROM : 1;
  const origin: [number, number, number] = [
    hdr[1] * originScale,
    hdr[2] * originScale,
    hdr[3] * originScale,
  ];

  const atoms: Atom3D[] = [];
  for (let i = 0; i < nAtoms; i += 1) {
    const row = lines[6 + i];
    if (!row) throw new Error('Bloque de átomos truncado en archivo .cube.');
    const p = row.trim().split(/\s+/).map(Number);
    if (p.length < 5) continue;
    const zNum = Math.trunc(p[0]);
    const el = Z_TO_ELEMENT[zNum] ?? 'C';
    atoms.push({
      element: el,
      x: p[2] * originScale,
      y: p[3] * originScale,
      z: p[4] * originScale,
    });
  }

  const totalVoxels = xAxis.count * yAxis.count * zAxis.count;
  const data = new Float32Array(totalVoxels);
  let startLine = 6 + nAtoms;

  // Tokenize remaining numeric stream (handles Gaussian MO count header when rawNAtoms < 0)
  let skipTokens = 0;
  let moHeaderHandled = !hasMoHeader;
  let cursor = 0;
  let maxAbs = 0;
  let hasNegative = false;

  for (let li = startLine; li < lines.length && cursor < totalVoxels; li += 1) {
    const trimmed = lines[li].trim();
    if (!trimmed) continue;
    const toks = trimmed.split(/\s+/);
    for (let ti = 0; ti < toks.length && cursor < totalVoxels; ti += 1) {
      const val = Number(toks[ti]);
      if (!Number.isFinite(val)) continue;
      if (!moHeaderHandled) {
        const nMos = Math.max(1, Math.trunc(val));
        skipTokens = nMos;
        moHeaderHandled = true;
        continue;
      }
      if (skipTokens > 0) {
        skipTokens -= 1;
        continue;
      }
      data[cursor] = val;
      const av = Math.abs(val);
      if (av > maxAbs) maxAbs = av;
      if (val < -1e-4) hasNegative = true;
      cursor += 1;
    }
  }

  if (cursor < Math.min(8, totalVoxels)) {
    throw new Error('No se encontraron datos volumétricos válidos en el archivo .cube.');
  }

  return {
    title,
    atoms,
    nx: xAxis.count,
    ny: yAxis.count,
    nz: zAxis.count,
    origin,
    ax: xAxis.vec,
    ay: yAxis.vec,
    az: zAxis.vec,
    data,
    maxAbs: maxAbs || 0.05,
    hasNegative,
  };
}

/**
 * Extracts boundary isosurface shell points for positive (+) and negative (−) lobes
 * at `isovalue`, subsampling cleanly to keep 60 FPS interactive rotation.
 */
export function extractCubeIsosurface(cube: CubeVolume, isovalue: number, maxPoints = 3200): IsoPoint3D[] {
  const { nx, ny, nz, origin, ax, ay, az, data } = cube;
  const iso = Math.max(1e-5, Math.abs(isovalue));
  const raw: IsoPoint3D[] = [];
  const idx = (ix: number, iy: number, iz: number) => (ix * ny + iy) * nz + iz;

  for (let ix = 1; ix < nx - 1; ix += 1) {
    for (let iy = 1; iy < ny - 1; iy += 1) {
      for (let iz = 1; iz < nz - 1; iz += 1) {
        const v = data[idx(ix, iy, iz)];
        const av = Math.abs(v);
        if (av < iso) continue;
        const sign: 1 | -1 = v >= 0 ? 1 : -1;
        // Boundary check: at least one 6-connected neighbor is outside the lobe
        const isBoundary =
          (sign > 0
            ? data[idx(ix - 1, iy, iz)] < iso ||
              data[idx(ix + 1, iy, iz)] < iso ||
              data[idx(ix, iy - 1, iz)] < iso ||
              data[idx(ix, iy + 1, iz)] < iso ||
              data[idx(ix, iy, iz - 1)] < iso ||
              data[idx(ix, iy, iz + 1)] < iso
            : data[idx(ix - 1, iy, iz)] > -iso ||
              data[idx(ix + 1, iy, iz)] > -iso ||
              data[idx(ix, iy - 1, iz)] > -iso ||
              data[idx(ix, iy + 1, iz)] > -iso ||
              data[idx(ix, iy, iz - 1)] > -iso ||
              data[idx(ix, iy, iz + 1)] > -iso);
        if (!isBoundary) continue;
        raw.push({
          x: origin[0] + ix * ax[0] + iy * ay[0] + iz * az[0],
          y: origin[1] + ix * ax[1] + iy * ay[1] + iz * az[1],
          z: origin[2] + ix * ax[2] + iy * ay[2] + iz * az[2],
          sign,
        });
      }
    }
  }

  if (raw.length <= maxPoints) return raw;
  const stride = Math.ceil(raw.length / maxPoints);
  return raw.filter((_, i) => i % stride === 0);
}
