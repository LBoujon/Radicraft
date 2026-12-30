export interface Point2D {
  x: number;
  y: number;
}

export interface AlignBondRef {
  a: string;
  b: string;
}

/**
 * Robustly aligns cleaned 2D coordinates onto the original drawing coordinates using
 * bond-sanity prior weights + Iteratively Reweighted Least Squares (IRLS) 2D Procrustes.
 *
 * Unlike unweighted L2 Procrustes, dragging one or a few atoms far away does not rotate
 * or shift the rest of the molecule: the intact core keeps its exact orientation and
 * position while misplaced atoms snap back into place.
 *
 * Uses proper 2D rotation only (no reflection) so 2D stereochemistry is always preserved.
 */
export function alignCleaned2DCoordinates(
  atomIds: readonly string[],
  originals: ReadonlyMap<string, Point2D>,
  cleaned: ReadonlyMap<string, Point2D>,
  bonds: readonly AlignBondRef[],
  activeBondLen: number,
): Map<string, Point2D> {
  const n = atomIds.length;
  const result = new Map<string, Point2D>();
  if (n === 0) return result;
  if (n === 1) {
    const id = atomIds[0];
    const orig = originals.get(id) ?? { x: 0, y: 0 };
    result.set(id, { x: orig.x, y: orig.y });
    return result;
  }

  // Compute uniform scale from cleaned bond lengths -> activeBondLen
  const cleanLengths: number[] = [];
  for (const bond of bonds) {
    const a = cleaned.get(bond.a);
    const b = cleaned.get(bond.b);
    if (!a || !b) continue;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len > 0.001) cleanLengths.push(len);
  }
  const meanCleanLen = cleanLengths.length
    ? cleanLengths.reduce((s, l) => s + l, 0) / cleanLengths.length
    : activeBondLen;
  const scale = activeBondLen / meanCleanLen;

  const origPts = atomIds.map((id) => originals.get(id)!);
  const cleanPts = atomIds.map((id) => {
    const p = cleaned.get(id)!;
    return { x: p.x * scale, y: p.y * scale };
  });

  // Initial bond-sanity prior: atoms whose incident bonds are ALL stretched/compressed get
  // low initial weight, while intact neighbors (with at least one normal bond) stay at ~1.
  const incidentErrors = new Map<string, number[]>();
  for (const id of atomIds) incidentErrors.set(id, []);
  for (const bond of bonds) {
    const a = originals.get(bond.a);
    const b = originals.get(bond.b);
    if (!a || !b) continue;
    const origLen = Math.hypot(b.x - a.x, b.y - a.y);
    const relErr = Math.abs(origLen - activeBondLen) / Math.max(1, activeBondLen);
    incidentErrors.get(bond.a)?.push(relErr);
    incidentErrors.get(bond.b)?.push(relErr);
  }

  const weights = atomIds.map((id) => {
    const errs = incidentErrors.get(id);
    if (!errs || errs.length === 0) return 1;
    // Use minimum incident bond error so an intact atom bonded to one dragged outlier stays anchored
    const minErr = Math.min(...errs);
    return 1 / (1 + (minErr / 0.35) ** 2);
  });

  const delta = Math.max(6, activeBondLen * 0.2);
  let rotation = 0;
  let origCx = 0;
  let origCy = 0;
  let cleanCx = 0;
  let cleanCy = 0;

  const iterations = n >= 3 ? 6 : 1;
  for (let iter = 0; iter < iterations; iter += 1) {
    let wSum = 0;
    origCx = 0;
    origCy = 0;
    cleanCx = 0;
    cleanCy = 0;
    for (let i = 0; i < n; i += 1) {
      const w = weights[i];
      wSum += w;
      origCx += w * origPts[i].x;
      origCy += w * origPts[i].y;
      cleanCx += w * cleanPts[i].x;
      cleanCy += w * cleanPts[i].y;
    }
    if (wSum <= 1e-12) {
      wSum = n;
      origCx = origPts.reduce((s, p) => s + p.x, 0);
      origCy = origPts.reduce((s, p) => s + p.y, 0);
      cleanCx = cleanPts.reduce((s, p) => s + p.x, 0);
      cleanCy = cleanPts.reduce((s, p) => s + p.y, 0);
    }
    origCx /= wSum;
    origCy /= wSum;
    cleanCx /= wSum;
    cleanCy /= wSum;

    let cross = 0;
    let dot = 0;
    for (let i = 0; i < n; i += 1) {
      const w = weights[i];
      const pX = origPts[i].x - origCx;
      const pY = origPts[i].y - origCy;
      const qX = cleanPts[i].x - cleanCx;
      const qY = cleanPts[i].y - cleanCy;
      cross += w * (qX * pY - qY * pX);
      dot += w * (qX * pX + qY * pY);
    }
    rotation = Math.hypot(cross, dot) > 1e-8 ? Math.atan2(cross, dot) : 0;

    if (iter + 1 < iterations) {
      const cos = Math.cos(rotation);
      const sin = Math.sin(rotation);
      for (let i = 0; i < n; i += 1) {
        const qX = cleanPts[i].x - cleanCx;
        const qY = cleanPts[i].y - cleanCy;
        const tx = qX * cos - qY * sin + origCx;
        const ty = qX * sin + qY * cos + origCy;
        const r = Math.hypot(tx - origPts[i].x, ty - origPts[i].y);
        weights[i] = 1 / (1 + (r / delta) ** 2);
      }
    }
  }

  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  for (let i = 0; i < n; i += 1) {
    const qX = cleanPts[i].x - cleanCx;
    const qY = cleanPts[i].y - cleanCy;
    result.set(atomIds[i], {
      x: qX * cos - qY * sin + origCx,
      y: qX * sin + qY * cos + origCy,
    });
  }
  return result;
}
