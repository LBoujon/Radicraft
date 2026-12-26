/**
 * Procedural 2D/3D-projected geometry generators for complex fullerenes,
 * nanocarbons, and polyhedral cages that cannot be drawn cleanly from 2D SMILES.
 *
 * Every generator returns normalized coordinates (average bond length ~ 1.0,
 * centered at the origin) and exact single/double bond orders with valid valences.
 */

export type NormalizedMacroTemplate = {
  atoms: Array<{ dx: number; dy: number; element: string; charge?: number }>;
  bonds: Array<[number, number, string]>;
};

type Vec3 = [number, number, number];

function rot3(p: Vec3, rxDeg: number, ryDeg: number, rzDeg: number): Vec3 {
  const rx = (rxDeg * Math.PI) / 180;
  const ry = (ryDeg * Math.PI) / 180;
  const rz = (rzDeg * Math.PI) / 180;
  let [x, y, z] = p;
  // Rotate X
  let y1 = y * Math.cos(rx) - z * Math.sin(rx);
  let z1 = y * Math.sin(rx) + z * Math.cos(rx);
  y = y1; z = z1;
  // Rotate Y
  let x1 = x * Math.cos(ry) + z * Math.sin(ry);
  z1 = -x * Math.sin(ry) + z * Math.cos(ry);
  x = x1; z = z1;
  // Rotate Z
  x1 = x * Math.cos(rz) - y * Math.sin(rz);
  y1 = x * Math.sin(rz) + y * Math.cos(rz);
  return [x1, y1, z];
}

function project3D(
  pts: Vec3[],
  edges: Array<[number, number, string]>,
  rxDeg: number,
  ryDeg: number,
  rzDeg: number,
  perspective = 0.085,
  scaleFactor = 1.0,
): NormalizedMacroTemplate {
  const rotated = pts.map((p) => rot3(p, rxDeg, ryDeg, rzDeg));
  const maxR = Math.max(1e-4, ...rotated.map(([x, y, z]) => Math.hypot(x, y, z)));
  const pts2 = rotated.map(([x, y, z]) => {
    const k = 1 / (1 - (z / maxR) * perspective);
    return { dx: x * k, dy: -y * k };
  });
  const cx = pts2.reduce((s, p) => s + p.dx, 0) / pts2.length;
  const cy = pts2.reduce((s, p) => s + p.dy, 0) / pts2.length;
  const lens = edges.map(([a, b]) => Math.hypot(pts2[b].dx - pts2[a].dx, pts2[b].dy - pts2[a].dy)).filter((d) => d > 1e-4);
  const meanLen = lens.length ? lens.reduce((s, l) => s + l, 0) / lens.length : 1;
  const inv = scaleFactor / meanLen;
  return {
    atoms: pts2.map((p) => ({ dx: (p.dx - cx) * inv, dy: (p.dy - cy) * inv, element: 'C' })),
    bonds: edges,
  };
}

/**
 * Finds a maximum matching on a graph using augmenting paths (DFS),
 * used to assign exact Kekulé double bonds to fullerenes and nanographenes.
 */
function findKekuleMatching(n: number, edges: Array<[number, number]>): Set<number> {
  const adj: Array<Array<{ to: number; edgeIdx: number }>> = Array.from({ length: n }, () => []);
  edges.forEach(([a, b], idx) => {
    adj[a].push({ to: b, edgeIdx: idx });
    adj[b].push({ to: a, edgeIdx: idx });
  });
  // Greedy initial matching
  const mate = new Int32Array(n).fill(-1);
  for (let u = 0; u < n; u += 1) {
    if (mate[u] !== -1) continue;
    for (const { to } of adj[u]) {
      if (mate[to] === -1) {
        mate[u] = to;
        mate[to] = u;
        break;
      }
    }
  }
  // Augmenting path search for unmatched vertices (simple alternating BFS/DFS for even cycles)
  for (let start = 0; start < n; start += 1) {
    if (mate[start] !== -1) continue;
    const parent = new Int32Array(n).fill(-1);
    const seen = new Uint8Array(n);
    const queue: number[] = [start];
    seen[start] = 1;
    let found = -1;
    while (queue.length && found === -1) {
      const u = queue.shift()!;
      for (const { to: v } of adj[u]) {
        if (seen[v]) continue;
        seen[v] = 1;
        parent[v] = u;
        if (mate[v] === -1) {
          found = v;
          break;
        }
        const w = mate[v];
        if (!seen[w]) {
          seen[w] = 1;
          parent[w] = v;
          queue.push(w);
        }
      }
    }
    if (found !== -1) {
      let cur = found;
      while (cur !== -1) {
        const prev = parent[cur];
        const next = prev !== -1 ? parent[prev] : -1;
        mate[cur] = prev;
        mate[prev] = cur;
        cur = next;
      }
    }
  }
  const doubleEdges = new Set<number>();
  edges.forEach(([a, b], idx) => {
    if (mate[a] === b) doubleEdges.add(idx);
  });
  return doubleEdges;
}

