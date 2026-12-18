import { RefreshCw, Telescope, Wifi, WifiOff } from 'lucide-react';
import type { HealthResponse } from '../types.ts';
import type {
  AudioDspSettings,
  SonificationTelemetry,
} from '../utils/starSonification.ts';
import { AudioDspDropdown } from './AudioDspDropdown.tsx';
import { GaiaQueryFeedbackDropdown } from './GaiaQueryFeedbackDropdown.tsx';

interface HeaderProps {
  health: HealthResponse | null;
  checkingHealth: boolean;
  onRefreshHealth: () => void;
  offlineMode: boolean;
  browserOnline: boolean;
  onToggleOfflineMode: () => void;
  sonificationOn: boolean;
  onToggleSonification: () => void;
  audioDsp: AudioDspSettings;
  onChangeAudioDsp: (next: AudioDspSettings) => void;
  audioTelemetry: SonificationTelemetry | null;
  audioStarName?: string | null;
  getWaveformSamples: () => Float32Array | null;
  telescopeViewOn: boolean;
  onToggleTelescopeView: () => void;
  sessionId: string;
  currentQuestion: string;
  currentAdql: string;
  onExecuteAdql: (adql: string, noteQuestion?: string) => void;
  onSupervisedRulesChange?: (rules: string[]) => void;
}

export function Header({
  health,
  checkingHealth,
  onRefreshHealth,
  offlineMode,
  browserOnline,
  onToggleOfflineMode,
  sonificationOn,
  onToggleSonification,
  audioDsp,
  onChangeAudioDsp,
  audioTelemetry,
  audioStarName,
  getWaveformSamples,
  telescopeViewOn,
  onToggleTelescopeView,
  sessionId,
  currentQuestion,
  currentAdql,
  onExecuteAdql,
  onSupervisedRulesChange,
}: HeaderProps) {
  const effectiveOffline = offlineMode || !browserOnline;
  const isReady = !effectiveOffline && health?.esaTapStatus === 'ready';
  const isChecking = !effectiveOffline && (!health || checkingHealth);

  return (
    <header className="flex w-full flex-wrap items-center justify-between gap-3 border-b border-slate-800/80 bg-[#070A14] px-4 py-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <Telescope className="h-5 w-5 shrink-0 text-sky-300" aria-hidden="true" />
        <h1 className="font-display text-base font-semibold tracking-tight text-[#FFF4E0] whitespace-nowrap shrink-0">
          GaiaQuery AI
        </h1>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <AudioDspDropdown
          sonificationOn={sonificationOn}
          onToggleSonification={onToggleSonification}
          dspSettings={audioDsp}
          onChangeDsp={onChangeAudioDsp}
          telemetry={audioTelemetry}
          starName={audioStarName}
          getWaveformSamples={getWaveformSamples}
        />

        <button
          type="button"
          onClick={onToggleTelescopeView}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            telescopeViewOn
              ? 'border-amber-400/75 bg-amber-400/18 text-[#FFF4E0]'
              : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-amber-400/50 hover:text-[#FFF4E0]'
          }`}
        >
          <Telescope className="h-3.5 w-3.5 text-amber-300" />
          <span>Telescope View</span>
        </button>

        <GaiaQueryFeedbackDropdown
          sessionId={sessionId}
          currentQuestion={currentQuestion}
          currentAdql={currentAdql}
          offlineMode={effectiveOffline}
          onExecuteAdql={onExecuteAdql}
          onSupervisedRulesChange={onSupervisedRulesChange}
        />

        <button
          type="button"
          onClick={onToggleOfflineMode}
          aria-pressed={effectiveOffline}
          title={
            !browserOnline
              ? 'Browser offline — running 100% locally'
              : offlineMode
                ? 'Offline Mode active (instant local catalog & ADQL). Click to reconnect to live server.'
                : 'Switch to zero-latency Offline Mode (runs locally without server)'
          }
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            effectiveOffline
              ? 'border-amber-400/75 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25'
              : 'border-slate-800 bg-[#04060D] text-slate-300 hover:border-sky-400/60 hover:text-[#FFF4E0]'
          }`}
        >
          {effectiveOffline ? (
            <WifiOff className="h-3.5 w-3.5 text-amber-300" />
          ) : (
            <Wifi className="h-3.5 w-3.5 text-emerald-400" />
          )}
          <span>{effectiveOffline ? 'Offline Mode' : 'Live Mode'}</span>
        </button>

        <div className="flex items-center gap-1.5 pl-1 text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
          <span
            className={`${
              effectiveOffline
                ? 'text-amber-300'
                : isChecking
                  ? 'text-slate-400'
                  : isReady
                    ? 'text-emerald-400'
                    : 'text-orange-400'
            }`}
          >
            {effectiveOffline
              ? '● Local Offline'
              : isChecking
                ? 'Checking…'
                : isReady
                  ? '● ESA Live'
                  : '▲ Archive'}
          </span>
          {!effectiveOffline && (
            <button
              type="button"
              onClick={onRefreshHealth}
              disabled={checkingHealth}
              title="Refresh ESA Gaia status"
              className="ml-0.5 rounded p-1 text-slate-400 hover:text-[#FFF4E0] disabled:opacity-40"
            >
              <RefreshCw className={`h-3 w-3 ${checkingHealth ? 'animate-spin' : ''}`} />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

