import { useEffect, useMemo, useState } from 'react';
import * as OCL from 'openchemlib';
import { detectImportKind, type ImportKind } from '../parsers/importDetect';
import { parsePeptideSequence } from '../chemistry/peptideBuilder';
import { type AppLang, bi } from '../i18n';

type Props = {
  lang?: AppLang;
  offlineMode?: boolean;
  hasExistingContent: boolean;
  onClose: () => void;
  onDisableOffline?: () => void;
  onImportQuery: (query: string, mode: 'append' | 'replace') => Promise<string | void>;
  onImportFile: (file: File, mode: 'append' | 'replace') => Promise<void>;
};

const KIND_LABELS_ES: Record<ImportKind, string> = {
  mol: 'Bloque MOL V2000',
  inchi: 'InChI',
  inchikey: 'InChIKey (PubChem)',
  cas: 'Número CAS (PubChem)',
  cid: 'PubChem CID',
  smiles: 'SMILES',
  name: 'Nombre (PubChem / OPSIN / Cactus)',
};

const KIND_LABELS_EN: Record<ImportKind, string> = {
  mol: 'MOL V2000 Block',
  inchi: 'InChI',
  inchikey: 'InChIKey (PubChem)',
  cas: 'CAS Number (PubChem)',
  cid: 'PubChem CID',
  smiles: 'SMILES',
  name: 'Name (PubChem / OPSIN / Cactus)',
};

type PreviewAtom = { x: number; y: number; el: string };
type PreviewBond = { x1: number; y1: number; x2: number; y2: number; order: number };

type MolPreviewInfo = {
  viewBox: string;
  atomsList: PreviewAtom[];
  bondsList: PreviewBond[];
  formula: string;
  mw: number;
  atoms: number;
};

type OclMolLike = {
  getAllAtoms: () => number;
  getAllBonds: () => number;
  getAtomX: (i: number) => number;
  getAtomY: (i: number) => number;
  getAtomLabel: (i: number) => string;
  getBondAtom: (which: number, i: number) => number;
  getBondOrder: (i: number) => number;
  inventCoordinates: () => void;
  getMolecularFormula: () => { formula: string; absoluteWeight: number };
};

function buildLocalMolPreview(raw: string, kind: ImportKind | null): MolPreviewInfo | null {
  const trimmed = raw.trim();
  const pep = parsePeptideSequence(trimmed);
  if (!trimmed || (!pep && kind !== 'smiles' && kind !== 'mol')) return null;
  const effText = pep ? pep.smiles : trimmed;
  const effKind: ImportKind = pep ? 'smiles' : kind!;
  try {
    const mol = (effKind === 'mol' ? OCL.Molecule.fromMolfile(effText) : OCL.Molecule.fromSmiles(effText)) as unknown as OclMolLike;
    const atomCount = mol.getAllAtoms();
    if (!atomCount || atomCount > 220) return null;
    mol.inventCoordinates();
    const xs: number[] = [];
    const ys: number[] = [];
    const atomsList: PreviewAtom[] = [];
    for (let i = 0; i < atomCount; i += 1) {
      const x = mol.getAtomX(i) * 28;
      const y = mol.getAtomY(i) * 28;
      xs.push(x);
      ys.push(y);
      atomsList.push({ x, y, el: mol.getAtomLabel(i) });
    }
    const bondCount = mol.getAllBonds();
    const bondsList: PreviewBond[] = [];
    for (let i = 0; i < bondCount; i += 1) {
      const a1 = atomsList[mol.getBondAtom(0, i)];
      const a2 = atomsList[mol.getBondAtom(1, i)];
      if (a1 && a2) bondsList.push({ x1: a1.x, y1: a1.y, x2: a2.x, y2: a2.y, order: mol.getBondOrder(i) });
    }
    const pad = 22;
    const minX = Math.min(...xs) - pad;
    const minY = Math.min(...ys) - pad;
    const w = Math.max(40, Math.max(...xs) - Math.min(...xs) + pad * 2);
    const h = Math.max(40, Math.max(...ys) - Math.min(...ys) + pad * 2);
    const mf = mol.getMolecularFormula();
    return {
      viewBox: `${minX.toFixed(1)} ${minY.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)}`,
      atomsList,
      bondsList,
      formula: mf.formula,
      mw: mf.absoluteWeight,
      atoms: atomCount,
    };
  } catch {
    return null;
  }
}

