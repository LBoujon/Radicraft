/**
 * Quantitative NMR chemical-shift comparison metrics (MAE, RMSE, CMAE, Max Error, R²)
 * for benchmarking Local/Online predictions or GIAO DFT results against experimental
 * peak lists or reference spectra (DP4+ / Tantillo / CHESHIRE conventions).
 * Zero external dependencies, 100% offline.
 */

export interface ShiftComparisonPair {
  calc: number;
  exp: number;
  diff: number; // calc - exp
  corrected: number;
  correctedDiff: number;
}

export interface ShiftComparisonMetrics {
  nMatched: number;
  nCalc: number;
  nExp: number;
  mae: number;
  rmse: number;
  maxError: number;
  /** Corrected MAE after optimal linear scaling δ_corr = slope * δ_calc + intercept. */
  cmae: number;
  /** Pearson R² (coefficient of determination). */
  rSquared: number;
  slope: number;
  intercept: number;
  pairs: ShiftComparisonPair[];
}

/**
 * Parses a pasted experimental NMR chemical shift list (ACS text, comma/space/newline
 * separated numbers, optionally containing multiplicities/J values inside parentheses)
 * into descending numeric chemical shifts in ppm.
 */
export function parseExperimentalShiftList(raw: string): number[] {
  if (!raw || !raw.trim()) return [];
  // Remove parenthetical annotations like "(d, J = 8.4 Hz, 2H)" or "(br s, 1H)"
  // and header prefixes like "1H NMR (400 MHz, CDCl3) δ"
  let cleaned = raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^[^δ\d-]*δ\s*/i, ' ')
    .replace(/\b\d+\s*MHz\b/gi, ' ')
    .replace(/\bCDCl3\b|\bDMSO-d6\b|\bD2O\b|\bCD3OD\b/gi, ' ');

  // Support ranges like "7.35–7.28" or "7.35-7.28" by replacing with midpoint
  cleaned = cleaned.replace(/(-?\d+(?:\.\d+)?)\s*[–—]\s*(-?\d+(?:\.\d+)?)/g, (_m, a, b) => {
    const mid = (parseFloat(a) + parseFloat(b)) / 2;
    return Number.isFinite(mid) ? mid.toFixed(2) : ' ';
  });

  const matches = cleaned.match(/-?\d+(?:\.\d+)?/g) ?? [];
  const nums = matches
    .map((t) => parseFloat(t))
    .filter((v) => Number.isFinite(v) && v >= -350 && v <= 450);

  return nums.sort((a, b) => b - a);
}

/**
 * Matches calculated shifts against reference/experimental shifts using optimal 1D
 * order-preserving DP (when counts differ, selects the best monotone subset of size
 * min(nCalc, nExp) minimizing total squared error — guaranteed optimal in 1D!) and
 * computes MAE, RMSE, Max Error, linear-scaled CMAE, and R².
 */
export function computeShiftMetrics(
  calcDeltas: readonly number[],
  expDeltas: readonly number[],
): ShiftComparisonMetrics | null {
  const cSorted = [...calcDeltas].filter(Number.isFinite).sort((a, b) => b - a);
  const eSorted = [...expDeltas].filter(Number.isFinite).sort((a, b) => b - a);
  const nC = cSorted.length;
  const nE = eSorted.length;
  if (nC === 0 || nE === 0) return null;

  let matchedCalc: number[] = [];
  let matchedExp: number[] = [];

  if (nC === nE) {
    matchedCalc = cSorted;
    matchedExp = eSorted;
  } else {
    // Optimal order-preserving matching via DP over the shorter array against the longer array
    const swap = nC > nE;
    const shortArr = swap ? eSorted : cSorted;
    const longArr = swap ? cSorted : eSorted;
    const m = shortArr.length;
    const n = longArr.length;

    // dp[i][j] = min sum of |short[0..i-1] - long[chosen]| using first j elements of long
    const INF = 1e18;
    const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(INF));
    const take: boolean[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(false));
    for (let j = 0; j <= n; j += 1) dp[0][j] = 0;

    for (let i = 1; i <= m; i += 1) {
      for (let j = i; j <= n; j += 1) {
        const skipCost = dp[i][j - 1];
        const diff = shortArr[i - 1] - longArr[j - 1];
        const matchCost = dp[i - 1][j - 1] + diff * diff;
        if (matchCost <= skipCost) {
          dp[i][j] = matchCost;
          take[i][j] = true;
        } else {
          dp[i][j] = skipCost;
        }
      }
    }

    const pickedShort: number[] = [];
    const pickedLong: number[] = [];
    let i = m;
    let j = n;
    while (i > 0 && j > 0) {
      if (take[i][j]) {
        pickedShort.push(shortArr[i - 1]);
        pickedLong.push(longArr[j - 1]);
        i -= 1;
        j -= 1;
      } else {
        j -= 1;
      }
    }
    pickedShort.reverse();
    pickedLong.reverse();
    if (swap) {
      matchedExp = pickedShort;
      matchedCalc = pickedLong;
    } else {
      matchedCalc = pickedShort;
      matchedExp = pickedLong;
    }
  }

  const k = matchedCalc.length;
  if (k === 0) return null;

  let absSum = 0;
  let sqSum = 0;
  let maxErr = 0;
  let meanC = 0;
  let meanE = 0;
  for (let i = 0; i < k; i += 1) {
    const err = Math.abs(matchedCalc[i] - matchedExp[i]);
    absSum += err;
    sqSum += err * err;
    if (err > maxErr) maxErr = err;
    meanC += matchedCalc[i];
    meanE += matchedExp[i];
  }
  meanC /= k;
  meanE /= k;

  let sCC = 0;
  let sEE = 0;
  let sCE = 0;
  for (let i = 0; i < k; i += 1) {
    const dc = matchedCalc[i] - meanC;
    const de = matchedExp[i] - meanE;
    sCC += dc * dc;
    sEE += de * de;
    sCE += dc * de;
  }

  const slope = sCC > 1e-12 ? sCE / sCC : 1;
  const intercept = meanE - slope * meanC;
  const rSquared = (sCC > 1e-12 && sEE > 1e-12)
    ? Math.max(0, Math.min(1, (sCE * sCE) / (sCC * sEE)))
    : (k === 1 && maxErr < 1e-6 ? 1 : 0);

  let cmaeSum = 0;
  const pairs: ShiftComparisonPair[] = [];
  for (let i = 0; i < k; i += 1) {
    const calc = matchedCalc[i];
    const exp = matchedExp[i];
    const corrected = slope * calc + intercept;
    const corrDiff = corrected - exp;
    cmaeSum += Math.abs(corrDiff);
    pairs.push({
      calc,
      exp,
      diff: Number((calc - exp).toFixed(3)),
      corrected: Number(corrected.toFixed(3)),
      correctedDiff: Number(corrDiff.toFixed(3)),
    });
  }

  return {
    nMatched: k,
    nCalc: nC,
    nExp: nE,
    mae: Number((absSum / k).toFixed(3)),
    rmse: Number(Math.sqrt(sqSum / k).toFixed(3)),
    maxError: Number(maxErr.toFixed(3)),
    cmae: Number((cmaeSum / k).toFixed(3)),
    rSquared: Number(rSquared.toFixed(4)),
    slope: Number(slope.toFixed(4)),
    intercept: Number(intercept.toFixed(3)),
    pairs,
  };
}