/**
 * Buckminsterfullerene C60 (Ih truncated icosahedron):
 * 60 vertices, 90 edges, exact 30 [6,6] double bonds + 60 [5,6] single bonds.
 */
function buildC60(): NormalizedMacroTemplate {
  const phi = (1 + Math.sqrt(5)) / 2;
  const raw: Vec3[] = [];
  const addEvenPerms = (a: number, b: number, c: number) => {
    const triples: Vec3[] = [[a, b, c], [b, c, a], [c, a, b]];
    for (const [x, y, z] of triples) {
      for (const sx of x === 0 ? [1] : [-1, 1]) {
        for (const sy of y === 0 ? [1] : [-1, 1]) {
          for (const sz of z === 0 ? [1] : [-1, 1]) {
            raw.push([x * sx, y * sy, z * sz]);
          }
        }
      }
    }
  };
  addEvenPerms(0, 1, 3 * phi);
  addEvenPerms(2, 1 + 2 * phi, phi);
  addEvenPerms(1, 2 + phi, 2 * phi);

  const adj: number[][] = Array.from({ length: raw.length }, () => []);
  const pairEdges: Array<[number, number]> = [];
  for (let i = 0; i < raw.length; i += 1) {
    for (let j = i + 1; j < raw.length; j += 1) {
      const d = Math.hypot(raw[i][0] - raw[j][0], raw[i][1] - raw[j][1], raw[i][2] - raw[j][2]);
      if (d > 1.8 && d < 2.2) {
        pairEdges.push([i, j]);
        adj[i].push(j);
        adj[j].push(i);
      }
    }
  }
  // An edge (u, v) is a [5,6] edge if u and v share a 5-cycle; otherwise it is a [6,6] double bond.
  const has5Cycle = (u: number, v: number): boolean => {
    for (const u1 of adj[u]) {
      if (u1 === v) continue;
      for (const v1 of adj[v]) {
        if (v1 === u || v1 === u1) continue;
        // Check if u1 and v1 share a common neighbor w != u, v
        for (const w of adj[u1]) {
          if (w !== u && w !== v && adj[v1].includes(w)) return true;
        }
      }
    }
    return false;
  };
  const edges: Array<[number, number, string]> = pairEdges.map(([u, v]) => [
    u,
    v,
    has5Cycle(u, v) ? 'single' : 'double',
  ]);
  return project3D(raw, edges, 16, 22, 14, 0.11, 0.72);
}

/**
 * Fullerene C70 (D5h):
 * Built by orienting C60 along a 5-fold pentagon axis, splitting into two C30 caps,
 * inserting a 10-carbon equatorial belt, and assigning an exact 35-double-bond Kekulé structure.
 */
