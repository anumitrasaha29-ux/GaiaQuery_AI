import {
  Compass,
  Expand,
  Eye,
  Glasses,
  Minimize2,
  Orbit,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { VrDisplayMode, VrPerspective } from '../types.ts';

export interface XrStatusInfo {
  vrSupported: boolean;
  arSupported: boolean;
  activeMode: 'immersive-vr' | 'immersive-ar' | null;
  message: string | null;
}

export interface GyroStatusInfo {
  available: boolean;
  active: boolean;
  message: string | null;
}

interface VrGlassesConsoleProps {
  enabled: boolean;
  displayMode: VrDisplayMode;
  onDisplayModeChange: (mode: VrDisplayMode) => void;
  ipdMm: number;
  onIpdChange: (ipd: number) => void;
  headTracking: boolean;
  onToggleHeadTracking: () => void;
  perspective: VrPerspective;
  onPerspectiveChange: (p: VrPerspective) => void;
  zenMode: boolean;
  onToggleZenMode: () => void;
  xrStatus: XrStatusInfo;
  gyroStatus: GyroStatusInfo;
  onLaunchVrHeadset: () => void;
  onResetCamera: () => void;
}

/**
 * Pure Virtual Reality dual-lens optical mask designed for physical VR glasses
 * (Cardboard, JioDive, BoboVR, GearVR, Quest, Pico, Vive).
 */
export function VrFrameOverlay({
  enabled,
  displayMode,
  zenMode,
  onToggleZenMode,
  perspective,
  xrActiveMode,
}: {
  enabled: boolean;
  displayMode: VrDisplayMode;
  zenMode: boolean;
  onToggleZenMode: () => void;
  perspective: VrPerspective;
  xrActiveMode: 'immersive-vr' | 'immersive-ar' | null;
}) {
  if (!enabled) return null;

  const isStereo = displayMode === 'stereo_sbs' && !xrActiveMode;

  return (
    <div
      aria-label="VR Glasses Stereoscopic Lens Mask"
      className="pointer-events-none absolute inset-0 z-[16] overflow-hidden"
    >
      {isStereo && (
        <>
          {/* Center physical headset nose-bridge divider */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 w-[3px] -translate-x-1/2 bg-[#04040A] shadow-[0_0_12px_rgba(0,0,0,0.95)]"
          />
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-1/2 w-[1px] -translate-x-1/2 bg-sky-400/35"
          />

          {/* Left Eye circular VR headset lens aperture */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-1/2 flex items-center justify-center p-2 sm:p-4"
          >
            <div className="relative h-full max-h-[92%] w-full max-w-[94%] rounded-[44%] border border-sky-400/25 shadow-[inset_0_0_52px_rgba(4,4,10,0.88),0_0_0_999px_rgba(4,4,10,0.42)]">
              <span className="absolute top-2.5 left-1/2 -translate-x-1/2 text-[9px] font-mono tracking-[0.22em] text-sky-300/60">
                LEFT EYE
              </span>
            </div>
          </div>

          {/* Right Eye circular VR headset lens aperture */}
          <div
            aria-hidden="true"
            className="absolute inset-y-0 right-0 w-1/2 flex items-center justify-center p-2 sm:p-4"
          >
            <div className="relative h-full max-h-[92%] w-full max-w-[94%] rounded-[44%] border border-sky-400/25 shadow-[inset_0_0_52px_rgba(4,4,10,0.88),0_0_0_999px_rgba(4,4,10,0.42)]">
              <span className="absolute top-2.5 left-1/2 -translate-x-1/2 text-[9px] font-mono tracking-[0.22em] text-sky-300/60">
                RIGHT EYE
              </span>
            </div>
          </div>
        </>
      )}

      {!zenMode && (
        <div className="absolute top-2.5 right-2.5 text-[10px] font-medium tracking-wide text-slate-300/80">
          {xrActiveMode === 'immersive-vr'
            ? 'WebXR VR Headset Presenting'
            : isStereo
              ? `VR Glasses Split · ${perspective === 'inside' ? 'Inside Galaxy' : 'Orbit View'}`
              : `VR 360° Single · ${perspective === 'inside' ? 'Inside Galaxy' : 'Orbit View'}`}
        </div>
      )}

      {zenMode && (
        <button
          type="button"
          onClick={onToggleZenMode}
          className="pointer-events-auto absolute top-3 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-lg border border-sky-400/60 bg-[#080B16]/90 px-3 py-1.5 text-[11px] font-medium text-sky-100 shadow-lg hover:bg-sky-500/20"
        >
          <Minimize2 className="h-3.5 w-3.5 text-sky-300" />
          <span>Exit VR Visor</span>
        </button>
      )}
    </div>
  );
}

/**
 * Pure VR Glasses calibration console: IPD lens spacing, gyroscope head-tracking,
 * inside-galaxy vs orbit camera seat, VR visor fullscreen lock, and WebXR VR headset launcher.
 */
export function VrGlassesConsole({
  enabled,
  displayMode,
  onDisplayModeChange,
  ipdMm,
  onIpdChange,
  headTracking,
  onToggleHeadTracking,
  perspective,
  onPerspectiveChange,
  zenMode,
  onToggleZenMode,
  xrStatus,
  gyroStatus,
  onLaunchVrHeadset,
  onResetCamera,
}: VrGlassesConsoleProps) {
  if (!enabled || zenMode) return null;

  return (
    <div
      data-ui-dock="true"
      aria-label="VR Glasses Controls"
      className="pointer-events-auto relative z-20 w-full border-t border-slate-700/85 bg-[#080B16]/95 px-2.5 py-2 text-xs md:absolute md:bottom-2 md:inset-x-2 md:mx-auto md:max-w-[820px] md:rounded-xl md:border md:px-3 md:shadow-2xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-0.5 rounded-lg border border-slate-800 bg-[#04060D] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => onDisplayModeChange('stereo_sbs')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                displayMode === 'stereo_sbs'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-[#FFF4E0]'
              }`}
            >
              <Glasses className="h-3.5 w-3.5" />
              <span>Dual-Eye VR Lenses</span>
            </button>
            <button
              type="button"
              onClick={() => onDisplayModeChange('mono_360')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                displayMode === 'mono_360'
                  ? 'bg-purple-500 text-[#FFF4E0] font-semibold'
                  : 'text-slate-300 hover:text-[#FFF4E0]'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              <span>Monoscopic 360°</span>
            </button>
          </div>

          <div className="flex items-center gap-0.5 rounded-lg border border-slate-800 bg-[#04060D] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => onPerspectiveChange('inside')}
              title="Sit inside the center of the Gaia star sphere looking around in 360°"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                perspective === 'inside'
                  ? 'bg-amber-400 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-[#FFF4E0]'
              }`}
            >
              <Sparkles className="h-3 w-3" />
              <span>Inside Galaxy</span>
            </button>
            <button
              type="button"
              onClick={() => onPerspectiveChange('orbit')}
              title="View the full Milky Way neighborhood & Solar System from orbit"
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium transition-colors whitespace-nowrap ${
                perspective === 'orbit'
                  ? 'bg-amber-400 text-slate-950 font-semibold'
                  : 'text-slate-300 hover:text-[#FFF4E0]'
              }`}
            >
              <Orbit className="h-3 w-3" />
              <span>Orbit Seat</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleHeadTracking}
            title="Use phone or visor gyroscope to look 360° inside VR glasses"
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
              headTracking
                ? 'border-emerald-400/80 bg-emerald-400/20 text-emerald-200'
                : 'border-slate-700 bg-[#04060D] text-slate-300 hover:border-slate-500'
            }`}
          >
            <Compass className="h-3.5 w-3.5" />
            <span>{headTracking ? 'Head Gyro On' : 'Head Gyro'}</span>
          </button>

          <button
            type="button"
            onClick={onResetCamera}
            title="Re-center forward horizon for VR lenses"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#04060D] px-2 py-1 text-[11px] text-slate-300 hover:border-sky-400 hover:text-[#FFF4E0]"
          >
            <RotateCcw className="h-3 w-3" />
            <span className="hidden sm:inline">Re-center</span>
          </button>

          <button
            type="button"
            onClick={onToggleZenMode}
            title="Lock clean dual-eye fullscreen before sliding phone into VR glasses"
            className="inline-flex items-center gap-1 rounded-lg border border-sky-400/60 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
          >
            <Expand className="h-3.5 w-3.5" />
            <span>VR Visor Lock</span>
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-1.5">
        <label className="flex flex-1 min-w-[180px] max-w-[300px] items-center gap-2 text-[11px]">
          <span className="text-slate-400 whitespace-nowrap">Lens IPD:</span>
          <input
            type="range"
            min={56}
            max={74}
            step={1}
            value={ipdMm}
            onChange={(e) => onIpdChange(Number(e.target.value))}
            disabled={displayMode !== 'stereo_sbs'}
            className="flex-1 accent-sky-400 cursor-pointer disabled:opacity-40"
          />
          <span className="font-mono tabular-nums text-sky-300 whitespace-nowrap">{ipdMm} mm</span>
        </label>

        <button
          type="button"
          onClick={onLaunchVrHeadset}
          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
            xrStatus.activeMode === 'immersive-vr'
              ? 'border-emerald-400 bg-emerald-400 text-slate-950 font-semibold'
              : xrStatus.vrSupported
                ? 'border-sky-400/75 bg-sky-500/20 text-sky-100 hover:bg-sky-500/30'
                : 'border-slate-700 bg-[#04060D] text-slate-300 hover:border-sky-400/60'
          }`}
        >
          <Glasses className="h-3.5 w-3.5 text-sky-300" />
          <span>
            {xrStatus.activeMode === 'immersive-vr'
              ? 'Exit VR Headset'
              : 'Connect WebXR VR Headset'}
          </span>
        </button>
      </div>

      {(xrStatus.message || gyroStatus.message) && (
        <div className="mt-1.5 text-[11px] text-slate-300">
          {xrStatus.message ?? gyroStatus.message}
        </div>
      )}
    </div>
  );
}
