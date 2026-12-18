import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Code2,
  Copy,
  Download,
  FileCode,
  FileJson,
  FileSpreadsheet,
  Loader2,
  Play,
  RotateCcw,
  Search,
} from 'lucide-react';
import { PRESET_QUERIES } from '../constants.ts';
import type { GaiaQueryResponse, StarRecord } from '../types.ts';
import {
  exportQueryAdqlScript,
  exportQueryDataAsJson,
  exportQueryDataAsVoTable,
  exportStarsToCsv,
  exportStarsToFits,
} from '../utils/queryExport.ts';

interface QueryBarProps {
  question: string;
  onQuestionChange: (value: string) => void;
  onRunQuery: (queryText?: string) => void;
  editedAdql: string;
  onEditedAdqlChange: (value: string) => void;
  onRunAdql: (adql: string) => void;
  loading: boolean;
  queryResult: GaiaQueryResponse | null;
  exportRows: StarRecord[];
}

export function QueryBar({
  question,
  onQuestionChange,
  onRunQuery,
  editedAdql,
  onEditedAdqlChange,
  onRunAdql,
  loading,
  queryResult,
  exportRows,
}: QueryBarProps) {
  const [exportOpen, setExportOpen] = useState(false);
  const [adqlEditorOpen, setAdqlEditorOpen] = useState(false);
  const [copiedAdql, setCopiedAdql] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!exportOpen) return;
    const onOutsideClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, [exportOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || loading) return;
    onRunQuery(question);
  };

  const handleRunAdqlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editedAdql.trim() || loading) return;
    onRunAdql(editedAdql);
  };

  const handleCopyAdql = async () => {
    const adqlToCopy = editedAdql.trim() || queryResult?.adql || '';
    if (!adqlToCopy) return;
    try {
      await navigator.clipboard.writeText(adqlToCopy);
      setCopiedAdql(true);
      window.setTimeout(() => setCopiedAdql(false), 1800);
    } catch {
      if (queryResult) {
        exportQueryAdqlScript(queryResult, question);
      }
    }
  };

  const hasRows = exportRows.length > 0;
  const activeAdql = queryResult?.adql ?? '';
  const adqlModified =
    Boolean(activeAdql) && editedAdql.trim() !== activeAdql.trim();

  return (
    <section
      aria-label="Space Search Bar"
      className="flex flex-col border-b border-slate-800/80 bg-[#060811]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2">
        <form onSubmit={handleSubmit} className="flex flex-1 min-w-[260px] items-center gap-2">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={question}
              onChange={(e) => onQuestionChange(e.target.value)}
              placeholder="Ask in plain English (e.g., Stars within 50 parsecs, or Hot blue stars in Orion)..."
              aria-label="Search stars in plain English"
              className="h-9 w-full rounded-lg border border-slate-800 bg-[#04060D] pr-3 pl-9 text-xs text-[#FFF4E0] placeholder:text-slate-500 transition-colors focus:border-sky-400 focus:outline-none sm:text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !question.trim()}
            className="inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-4 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Loading…</span>
              </>
            ) : (
              <>
                <Play className="h-3 w-3 fill-current" />
                <span>Run Query</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setAdqlEditorOpen((v) => !v)}
            aria-expanded={adqlEditorOpen}
            title="Edit and execute ADQL directly in your session"
            className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
              adqlEditorOpen || adqlModified
                ? 'border-sky-400/75 bg-sky-500/15 text-[#FFF4E0]'
                : 'border-slate-700/90 bg-[#080B16] text-slate-200 hover:border-sky-400/70 hover:text-[#FFF4E0]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5 text-sky-300" />
            <span>ADQL</span>
            <ChevronDown
              className={`h-3 w-3 text-slate-400 transition-transform ${
                adqlEditorOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {/* Export Query Data Dropdown */}
          <div ref={exportMenuRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setExportOpen((v) => !v)}
              disabled={!hasRows && !queryResult?.adql}
              aria-expanded={exportOpen}
              aria-haspopup="menu"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-700/90 bg-[#080B16] px-3 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/70 hover:text-[#FFF4E0] disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5 text-sky-300" />
              <span>Export Data</span>
              <ChevronDown
                className={`h-3 w-3 text-slate-400 transition-transform ${
                  exportOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            {exportOpen && (
              <div
                role="menu"
                className="absolute right-0 top-10 z-50 w-72 rounded-xl border border-slate-700/90 bg-[#080B16] p-2.5 text-xs shadow-2xl"
              >
                <div className="mb-2 border-b border-slate-800 pb-2">
                  <div className="font-display text-xs font-semibold text-[#FFF4E0]">
                    Export Query Dataset
                  </div>
                  <div className="mt-0.5 font-mono text-[10px] tabular-nums text-slate-400">
                    {exportRows.length.toLocaleString()} filtered stars ·{' '}
                    {queryResult?.dataSource === 'esa_live' ? 'ESA Gaia DR3 Live' : 'Archive Sample'}
                  </div>
                </div>

                <div className="space-y-1">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={!hasRows}
                    onClick={() => {
                      exportStarsToCsv(exportRows);
                      setExportOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-slate-200 transition-colors hover:bg-slate-800/80 hover:text-[#FFF4E0] disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Download className="h-3.5 w-3.5 text-sky-300" />
                      <span>CSV Spreadsheet</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">.csv</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={!hasRows}
                    onClick={() => {
                      exportQueryDataAsJson(exportRows, queryResult, question);
                      setExportOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-slate-200 transition-colors hover:bg-slate-800/80 hover:text-[#FFF4E0] disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileJson className="h-3.5 w-3.5 text-amber-300" />
                      <span>JSON Query + Metadata</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">.json</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={!hasRows}
                    onClick={() => {
                      exportQueryDataAsVoTable(exportRows, queryResult, question);
                      setExportOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-slate-200 transition-colors hover:bg-slate-800/80 hover:text-[#FFF4E0] disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileCode className="h-3.5 w-3.5 text-emerald-300" />
                      <span>IVOA VOTable (TOPCAT)</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">.vot.xml</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={!hasRows}
                    onClick={() => {
                      exportStarsToFits(exportRows);
                      setExportOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-slate-200 transition-colors hover:bg-slate-800/80 hover:text-[#FFF4E0] disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-2">
                      <FileSpreadsheet className="h-3.5 w-3.5 text-purple-300" />
                      <span>NASA / IAU FITS Table</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">.fits</span>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    disabled={!queryResult?.adql}
                    onClick={() => {
                      exportQueryAdqlScript(queryResult, question);
                      setExportOpen(false);
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-slate-200 transition-colors hover:bg-slate-800/80 hover:text-[#FFF4E0] disabled:opacity-40"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Code2 className="h-3.5 w-3.5 text-orange-300" />
                      <span>ESA ADQL Query Script</span>
                    </span>
                    <span className="font-mono text-[10px] text-slate-400">.adql</span>
                  </button>
                </div>

                {queryResult?.adql && (
                  <div className="mt-2 border-t border-slate-800 pt-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-slate-400">Active ADQL</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyAdql()}
                        className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#04060D] px-2 py-0.5 text-[10px] text-slate-200 hover:border-sky-400"
                      >
                        {copiedAdql ? (
                          <>
                            <Check className="h-2.5 w-2.5 text-emerald-400" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-2.5 w-2.5 text-sky-300" />
                            <span>Copy ADQL</span>
                          </>
                        )}
                      </button>
                    </div>
                    <pre className="mt-1 max-h-16 overflow-auto rounded border border-slate-800 bg-[#04060D] p-1.5 font-mono text-[9px] leading-snug text-slate-300">
                      {queryResult.adql}
                    </pre>
                  </div>
                )}
              </div>
            )}
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {PRESET_QUERIES.map((preset) => {
            const isActive = question.trim() === preset.prompt;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={loading}
                onClick={() => {
                  onQuestionChange(preset.prompt);
                  onRunQuery(preset.prompt);
                }}
                title={preset.hint}
                className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-50 whitespace-nowrap ${
                  isActive
                    ? 'border-sky-400/70 bg-sky-500/15 text-[#FFF4E0]'
                    : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-slate-600 hover:text-[#FFF4E0]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {adqlEditorOpen && (
        <form
          onSubmit={handleRunAdqlSubmit}
          className="border-t border-slate-800/80 bg-[#04060E] px-4 py-2.5 space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex items-center gap-2 text-slate-300">
              <Code2 className="h-3.5 w-3.5 text-sky-300" />
              <span className="font-semibold text-[#FFF4E0]">Session ADQL Editor</span>
              <span className="text-slate-500">·</span>
              <span className="text-slate-400">
                Runs directly in your session and updates catalog &amp; 3D views
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              {adqlModified && (
                <button
                  type="button"
                  onClick={() => onEditedAdqlChange(activeAdql)}
                  className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#080B16] px-2 py-1 text-[10px] text-slate-300 hover:border-slate-500 hover:text-[#FFF4E0]"
                >
                  <RotateCcw className="h-2.5 w-2.5" />
                  <span>Reset</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleCopyAdql()}
                disabled={!editedAdql.trim() && !activeAdql}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#080B16] px-2 py-1 text-[10px] text-slate-300 hover:border-sky-400 hover:text-[#FFF4E0] disabled:opacity-40"
              >
                {copiedAdql ? (
                  <>
                    <Check className="h-2.5 w-2.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-2.5 w-2.5 text-sky-300" />
                    <span>Copy</span>
                  </>
                )}
              </button>
              <button
                type="submit"
                disabled={loading || !editedAdql.trim()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1 text-[11px] font-semibold text-slate-950 transition-colors hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3 w-3 animate-spin" />
                    <span>Running ADQL…</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3 w-3 fill-current" />
                    <span>Run ADQL</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <textarea
            value={editedAdql}
            onChange={(e) => onEditedAdqlChange(e.target.value)}
            rows={3}
            spellCheck={false}
            aria-label="Session ADQL query editor"
            placeholder="SELECT TOP 1500 source_id, ra, dec, parallax, pmra, pmdec, pm, radial_velocity, phot_g_mean_mag, bp_rp, teff_gspphot, (phot_g_mean_mag + 5 * LOG10(parallax) - 10) AS abs_mag FROM gaiadr3.gaia_source WHERE parallax >= 20 AND parallax_over_error > 5"
            className="w-full rounded-lg border border-slate-800 bg-[#080B16] p-2.5 font-mono text-[11px] leading-relaxed text-sky-100 placeholder:text-slate-600 focus:border-sky-400 focus:outline-none"
          />

          {queryResult && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
              <span className="truncate max-w-2xl">{queryResult.explanation}</span>
              <span className="font-mono tabular-nums text-slate-300 shrink-0">
                {queryResult.rowCount.toLocaleString()} rows ·{' '}
                {(queryResult.executionTimeMs / 1000).toFixed(2)}s ·{' '}
                {queryResult.dataSource === 'esa_live' ? 'ESA Live' : 'Archive Sample'}
              </span>
            </div>
          )}
        </form>
      )}
    </section>
  );
}
