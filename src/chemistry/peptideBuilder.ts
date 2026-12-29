/**
 * Lightweight pure-TypeScript peptide sequence -> SMILES builder.
 * Supports 1-letter sequences with explicit prefix (e.g. "pep:AGLV")
 * and hyphenated 3-letter sequences (e.g. "Ala-Gly-Val", "H-Tyr-Gly-Gly-Phe-Leu-OH").
 * Zero external dependencies, MIT-clean, 100% offline.
 */

const AA_1_TO_3: Record<string, string> = {
  A: 'Ala', R: 'Arg', N: 'Asn', D: 'Asp', C: 'Cys',
  E: 'Glu', Q: 'Gln', G: 'Gly', H: 'His', I: 'Ile',
  L: 'Leu', K: 'Lys', M: 'Met', F: 'Phe', P: 'Pro',
  S: 'Ser', T: 'Thr', W: 'Trp', Y: 'Tyr', V: 'Val',
};

/**
 * Residue backbone SMILES fragment from N-terminus attachment point to C-terminal carbonyl.
 * Joined with "N...C(=O)" + next residue, capped with "O" at C-terminus.
 */
const AA_RESIDUE_SMILES: Record<string, string> = {
  Ala: 'N[C@@H](C)C(=O)',
  Arg: 'N[C@@H](CCCNC(=N)N)C(=O)',
  Asn: 'N[C@@H](CC(=O)N)C(=O)',
  Asp: 'N[C@@H](CC(=O)O)C(=O)',
  Cys: 'N[C@@H](CS)C(=O)',
  Glu: 'N[C@@H](CCC(=O)O)C(=O)',
  Gln: 'N[C@@H](CCC(=O)N)C(=O)',
  Gly: 'NCC(=O)',
  His: 'N[C@@H](Cc1c[nH]cn1)C(=O)',
  Ile: 'N[C@@H]([C@H](C)CC)C(=O)',
  Leu: 'N[C@@H](CC(C)C)C(=O)',
  Lys: 'N[C@@H](CCCCN)C(=O)',
  Met: 'N[C@@H](CCSC)C(=O)',
  Phe: 'N[C@@H](Cc1ccccc1)C(=O)',
  Pro: 'N1CCC[C@H]1C(=O)',
  Ser: 'N[C@@H](CO)C(=O)',
  Thr: 'N[C@@H]([C@H](O)C)C(=O)',
  Trp: 'N[C@@H](Cc1c[nH]c2ccccc12)C(=O)',
  Tyr: 'N[C@@H](Cc1ccc(O)cc1)C(=O)',
  Val: 'N[C@@H](C(C)C)C(=O)',
};

const VALID_3 = new Set(Object.keys(AA_RESIDUE_SMILES));

function cap3(token: string): string {
  const clean = token.trim();
  if (clean.length !== 3) return '';
  return clean[0].toUpperCase() + clean.slice(1).toLowerCase();
}

export interface ParsedPeptide {
  codes3: string[];
  label: string;
  smiles: string;
}

/**
 * Parse a peptide string if it unambiguously represents a short peptide (2–20 residues).
 * Accepted formats:
 *   - "pep:AGLV" (explicit prefix, 1-letter codes)
 *   - "pep:Ala-Gly-Val" (explicit prefix, 3-letter codes)
 *   - "Ala-Gly-Val" or "H-Ala-Gly-Val-OH" (at least 2 hyphenated 3-letter amino acids)
 */
export function parsePeptideSequence(raw: string): ParsedPeptide | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const hasPrefix = /^pep:/i.test(trimmed);
  let body = hasPrefix ? trimmed.slice(4).trim() : trimmed;
  // Strip optional N-/C-terminal H- / -OH caps
  body = body.replace(/^H-/i, '').replace(/-OH$/i, '').trim();
  if (!body) return null;

  let codes3: string[] = [];
  if (body.includes('-')) {
    const parts = body.split('-').map(cap3);
    if (parts.length < 2 || parts.length > 20 || parts.some((p) => !VALID_3.has(p))) {
      return null;
    }
    codes3 = parts;
  } else if (hasPrefix) {
    const letters = body.toUpperCase().replace(/\s+/g, '').split('');
    if (letters.length < 2 || letters.length > 20 || letters.some((ch) => !AA_1_TO_3[ch])) {
      return null;
    }
    codes3 = letters.map((ch) => AA_1_TO_3[ch]);
  } else {
    return null;
  }

  const smiles = `${codes3.map((c) => AA_RESIDUE_SMILES[c]).join('')}O`;
  return {
    codes3,
    label: `H-${codes3.join('-')}-OH`,
    smiles,
  };
}
