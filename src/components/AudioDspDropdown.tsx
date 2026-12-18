import { useEffect, useRef, useState } from 'react';
import {
  AudioWaveform,
  ChevronDown,
  Shield,
  Sliders,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AudioDspSettings,
  DopplerRectifierMode,
  HumNotchHz,
  SonificationTelemetry,
} from '../utils/starSonification.ts';

interface AudioDspDropdownProps {
  sonificationOn: boolean;
  onToggleSonification: () => void;
  dspSettings: AudioDspSettings;
  onChangeDsp: (next: AudioDspSettings) => void;
  telemetry: SonificationTelemetry | null;
  starName?: string | null;
  getWaveformSamples: () => Float32Array | null;
}

const RECTIFIER_MODES: Array<{ id: DopplerRectifierMode; label: string; hint: string }> = [
  { id: 'rest_frame', label: 'Rest-Frame', hint: 'Pure pitch de-shift to f₀' },
  { id: 'full_wave', label: 'Full-Wave |x|', hint: 'Harmonic envelope rectifier' },
  { id: 'half_wave', label: 'Half-Wave', hint: 'Diode asymmetric rectifier' },
];

const HUM_NOTCH_OPTIONS: Array<{ id: HumNotchHz; label: string }> = [
  { id: 60, label: '60 Hz' },
  { id: 50, label: '50 Hz' },
  { id: 'off', label: 'Off' },
];