function buildC70(): NormalizedMacroTemplate {
  const phi = (1 + Math.sqrt(5)) / 2;
  // Build C60 aligned with a 5-fold axis along Z:
  // A vertex of the icosahedron is (0, 1, phi); rotating X by atan(1/phi) puts it on +Z.
  const tilt = Math.atan2(1, phi);
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const raw60: Vec3[] = [];
  const addEvenPerms = (a: number, b: number, cc: number) => {
    const triples: Vec3[] = [[a, b, cc], [b, cc, a], [cc, a, b]];
    for (const [x, y, z] of triples) {
      for (const sx of x === 0 ? [1] : [-1, 1]) {
        for (const sy of y === 0 ? [1] : [-1, 1]) {
          for (const sz of z === 0 ? [1] : [-1, 1]) {
            const yr = y * sy * c - z * sz * s;
            const zr = y * sy * s + z * sz * c;
            raw60.push([x * sx, yr, zr]);
          }
        }
      }
    }
  };
  addEvenPerms(0, 1, 3 * phi);
  addEvenPerms(2, 1 + 2 * phi, phi);
  addEvenPerms(1, 2 + phi, 2 * phi);

  // Split into top cap (z > 0) and bottom cap (z < 0), 30 vertices each
  const topCap = raw60.filter(([, , z]) => z > 0).map(([x, y, z]): Vec3 => [x, y, z + 1.05]);
  // Rotate bottom cap by 36° around Z to match D5h symmetry
  const rot36 = Math.PI / 5;
  const botCap = raw60
    .filter(([, , z]) => z < 0)
    .map(([x, y, z]): Vec3 => [
      x * Math.cos(rot36) - y * Math.sin(rot36),
      x * Math.sin(rot36) + y * Math.cos(rot36),
      z - 1.05,
    ]);

  // 10 equatorial belt vertices at z = 0 aligned with the 10 rim vertices of topCap
  const topRim = topCap
    .map((p, idx) => ({ p, idx }))
    .sort((a, b) => a.p[2] - b.p[2])
    .slice(0, 10)
    .sort((a, b) => Math.atan2(a.p[1], a.p[0]) - Math.atan2(b.p[1], b.p[0]));
  const rimR = topRim.reduce((acc, v) => acc + Math.hypot(v.p[0], v.p[1]), 0) / 10;
  const eqBelt: Vec3[] = topRim.map((v) => {
    const ang = Math.atan2(v.p[1], v.p[0]);
    return [rimR * Math.cos(ang), rimR * Math.sin(ang), 0];
  });

  const pts: Vec3[] = [...topCap, ...eqBelt, ...botCap];
  const pairEdges: Array<[number, number]> = [];
  // Connect topCap internally and botCap internally (dist ~ 2.0)
  for (let i = 0; i < 30; i += 1) {
    for (let j = i + 1; j < 30; j += 1) {
      if (Math.hypot(topCap[i][0] - topCap[j][0], topCap[i][1] - topCap[j][1], topCap[i][2] - topCap[j][2]) < 2.2) {
        pairEdges.push([i, j]);
      }
      if (Math.hypot(botCap[i][0] - botCap[j][0], botCap[i][1] - botCap[j][1], botCap[i][2] - botCap[j][2]) < 2.2) {
        pairEdges.push([40 + i, 40 + j]);
      }
    }
  }
  // Connect topRim to eqBelt (10 vertical edges)
  topRim.forEach((v, k) => {
    pairEdges.push([v.idx, 30 + k]);
  });
  // Connect eqBelt alternating ring edges (5 edges around equator) and to botRim (10 edges)
  const botRim = botCap
    .map((p, idx) => ({ p, idx: 40 + idx }))
    .sort((a, b) => b.p[2] - a.p[2])
    .slice(0, 10);
  // Each equatorial vertex connects to its nearest 2 neighbors in botRim or 1 in eqBelt + 1 in botRim
  // Specifically, each eqBelt[k] has degree 1 from topRim; connect eqBelt[k] to its 2 nearest botRim vertices if not paired horizontally.
  // In D5h C70, the 10 topRim vertices come in 5 close pairs (sharing a bond in topCap) separated by 5 gaps.
  // Wait: each topRim vertex already has 2 bonds in topCap, so 1 bond to eqBelt gives degree 3.
  // Around the equator, eqBelt[k] forms zig-zag connections with botRim: each eqBelt[k] connects to 1 neighbor in eqBelt (the opposite pairing to topRim) and 1 nearest botRim!
  const topRimSet = new Set(pairEdges.map(([a, b]) => `${Math.min(a, b)}:${Math.max(a, b)}`));
  for (let k = 0; k < 10; k += 1) {
    const kNext = (k + 1) % 10;
    const a = topRim[k].idx, b = topRim[kNext].idx;
    if (!topRimSet.has(`${Math.min(a, b)}:${Math.max(a, b)}`)) {
      pairEdges.push([30 + k, 30 + kNext]);
    }
  }
  // Connect each eqBelt[k] to its unique nearest botRim vertex
  const usedBot = new Set<number>();
  for (let k = 0; k < 10; k += 1) {
    const p = eqBelt[k];
    let best = -1, bestD = Infinity;
    for (const br of botRim) {
      if (usedBot.has(br.idx)) continue;
      const d = Math.hypot(p[0] - br.p[0], p[1] - br.p[1], p[2] - br.p[2]);
      if (d < bestD) { bestD = d; best = br.idx; }
    }
    if (best !== -1) {
      usedBot.add(best);
      pairEdges.push([30 + k, best]);
    }
  }

  const dbl = findKekuleMatching(pts.length, pairEdges);
  const edges: Array<[number, number, string]> = pairEdges.map(([u, v], idx) => [u, v, dbl.has(idx) ? 'double' : 'single']);
  return project3D(pts, edges, 72, 20, 14, 0.10, 0.72);
}

