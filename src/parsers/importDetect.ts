import * as OCL from 'openchemlib';

export type ImportKind = 'mol' | 'inchi' | 'inchikey' | 'cas' | 'cid' | 'smiles' | 'name';

export function detectImportKind(raw: string): ImportKind {
  const text = raw.trim();
  if (text.includes('V2000') || text.includes('M  END')) return 'mol';
  if (/^InChI=/i.test(text)) return 'inchi';
  if (/^[A-Z]{14}-[A-Z]{10}-[A-Z]$/.test(text)) return 'inchikey';
  if (/^\d{2,7}-\d{2}-\d$/.test(text)) return 'cas';
  if (/^(?:CID[:\s]*)?\d{1,10}$/i.test(text)) return 'cid';
  // Heuristic for SMILES vs compound name: no spaces and contains SMILES syntax or valid OCL SMILES
  if (!/\s/.test(text) && /[=#()\[\]1-9@\\/]/.test(text)) {
    try {
      const m = OCL.Molecule.fromSmiles(text) as unknown as { getAllAtoms(): number };
      if (m.getAllAtoms() > 0) return 'smiles';
    } catch { /* fall through to name */ }
  }
  return 'name';
}
