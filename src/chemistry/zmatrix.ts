import type { Atom3D } from '../types.ts';
import { COVALENT_RADII } from './elements.ts';
import { calcDefaultMultiplicity } from './properties.ts';

/**
 * Converts 3D Cartesian coordinates into a chemically-connected Internal
 * Coordinates Z-Matrix (bond length Å, bond angle °, signed dihedral °)
 * using BFS over inferred covalent bonds to keep reference atoms bonded.
 */
export function buildZMatrix(atoms3D: Atom3D[]): string {
  const n = atoms3D.length;
  if (n === 0) return '';

  // Infer covalent adjacency
  const adj: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const a = atoms3D[i], b = atoms3D[j];
      const d = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      const rSum = (COVALENT_RADII[a.element] ?? 0.77) + (COVALENT_RADII[b.element] ?? 0.77);
      if (d > 0.35 && d <= rSum + 0.42) {
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }

  // BFS ordering starting from first heavy atom
  const visited = new Set<number>();
  const order: number[] = [];
  const parentOf = new Map<number, number>();
  const startCandidates = [
    ...atoms3D.map((a, i) => ({ a, i })).filter((x) => x.a.element !== 'H').map((x) => x.i),
    ...atoms3D.map((_, i) => i),
  ];
  for (const start of startCandidates) {
    if (visited.has(start)) continue;
    const queue = [start];
    visited.add(start);
    while (queue.length) {
      const cur = queue.shift()!;
      order.push(cur);
      // Visit heavy neighbors before H for cleaner Z-matrix backbone
      const neighbors = [...adj[cur]].sort((u, v) => (atoms3D[u].element === 'H' ? 1 : 0) - (atoms3D[v].element === 'H' ? 1 : 0));
      for (const nb of neighbors) {
        if (!visited.has(nb)) {
          visited.add(nb);
          parentOf.set(nb, cur);
          queue.push(nb);
        }
      }
    }
  }

  const posInOrder = new Map<number, number>();
  order.forEach((origIdx, zIdx) => posInOrder.set(origIdx, zIdx));

  const sub = (a: Atom3D, b: Atom3D): [number, number, number] => [a.x - b.x, a.y - b.y, a.z - b.z];
  const dot = (u: [number, number, number], v: [number, number, number]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
  const cross = (u: [number, number, number], v: [number, number, number]): [number, number, number] => [
    u[1] * v[2] - u[2] * v[1],
    u[2] * v[0] - u[0] * v[2],
    u[0] * v[1] - u[1] * v[0],
  ];
  const norm = (u: [number, number, number]) => Math.hypot(u[0], u[1], u[2]) || 1e-12;

  const dist = (i: number, j: number) => norm(sub(atoms3D[i], atoms3D[j]));
  const angleDeg = (i: number, j: number, k: number) => {
    const v1 = sub(atoms3D[i], atoms3D[j]);
    const v2 = sub(atoms3D[k], atoms3D[j]);
    const cos = Math.max(-1, Math.min(1, dot(v1, v2) / (norm(v1) * norm(v2))));
    return (Math.acos(cos) * 180) / Math.PI;
  };
  const dihedralDeg = (i: number, j: number, k: number, l: number) => {
    const b0 = sub(atoms3D[i], atoms3D[j]);
    const b1 = sub(atoms3D[k], atoms3D[j]);
    const b2 = sub(atoms3D[l], atoms3D[k]);
    const b1n = norm(b1);
    const b1u: [number, number, number] = [b1[0] / b1n, b1[1] / b1n, b1[2] / b1n];
    const v: [number, number, number] = [
      b0[0] - dot(b0, b1u) * b1u[0],
      b0[1] - dot(b0, b1u) * b1u[1],
      b0[2] - dot(b0, b1u) * b1u[2],
    ];
    const w: [number, number, number] = [
      b2[0] - dot(b2, b1u) * b1u[0],
      b2[1] - dot(b2, b1u) * b1u[1],
      b2[2] - dot(b2, b1u) * b1u[2],
    ];
    const x = dot(v, w);
    const y = dot(cross(b1u, v), w);
    return (Math.atan2(y, x) * 180) / Math.PI;
  };

  const lines: string[] = [];
  for (let zi = 0; zi < order.length; zi += 1) {
    const cur = order[zi];
    const el = atoms3D[cur].element.padEnd(2);
    if (zi === 0) {
      lines.push(el.trim());
      continue;
    }

    // Reference atom 1: bonded parent if already placed, else nearest previous atom
    let rOrig = parentOf.get(cur);
    if (rOrig === undefined || (posInOrder.get(rOrig) ?? Infinity) >= zi) {
      rOrig = order.slice(0, zi).sort((a, b) => dist(cur, a) - dist(cur, b))[0];
    }
    const rIdx = posInOrder.get(rOrig)! + 1;
    const rVal = dist(cur, rOrig).toFixed(6).padStart(10);
    if (zi === 1) {
      lines.push(`${el} ${String(rIdx).padStart(3)} ${rVal}`);
      continue;
    }

    // Reference atom 2: previous neighbor of rOrig, else any previous != rOrig
    const prevList = order.slice(0, zi).filter((x) => x !== rOrig);
    const rNeighbors = adj[rOrig].filter((x) => x !== cur && (posInOrder.get(x) ?? Infinity) < zi);
    const aOrig = rNeighbors[0] ?? prevList[prevList.length - 1];
    const aIdx = posInOrder.get(aOrig)! + 1;
    const aVal = angleDeg(cur, rOrig, aOrig).toFixed(2).padStart(8);
    if (zi === 2) {
      lines.push(`${el} ${String(rIdx).padStart(3)} ${rVal} ${String(aIdx).padStart(3)} ${aVal}`);
      continue;
    }

    // Reference atom 3: previous neighbor of aOrig or rOrig (prefer non-collinear)
    const dCandidates = [
      ...adj[aOrig].filter((x) => x !== cur && x !== rOrig && (posInOrder.get(x) ?? Infinity) < zi),
      ...adj[rOrig].filter((x) => x !== cur && x !== aOrig && (posInOrder.get(x) ?? Infinity) < zi),
      ...prevList.filter((x) => x !== aOrig),
    ];
    const dOrig = dCandidates.find((x) => {
      const ang = angleDeg(rOrig!, aOrig, x);
      return ang > 5 && ang < 175;
    }) ?? dCandidates[0];
    const dIdx = posInOrder.get(dOrig)! + 1;
    const dVal = dihedralDeg(cur, rOrig, aOrig, dOrig).toFixed(2).padStart(8);
    lines.push(`${el} ${String(rIdx).padStart(3)} ${rVal} ${String(aIdx).padStart(3)} ${aVal} ${String(dIdx).padStart(3)} ${dVal}`);
  }
  return `${lines.join('\n')}\n`;
}

export function buildGaussianCom(atoms3D: Atom3D[], totalCharge = 0, title = 'Radicraft 3D'): string {
  const multiplicity = calcDefaultMultiplicity(atoms3D, totalCharge);
  const coords = atoms3D
    .map((a) => ` ${a.element.padEnd(2)}  ${a.x.toFixed(6).padStart(12)}  ${a.y.toFixed(6).padStart(12)}  ${a.z.toFixed(6).padStart(12)}`)
    .join('\n');
  return `%nprocshared=8\n%mem=16GB\n#p B3LYP/6-311G(d,p) EmpiricalDispersion=GD3BJ Opt Freq\n\n${title}\n\n${totalCharge} ${multiplicity}\n${coords}\n\n`;
}

// Convert 3D coordinates + elements to a MOL V2000 string by inferring covalent bonds
export function coords3DToMolfile(atoms3D: Atom3D[]): string {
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
    '  Radicraft Open-Source',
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
