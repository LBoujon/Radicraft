import { useMemo, useState } from 'react';
import {
  computeStoichiometry,
  stoichiometryToCsv,
  stoichiometryToMarkdown,
  type StoichEntry,
  type StoichRole,
} from '../chemistry/stoichiometry';
import { bi, type AppLang } from '../i18n';

interface Props {
  lang: AppLang;
  initialEntries: StoichEntry[];
  onClose: () => void;
  onCopy: (text: string, label: string) => void;
  onDownloadCsv: (csv: string) => void;
}

export function StoichiometryModal({ lang, initialEntries, onClose, onCopy, onDownloadCsv }: Props) {
  const [entries, setEntries] = useState<StoichEntry[]>(initialEntries);
  const [baseMmol, setBaseMmol] = useState<number>(1.0);

  const rows = useMemo(() => computeStoichiometry(entries, baseMmol), [entries, baseMmol]);

  const update = (id: string, patch: Partial<StoichEntry>) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="dialog stoich-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-head">
          <div>
            <span className="eyebrow">{bi(lang, 'REACCIÓN', 'REACTION')}</span>
            <h2>{bi(lang, 'Tabla de estequiometría', 'Stoichiometry table')}</h2>
          </div>
          <button type="button" onClick={onClose}>×</button>
        </div>

        <div className="stoich-toolbar">
          <label className="stoich-scale-label">
            <span>{bi(lang, 'Escala base (mmol)', 'Reference scale (mmol)')}</span>
            <input
              type="number"
              min={0.001}
              step={0.1}
              value={baseMmol}
              onChange={(e) => setBaseMmol(Math.max(0.001, Number(e.target.value) || 0.001))}
            />
          </label>
          <span className="stoich-hint">
            {bi(
              lang,
              'El reactivo limitante se resalta según el menor cociente equiv/coeficiente.',
              'The limiting reagent is highlighted by the lowest equiv/coeff ratio.',
            )}
          </span>
        </div>

        {rows.length === 0 ? (
          <p className="isotope-empty">
            {bi(
              lang,
              'No se encontraron fragmentos moleculares alrededor de esta flecha.',
              'No molecular fragments found around this reaction arrow.',
            )}
          </p>
        ) : (
          <div className="stoich-table-wrap">
            <table className="stoich-table">
              <thead>
                <tr>
                  <th>{bi(lang, 'Especie', 'Species')}</th>
                  <th>{bi(lang, 'Fórmula', 'Formula')}</th>
                  <th>{bi(lang, 'Rol', 'Role')}</th>
                  <th>MW</th>
                  <th>{bi(lang, 'Coef.', 'Coeff')}</th>
                  <th>{bi(lang, 'Equiv.', 'Equiv')}</th>
                  <th>mmol</th>
                  <th>mg</th>
                  <th>d (g/mL)</th>
                  <th>mL</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.isLimiting ? 'limiting' : r.role === 'ignored' ? 'ignored' : ''}>
                    <td>
                      <input
                        type="text"
                        className="stoich-text"
                        value={r.name}
                        onChange={(e) => update(r.id, { name: e.target.value })}
                      />
                    </td>
                    <td>{r.formula}</td>
                    <td>
                      <select
                        value={r.role}
                        onChange={(e) => update(r.id, { role: e.target.value as StoichRole })}
                      >
                        <option value="reactant">{bi(lang, 'Reactivo', 'Reactant')}</option>
                        <option value="product">{bi(lang, 'Producto', 'Product')}</option>
                        <option value="ignored">{bi(lang, 'Ignorar', 'Ignore')}</option>
                      </select>
                    </td>
                    <td>{r.mw.toFixed(2)}</td>
                    <td>
                      <input
                        type="number"
                        className="stoich-num"
                        min={1}
                        step={1}
                        value={r.coeff}
                        onChange={(e) => update(r.id, { coeff: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                      />
                    </td>
                    <td>
                      {r.role === 'reactant' ? (
                        <input
                          type="number"
                          className="stoich-num"
                          min={0.01}
                          step={0.1}
                          value={r.equiv}
                          onChange={(e) => update(r.id, { equiv: Math.max(0.01, Number(e.target.value) || 0.01) })}
                        />
                      ) : '—'}
                    </td>
                    <td>{r.role === 'ignored' ? '—' : r.molesMmol.toFixed(3)}</td>
                    <td>{r.role === 'ignored' ? '—' : r.massMg.toFixed(1)}</td>
                    <td>
                      <input
                        type="number"
                        className="stoich-num"
                        min={0}
                        step={0.01}
                        placeholder="—"
                        value={r.density ?? ''}
                        onChange={(e) => update(r.id, { density: e.target.value ? Number(e.target.value) : undefined })}
                      />
                    </td>
                    <td>{r.volumeMl !== null ? r.volumeMl.toFixed(3) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="dialog-actions">
          <button
            type="button"
            className="outline-btn"
            onClick={() => onCopy(stoichiometryToMarkdown(rows), bi(lang, 'Tabla Markdown copiada', 'Markdown table copied'))}
          >
            {bi(lang, 'Copiar Markdown', 'Copy Markdown')}
          </button>
          <button
            type="button"
            className="outline-btn"
            onClick={() => onDownloadCsv(stoichiometryToCsv(rows))}
          >
            {bi(lang, 'Descargar CSV', 'Download CSV')}
          </button>
          <button type="button" className="primary-btn" onClick={onClose}>
            {bi(lang, 'Cerrar', 'Close')}
          </button>
        </div>
      </div>
    </div>
  );
}
