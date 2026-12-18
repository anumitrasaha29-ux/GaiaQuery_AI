import { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileJson,
  FileSpreadsheet,
  Volume2,
} from 'lucide-react';
import { bpRpToStarColor } from '../constants.ts';
import type { GaiaQueryResponse, StarRecord } from '../types.ts';
import {
  exportQueryDataAsJson,
  exportStarsToCsv,
  exportStarsToFits,
} from '../utils/queryExport.ts';
import { resolveStarIdentity } from '../utils/starNaming.ts';
import {
  estimateStarAgeGyr,
  estimateStarLuminositySolar,
  estimateStarMetallicityFeH,
  estimateStarTemperatureK,
  formatLuminositySolar,
} from '../utils/starSonification.ts';

type ConciseSort = 'nearest' | 'hottest' | 'brightest';

interface StarCatalogTableProps {
  stars: StarRecord[];
  selectedStar: StarRecord | null;
  sonificationOn: boolean;
  onSelectStar: (star: StarRecord) => void;
  queryResult?: GaiaQueryResponse | null;
  question?: string;
}

const PAGE_SIZE = 30;

export function StarCatalogTable({
  stars,
  selectedStar,
  sonificationOn,
  onSelectStar,
  queryResult = null,
  question = '',
}: StarCatalogTableProps) {
  const [sortBy, setSortBy] = useState<ConciseSort>('nearest');
  const [page, setPage] = useState(0);

  useEffect(() => {
    setPage(0);
  }, [queryResult?.adql, stars.length]);

  const sortedRows = useMemo(() => {
    const copy = [...stars];
    copy.sort((a, b) => {
      if (sortBy === 'nearest') {
        return (a.distance_pc ?? 99999) - (b.distance_pc ?? 99999);
      }
      if (sortBy === 'hottest') {
        return estimateStarTemperatureK(b) - estimateStarTemperatureK(a);
      }
      return estimateStarLuminositySolar(b) - estimateStarLuminositySolar(a);
    });
    return copy;
  }, [stars, sortBy]);

  const totalPages = Math.max(1, Math.ceil(sortedRows.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = sortedRows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <section
      aria-label="Star Catalog Table"
      className="flex flex-1 min-h-0 flex-col rounded-xl border border-slate-800/90 bg-[#080B16]"
    >
      {/* Clean Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-3.5 py-2">
        <div className="flex items-center gap-2">
          <h2 className="font-display text-sm font-semibold text-[#FFF4E0]">Star Catalog</h2>
          <span className="font-mono text-xs tabular-nums text-slate-400">
            {stars.length.toLocaleString()}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <div className="flex items-center rounded-lg border border-slate-800 bg-[#04060D] p-0.5 text-[11px]">
            {(
              [
                { id: 'nearest', label: 'Nearest' },
                { id: 'hottest', label: 'Hottest' },
                { id: 'brightest', label: 'Brightest' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSortBy(opt.id);
                  setPage(0);
                }}
                className={`rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                  sortBy === opt.id
                    ? 'bg-slate-800 text-[#FFF4E0]'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => exportStarsToCsv(sortedRows)}
            disabled={sortedRows.length === 0}
            title="Download CSV"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#04060D] px-2 py-1.5 text-[11px] font-medium text-slate-300 transition-colors hover:border-sky-400/50 hover:text-[#FFF4E0] disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3 w-3" />
            <span>CSV</span>
          </button>

          <button
            type="button"
            onClick={() => exportQueryDataAsJson(sortedRows, queryResult, question)}
            disabled={sortedRows.length === 0}
            title="Download JSON with ADQL query metadata"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#04060D] px-2 py-1.5 text-[11px] font-medium text-amber-200 transition-colors hover:border-amber-400/50 hover:text-[#FFF4E0] disabled:opacity-40 whitespace-nowrap"
          >
            <FileJson className="h-3 w-3" />
            <span>JSON</span>
          </button>

          <button
            type="button"
            onClick={() => exportStarsToFits(sortedRows)}
            disabled={sortedRows.length === 0}
            title="Download NASA/IAU FITS Table (.fits)"
            className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-500/15 px-2 py-1.5 text-[11px] font-medium text-purple-200 transition-colors hover:bg-purple-500/25 disabled:opacity-40 whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3 w-3" />
            <span>FITS</span>
          </button>
        </div>
      </div>

      {/* Concise Scrollable Star Table */}
      <div className="flex-1 min-h-0 overflow-auto touch-pan-x touch-pan-y overscroll-contain">
        {pageRows.length === 0 ? (
          <div className="flex h-full items-center justify-center p-6 text-xs text-slate-400">
            No stars match this filter.
          </div>
        ) : (
          <table className="w-full min-w-[340px] border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 border-b border-slate-800 bg-[#0B1020] text-[11px] font-medium text-slate-400">
              <tr>
                <th className="px-3 py-2">Star &amp; Agency</th>
                <th className="px-2 py-2 text-right">Dist</th>
                <th className="px-2 py-2 text-right">Temp</th>
                <th className="px-3 py-2 text-right">Lum</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {pageRows.map((star) => {
                const isSelected = selectedStar?.source_id === star.source_id;
                const starColor = bpRpToStarColor(star.bp_rp);
                const tempK = estimateStarTemperatureK(star);
                const lum = estimateStarLuminositySolar(star);
                const ageGyr = estimateStarAgeGyr(star);
                const feh = estimateStarMetallicityFeH(star);
                const identity = resolveStarIdentity(star);
                const distLy =
                  star.distance_pc !== null && Number.isFinite(star.distance_pc)
                    ? `${(star.distance_pc * 3.26156).toFixed(0)} ly`
                    : '—';

                return (
                  <tr
                    key={star.source_id}
                    onClick={() => onSelectStar(star)}
                    title={`${identity.properName} · ${ageGyr.toFixed(1)} Gyr · [Fe/H] ${feh >= 0 ? '+' : ''}${feh.toFixed(2)} dex · ${identity.agencies.join(', ')}`}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-sky-500/15 text-[#FFF4E0]'
                        : 'text-slate-200 hover:bg-slate-800/45 active:bg-slate-800/70'
                    }`}
                  >
                    <td className="px-3 py-2.5 md:py-2 max-w-[195px]">
                      <div className="flex items-start gap-2 min-w-0">
                        <span
                          className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: starColor,
                            boxShadow: isSelected ? `0 0 8px ${starColor}` : 'none',
                          }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate font-medium text-[#FFF4E0]">
                              {identity.properName}
                            </span>
                            {isSelected && sonificationOn && (
                              <Volume2 className="h-3 w-3 shrink-0 text-sky-300" />
                            )}
                          </div>
                          <div className="truncate text-[10px] font-mono tabular-nums text-slate-400">
                            {identity.spectralClass}-Class · {ageGyr.toFixed(1)} Gyr ·{' '}
                            {feh >= 0 ? '+' : ''}
                            {feh.toFixed(2)} dex
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-2 py-2.5 md:py-2 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {distLy}
                    </td>
                    <td className="px-2 py-2.5 md:py-2 text-right font-mono tabular-nums text-amber-300 whitespace-nowrap">
                      {tempK.toLocaleString()} K
                    </td>
                    <td className="px-3 py-2.5 md:py-2 text-right font-mono tabular-nums text-sky-300 whitespace-nowrap">
                      {formatLuminositySolar(lum)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination Footer */}
      <div className="flex items-center justify-between border-t border-slate-800/80 px-3.5 py-2 text-[11px] text-slate-400">
        <span>Click a star for 3D, Gravity Well, or Audio</span>
        <div className="flex items-center gap-1.5 font-mono tabular-nums">
          <button
            type="button"
            disabled={safePage === 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            aria-label="Previous page"
            className="rounded border border-slate-800 bg-[#04060D] p-1 text-slate-300 hover:text-[#FFF4E0] disabled:opacity-35"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <span>
            {safePage + 1} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages - 1}
            onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
            aria-label="Next page"
            className="rounded border border-slate-800 bg-[#04060D] p-1 text-slate-300 hover:text-[#FFF4E0] disabled:opacity-35"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
}
