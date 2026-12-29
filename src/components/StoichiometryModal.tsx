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
  const [yieldPct, setYieldPct] = useState<number>(100);

  const rows = useMemo(() => computeStoichiometry(entries, baseMmol, yieldPct), [entries, baseMmol, yieldPct]);

  const update = (id: string, patch: Partial<StoichEntry>) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, ...patch } : e)));
  };

  const hasCustomYield = yieldPct < 100;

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
          <label className="stoich-scale-label" title={bi(lang, 'Rendimiento esperado para calcular la masa estimada de producto', 'Expected yield to compute estimated product mass')}>
            <span>{bi(lang, 'Rendimiento (%)', 'Yield (%)')}</span>
            <input
              type="number"
              min={1}
              max={100}
              step={5}
              value={yieldPct}
              onChange={(e) => setYieldPct(Math.max(1, Math.min(100, Number(e.target.value) || 100)))}
            />
          </label>
          <span className="stoich-hint">
            {bi(
              lang,
              'El reactivo limitante se marca según el menor cociente equiv./coef.',
              'The limiting reagent is marked by the lowest equiv./coeff. ratio.',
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
                  <th title={bi(lang, 'Pureza o concentración (% p/p) para ajustar la masa real a pesar', 'Purity or wt% concentration to adjust required weighing mass')}>
                    {bi(lang, 'Pureza %', 'Purity %')}
                  </th>
                  <th>mmol</th>
                  <th>{hasCustomYield ? bi(lang, 'mg (esp.)', 'mg (exp.)') : 'mg'}</th>
                  <th>d (g/mL)</th>
                  <th>mL</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.isLimiting ? 'limiting' : r.role === 'ignored' ? 'ignored' : ''}>
                    <td>
                      <div className="stoich-name-cell">
                        <input
                          type="text"
                          className="stoich-text"
                          value={r.name}
                          onChange={(e) => update(r.id, { name: e.target.value })}
                        />
                        {r.isLimiting && (
                          <span
                            className="stoich-lim-badge"
                            title={bi(lang, 'Reactivo limitante', 'Limiting reagent')}
                          >
                            {bi(lang, 'Lim.', 'Lim.')}
                          </span>
                        )}
                      </div>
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
                    <td>
                      {r.role === 'reactant' ? (
                        <input
                          type="number"
                          className="stoich-num"
                          min={1}
                          max={100}
                          step={1}
                          value={r.purityPct ?? 100}
                          onChange={(e) => {
                            const v = Math.max(1, Math.min(100, Number(e.target.value) || 100));
                            update(r.id, { purityPct: v === 100 ? undefined : v });
                          }}
                        />
                      ) : '—'}
                    </td>
                    <td>{r.role === 'ignored' ? '—' : r.molesMmol.toFixed(3)}</td>
                    <td>
                      {r.role === 'ignored'
                        ? '—'
                        : r.role === 'product' && hasCustomYield
                          ? (
                            <span title={bi(lang, `Teórico 100%: ${r.massMg.toFixed(1)} mg`, `Theoretical 100%: ${r.massMg.toFixed(1)} mg`)}>
                              {r.expectedMassMg.toFixed(1)}
                            </span>
                          )
                          : r.massMg.toFixed(1)}
                    </td>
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