export function AudioDspDropdown({
  sonificationOn,
  onToggleSonification,
  dspSettings,
  onChangeDsp,
  telemetry,
  starName,
  getWaveformSamples,
}: AudioDspDropdownProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  // Live miniature oscilloscope when Audio DSP panel is open
  useEffect(() => {
    if (!open) return;
    const canvas = scopeCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    const w = 310;
    const h = 48;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = w * dpr;
    canvas.height = h * dpr;

    const draw = (t: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#04060D';
      ctx.fillRect(0, 0, w, h);

      // Center zero-axis reference
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      const samples = getWaveformSamples();
      ctx.beginPath();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = dspSettings.dopplerRectifierOn
        ? '#34D399'
        : dspSettings.noiseCancellerOn
          ? '#38BDF8'
          : '#FB923C';

      if (samples && samples.length > 0 && sonificationOn) {
        const step = w / samples.length;
        for (let i = 0; i < samples.length; i++) {
          const x = i * step;
          const y = h / 2 - samples[i] * (h * 1.45);
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      } else {
        // Preview static/idle harmonic trace illustrating active rectifier & noise filter shape
        const phase = t * 0.0025;
        const noiseAmp = dspSettings.noiseCancellerOn
          ? (1 - dspSettings.noiseSuppressionStrength / 100) * 0.18
          : 0.22;
        for (let x = 0; x <= w; x += 2) {
          const theta = (x / w) * Math.PI * 8 + phase;
          let sig = Math.sin(theta) * 0.68;
          if (dspSettings.dopplerRectifierOn && dspSettings.rectifierMode === 'full_wave') {
            sig = Math.abs(sig) * 1.15 - 0.34;
          } else if (dspSettings.dopplerRectifierOn && dspSettings.rectifierMode === 'half_wave') {
            sig = sig > 0 ? sig * 1.15 - 0.18 : -0.18;
          }
          const jitter = Math.sin(x * 1.7 + phase * 3) * noiseAmp;
          const y = h / 2 - (sig + jitter) * (h * 0.36);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [open, sonificationOn, dspSettings, getWaveformSamples]);

  const activeDspCount =
    (dspSettings.dopplerRectifierOn ? 1 : 0) + (dspSettings.noiseCancellerOn ? 1 : 0);

  return (
    <div ref={containerRef} className="relative flex items-center shrink-0">
      <div className="inline-flex items-center overflow-hidden rounded-lg border border-slate-800 bg-[#04060D]">
        <button
          type="button"
          onClick={onToggleSonification}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
            sonificationOn
              ? 'bg-sky-500/20 text-[#FFF4E0]'
              : 'text-slate-300 hover:bg-slate-800/60 hover:text-[#FFF4E0]'
          }`}
        >
          {sonificationOn ? (
            <Volume2 className="h-3.5 w-3.5 text-sky-300" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 text-slate-400" />
          )}
          <span>{sonificationOn ? 'Star Audio On' : 'Star Audio'}</span>
        </button>

        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-haspopup="dialog"
          title="Doppler Shift Audio Rectifier & Adaptive Noise Canceller"
          className={`inline-flex items-center gap-1 border-l border-slate-800 px-2 py-1.5 text-[11px] font-medium transition-colors whitespace-nowrap ${
            open
              ? 'bg-emerald-500/20 text-[#FFF4E0]'
              : activeDspCount > 0
                ? 'text-emerald-300 hover:bg-slate-800/60'
                : 'text-slate-400 hover:text-[#FFF4E0]'
          }`}
        >
          <Sliders className="h-3 w-3" />
          <span className="hidden sm:inline">DSP</span>
          <ChevronDown
            className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div
          role="dialog"
          aria-label="Doppler Shift Audio Rectifier and Noise Canceller"
          className="absolute right-0 top-10 z-50 w-[min(360px,92vw)] rounded-xl border border-slate-700/90 bg-[#080B16] p-3.5 text-xs text-[#FFF4E0] shadow-2xl space-y-3"
        >
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
            <div>
              <div className="flex items-center gap-1.5 font-display text-sm font-semibold text-[#FFF4E0]">
                <AudioWaveform className="h-4 w-4 text-emerald-400" />
                <span>Doppler Rectifier &amp; Noise Canceller</span>
              </div>
              <div className="mt-0.5 text-[10px] text-slate-400">
                {starName ? `Active voice: ${starName}` : 'Real-time Web Audio stellar DSP stage'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close Audio DSP panel"
              className="rounded p-1 text-slate-400 hover:text-[#FFF4E0]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Live Oscilloscope + Rest-Frame Frequency Telemetry */}
          <div className="space-y-1.5">
            <div className="overflow-hidden rounded-lg border border-slate-800 bg-[#04060D]">
              <canvas ref={scopeCanvasRef} className="block h-[48px] w-full" />
            </div>
            {telemetry && (
              <div className="grid grid-cols-3 gap-1.5 font-mono text-[10px] tabular-nums">
                <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                  <div className="text-slate-400">Observed</div>
                  <div className="text-orange-300">{telemetry.observedFrequencyHz} Hz</div>
                </div>
                <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                  <div className="text-slate-400">Rectified</div>
                  <div className="text-emerald-300">
                    {telemetry.frequencyHz} Hz
                  </div>
                </div>
                <div className="rounded border border-slate-800 bg-[#04060D] px-2 py-1">
                  <div className="text-slate-400">SNR Gain</div>
                  <div className="text-sky-300">+{telemetry.noiseReductionDb} dB</div>
                </div>
              </div>
            )}
          </div>

          {/* Section 1: Doppler Shift Audio Rectifier */}
          <div className="space-y-2 rounded-lg border border-slate-800/90 bg-[#050812] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold text-emerald-300">
                  Doppler Shift Audio Rectifier
                </div>
                <div className="text-[10px] text-slate-400">
                  De-shifts radial velocity pitch drift back to f₀
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeDsp({
                    ...dspSettings,
                    dopplerRectifierOn: !dspSettings.dopplerRectifierOn,
                  })
                }
                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  dspSettings.dopplerRectifierOn
                    ? 'border-emerald-400/75 bg-emerald-500/20 text-emerald-200'
                    : 'border-slate-700 bg-[#04060D] text-slate-400'
                }`}
              >
                {dspSettings.dopplerRectifierOn ? 'Active' : 'Bypass'}
              </button>
            </div>

            <div className="flex flex-wrap gap-1">
              {RECTIFIER_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  disabled={!dspSettings.dopplerRectifierOn}
                  title={m.hint}
                  onClick={() => onChangeDsp({ ...dspSettings, rectifierMode: m.id })}
                  className={`flex-1 rounded-md border px-2 py-1 text-[10px] font-medium transition-colors disabled:opacity-40 ${
                    dspSettings.rectifierMode === m.id
                      ? 'border-emerald-400/70 bg-emerald-500/18 text-[#FFF4E0]'
                      : 'border-slate-800 bg-[#04060D] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            <label className="flex items-center gap-2 text-[10px]">
              <span className="w-24 text-slate-400">De-Shift Lock</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={!dspSettings.dopplerRectifierOn}
                value={dspSettings.rectifierStrength}
                onChange={(e) =>
                  onChangeDsp({
                    ...dspSettings,
                    rectifierStrength: Number(e.target.value),
                  })
                }
                className="flex-1 accent-emerald-400 cursor-pointer disabled:opacity-40"
              />
              <span className="w-10 text-right font-mono tabular-nums text-emerald-300">
                {dspSettings.rectifierStrength}%
              </span>
            </label>

            {telemetry && (
              <div className="flex items-center justify-between font-mono text-[10px] tabular-nums text-slate-400">
                <span>
                  Vr: {telemetry.radialVelocityKms >= 0 ? '+' : ''}
                  {telemetry.radialVelocityKms} km/s
                </span>
                <span className="text-emerald-300">
                  Δf {telemetry.dopplerDeltaHz >= 0 ? '+' : ''}
                  {telemetry.dopplerDeltaHz} Hz · f₀ {telemetry.restFrameFrequencyHz} Hz
                </span>
              </div>
            )}
          </div>

          {/* Section 2: Adaptive Noise Canceller */}
          <div className="space-y-2 rounded-lg border border-slate-800/90 bg-[#050812] p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Shield className="h-3.5 w-3.5 text-sky-300" />
                <div>
                  <div className="text-[11px] font-semibold text-sky-300">
                    Adaptive Noise Canceller
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Rumble HPF · Mains Notch · HF Static Gate
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeDsp({
                    ...dspSettings,
                    noiseCancellerOn: !dspSettings.noiseCancellerOn,
                  })
                }
                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition-colors ${
                  dspSettings.noiseCancellerOn
                    ? 'border-sky-400/75 bg-sky-500/20 text-sky-200'
                    : 'border-slate-700 bg-[#04060D] text-slate-400'
                }`}
              >
                {dspSettings.noiseCancellerOn ? 'Active' : 'Bypass'}
              </button>
            </div>

            <label className="flex items-center gap-2 text-[10px]">
              <span className="w-24 text-slate-400">Suppression</span>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={!dspSettings.noiseCancellerOn}
                value={dspSettings.noiseSuppressionStrength}
                onChange={(e) =>
                  onChangeDsp({
                    ...dspSettings,
                    noiseSuppressionStrength: Number(e.target.value),
                  })
                }
                className="flex-1 accent-sky-400 cursor-pointer disabled:opacity-40"
              />
              <span className="w-10 text-right font-mono tabular-nums text-sky-300">
                {dspSettings.noiseSuppressionStrength}%
              </span>
            </label>

            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="text-slate-400">Mains Hum Notch</span>
              <div className="flex items-center gap-1">
                {HUM_NOTCH_OPTIONS.map((opt) => (
                  <button
                    key={String(opt.id)}
                    type="button"
                    disabled={!dspSettings.noiseCancellerOn}
                    onClick={() => onChangeDsp({ ...dspSettings, humNotchHz: opt.id })}
                    className={`rounded border px-2 py-0.5 font-mono transition-colors disabled:opacity-40 ${
                      dspSettings.humNotchHz === opt.id
                        ? 'border-sky-400/70 bg-sky-500/20 text-[#FFF4E0]'
                        : 'border-slate-800 bg-[#04060D] text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {!sonificationOn && (
            <button
              type="button"
              onClick={onToggleSonification}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-sky-500 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-sky-400"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>Enable Star Audio to Audition DSP</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
