/**
 * Pure-TypeScript reaction stoichiometry helper.
 * Groups connected molecular fragments in a Drawing, classifies them relative to a reaction arrow
 * (reactant vs. product), and computes moles, mass, volume, limiting reagent, and theoretical yield.
 */
import type { Atom, Bond, Drawing, Note } from '../types.ts';

export type StoichRole = 'reactant' | 'product' | 'ignored';

export interface ReactionFragment {
  id: string;
  atomIds: string[];
  cx: number;
  cy: number;
  defaultRole: StoichRole;
  /** Projection coordinate along the reaction arrow unit vector. */
  proj: number;
}

export interface StoichEntry {
  id: string;
  name: string;
  formula: string;
  mw: number;
  role: StoichRole;
  /** Stoichiometric coefficient (1, 2, ...). */
  coeff: number;
  /** User-entered equivalents (for reactants, 1.0 = reference/limiting). */
  equiv: number;
  /** Optional purity / wt% for reactants (default 100%). */
  purityPct?: number;
  /** Optional density (g/mL) for liquid reagents. */
  density?: number;
}

export interface StoichComputedRow extends StoichEntry {
  molesMmol: number;
  /** Required mass to weigh (for reactants, adjusted by purity) or theoretical mass (for products). */
  massMg: number;
  /** Expected product mass after applying yieldPct (for products; equals massMg for reactants). */
  expectedMassMg: number;
  volumeMl: number | null;
  isLimiting: boolean;
}

/** Find connected atom components (molecular fragments) in a Drawing. */
export function findConnectedFragments(atoms: Atom[], bonds: Bond[]): Array<{ atomIds: string[]; cx: number; cy: number }> {
  if (!atoms.length) return [];
  const atomMap = new Map<string, Atom>();
  const adj = new Map<string, string[]>();
  for (const a of atoms) {
    atomMap.set(a.id, a);
    adj.set(a.id, []);
  }
  for (const b of bonds) {
    if (adj.has(b.a) && adj.has(b.b)) {
      adj.get(b.a)!.push(b.b);
      adj.get(b.b)!.push(b.a);
    }
  }
  const visited = new Set<string>();
  const groups: Array<{ atomIds: string[]; cx: number; cy: number }> = [];
  for (const a of atoms) {
    if (visited.has(a.id)) continue;
    const queue = [a.id];
    const ids: string[] = [];
    visited.add(a.id);
    while (queue.length) {
      const cur = queue.shift()!;
      ids.push(cur);
      for (const nb of adj.get(cur) ?? []) {
        if (!visited.has(nb)) {
          visited.add(nb);
          queue.push(nb);
        }
      }
    }
    let sx = 0;
    let sy = 0;
    for (const id of ids) {
      const pt = atomMap.get(id)!;
      sx += pt.x;
      sy += pt.y;
    }
    groups.push({ atomIds: ids, cx: sx / ids.length, cy: sy / ids.length });
  }
  return groups;
}

/**
 * Partition connected fragments into reactants (behind arrow midpoint) and products (ahead of it).
 * Works cleanly for horizontal, vertical, and angled arrows.
 */
