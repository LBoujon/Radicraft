/**
 * Pure TypeScript 2nd-order quantum spin Hamiltonian solver for isolated
 * spin-1/2 systems (n = 2, 3, or 4 nuclei).
 *
 * Solves the isotropic high-resolution liquid-state NMR Hamiltonian (in Hz):
 *
 *   H = sum_i (-nu_i * I_{iz}) + sum_{i < j} J_{ij} * (I_i · I_j)
 *
 * Exploits exact conservation of total longitudinal magnetization M_z = sum_i I_{iz}
 * to block-diagonalize H by Hamming weight k in {0, ..., n} (maximum block size 6x6
 * for n = 4), diagonalizes each symmetric block with cyclic Jacobi rotations, and
 * computes all allowed Delta-M_z = ±1 transitions with exact intensities
 * proportional to |<r | sum_i I_{ix} | s>|^2, strictly normalized so total area = n.
 *
 * Zero external dependencies.
 */

export interface QuantumSpinInput {
  /** Larmor resonance frequencies nu_i in Hz (length n, where 2 <= n <= 4). */
  frequenciesHz: number[];
  /** Symmetric n x n scalar coupling matrix J_{ij} in Hz (diagonal ignored). */
  couplingsHz: number[][];
  /** Optional grouping ID per spin (e.g. parent NmrSignal.id) for transition attribution. */
  signalIds?: string[];
  /** Minimum normalized intensity threshold below which negligible transitions are pruned (default 1e-6). */
  intensityCutoff?: number;
  /** Frequency tolerance (Hz) for merging degenerate lines sharing the same signalId (default 1e-4). */
  mergeToleranceHz?: number;
}

export interface QuantumTransition {
  /** Exact transition frequency in Hz. */
  frequencyHz: number;
  /** Exact normalized line intensity (all transitions sum strictly to n). */
  intensity: number;
  /** Index of the spin contributing the largest transition amplitude. */
  dominantSpinIndex: number;
  /** Signal ID of the dominant group (if signalIds were provided). */
  signalId?: string;
}

export interface QuantumSpinResult {
  spinCount: number;
  /** Sorted eigenvalues of H (Hz) across all M_z blocks. */
  eigenvaluesHz: number[];
  /** Allowed Delta-M_z = ±1 transitions sorted ascending by frequencyHz. */
  transitions: QuantumTransition[];
  /** Sum of transition intensities (always equals spinCount within floating-point precision). */
  totalIntensity: number;
}

export interface SymmetricEigenResult {
  /** Eigenvalues sorted ascending. */
  eigenvalues: number[];
  /**
   * Orthonormal eigenvectors stored column-major as `eigenvectors[row][col]`,
   * where column `col` corresponds to `eigenvalues[col]`.
   */
  eigenvectors: number[][];
}

/**
 * Pure TypeScript cyclic Jacobi eigensolver for real symmetric matrices.
 * Numerically stable and exact to ~1e-13 for small/medium dense symmetric matrices.
 */