/**
 * Armchair (5,5) Single-Walled Carbon Nanotube belt (C60H20):
 * 6 rings x 10 carbons = 60 vertices in a crisp tilted cylindrical projection.
 */
function buildSwcnt55(): NormalizedMacroTemplate {
  const n = 5;
  const rings = 6;
  const bond = 1.42;
  const dz = bond * Math.sqrt(3) * 0.5;
  const R = (n * 3 * bond) / (2 * Math.PI);
  const pts: Vec3[] = [];
  const pairEdges: Array<[number, number]> = [];
  const idx = (r: number, k: number) => r * (2 * n) + ((k % (2 * n)) + 2 * n) % (2 * n);

  for (let r = 0; r < rings; r += 1) {
    const z = (r - (rings - 1) / 2) * dz;
    const shift = (r % 2) * (Math.PI / n);
    for (let j = 0; j < n; j += 1) {
      const base = (j * 2 * Math.PI) / n + shift;
      const dPhi = bond / R;
      const a1 = base - dPhi * 0.5;
      const a2 = base + dPhi * 0.5;
      pts.push([R * Math.cos(a1), R * Math.sin(a1), z]);
      pts.push([R * Math.cos(a2), R * Math.sin(a2), z]);
    }
  }
  for (let r = 0; r < rings; r += 1) {
    // Horizontal dimer bonds inside each ring
    for (let j = 0; j < n; j += 1) {
      pairEdges.push([idx(r, 2 * j), idx(r, 2 * j + 1)]);
    }
    // Diagonal bonds to next ring
    if (r < rings - 1) {
      const delta = r % 2 === 0 ? -1 : 1;
      for (let k = 0; k < 2 * n; k += 1) {
        pairEdges.push([idx(r, k), idx(r + 1, k + delta)]);
      }
    }
  }
  const dbl = findKekuleMatching(pts.length, pairEdges);
  const edges: Array<[number, number, string]> = pairEdges.map(([u, v], i) => [u, v, dbl.has(i) ? 'double' : 'single']);
  return project3D(pts, edges, 72, 14, -22, 0.11, 0.72);
}

/**
 * Corannulene (C20H10, buckybowl): exact 5-fold symmetric 2D projection.
 */
function buildCorannulene(): NormalizedMacroTemplate {
  const atoms: Array<{ dx: number; dy: number; element: string }> = [];
  const pairEdges: Array<[number, number]> = [];
  const r1 = 0.85;
  const r2 = 1.85;
  const r3 = 2.68;
  // 0..4: inner pentagon
  for (let i = 0; i < 5; i += 1) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    atoms.push({ dx: r1 * Math.cos(a), dy: r1 * Math.sin(a), element: 'C' });
  }
  // 5..9: spoke vertices
  for (let i = 0; i < 5; i += 1) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    atoms.push({ dx: r2 * Math.cos(a), dy: r2 * Math.sin(a), element: 'C' });
  }
  // 10..19: outer rim (2 per hexagon)
  for (let i = 0; i < 5; i += 1) {
    const a0 = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const step = (2 * Math.PI) / 5;
    const aA = a0 + step * 0.30;
    const aB = a0 + step * 0.70;
    atoms.push({ dx: r3 * Math.cos(aA), dy: r3 * Math.sin(aA), element: 'C' });
    atoms.push({ dx: r3 * Math.cos(aB), dy: r3 * Math.sin(aB), element: 'C' });
  }
  for (let i = 0; i < 5; i += 1) {
    pairEdges.push([i, (i + 1) % 5]); // inner pentagon
    pairEdges.push([i, 5 + i]); // spoke
    pairEdges.push([5 + i, 10 + 2 * i]);
    pairEdges.push([10 + 2 * i, 10 + 2 * i + 1]);
    pairEdges.push([10 + 2 * i + 1, 5 + ((i + 1) % 5)]);
  }
  const dbl = findKekuleMatching(atoms.length, pairEdges);
  const bonds: Array<[number, number, string]> = pairEdges.map(([u, v], i) => [u, v, dbl.has(i) ? 'double' : 'single']);
  return { atoms, bonds };
}

/**
 * Exact hexagonal lattice builder for nanographenes (HBC C42H18, Circumcoronene C54H18).
 */