export function classifyFragmentsByArrow(drawing: Drawing, arrow: Note): ReactionFragment[] {
  const mx = arrow.x;
  const my = arrow.y;
  const rad = ((arrow.angle ?? 0) * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uy = Math.sin(rad);

  const groups = findConnectedFragments(drawing.atoms, drawing.bonds);
  return groups
    .map((g, idx) => {
      const proj = (g.cx - mx) * ux + (g.cy - my) * uy;
      const defaultRole: StoichRole = proj < 0 ? 'reactant' : 'product';
      return {
        id: `frag_${idx}`,
        atomIds: g.atomIds,
        cx: g.cx,
        cy: g.cy,
        defaultRole,
        proj,
      };
    })
    .sort((a, b) => a.proj - b.proj);
}

/** Compute mmol, mg, and mL for every reactant/product relative to the reference scale (baseMmol). */
export function computeStoichiometry(entries: StoichEntry[], baseMmol: number, yieldPct = 100): StoichComputedRow[] {
  const scale = Number.isFinite(baseMmol) && baseMmol > 0 ? baseMmol : 1;
  const yieldFrac = Number.isFinite(yieldPct) && yieldPct > 0 ? Math.min(100, yieldPct) / 100 : 1;
  const reactants = entries.filter((e) => e.role === 'reactant' && e.mw > 0 && e.coeff > 0);
  // Limiting reagent has the smallest effective moles / coeff ratio
  let minRatio = Infinity;
  let limitingId: string | null = null;
  for (const r of reactants) {
    const ratio = (r.equiv > 0 ? r.equiv : r.coeff) / r.coeff;
    if (ratio < minRatio) {
      minRatio = ratio;
      limitingId = r.id;
    }
  }

  return entries.map((e) => {
    if (e.role === 'ignored' || e.mw <= 0) {
      return { ...e, molesMmol: 0, massMg: 0, expectedMassMg: 0, volumeMl: null, isLimiting: false };
    }
    const molesMmol = e.role === 'reactant'
      ? scale * (e.equiv > 0 ? e.equiv : e.coeff)
      : scale * (Number.isFinite(minRatio) ? minRatio : 1) * e.coeff;
    const pureMassMg = molesMmol * e.mw; // mmol * (g/mol) === mg
    const purity = e.role === 'reactant' && e.purityPct && e.purityPct > 0 && e.purityPct <= 100 ? e.purityPct / 100 : 1;
    const massMg = e.role === 'reactant' ? pureMassMg / purity : pureMassMg;
    const expectedMassMg = e.role === 'product' ? pureMassMg * yieldFrac : massMg;
    const volumeMl = e.density && e.density > 0 ? massMg / 1000 / e.density : null;
    return {
      ...e,
      molesMmol,
      massMg,
      expectedMassMg,
      volumeMl,
      isLimiting: e.id === limitingId,
    };
  });
}

export function stoichiometryToCsv(rows: StoichComputedRow[]): string {
  const header = ['Name', 'Formula', 'Role', 'MW (g/mol)', 'Coeff', 'Equiv', 'mmol', 'Mass (mg)', 'Density (g/mL)', 'Volume (mL)', 'Limiting'];
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const lines = [header.join(',')];
  for (const r of rows) {
    if (r.role === 'ignored') continue;
    lines.push([
      esc(r.name),
      esc(r.formula),
      r.role,
      r.mw.toFixed(2),
      String(r.coeff),
      r.role === 'reactant' ? r.equiv.toFixed(2) : '',
      r.molesMmol.toFixed(3),
      r.massMg.toFixed(1),
      r.density ? r.density.toFixed(3) : '',
      r.volumeMl !== null ? r.volumeMl.toFixed(3) : '',
      r.isLimiting ? 'yes' : '',
    ].join(','));
  }
  return lines.join('\n');
}

export function stoichiometryToMarkdown(rows: StoichComputedRow[]): string {
  const lines = [
    '| Species | Formula | Role | MW (g/mol) | Equiv | mmol | Mass (mg) | Vol (mL) |',
    '| :--- | :--- | :--- | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const r of rows) {
    if (r.role === 'ignored') continue;
    const name = r.isLimiting ? `${r.name} (lim.)` : r.name;
    lines.push(
      `| ${name} | ${r.formula} | ${r.role} | ${r.mw.toFixed(2)} | ${r.role === 'reactant' ? r.equiv.toFixed(2) : '—'} | ${r.molesMmol.toFixed(3)} | ${r.massMg.toFixed(1)} | ${r.volumeMl !== null ? r.volumeMl.toFixed(3) : '—'} |`,
    );
  }
  return lines.join('\n');
}