export function jacobiSymmetricEigen(
  matrix: number[][],
  maxSweeps = 60,
  tol = 1e-13,
): SymmetricEigenResult {
  const n = matrix.length;
  if (n === 0) return { eigenvalues: [], eigenvectors: [] };
  if (n === 1) {
    return {
      eigenvalues: [matrix[0][0]],
      eigenvectors: [[1]],
    };
  }

  // Symmetrize working copy A and initialize V = I
  const a: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => 0.5 * (matrix[i][j] + matrix[j][i])),
  );
  const v: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  );

  // Scale tolerance to matrix Frobenius norm so large Hz shifts still converge cleanly
  let normSq = 0;
  for (let i = 0; i < n; i += 1) {
    for (let j = 0; j < n; j += 1) {
      normSq += a[i][j] * a[i][j];
    }
  }
  const eps = Math.max(tol, Math.sqrt(normSq) * tol);

  for (let sweep = 0; sweep < maxSweeps; sweep += 1) {
    let maxOff = 0;
    for (let p = 0; p < n - 1; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        const apq = Math.abs(a[p][q]);
        if (apq > maxOff) maxOff = apq;
      }
    }
    if (maxOff <= eps) break;

    for (let p = 0; p < n - 1; p += 1) {
      for (let q = p + 1; q < n; q += 1) {
        const apq = a[p][q];
        if (Math.abs(apq) <= eps * 0.1) continue;

        const app = a[p][p];
        const aqq = a[q][q];
        const tau = (aqq - app) / (2 * apq);
        const t = tau >= 0
          ? 1 / (tau + Math.sqrt(1 + tau * tau))
          : -1 / (-tau + Math.sqrt(1 + tau * tau));
        const c = 1 / Math.sqrt(1 + t * t);
        const s = t * c;

        // Update diagonal elements and zero out (p, q)
        a[p][p] = app - t * apq;
        a[q][q] = aqq + t * apq;
        a[p][q] = 0;
        a[q][p] = 0;

        // Update remaining off-diagonal entries symmetrically
        for (let r = 0; r < n; r += 1) {
          if (r === p || r === q) continue;
          const arp = a[r][p];
          const arq = a[r][q];
          const nrp = c * arp - s * arq;
          const nrq = s * arp + c * arq;
          a[r][p] = nrp;
          a[p][r] = nrp;
          a[r][q] = nrq;
          a[q][r] = nrq;
        }

        // Accumulate orthogonal rotation into V
        for (let r = 0; r < n; r += 1) {
          const vrp = v[r][p];
          const vrq = v[r][q];
          v[r][p] = c * vrp - s * vrq;
          v[r][q] = s * vrp + c * vrq;
        }
      }
    }
  }

  // Sort eigenvalues ascending and reorder eigenvector columns accordingly
  const order = Array.from({ length: n }, (_, i) => i).sort((i, j) => a[i][i] - a[j][j]);
  const eigenvalues = order.map((idx) => a[idx][idx]);
  const eigenvectors = Array.from({ length: n }, (_, r) => order.map((col) => v[r][col]));
  return { eigenvalues, eigenvectors };
}

function popcount(mask: number): number {
  let x = mask;
  let c = 0;
  while (x > 0) {
    c += x & 1;
    x >>>= 1;
  }
  return c;
}

/**
 * Builds and diagonalizes the isotropic spin-1/2 Hamiltonian for n in [2, 4]
 * and returns all allowed Delta-M_z = ±1 transitions with exact intensities
 * normalized so that sum(intensity) === n.
 */