function buildHexLatticeRings(ringCenters: Array<[number, number]>, scaleFactor = 0.86): NormalizedMacroTemplate {
  const atoms: Array<{ dx: number; dy: number; element: string }> = [];
  const keyToIdx = new Map<string, number>();
  const edgeSet = new Set<string>();
  const pairEdges: Array<[number, number]> = [];
  const s3 = Math.sqrt(3);

  const getVert = (x: number, y: number): number => {
    const key = `${Math.round(x * 100)},${Math.round(y * 100)}`;
    const existing = keyToIdx.get(key);
    if (existing !== undefined) return existing;
    const idx = atoms.length;
    atoms.push({ dx: x, dy: y, element: 'C' });
    keyToIdx.set(key, idx);
    return idx;
  };

  for (const [q, r] of ringCenters) {
    const cx = s3 * (q + r * 0.5);
    const cy = 1.5 * r;
    const verts: number[] = [];
    for (let k = 0; k < 6; k += 1) {
      const a = -Math.PI / 2 + (k * Math.PI) / 3;
      verts.push(getVert(cx + Math.cos(a), cy + Math.sin(a)));
    }
    for (let k = 0; k < 6; k += 1) {
      const u = verts[k], v = verts[(k + 1) % 6];
      const ek = `${Math.min(u, v)}:${Math.max(u, v)}`;
      if (!edgeSet.has(ek)) {
        edgeSet.add(ek);
        pairEdges.push([u, v]);
      }
    }
  }
  const cx = atoms.reduce((s, p) => s + p.dx, 0) / atoms.length;
  const cy = atoms.reduce((s, p) => s + p.dy, 0) / atoms.length;
  atoms.forEach((a) => { a.dx = (a.dx - cx) * scaleFactor; a.dy = (a.dy - cy) * scaleFactor; });
  const dbl = findKekuleMatching(atoms.length, pairEdges);
  return {
    atoms,
    bonds: pairEdges.map(([u, v], i) => [u, v, dbl.has(i) ? 'double' : 'single']),
  };
}

/** Hexa-peri-hexabenzocoronene (HBC, C42H18): 13 fused benzene rings. */
function buildHBC(): NormalizedMacroTemplate {
  const centers: Array<[number, number]> = [
    [0, 0],
    [1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1], // coronene ring (7)
    [2, -1], [1, 1], [-1, 2], [-2, 1], [-1, -1], [1, -2], // 6 outer Clar sextet rings (13)
  ];
  return buildHexLatticeRings(centers, 0.85);
}

/** Circumcoronene / Nanographene flake (C54H18): 19 fused benzene rings. */
function buildCircumcoronene(): NormalizedMacroTemplate {
  const centers: Array<[number, number]> = [];
  for (let q = -2; q <= 2; q += 1) {
    for (let r = -2; r <= 2; r += 1) {
      if (Math.abs(q + r) <= 2) centers.push([q, r]);
    }
  }
  return buildHexLatticeRings(centers, 0.80);
}

/** Cubane (C8H8): classic 3D perspective cube. */
function buildCubane(): NormalizedMacroTemplate {
  const pts: Vec3[] = [
    [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
    [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
  ];
  const edges: Array<[number, number, string]> = [
    [0, 1, 'single'], [1, 2, 'single'], [2, 3, 'single'], [3, 0, 'single'],
    [4, 5, 'single'], [5, 6, 'single'], [6, 7, 'single'], [7, 4, 'single'],
    [0, 4, 'single'], [1, 5, 'single'], [2, 6, 'single'], [3, 7, 'single'],
  ];
  return project3D(pts, edges, 22, 30, 0, 0.08, 1.0);
}

/** Dodecahedrane (C20H20): exact 3D-projected regular dodecahedron. */
function buildDodecahedrane(): NormalizedMacroTemplate {
  const phi = (1 + Math.sqrt(5)) / 2;
  const inv = 1 / phi;
  const pts: Vec3[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) pts.push([sx, sy, sz]);
  for (const sy of [-1, 1]) for (const sz of [-1, 1]) pts.push([0, sy * inv, sz * phi]);
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) pts.push([sx * inv, sy * phi, 0]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) pts.push([sx * phi, 0, sz * inv]);

  const edgeLen = 2 / phi;
  const edges: Array<[number, number, string]> = [];
  for (let i = 0; i < pts.length; i += 1) {
    for (let j = i + 1; j < pts.length; j += 1) {
      const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1], pts[i][2] - pts[j][2]);
      if (Math.abs(d - edgeLen) < 0.15) edges.push([i, j, 'single']);
    }
  }
  return project3D(pts, edges, 20, 28, 12, 0.08, 0.92);
}