export function QuickImportModal({ lang = 'es', offlineMode = false, hasExistingContent, onClose, onDisableOffline, onImportQuery, onImportFile }: Props) {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<'append' | 'replace'>(hasExistingContent ? 'append' : 'replace');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [inlineWarning, setInlineWarning] = useState<string | null>(null);
  const [stagedFile, setStagedFile] = useState<{ file: File; preview: MolPreviewInfo | null } | null>(null);

  const detected: ImportKind | null = query.trim() ? detectImportKind(query) : null;
  const detectedPeptide = useMemo(() => (query.trim() ? parsePeptideSequence(query) : null), [query]);
  const textPreview = useMemo(() => buildLocalMolPreview(query, detected), [query, detected]);
  const activePreview = stagedFile ? stagedFile.preview : textPreview;

  useEffect(() => {
    setInlineWarning(null);
  }, [query, offlineMode]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  // Live PubChem autocomplete for compound names (strictly disabled in offlineMode)
  useEffect(() => {
    const trimmed = query.trim();
    if (offlineMode || trimmed.length < 3 || detected !== 'name') {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const resp = await fetch(
          `https://pubchem.ncbi.nlm.nih.gov/rest/autocomplete/compound/${encodeURIComponent(trimmed)}/json?limit=6`,
          { signal: controller.signal },
        );
        if (!resp.ok) return;
        const data = await resp.json() as { dictionary_terms?: { compound?: string[] } };
        setSuggestions(data.dictionary_terms?.compound ?? []);
      } catch {
        // ignore abort/offline errors
      }
    }, 240);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query, detected, offlineMode]);

  const handleFilePicked = async (file: File) => {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.mol') || lower.endsWith('.sdf')) {
      try {
        const txt = await file.text();
        const firstBlock = txt.split('$$$$')[0] ?? txt;
        const preview = buildLocalMolPreview(firstBlock, 'mol');
        if (preview) {
          setStagedFile({ file, preview });
          return;
        }
      } catch {
        // fall through to direct import
      }
    }
    void onImportFile(file, mode);
  };

  const submit = async (overrideQuery?: string) => {
    if (stagedFile && !overrideQuery) {
      setLoading(true);
      try {
        await onImportFile(stagedFile.file, mode);
        onClose();
      } finally {
        setLoading(false);
      }
      return;
    }
    const val = (overrideQuery ?? query).trim();
    if (!val || loading) return;
    setInlineWarning(null);
    setLoading(true);
    try {
      const errMsg = await onImportQuery(val, mode);
      if (typeof errMsg === 'string' && errMsg) {
        setInlineWarning(errMsg);
      } else {
        onClose();
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog quick-import-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{bi(lang, 'IMPORTACIÓN INTELIGENTE', 'SMART IMPORT')}</span>
            <h2>{bi(lang, 'Añadir molécula o archivo', 'Add molecule or file')}</h2>
          </div>
          <button onClick={onClose}>×</button>
        </div>
        {offlineMode && (
          <div className="offline-warn-banner" role="alert">
            <div className="offline-warn-head">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>
              </svg>
              <strong>{bi(lang, 'Modo avión (privado) activo', 'Airplane (private) mode active')}</strong>
              {onDisableOffline && (
                <button type="button" className="offline-warn-btn" onClick={onDisableOffline}>
                  {bi(lang, 'Desactivar', 'Disable')}
                </button>
              )}
            </div>
            <p>
              {bi(
                lang,
                'Las búsquedas por red (nombre, CAS, InChI, PubChem) están bloqueadas. Solo se permiten SMILES, bloques MOL y archivos locales.',
                'Network lookups (name, CAS, InChI, PubChem) are blocked. Only SMILES, MOL blocks, and local files are allowed.',
              )}
            </p>
          </div>
        )}

        <div className="import-mode-row">
          <button className={mode === 'append' ? 'active' : ''} onClick={() => setMode('append')}>
            {bi(lang, '+ Añadir al lienzo', '+ Append to canvas')}
          </button>
          <button className={mode === 'replace' ? 'active' : ''} onClick={() => setMode('replace')}>
            {bi(lang, 'Reemplazar lienzo', 'Replace canvas')}
          </button>
        </div>

        <label className="dialog-label">
          {bi(lang, 'Escribe un nombre, número CAS, SMILES, InChI, InChIKey o PubChem CID', 'Type a name, CAS number, SMILES, InChI, InChIKey, or PubChem CID')}
          {detectedPeptide && !stagedFile
            ? <span className="detected-pill">{bi(lang, `Péptido · ${detectedPeptide.codes3.length} aa`, `Peptide · ${detectedPeptide.codes3.length} aa`)}</span>
            : detected && !stagedFile && <span className="detected-pill">{(lang === 'en' ? KIND_LABELS_EN : KIND_LABELS_ES)[detected]}</span>}
        </label>

        <textarea
          rows={3}
          value={query}
          onChange={(e) => { setStagedFile(null); setQuery(e.target.value); }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !query.includes('\n')) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder={bi(lang, 'Ej: 50-78-2 · aspirina · c1ccccc1O · pep:AGLV · Ala-Gly-Val · InChI=1S/...', 'e.g. 50-78-2 · aspirin · c1ccccc1O · pep:AGLV · Ala-Gly-Val · InChI=1S/...')}
          autoFocus
        />

        {activePreview && (
          <div className="import-preview-card">
            <div className="import-preview-head">
              <span>{stagedFile ? stagedFile.file.name : bi(lang, 'Vista previa 2D', '2D Preview')}</span>
              <span className="import-preview-meta">
                {activePreview.formula} · {activePreview.mw.toFixed(2)} g/mol · {activePreview.atoms} {bi(lang, 'átomos', 'atoms')}
              </span>
              {stagedFile && (
                <button type="button" className="import-preview-clear" onClick={() => setStagedFile(null)} title={bi(lang, 'Quitar archivo', 'Clear file')}>×</button>
              )}
            </div>
            <div className="import-preview-svg">
              <svg viewBox={activePreview.viewBox} role="img" aria-label={activePreview.formula}>
                {activePreview.bondsList.map((b, i) => {
                  const dx = b.x2 - b.x1, dy = b.y2 - b.y1;
                  const len = Math.hypot(dx, dy) || 1;
                  const ox = (-dy / len) * 2.8, oy = (dx / len) * 2.8;
                  if (b.order === 2) {
                    return (
                      <g key={i} stroke="#1f2937" strokeWidth="1.8" strokeLinecap="round">
                        <line x1={b.x1 + ox * 0.7} y1={b.y1 + oy * 0.7} x2={b.x2 + ox * 0.7} y2={b.y2 + oy * 0.7} />
                        <line x1={b.x1 - ox * 0.7} y1={b.y1 - oy * 0.7} x2={b.x2 - ox * 0.7} y2={b.y2 - oy * 0.7} />
                      </g>
                    );
                  }
                  if (b.order === 3) {
                    return (
                      <g key={i} stroke="#1f2937" strokeWidth="1.5" strokeLinecap="round">
                        <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} />
                        <line x1={b.x1 + ox * 1.2} y1={b.y1 + oy * 1.2} x2={b.x2 + ox * 1.2} y2={b.y2 + oy * 1.2} />
                        <line x1={b.x1 - ox * 1.2} y1={b.y1 - oy * 1.2} x2={b.x2 - ox * 1.2} y2={b.y2 - oy * 1.2} />
                      </g>
                    );
                  }
                  return <line key={i} x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="#1f2937" strokeWidth="1.8" strokeLinecap="round" />;
                })}
                {activePreview.atomsList.filter((a) => a.el !== 'C').map((a, i) => (
                  <g key={i}>
                    <circle cx={a.x} cy={a.y} r="7.5" fill="#fff" />
                    <text
                      x={a.x}
                      y={a.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize="12"
                      fontWeight="700"
                      fill={a.el === 'O' ? '#dc2626' : a.el === 'N' ? '#2563eb' : a.el === 'S' ? '#ca8a04' : a.el === 'F' || a.el === 'Cl' ? '#16a34a' : '#111827'}
                    >
                      {a.el}
                    </text>
                  </g>
                ))}
              </svg>
            </div>
          </div>
        )}

        {inlineWarning && (
          <div className="import-inline-alert" role="alert">
            {inlineWarning}
          </div>
        )}

        {suggestions.length > 0 && (
          <div className="autocomplete-list">
            {suggestions.map((item) => (
              <button key={item} onClick={() => { setQuery(item); void submit(item); }}>
                <span>{item}</span>
                <small>PubChem</small>
              </button>
            ))}
          </div>
        )}

        <label className="file-drop">
          {bi(lang, 'Abrir archivo (.mol, .sdf, .cdxml, .xyz, .cif, .pdb, .com/.inp, .json)', 'Open file (.mol, .sdf, .cdxml, .xyz, .cif, .pdb, .com/.inp, .json)')}
          <input
            type="file"
            accept=".mol,.sdf,.cdxml,.xyz,.cif,.pdb,.com,.gjf,.inp,.json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleFilePicked(f);
            }}
          />
        </label>

        <div className="dialog-actions">
          <button className="outline-btn" onClick={onClose}>{bi(lang, 'Cancelar', 'Cancel')}</button>
          <button className="primary-btn" disabled={(!query.trim() && !stagedFile) || loading} onClick={() => void submit()}>
            {loading ? bi(lang, 'Importando…', 'Importing…') : mode === 'append' ? bi(lang, 'Añadir al lienzo', 'Add to canvas') : bi(lang, 'Importar', 'Import')}
          </button>
        </div>
      </div>
    </div>
  );
}