export function solveQuantumSpinSystem(input: QuantumSpinInput): QuantumSpinResult {
  const { frequenciesHz, couplingsHz, signalIds } = input;
  const n = frequenciesHz.length;
  if (n < 2 || n > 4) {
    throw new Error(`solveQuantumSpinSystem supports 2 <= n <= 4 spins, got n=${n}`);
  }
  if (couplingsHz.length !== n) {
    throw new Error(`couplingsHz must be an ${n}x${n} matrix`);
  }

  const intensityCutoff = input.intensityCutoff ?? 1e-6;
  const mergeToleranceHz = input.mergeToleranceHz ?? 1e-4;

  // Shift chemical shifts around mean frequency for floating-point precision
  // (since H = -nuMean * F_z + H_tilde and [F_z, H_tilde] = 0).
  const nuMean = frequenciesHz.reduce((acc, f) => acc + f, 0) / n;
  const relFreq = frequenciesHz.map((f) => f - nuMean);

  // Symmetrize J matrix
  const J: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => {
      if (i === j) return 0;
      const a = couplingsHz[i]?.[j] ?? 0;
      const b = couplingsHz[j]?.[i] ?? 0;
      return 0.5 * (a + b);
    }),
  );

  // Group product basis states |b> (bit i = 0 => alpha (+1/2), bit i = 1 => beta (-1/2))
  // by k = number of beta spins (M_z = n/2 - k).
  const dim = 1 << n;
  const blocks: number[][] = Array.from({ length: n + 1 }, () => []);
  for (let b = 0; b < dim; b += 1) {
    blocks[popcount(b)].push(b);
  }

  interface SolvedBlock {
    basis: number[];
    eigenvalues: number[]; // shifted eigenvalues of H_tilde
    eigenvectors: number[][]; // [basisIdx][eigIdx]
    mz: number;
  }

  const solvedBlocks: SolvedBlock[] = [];
  const allEigenvaluesHz: number[] = [];

  for (let k = 0; k <= n; k += 1) {
    const basis = blocks[k];
    const m = basis.length;
    const mz = 0.5 * n - k;
    const hBlock: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));

    for (let u = 0; u < m; u += 1) {
      const bu = basis[u];
      // Diagonal element: sum_i (-relFreq_i * m_i) + sum_{i<j} J_{ij} * m_i * m_j
      let diag = 0;
      for (let i = 0; i < n; i += 1) {
        const mi = (bu & (1 << i)) === 0 ? 0.5 : -0.5;
        diag -= relFreq[i] * mi;
        for (let j = i + 1; j < n; j += 1) {
          const mj = (bu & (1 << j)) === 0 ? 0.5 : -0.5;
          diag += J[i][j] * mi * mj;
        }
      }
      hBlock[u][u] = diag;

      // Off-diagonal flip-flop elements: <b'| (1/2) J_{ij} (I_{i+}I_{j-} + I_{i-}I_{j+}) |b> = 0.5 * J_{ij}
      for (let v = u + 1; v < m; v += 1) {
        const diff = bu ^ basis[v];
        if (popcount(diff) === 2) {
          // Since both states have the same Hamming weight k, the two differing bits are guaranteed opposite
          const i = trailingZeroBits(diff);
          const j = trailingZeroBits(diff & ~(1 << i));
          const val = 0.5 * J[i][j];
          hBlock[u][v] = val;
          hBlock[v][u] = val;
        }
      }
    }

    const { eigenvalues, eigenvectors } = jacobiSymmetricEigen(hBlock);
    solvedBlocks.push({ basis, eigenvalues, eigenvectors, mz });
    for (const ev of eigenvalues) {
      allEigenvaluesHz.push(-nuMean * mz + ev);
    }
  }

  allEigenvaluesHz.sort((a, b) => a - b);

  // Precompute signalId -> member spin indices & mean frequency for transition attribution
  const signalGroups = new Map<string, { spins: number[]; meanFreq: number }>();
  if (signalIds && signalIds.length === n) {
    for (let i = 0; i < n; i += 1) {
      const id = signalIds[i];
      if (!signalGroups.has(id)) signalGroups.set(id, { spins: [], meanFreq: 0 });
      signalGroups.get(id)!.spins.push(i);
    }
    for (const grp of signalGroups.values()) {
      grp.meanFreq = grp.spins.reduce((acc, idx) => acc + frequenciesHz[idx], 0) / grp.spins.length;
    }
  }

  // Exact allowed transitions: k (M_z) -> k + 1 (M_z - 1) via F_x = sum_i I_{ix}
  // Exact sum of |<s | F_x | r>|^2 over all Delta-M_z = -1 pairs is n * 2^(n - 3).
  const rawTransitions: Array<{
    frequencyHz: number;
    rawIntensity: number;
    dominantSpinIndex: number;
    signalId?: string;
  }> = [];
  let rawTotal = 0;

  for (let k = 0; k < n; k += 1) {
    const upper = solvedBlocks[k]; // higher M_z
    const lower = solvedBlocks[k + 1]; // M_z - 1
    const mU = upper.basis.length;
    const mL = lower.basis.length;

    // Map lower basis state integer -> index inside lower.basis
    const lowerIndex = new Map<number, number>();
    for (let v = 0; v < mL; v += 1) {
      lowerIndex.set(lower.basis[v], v);
    }

    // Build per-spin transition matrices T^(i)[u][v] = 0.5 if lower.basis[v] == upper.basis[u] | (1 << i)
    // and project into eigenbasis: M^(i)[r][s] = sum_{u, v} U[u][r] * 0.5 * L[v][s]
    const ampBySpin: number[][][] = Array.from({ length: n }, () =>
      Array.from({ length: mU }, () => new Array<number>(mL).fill(0)),
    );

    for (let u = 0; u < mU; u += 1) {
      const bu = upper.basis[u];
      for (let i = 0; i < n; i += 1) {
        if ((bu & (1 << i)) !== 0) continue; // bit i must flip 0 (alpha) -> 1 (beta)
        const v = lowerIndex.get(bu | (1 << i));
        if (v === undefined) continue;
        for (let r = 0; r < mU; r += 1) {
          const ur = upper.eigenvectors[u][r];
          if (ur === 0) continue;
          const row = ampBySpin[i][r];
          for (let s = 0; s < mL; s += 1) {
            row[s] += 0.5 * ur * lower.eigenvectors[v][s];
          }
        }
      }
    }

    for (let r = 0; r < mU; r += 1) {
      for (let s = 0; s < mL; s += 1) {
        let totalAmp = 0;
        let domSpin = 0;
        let domAbs = -1;
        for (let i = 0; i < n; i += 1) {
          const a = ampBySpin[i][r][s];
          totalAmp += a;
          const absA = Math.abs(a);
          if (absA > domAbs + 1e-12) {
            domAbs = absA;
            domSpin = i;
          }
        }

        const rawIntensity = totalAmp * totalAmp;
        rawTotal += rawIntensity;
        if (rawIntensity <= 1e-14) continue;

        // Exact transition frequency: E_full(lower, s) - E_full(upper, r) = nuMean + (E_tilde_s - E_tilde_r)
        const freqHz = nuMean + (lower.eigenvalues[s] - upper.eigenvalues[r]);

        // Attribute to signalId with strongest group transition amplitude (tie-break by frequency proximity)
        let attributedSignalId = signalIds?.[domSpin];
        if (signalGroups.size > 0) {
          let bestSigId: string | undefined;
          let bestScore = -1;
          let bestFreqDist = Infinity;
          for (const [sid, grp] of signalGroups.entries()) {
            let groupAmpSq = 0;
            for (const spinIdx of grp.spins) {
              const a = ampBySpin[spinIdx][r][s];
              groupAmpSq += a * a;
            }
            const fDist = Math.abs(freqHz - grp.meanFreq);
            if (
              groupAmpSq > bestScore + 1e-10 ||
              (Math.abs(groupAmpSq - bestScore) <= 1e-10 && fDist < bestFreqDist)
            ) {
              bestScore = groupAmpSq;
              bestFreqDist = fDist;
              bestSigId = sid;
            }
          }
          if (bestSigId !== undefined) attributedSignalId = bestSigId;
        }

        rawTransitions.push({
          frequencyHz: freqHz,
          rawIntensity,
          dominantSpinIndex: domSpin,
          signalId: attributedSignalId,
        });
      }
    }
  }

  // Strictly normalize total intensity to n spins
  const normFactor = rawTotal > 0 ? n / rawTotal : 0;
  const scaled: QuantumTransition[] = [];
  for (const t of rawTransitions) {
    const intensity = t.rawIntensity * normFactor;
    if (intensity >= intensityCutoff) {
      scaled.push({
        frequencyHz: t.frequencyHz,
        intensity,
        dominantSpinIndex: t.dominantSpinIndex,
        signalId: t.signalId,
      });
    }
  }

  // Re-normalize tiny pruned tail so conservation of total integral = n is exact
  const keptSum = scaled.reduce((acc, t) => acc + t.intensity, 0);
  if (keptSum > 0 && Math.abs(keptSum - n) > 1e-12) {
    const fix = n / keptSum;
    for (const t of scaled) t.intensity *= fix;
  }

  // Sort ascending by frequency and merge degenerate lines sharing the same signalId
  scaled.sort((a, b) => a.frequencyHz - b.frequencyHz);
  const merged: QuantumTransition[] = [];
  for (const t of scaled) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      prev.signalId === t.signalId &&
      Math.abs(t.frequencyHz - prev.frequencyHz) <= mergeToleranceHz
    ) {
      const wSum = prev.intensity + t.intensity;
      prev.frequencyHz = (prev.frequencyHz * prev.intensity + t.frequencyHz * t.intensity) / wSum;
      prev.intensity = wSum;
    } else {
      merged.push({ ...t });
    }
  }

  const totalIntensity = merged.reduce((acc, t) => acc + t.intensity, 0);
  return {
    spinCount: n,
    eigenvaluesHz: allEigenvaluesHz,
    transitions: merged,
    totalIntensity,
  };
}

function trailingZeroBits(x: number): number {
  let v = x >>> 0;
  if (v === 0) return 32;
  let c = 0;
  while ((v & 1) === 0) {
    v >>>= 1;
    c += 1;
  }
  return c;
}