/** Ferrocene (Cp2Fe): textbook 2D sandwich projection with exact C10H10Fe stoichiometry. */
function buildFerrocene(): NormalizedMacroTemplate {
  const atoms: Array<{ dx: number; dy: number; element: string }> = [];
  const bonds: Array<[number, number, string]> = [];
  // Perspective-flattened Cp pentagon: 5 vertices around (0, yOff)
  const addCpRing = (yOff: number): number[] => {
    const start = atoms.length;
    const rx = 1.05;
    const ry = 0.34;
    // Angles chosen so front edge is horizontal at bottom of each flattened pentagon
    const angles = [-90, -18, 54, 126, 198].map((d) => (d * Math.PI) / 180);
    for (const a of angles) {
      atoms.push({ dx: rx * Math.cos(a), dy: yOff + ry * Math.sin(a), element: 'C' });
    }
    for (let i = 0; i < 5; i += 1) {
      bonds.push([start + i, start + ((i + 1) % 5), 'aromatic']);
    }
    return [start, start + 1, start + 2, start + 3, start + 4];
  };
  const top = addCpRing(-0.98);
  const bot = addCpRing(0.98);
  const feIdx = atoms.length;
  atoms.push({ dx: 0, dy: 0, element: 'Fe' });
  // Subtle eta-5 haptic dotted bonds from Fe to key vertices of each Cp ring
  for (const idx of [top[0], top[2], top[3], bot[0], bot[2], bot[3]]) {
    bonds.push([feIdx, idx, 'hbond']);
  }
  return { atoms, bonds };
}

/** dppf (1,1'-Bis(diphenylphosphino)ferrocene): C34H28FeP2. */
function buildDppf(): NormalizedMacroTemplate {
  const base = buildFerrocene();
  const atoms = [...base.atoms];
  const bonds = [...base.bonds];

  const attachPPh2 = (cpAnchorIdx: number, yDir: number) => {
    const anchor = atoms[cpAnchorIdx];
    const pIdx = atoms.length;
    const px = anchor.dx + 0.95;
    const py = anchor.dy + yDir * 0.12;
    atoms.push({ dx: px, dy: py, element: 'P' });
    bonds.push([cpAnchorIdx, pIdx, 'single']);

    // Attach two phenyl rings angled cleanly outward from P
    const addPh = (angDeg: number) => {
      const rad = (angDeg * Math.PI) / 180;
      const ux = Math.cos(rad), uy = Math.sin(rad);
      const cx = px + ux * 1.72;
      const cy = py + uy * 1.72;
      const r = 0.86;
      const start = atoms.length;
      for (let k = 0; k < 6; k += 1) {
        const a = rad + Math.PI + (k * Math.PI) / 3;
        atoms.push({ dx: cx + r * Math.cos(a), dy: cy + r * Math.sin(a), element: 'C' });
      }
      bonds.push([pIdx, start, 'single']);
      for (let k = 0; k < 6; k += 1) {
        bonds.push([start + k, start + ((k + 1) % 6), k % 2 === 0 ? 'double' : 'single']);
      }
    };
    addPh(yDir < 0 ? -42 : 42);
    addPh(yDir < 0 ? 18 : -18);
  };

  // top[1] is right-most C of top Cp ring; bot[1] is right-most C of bottom Cp ring
  attachPPh2(1, -1);
  attachPPh2(6, 1);

  const cx = atoms.reduce((s, a) => s + a.dx, 0) / atoms.length;
  const cy = atoms.reduce((s, a) => s + a.dy, 0) / atoms.length;
  atoms.forEach((a) => { a.dx -= cx; a.dy -= cy; });
  return { atoms, bonds };
}

const MACRO_BUILDERS: Record<string, () => NormalizedMacroTemplate> = {
  'custom:c60': buildC60,
  'custom:c70': buildC70,
  'custom:swcnt55': buildSwcnt55,
  'custom:corannulene': buildCorannulene,
  'custom:hbc': buildHBC,
  'custom:circumcoronene': buildCircumcoronene,
  'custom:cubane': buildCubane,
  'custom:dodecahedrane': buildDodecahedrane,
  'custom:ferrocene': buildFerrocene,
  'custom:dppf': buildDppf,
};

export function getCustomMacroTemplate(key: string): NormalizedMacroTemplate | null {
  const fn = MACRO_BUILDERS[key];
  return fn ? fn() : null;
}
