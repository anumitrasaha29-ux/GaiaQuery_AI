import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Loader2,
  Orbit,
  Sparkles,
  Telescope,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { CelestialOrbit3D } from './components/CelestialOrbit3D.tsx';
import {
  EXOPLANET_PRESETS,
  ExoplanetTransitChart,
} from './components/ExoplanetTransitChart.tsx';
import { GravityWellExplorer } from './components/GravityWellExplorer.tsx';
import { Header } from './components/Header.tsx';
import { QueryBar } from './components/QueryBar.tsx';
import {
  type AgeFilterBound,
  type FehFilterBound,
  SpectralFilterBar,
} from './components/SpectralFilterBar.tsx';
import { StarCatalogTable } from './components/StarCatalogTable.tsx';
import { TelescopeCursor } from './components/TelescopeCursor.tsx';
import {
  type MagnitudeFilterMode,
  TelescopeOpticsConsole,
  TelescopeViewOverlay,
} from './components/TelescopeViewOverlay.tsx';
import {
  VrFrameOverlay,
  VrGlassesConsole,
  type GyroStatusInfo,
  type XrStatusInfo,
} from './components/VrGlassesOverlay.tsx';
import {
  XrFrameOverlay,
  XrVisionConsole,
} from './components/XrVisionOverlay.tsx';
import {
  bpRpToStarColor,
  enrichStarSpectralClass,
  formatLightYears,
  PRESET_QUERIES,
  SPECTRAL_CLASSES,
} from './constants.ts';
import type { CelestialFormation } from './data/constellations.ts';
import {
  ACTIVE_TELESCOPES,
  type ActiveTelescopeSpec,
  EARTH_NAKED_EYE_MAG_LIMIT,
} from './data/telescopes.ts';
import { generateFallbackGaiaDataset } from './server/fallbackData.ts';
import type {
  GaiaQueryResponse,
  HealthResponse,
  ObservationBand,
  SpectralClass,
  SpectralFilterMode,
  StarRecord,
  TransitConfig,
  VisualizationTab,
  VrDisplayMode,
  VrPerspective,
  XrBackdropMode,
  XrVisionLayers,
} from './types.ts';
import {
  buildClientAdqlForQuestion,
  validateClientReadOnlyAdql,
} from './utils/adqlFallback.ts';
import {
  getOrCreateSessionId,
  loadSessionWorkspaceState,
  saveSessionWorkspaceState,
} from './utils/sessionState.ts';
import { resolveStarIdentity } from './utils/starNaming.ts';
import {
  type AudioDspSettings,
  computeConstellationSonificationParams,
  computeSonificationParams,
  DEFAULT_AUDIO_DSP_SETTINGS,
  estimateStarAgeGyr,
  estimateStarMetallicityFeH,
  formatLuminositySolar,
  StarSonificationEngine,
} from './utils/starSonification.ts';

const LENS_MODES: Array<{ id: VisualizationTab; label: string }> = [
  { id: 'telescope', label: 'Telescope View' },
  { id: 'orbit_3d', label: '3D Space' },
  { id: 'vr_galaxy', label: 'VR Glasses' },
  { id: 'xr_vision', label: 'XR Vision' },
  { id: 'gravity_well', label: 'Gravity Well' },
  { id: 'transit', label: 'Exoplanet Transit' },
];

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs: number
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export default function App() {
  const stageViewportRef = useRef<HTMLDivElement | null>(null);
  const [sessionId] = useState<string>(() => getOrCreateSessionId());
  const initialSessionState = useMemo(
    () => loadSessionWorkspaceState(sessionId),
    [sessionId]
  );

  const [question, setQuestion] = useState(
    () => initialSessionState.question ?? PRESET_QUERIES[0].prompt
  );
  const [editedAdql, setEditedAdql] = useState(
    () => initialSessionState.editedAdql ?? ''
  );
  const [result, setResult] = useState<GaiaQueryResponse | null>(null);
  const [activeTab, setActiveTab] = useState<VisualizationTab>(
    () => initialSessionState.activeTab ?? 'telescope'
  );
  const [gravityWellBodyId, setGravityWellBodyId] = useState<string>('earth');
  const [selectedStar, setSelectedStar] = useState<StarRecord | null>(null);
  const [selectedFormation, setSelectedFormation] = useState<CelestialFormation | null>(null);
  const [selectedClasses, setSelectedClasses] = useState<SpectralClass[]>(
    () => initialSessionState.selectedClasses ?? []
  );
  const [filterMode, setFilterMode] = useState<SpectralFilterMode>(
    () => initialSessionState.filterMode ?? 'isolate'
  );
  const [maxApparentMag, setMaxApparentMag] = useState<number>(
    () => initialSessionState.maxApparentMag ?? 22
  );
  const [ageFilter, setAgeFilter] = useState<number>(
    () => initialSessionState.ageFilter ?? 13.5
  );
  const [ageBound, setAgeBound] = useState<AgeFilterBound>(
    () => initialSessionState.ageBound ?? 'max'
  );
  const [fehFilter, setFehFilter] = useState<number>(
    () => initialSessionState.fehFilter ?? -2.2
  );
  const [fehBound, setFehBound] = useState<FehFilterBound>(
    () => initialSessionState.fehBound ?? 'min'
  );
  const [focusRequest, setFocusRequest] = useState<{
    star: StarRecord;
    seq: number;
  } | null>(null);

  const [telescopeRangePc, setTelescopeRangePc] = useState<number>(
    () => initialSessionState.telescopeRangePc ?? 5000
  );
  const [telescopeZoom, setTelescopeZoom] = useState<1 | 2 | 4>(1);
  const [observationBand, setObservationBand] = useState<ObservationBand>(
    () => initialSessionState.observationBand ?? 'natural'
  );
  const [spectroShiftZ, setSpectroShiftZ] = useState<number>(
    () => initialSessionState.spectroShiftZ ?? 0
  );

  const [selectedTelescope, setSelectedTelescope] = useState<ActiveTelescopeSpec>(
    () => ACTIVE_TELESCOPES.find((t) => t.id === 'gaia') ?? ACTIVE_TELESCOPES[0]
  );
  const [magCutoffMode, setMagCutoffMode] = useState<MagnitudeFilterMode>('scope');
  const [pointerReticleOn, setPointerReticleOn] = useState<boolean>(true);
  const telescopeViewOpen = activeTab === 'telescope';
  const vrGalaxyOpen = activeTab === 'vr_galaxy';
  const xrVisionOpen = activeTab === 'xr_vision';

  const [vrDisplayMode, setVrDisplayMode] = useState<VrDisplayMode>('stereo_sbs');
  const [vrIpdMm, setVrIpdMm] = useState<number>(64);
  const [vrHeadTracking, setVrHeadTracking] = useState<boolean>(false);
  const [vrPerspective, setVrPerspective] = useState<VrPerspective>('orbit');
  const [vrZenMode, setVrZenMode] = useState<boolean>(false);
  const [vrResetSeq, setVrResetSeq] = useState<number>(0);

  const [xrLayers, setXrLayers] = useState<XrVisionLayers>({
    velocityField: true,
    spatialGrid: true,
    dopplerAura: true,
    helicalRibbons: true,
  });
  const [xrBackdropMode, setXrBackdropMode] = useState<XrBackdropMode>('space');
  const [cameraFeedError, setCameraFeedError] = useState<string | null>(null);
  const arVideoRef = useRef<HTMLVideoElement | null>(null);
  const arStreamRef = useRef<MediaStream | null>(null);

  const [xrSessionRequest, setXrSessionRequest] = useState<{
    mode: 'immersive-vr' | 'immersive-ar';
    seq: number;
  } | null>(null);
  const [xrStatus, setXrStatus] = useState<XrStatusInfo>({
    vrSupported: false,
    arSupported: false,
    activeMode: null,
    message: null,
  });
  const [gyroStatus, setGyroStatus] = useState<GyroStatusInfo>(() => ({
    available: typeof window !== 'undefined' && 'DeviceOrientationEvent' in window,
    active: false,
    message: null,
  }));

  const [sonificationOn, setSonificationOn] = useState<boolean>(false);
  const [activeAudioFormation, setActiveAudioFormation] = useState<CelestialFormation | null>(null);
  const [audioDsp, setAudioDsp] = useState<AudioDspSettings>(DEFAULT_AUDIO_DSP_SETTINGS);
  const audioDspRef = useRef<AudioDspSettings>(DEFAULT_AUDIO_DSP_SETTINGS);
  const audioEngineRef = useRef<StarSonificationEngine | null>(null);

  const [transitConfig, setTransitConfig] = useState<TransitConfig>(
    EXOPLANET_PRESETS[0].config
  );
  const [transitPlaying, setTransitPlaying] = useState<boolean>(true);
  const [transitCompareMode, setTransitCompareMode] = useState<boolean>(false);
  const [transitCompareLabels, setTransitCompareLabels] = useState<string[]>([
    'Hot Jupiter',
    'TRAPPIST-1e',
    'Earth-Like',
  ]);
  const transitPhaseRef = useRef<number>(-0.75);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [checkingHealth, setCheckingHealth] = useState(false);
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [manualOfflineMode, setManualOfflineMode] = useState<boolean>(
    () => initialSessionState.offlineMode ?? false
  );
  const effectiveOffline = !browserOnline || manualOfflineMode;
  const effectiveOfflineRef = useRef<boolean>(effectiveOffline);
  effectiveOfflineRef.current = effectiveOffline;

  const supervisedRulesRef = useRef<string[]>([]);
  const activeRequestSeqRef = useRef<number>(0);
  const sessionIdRef = useRef<string>(sessionId);
  sessionIdRef.current = sessionId;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    saveSessionWorkspaceState(sessionId, {
      question,
      editedAdql,
      activeTab,
      selectedClasses,
      filterMode,
      maxApparentMag,
      ageFilter,
      ageBound,
      fehFilter,
      fehBound,
      telescopeRangePc,
      observationBand,
      spectroShiftZ,
      offlineMode: manualOfflineMode,
    });
  }, [
    sessionId,
    question,
    editedAdql,
    activeTab,
    selectedClasses,
    filterMode,
    maxApparentMag,
    ageFilter,
    ageBound,
    fehFilter,
    fehBound,
    telescopeRangePc,
    observationBand,
    spectroShiftZ,
    manualOfflineMode,
  ]);

  const handleSupervisedRulesChange = useCallback((rules: string[]) => {
    supervisedRulesRef.current = rules;
  }, []);

  const getAudioEngine = useCallback(() => {
    if (!audioEngineRef.current) {
      const engine = new StarSonificationEngine();
      engine.updateDspSettings(audioDspRef.current);
      audioEngineRef.current = engine;
    }
    return audioEngineRef.current;
  }, []);

  const handleChangeAudioDsp = useCallback((next: AudioDspSettings) => {
    audioDspRef.current = next;
    setAudioDsp(next);
    audioEngineRef.current?.updateDspSettings(next);
  }, []);

  const getWaveformSamples = useCallback(() => {
    return audioEngineRef.current?.getWaveformSamples() ?? null;
  }, []);

  useEffect(() => {
    return () => {
      audioEngineRef.current?.dispose();
      audioEngineRef.current = null;
    };
  }, []);

  const handleToggleClass = useCallback((cls: SpectralClass) => {
    setSelectedClasses((prev) =>
      prev.includes(cls) ? prev.filter((c) => c !== cls) : [...prev, cls]
    );
  }, []);

  const handleSelectStar = useCallback(
    (star: StarRecord | null, forceAudio = false) => {
      setSelectedStar(star);
      if (star) {
        setSelectedFormation(null);
        if (forceAudio || sonificationOn) {
          setActiveAudioFormation(null);
          getAudioEngine().playStar(star, true);
          if (forceAudio) setSonificationOn(true);
        }
      } else if (!star && sonificationOn) {
        setActiveAudioFormation(null);
        audioEngineRef.current?.stop();
      }
    },
    [sonificationOn, getAudioEngine]
  );

  const handlePlayConstellation = useCallback(
    (formation: CelestialFormation) => {
      if (sonificationOn && activeAudioFormation?.id === formation.id) {
        audioEngineRef.current?.stop();
        setSonificationOn(false);
        setActiveAudioFormation(null);
        return;
      }
      setSelectedStar(null);
      setSelectedFormation(formation);
      setActiveAudioFormation(formation);
      setSonificationOn(true);
      getAudioEngine().playConstellation(formation);
    },
    [sonificationOn, activeAudioFormation?.id, getAudioEngine]
  );

  const toggleSonification = useCallback(() => {
    if (sonificationOn) {
      audioEngineRef.current?.stop();
      setSonificationOn(false);
      setActiveAudioFormation(null);
      return;
    }
    if (selectedFormation) {
      setActiveAudioFormation(selectedFormation);
      setSonificationOn(true);
      getAudioEngine().playConstellation(selectedFormation);
      return;
    }
    const target = selectedStar ?? result?.rows?.[0] ?? null;
    setActiveAudioFormation(null);
    setSonificationOn(true);
    if (target) {
      if (!selectedStar) setSelectedStar(target);
      getAudioEngine().playStar(target, true);
    }
  }, [sonificationOn, selectedFormation, selectedStar, result?.rows, getAudioEngine]);

  const handleSelectTelescope = useCallback((scope: ActiveTelescopeSpec) => {
    setSelectedTelescope(scope);
    setObservationBand(scope.defaultBand);
  }, []);

  const handleZoomChange = useCallback((z: 1 | 2 | 4) => {
    setTelescopeZoom(z);
  }, []);

  const handleToggleTelescopeView = useCallback(() => {
    setActiveTab((prev) => {
      const enteringTelescope = prev !== 'telescope';
      if (enteringTelescope) {
        setMagCutoffMode('scope');
        return 'telescope';
      }
      return 'orbit_3d';
    });
  }, []);

  const handleToggleHeadTracking = useCallback(async () => {
    if (vrHeadTracking) {
      setVrHeadTracking(false);
      setGyroStatus((prev) => ({
        ...prev,
        active: false,
        message: 'Head gyroscope tracking paused. Drag, touch, or move pointer to look around.',
      }));
      return;
    }
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) {
      setGyroStatus({
        available: false,
        active: false,
        message: 'Gyroscope sensor unavailable on this device — use cursor or touch drag to look around.',
      });
      return;
    }
    const devOrient = window.DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<'granted' | 'denied'>;
    };
    if (typeof devOrient?.requestPermission === 'function') {
      try {
        const perm = await devOrient.requestPermission();
        if (perm !== 'granted') {
          setGyroStatus({
            available: false,
            active: false,
            message: 'Motion sensor permission was declined. Drag or move cursor to steer.',
          });
          return;
        }
      } catch {
        setGyroStatus({
          available: false,
          active: false,
          message: 'Unable to enable motion sensors here — drag or move cursor to steer.',
        });
        return;
      }
    }
    setVrHeadTracking(true);
    setGyroStatus({
      available: true,
      active: true,
      message: 'Head gyroscope active — move phone or VR visor to look 360° around the Galaxy.',
    });
  }, [vrHeadTracking]);

  const handleToggleVrZen = useCallback(() => {
    setVrZenMode((prev) => {
      const next = !prev;
      if (typeof document !== 'undefined') {
        if (next) {
          stageViewportRef.current?.requestFullscreen?.().catch(() => undefined);
        } else if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => undefined);
        }
      }
      return next;
    });
  }, []);

  const handleLaunchXr = useCallback((mode: 'immersive-vr' | 'immersive-ar') => {
    setXrSessionRequest((prev) => ({
      mode,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const handleToggleXrLayer = useCallback((key: keyof XrVisionLayers) => {
    setXrLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const handleXrBackdropChange = useCallback(
    (nextMode: XrBackdropMode) => {
      if (nextMode === 'ar_headset') {
        setXrBackdropMode('ar_headset');
        handleLaunchXr('immersive-ar');
        return;
      }
      setCameraFeedError(null);
      setXrBackdropMode(nextMode);
    },
    [handleLaunchXr]
  );

  // Manage live camera video stream for XR Extra-Vision AR Camera mode
  useEffect(() => {
    const stopStream = () => {
      if (arStreamRef.current) {
        arStreamRef.current.getTracks().forEach((t) => t.stop());
        arStreamRef.current = null;
      }
      if (arVideoRef.current) {
        arVideoRef.current.srcObject = null;
      }
    };

    if (!xrVisionOpen || xrBackdropMode !== 'ar_camera') {
      stopStream();
      setCameraFeedError(null);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraFeedError(
        'Camera API is unavailable on this browser — showing XR Extra-Vision in 3D Space.'
      );
      return;
    }

    let cancelled = false;
    setCameraFeedError(null);
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        arStreamRef.current = stream;
        if (arVideoRef.current) {
          arVideoRef.current.srcObject = stream;
          void arVideoRef.current.play().catch(() => undefined);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setCameraFeedError(
            'Camera access blocked or not found — allow camera permission for Live AR, or continue in Space 3D.'
          );
        }
      });

    return () => {
      cancelled = true;
      stopStream();
    };
  }, [xrVisionOpen, xrBackdropMode]);

  useEffect(() => {
    if (activeTab !== 'vr_galaxy') {
      setVrZenMode(false);
      if (typeof document !== 'undefined' && document.fullscreenElement === stageViewportRef.current) {
        document.exitFullscreen?.().catch(() => undefined);
      }
    }
  }, [activeTab]);

  const triggerFocus = useCallback(
    (star: StarRecord, targetTab: VisualizationTab, playAudio = false) => {
      if (
        star.distance_pc !== null &&
        star.distance_pc > telescopeRangePc &&
        telescopeRangePc < 5000
      ) {
        setTelescopeRangePc(
          star.distance_pc > 950 ? 5000 : Math.ceil(star.distance_pc / 10) * 10
        );
      }
      if (star.phot_g_mean_mag !== null && star.phot_g_mean_mag > maxApparentMag) {
        setMaxApparentMag(Math.ceil(star.phot_g_mean_mag));
      }
      handleSelectStar(star, playAudio);
      setActiveTab(targetTab);
      setFocusRequest((prev) => ({ star, seq: (prev?.seq ?? 0) + 1 }));
      if (typeof window !== 'undefined' && window.innerWidth < 1024) {
        requestAnimationFrame(() => {
          stageViewportRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        });
      }
    },
    [handleSelectStar, telescopeRangePc, maxApparentMag]
  );

  const checkHealth = useCallback(async (forceRefresh = false) => {
    if (effectiveOfflineRef.current) {
      setHealth({
        status: 'ok',
        esaTapStatus: 'degraded',
        esaTapLatencyMs: null,
        geminiConfigured: false,
        timestamp: new Date().toISOString(),
      });
      setCheckingHealth(false);
      return;
    }

    setCheckingHealth(true);
    try {
      const res = await fetchWithTimeout(
        forceRefresh ? '/api/health?refresh=1' : '/api/health',
        { method: 'GET' },
        2800
      );
      if (res.ok) {
        const data = (await res.json()) as HealthResponse;
        setHealth(data);
        return;
      }
      throw new Error('Health check unavailable');
    } catch {
      setHealth({
        status: 'ok',
        esaTapStatus: 'degraded',
        esaTapLatencyMs: null,
        geminiConfigured: false,
        timestamp: new Date().toISOString(),
      });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  const applyQueryResponse = useCallback((typed: GaiaQueryResponse, isDirectAdql = false) => {
    if (typed.sessionId && typed.sessionId !== sessionIdRef.current) {
      return;
    }

    setResult(typed);
    setEditedAdql(typed.adql);
    setSelectedStar(null);
    setSelectedFormation(null);

    const maxD = typed.rows.reduce(
      (acc, s) =>
        s.distance_pc && s.distance_pc < 4500 ? Math.max(acc, s.distance_pc) : acc,
      50
    );
    setTelescopeRangePc(maxD > 600 ? 5000 : Math.ceil(maxD / 10) * 10);

    const maxG = typed.rows.reduce(
      (acc, s) =>
        s.phot_g_mean_mag !== null && Number.isFinite(s.phot_g_mean_mag)
          ? Math.max(acc, s.phot_g_mean_mag)
          : acc,
      12
    );
    setMaxApparentMag(Math.max(12, Math.ceil(maxG)));

    if (typed.rows.length > 0) {
      setSelectedClasses((prev) => {
        if (prev.length === 0) return prev;
        const anyMatch = typed.rows.some((s) => prev.includes(enrichStarSpectralClass(s)));
        return anyMatch ? prev : [];
      });
      const anyAgeMatch = typed.rows.some((s) => {
        const ageGyr = estimateStarAgeGyr(s);
        return ageBound === 'max' ? ageGyr <= ageFilter : ageGyr >= ageFilter;
      });
      if (!anyAgeMatch) {
        setAgeFilter(13.5);
        setAgeBound('max');
      }
      const anyFehMatch = typed.rows.some((s) => {
        const feh = estimateStarMetallicityFeH(s);
        return fehBound === 'min' ? feh >= fehFilter : feh <= fehFilter;
      });
      if (!anyFehMatch) {
        setFehFilter(-2.2);
        setFehBound('min');
      }
    }

    if (isDirectAdql) {
      setActiveTab((prev) => (prev === 'gravity_well' ? 'orbit_3d' : prev));
    }
  }, [ageBound, ageFilter, fehBound, fehFilter]);

  const runNaturalQuery = useCallback(
    async (queryText?: string) => {
      const q = (queryText ?? question).trim();
      if (!q) return;
      const reqSeq = ++activeRequestSeqRef.current;
      const activeSessionId = sessionIdRef.current;
      const localPlan = buildClientAdqlForQuestion(q);

      const isCurrentRequest = () =>
        reqSeq === activeRequestSeqRef.current && sessionIdRef.current === activeSessionId;

      const applyOfflineResult = (reason?: string) => {
        const start = performance.now();
        const fallback = generateFallbackGaiaDataset(localPlan.adql, q);
        applyQueryResponse(
          {
            sessionId: activeSessionId,
            question: q,
            adql: localPlan.adql,
            explanation: localPlan.explanation,
            suggested_chart: localPlan.suggested_chart,
            columns: fallback.columns,
            rows: fallback.rows,
            rowCount: fallback.rows.length,
            executionTimeMs: Math.max(4, Math.round(performance.now() - start)),
            healedAttempts: 0,
            dataSource: 'offline_fallback',
            fallbackReason: reason,
            trace: [],
          },
          false
        );
      };

      setError(null);
      setSelectedStar(null);
      setSelectedFormation(null);
      setActiveAudioFormation(null);
      audioEngineRef.current?.stop();

      if (effectiveOfflineRef.current) {
        applyOfflineResult('Running in Offline Mode.');
        setLoading(false);
        return;
      }

      setLoading(true);

      const isKnownPreset = PRESET_QUERIES.some((p) => p.prompt === q);

      try {
        if (!isKnownPreset) {
          const res = await fetchWithTimeout(
            '/api/query',
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Gaia-Session-Id': activeSessionId,
              },
              body: JSON.stringify({
                sessionId: activeSessionId,
                question: q,
                offlineMode: effectiveOfflineRef.current,
                supervisedRules: supervisedRulesRef.current,
              }),
            },
            7000
          );
          if (res.ok) {
            const data = (await res.json()) as GaiaQueryResponse;
            if (isCurrentRequest()) applyQueryResponse(data, false);
            return;
          }
        }

        const execRes = await fetchWithTimeout(
          '/api/execute',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Gaia-Session-Id': activeSessionId,
            },
            body: JSON.stringify({
              sessionId: activeSessionId,
              adql: localPlan.adql,
              question: q,
              allowHeal: false,
              offlineMode: effectiveOfflineRef.current,
            }),
          },
          6000
        );
        if (execRes.ok) {
          const data = (await execRes.json()) as GaiaQueryResponse;
          data.explanation = localPlan.explanation;
          data.suggested_chart = localPlan.suggested_chart;
          if (isCurrentRequest()) applyQueryResponse(data, false);
          return;
        }
        throw new Error('ESA TAP unavailable');
      } catch {
        if (!isCurrentRequest()) return;
        applyOfflineResult('Server unreachable or slow; using instant local archive.');
      } finally {
        if (reqSeq === activeRequestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [question, applyQueryResponse]
  );

  const runDirectAdql = useCallback(
    async (adql: string, noteQuestion?: string) => {
      const cleanAdql = adql.trim();
      if (!cleanAdql) return;
      const reqSeq = ++activeRequestSeqRef.current;
      const activeSessionId = sessionIdRef.current;

      if (noteQuestion && noteQuestion.trim()) {
        setQuestion(noteQuestion.trim());
      }
      setEditedAdql(cleanAdql);
      setError(null);
      setSelectedStar(null);
      setSelectedFormation(null);
      setActiveAudioFormation(null);
      audioEngineRef.current?.stop();

      const isCurrentRequest = () =>
        reqSeq === activeRequestSeqRef.current && sessionIdRef.current === activeSessionId;

      const applyOfflineAdql = () => {
        const validationErr = validateClientReadOnlyAdql(cleanAdql);
        if (validationErr) {
          setError(validationErr);
          return;
        }
        const start = performance.now();
        const fallback = generateFallbackGaiaDataset(cleanAdql, noteQuestion);
        applyQueryResponse(
          {
            sessionId: activeSessionId,
            question: noteQuestion,
            adql: cleanAdql,
            explanation: 'Session ADQL executed locally in Offline Archive Mode.',
            suggested_chart: cleanAdql.toLowerCase().includes('contains(')
              ? 'sky_map'
              : 'hr_diagram',
            columns: fallback.columns,
            rows: fallback.rows,
            rowCount: fallback.rows.length,
            executionTimeMs: Math.max(4, Math.round(performance.now() - start)),
            healedAttempts: 0,
            dataSource: 'offline_fallback',
            fallbackReason: 'Executed offline against local Gaia DR3 catalog.',
            trace: [],
          },
          true
        );
      };

      if (effectiveOfflineRef.current) {
        applyOfflineAdql();
        setLoading(false);
        return;
      }

      setLoading(true);

      try {
        const execRes = await fetchWithTimeout(
          '/api/execute',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Gaia-Session-Id': activeSessionId,
            },
            body: JSON.stringify({
              sessionId: activeSessionId,
              adql: cleanAdql,
              question: noteQuestion,
              allowHeal: true,
              offlineMode: effectiveOfflineRef.current,
              supervisedRules: supervisedRulesRef.current,
            }),
          },
          7000
        );
        if (execRes.ok) {
          const data = (await execRes.json()) as GaiaQueryResponse;
          if (isCurrentRequest()) applyQueryResponse(data, true);
          return;
        }
        if (execRes.status === 400) {
          const errJson = (await execRes.json().catch(() => ({}))) as { error?: string };
          if (isCurrentRequest()) {
            setError(errJson.error || 'ADQL query validation failed.');
          }
          return;
        }
        throw new Error('ESA TAP unavailable');
      } catch {
        if (!isCurrentRequest()) return;
        applyOfflineAdql();
      } finally {
        if (reqSeq === activeRequestSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [applyQueryResponse]
  );

  const handleToggleTransitCompareLabel = useCallback((label: string) => {
    setTransitCompareLabels((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  }, []);

  const transitCompareConfigs = useMemo(() => {
    return EXOPLANET_PRESETS.filter(
      (p) =>
        transitCompareLabels.includes(p.label) &&
        p.config.planetLabel !== transitConfig.planetLabel
    ).map((p) => p.config);
  }, [transitCompareLabels, transitConfig.planetLabel]);

  useEffect(() => {
    void checkHealth();
    if (initialSessionState.editedAdql && initialSessionState.editedAdql.trim()) {
      void runDirectAdql(
        initialSessionState.editedAdql,
        initialSessionState.question ?? PRESET_QUERIES[0].prompt
      );
    } else {
      void runNaturalQuery(initialSessionState.question ?? PRESET_QUERIES[0].prompt);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const rangedRows = useMemo(() => {
    const all = result?.rows ?? [];
    if (telescopeRangePc >= 5000) return all;
    return all.filter((s) => s.distance_pc === null || s.distance_pc <= telescopeRangePc);
  }, [result?.rows, telescopeRangePc]);

  const magDomain = useMemo(() => {
    let minMag = Number.POSITIVE_INFINITY;
    let maxMag = Number.NEGATIVE_INFINITY;
    for (const s of rangedRows) {
      if (s.phot_g_mean_mag !== null && Number.isFinite(s.phot_g_mean_mag)) {
        if (s.phot_g_mean_mag < minMag) minMag = s.phot_g_mean_mag;
        if (s.phot_g_mean_mag > maxMag) maxMag = s.phot_g_mean_mag;
      }
    }
    if (!Number.isFinite(minMag) || !Number.isFinite(maxMag)) {
      return { min: -2, max: 22 };
    }
    const floorMin = Math.floor(minMag);
    const ceilMax = Math.max(floorMin + 2, Math.ceil(maxMag));
    return { min: floorMin, max: ceilMax };
  }, [rangedRows]);

  const catalogMaxDistPc = useMemo(() => {
    let maxD = 60;
    for (const s of rangedRows) {
      const d = s.distance_pc ?? 50;
      if (d > maxD && d < 5000) maxD = d;
    }
    return maxD;
  }, [rangedRows]);

  const brightnessFilteredRows = useMemo(() => {
    const checkMag = maxApparentMag < magDomain.max - 0.1;
    const checkAge = ageBound === 'max' ? ageFilter < 13.45 : ageFilter > 0.15;
    const checkFeH = fehBound === 'min' ? fehFilter > -2.18 : fehFilter < 0.42;

    if (!checkMag && !checkAge && !checkFeH) return rangedRows;

    return rangedRows.filter((s) => {
      if (checkMag && s.phot_g_mean_mag !== null && s.phot_g_mean_mag > maxApparentMag) {
        return false;
      }
      if (checkAge) {
        const ageGyr = estimateStarAgeGyr(s);
        if (ageBound === 'max' ? ageGyr > ageFilter : ageGyr < ageFilter) return false;
      }
      if (checkFeH) {
        const feh = estimateStarMetallicityFeH(s);
        if (fehBound === 'min' ? feh < fehFilter : feh > fehFilter) return false;
      }
      return true;
    });
  }, [rangedRows, maxApparentMag, magDomain.max, ageFilter, ageBound, fehFilter, fehBound]);

  const spectralCounts = useMemo(() => {
    const counts = Object.fromEntries(
      SPECTRAL_CLASSES.map((c) => [c, 0])
    ) as Record<SpectralClass, number>;
    for (const star of brightnessFilteredRows) {
      const cls = enrichStarSpectralClass(star);
      counts[cls] = (counts[cls] ?? 0) + 1;
    }
    return counts;
  }, [brightnessFilteredRows]);

  const tableRows = useMemo(() => {
    if (selectedClasses.length === 0 || filterMode !== 'isolate') {
      return brightnessFilteredRows;
    }
    return brightnessFilteredRows.filter((star) =>
      selectedClasses.includes(enrichStarSpectralClass(star))
    );
  }, [brightnessFilteredRows, selectedClasses, filterMode]);

  const activeHostStar = useMemo(() => {
    if (selectedStar) return selectedStar;
    return tableRows[0] ?? brightnessFilteredRows[0] ?? null;
  }, [selectedStar, tableRows, brightnessFilteredRows]);

  const activeSonification = useMemo(() => {
    if (activeAudioFormation && sonificationOn) {
      return computeConstellationSonificationParams(activeAudioFormation, audioDsp);
    }
    const star = selectedStar ?? activeHostStar;
    return star ? computeSonificationParams(star, null, audioDsp) : null;
  }, [activeAudioFormation, sonificationOn, selectedStar, activeHostStar, audioDsp]);

  const selectedIdentity = useMemo(() => {
    return selectedStar ? resolveStarIdentity(selectedStar) : null;
  }, [selectedStar]);

  const audioStarName = useMemo(() => {
    if (activeAudioFormation && sonificationOn) {
      const voiceCount = activeAudioFormation.nodes.length || 4;
      return `Constellation: ${activeAudioFormation.name} (${voiceCount} voices)`;
    }
    const star = selectedStar ?? activeHostStar;
    return star ? resolveStarIdentity(star).properName : null;
  }, [activeAudioFormation, sonificationOn, selectedStar, activeHostStar]);

  const pickRandomHostStar = useCallback(() => {
    const pool = tableRows.length > 0 ? tableRows : brightnessFilteredRows;
    if (pool.length === 0) return;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    handleSelectStar(pick);
    transitPhaseRef.current = -0.8;
  }, [tableRows, brightnessFilteredRows, handleSelectStar]);

  const activeTelescopeMagCutoff = useMemo(() => {
    if (!telescopeViewOpen) return null;
    if (magCutoffMode === 'earth') return EARTH_NAKED_EYE_MAG_LIMIT;
    if (magCutoffMode === 'scope') return selectedTelescope.limitingMagNumeric;
    return null;
  }, [telescopeViewOpen, magCutoffMode, selectedTelescope]);

  const is3DVisible =
    activeTab === 'telescope' ||
    activeTab === 'orbit_3d' ||
    activeTab === 'vr_galaxy' ||
    activeTab === 'xr_vision' ||
    activeTab === 'transit';
  const sceneMode = activeTab === 'transit' ? 'transit' : 'universe';
  const activeBarHost = selectedStar ?? activeHostStar;
  const xrCameraActive = xrVisionOpen && xrBackdropMode === 'ar_camera' && !cameraFeedError;

  return (
    <div className="flex min-h-[100dvh] w-full flex-col overflow-x-hidden overflow-y-auto bg-[#04040A] text-[#FFF4E0]">
      <Header
        health={health}
        checkingHealth={checkingHealth}
        onRefreshHealth={() => void checkHealth(true)}
        offlineMode={manualOfflineMode}
        browserOnline={browserOnline}
        onToggleOfflineMode={() => {
          const next = !manualOfflineMode;
          effectiveOfflineRef.current = next || !browserOnline;
          setManualOfflineMode(next);
          if (next) {
            activeRequestSeqRef.current += 1;
            setLoading(false);
            if (!result) {
              void runNaturalQuery(question);
            }
          } else if (browserOnline) {
            void checkHealth(true);
          }
        }}
        sonificationOn={sonificationOn}
        onToggleSonification={toggleSonification}
        audioDsp={audioDsp}
        onChangeAudioDsp={handleChangeAudioDsp}
        audioTelemetry={activeSonification}
        audioStarName={audioStarName}
        getWaveformSamples={getWaveformSamples}
        telescopeViewOn={telescopeViewOpen}
        onToggleTelescopeView={handleToggleTelescopeView}
        sessionId={sessionId}
        currentQuestion={question}
        currentAdql={result?.adql ?? editedAdql}
        onExecuteAdql={(adql, noteQ) => void runDirectAdql(adql, noteQ)}
        onSupervisedRulesChange={handleSupervisedRulesChange}
      />

      <QueryBar
        question={question}
        onQuestionChange={setQuestion}
        onRunQuery={(q) => void runNaturalQuery(q)}
        editedAdql={editedAdql}
        onEditedAdqlChange={setEditedAdql}
        onRunAdql={(adql) => void runDirectAdql(adql, question)}
        loading={loading}
        queryResult={result}
        exportRows={tableRows}
      />

      {/* Main Two-Column Observatory Workspace — scrolls cleanly on Android & desktops */}
      <main className="flex flex-1 flex-col gap-3 p-3 lg:flex-row lg:min-h-[560px]">
        {/* Left Column: Spectral + Apparent Magnitude Filter Bar + Star Catalog Table */}
        <div className="flex h-[390px] shrink-0 flex-col gap-2 min-h-0 lg:h-[max(560px,calc(100dvh-158px))] lg:w-[400px] xl:w-[435px]">
          <SpectralFilterBar
            selectedClasses={selectedClasses}
            filterMode={filterMode}
            counts={spectralCounts}
            maxApparentMag={maxApparentMag}
            magDomain={magDomain}
            ageFilter={ageFilter}
            ageBound={ageBound}
            fehFilter={fehFilter}
            fehBound={fehBound}
            onChangeAgeFilter={setAgeFilter}
            onChangeAgeBound={setAgeBound}
            onChangeFehFilter={setFehFilter}
            onChangeFehBound={setFehBound}
            activeStar={selectedStar ?? activeHostStar}
            spectroShiftZ={spectroShiftZ}
            onChangeSpectroShiftZ={setSpectroShiftZ}
            onToggleClass={handleToggleClass}
            onClearClasses={() => setSelectedClasses([])}
            onChangeFilterMode={setFilterMode}
            onChangeMaxMag={setMaxApparentMag}
          />
          <StarCatalogTable
            stars={tableRows}
            selectedStar={selectedStar}
            sonificationOn={sonificationOn}
            onSelectStar={(star) => triggerFocus(star, activeTab, true)}
            queryResult={result}
            question={question}
          />
        </div>

        {/* Right Column: Interactive 3D Space / Gravity Well / Exoplanet Transit Stage */}
        <section
          aria-label="Interactive Space Viewport"
          className="relative flex min-h-[560px] shrink-0 flex-col overflow-hidden rounded-xl border border-slate-800/90 bg-[#070A14] lg:h-[max(560px,calc(100dvh-158px))] lg:flex-1 lg:min-w-0"
        >
          {/* Stage Mode Bar + Selected Star Identity */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 bg-[#080B16] px-3 py-2">
            <div
              role="tablist"
              aria-label="Observatory views"
              className="flex max-w-full items-center gap-1 overflow-x-auto rounded-lg border border-slate-800 bg-[#04060D] p-0.5"
            >
              {LENS_MODES.map((lens) => {
                const active = activeTab === lens.id;
                return (
                  <button
                    key={lens.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(lens.id)}
                    className={`rounded-md px-2.5 sm:px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-300 hover:text-[#FFF4E0]'
                    }`}
                  >
                    {lens.label}
                  </button>
                );
              })}
            </div>

            {selectedStar && selectedIdentity && activeSonification ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="flex flex-col leading-tight">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: bpRpToStarColor(selectedStar.bp_rp),
                        boxShadow: `0 0 8px ${bpRpToStarColor(selectedStar.bp_rp)}`,
                      }}
                    />
                    <span className="font-semibold text-[#FFF4E0]">
                      {selectedIdentity.properName}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="font-mono tabular-nums text-amber-300">
                      {activeSonification.tempK.toLocaleString()} K
                    </span>
                    <span className="text-slate-500">·</span>
                    <span className="font-mono tabular-nums text-sky-300">
                      {formatLuminositySolar(activeSonification.luminositySolar)}
                    </span>
                    <span className="hidden text-slate-500 xl:inline">·</span>
                    <span
                      title={activeSonification.envelope.instrumentTag}
                      className="hidden font-mono tabular-nums text-purple-300 xl:inline"
                    >
                      {activeSonification.frequencyHz} Hz · {activeSonification.envelope.label}
                    </span>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {selectedIdentity.agencies.join(' · ')} ·{' '}
                    {formatLightYears(selectedStar.distance_pc)}
                    <span className="xl:hidden font-mono text-purple-300">
                      {' '}
                      · {activeSonification.frequencyHz} Hz · {activeSonification.envelope.label}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={toggleSonification}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors whitespace-nowrap ${
                    sonificationOn
                      ? 'border-sky-400/70 bg-sky-500/15 text-sky-200'
                      : 'border-slate-700 bg-[#04060D] text-slate-200 hover:border-sky-400/50'
                  }`}
                >
                  {sonificationOn ? (
                    <>
                      <VolumeX className="h-3 w-3" />
                      <span>Mute</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="h-3 w-3 text-sky-300" />
                      <span>Hear Star</span>
                    </>
                  )}
                </button>

                {activeTab !== 'gravity_well' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('gravity_well')}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-400/50 bg-sky-500/15 px-2.5 py-1 text-[11px] font-medium text-sky-200 hover:bg-sky-500/25 whitespace-nowrap"
                  >
                    <Orbit className="h-3 w-3" />
                    <span>Gravity Well</span>
                  </button>
                )}

                {activeTab !== 'transit' && (
                  <button
                    type="button"
                    onClick={() => {
                      transitPhaseRef.current = -0.75;
                      setActiveTab('transit');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-orange-400/50 bg-orange-400/15 px-2.5 py-1 text-[11px] font-medium text-orange-200 hover:bg-orange-400/25 whitespace-nowrap"
                  >
                    <Sparkles className="h-3 w-3" />
                    <span>Transit</span>
                  </button>
                )}
              </div>
            ) : (
              <span className="text-[11px] text-slate-400">
                Select a star or open Gravity Well to explore any planet or star
              </span>
            )}
          </div>

          {/* Subtle Active Passband Status Ribbon (Infrared / UV / Radio outside Telescope Overlay) */}
          {observationBand !== 'natural' && !telescopeViewOpen && is3DVisible && (
            <div className="pointer-events-auto absolute top-14 left-3 z-20 flex items-center gap-2 rounded-lg border border-sky-400/45 bg-[#080B16]/92 px-2.5 py-1 text-[11px] font-medium text-sky-100 shadow-lg">
              <Telescope className="h-3.5 w-3.5 text-sky-300" />
              <span>
                {observationBand === 'infrared'
                  ? 'Infrared View (JWST Dust-Penetrating Band)'
                  : observationBand === 'radio'
                    ? 'Radio View (EHT IP-VLBI / FAST / ALMA Band)'
                    : 'Ultraviolet View (HST / AstroSat UVIT Band)'}
              </span>
              <button
                type="button"
                onClick={() => setObservationBand('natural')}
                className="ml-1 rounded border border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-300 hover:border-sky-400 hover:text-[#FFF4E0]"
              >
                Optical
              </button>
            </div>
          )}

          {loading && (
            <div className="pointer-events-none absolute top-14 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-lg border border-slate-700 bg-[#080B16]/95 px-3.5 py-1.5 text-xs text-[#FFF4E0] shadow-lg">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" />
              <span>Loading stars…</span>
            </div>
          )}

          {error && (
            <div className="pointer-events-auto absolute top-14 left-1/2 z-30 -translate-x-1/2 rounded-lg border border-orange-400/50 bg-[#080B16]/95 px-3.5 py-1.5 text-xs text-orange-200">
              {error}
            </div>
          )}

          {/* Forefront Interactive Stage Content — Telescope Optics lives inside this 3D Space Frame */}
          <div className="relative flex flex-1 min-h-0 flex-col">
            <div className={is3DVisible ? 'relative flex flex-1 min-h-0 flex-col' : 'hidden'}>
              <div
                ref={stageViewportRef}
                className="relative h-[360px] sm:h-[420px] w-full shrink-0 overflow-hidden bg-[#04040A] md:h-auto md:min-h-[260px] md:flex-1 md:shrink"
              >
                <video
                  ref={arVideoRef}
                  autoPlay
                  playsInline
                  muted
                  aria-hidden="true"
                  className={
                    xrCameraActive
                      ? 'pointer-events-none absolute inset-0 z-0 h-full w-full object-cover'
                      : 'hidden'
                  }
                />

                <div className="relative z-[1] h-full w-full">
                  <CelestialOrbit3D
                    mode={sceneMode}
                    stars={brightnessFilteredRows}
                    selectedClasses={selectedClasses}
                    filterMode={filterMode}
                    observationBand={observationBand}
                    spectroShiftZ={spectroShiftZ}
                    telescopeRangePc={telescopeRangePc}
                    onRangeChange={setTelescopeRangePc}
                    selectedStar={selectedStar}
                    onSelectStar={(s) => handleSelectStar(s)}
                    focusRequest={focusRequest}
                    selectedFormation={selectedFormation}
                    onSelectFormation={setSelectedFormation}
                    onPlayConstellation={handlePlayConstellation}
                    activeAudioFormationId={sonificationOn ? activeAudioFormation?.id ?? null : null}
                    onInspectInGravityWell={(planetId) => {
                      setGravityWellBodyId(planetId);
                      setSelectedStar(null);
                      setActiveTab('gravity_well');
                    }}
                    interactiveMode={true}
                    hostStar={activeHostStar}
                    transitConfig={transitConfig}
                    transitCompareConfigs={transitCompareMode ? transitCompareConfigs : []}
                    transitPlaying={transitPlaying}
                    transitPhaseRef={transitPhaseRef}
                    telescopeZoom={telescopeViewOpen ? telescopeZoom : 1}
                    telescopeBaseFov={telescopeViewOpen ? selectedTelescope.defaultFovDeg : 52}
                    telescopeMinDistance={2.5}
                    catalogMaxDistPc={catalogMaxDistPc}
                    telescopeMagCutoff={activeTelescopeMagCutoff}
                    suppressBottomDock={telescopeViewOpen || vrGalaxyOpen || xrVisionOpen}
                    forceResizeSeq={
                      (telescopeViewOpen ? 4 : 0) +
                      (vrGalaxyOpen ? 16 : 0) +
                      (xrVisionOpen ? 32 : 0) +
                      (is3DVisible ? 8 : 0)
                    }
                    vrGalaxyActive={vrGalaxyOpen}
                    vrStereoEnabled={vrGalaxyOpen && vrDisplayMode === 'stereo_sbs'}
                    vrIpdMm={vrIpdMm}
                    vrHeadTracking={vrHeadTracking && vrGalaxyOpen}
                    vrPerspective={vrPerspective}
                    vrResetSeq={vrResetSeq}
                    xrVisionActive={xrVisionOpen}
                    xrLayers={xrLayers}
                    xrTransparentBg={xrCameraActive}
                    xrSessionRequest={xrSessionRequest}
                    onXrStatusChange={setXrStatus}
                  />
                </div>

                <TelescopeCursor
                  enabled={telescopeViewOpen && pointerReticleOn}
                  stageRef={stageViewportRef}
                  rangePc={telescopeRangePc}
                  eyepieceZoom={telescopeZoom}
                  accentColor={selectedTelescope.accentColor}
                />

                <TelescopeViewOverlay
                  enabled={telescopeViewOpen}
                  selectedTelescope={selectedTelescope}
                  onSelectTelescope={handleSelectTelescope}
                  band={observationBand}
                  onBandChange={setObservationBand}
                  zoom={telescopeZoom}
                  onZoomChange={handleZoomChange}
                  magCutoffMode={magCutoffMode}
                  onMagCutoffModeChange={setMagCutoffMode}
                  reticleCursorOn={pointerReticleOn}
                  onToggleReticleCursor={() => setPointerReticleOn((v) => !v)}
                  targetStar={activeBarHost}
                  onClose={() => setActiveTab('orbit_3d')}
                />

                <VrFrameOverlay
                  enabled={vrGalaxyOpen}
                  displayMode={vrDisplayMode}
                  zenMode={vrZenMode}
                  onToggleZenMode={handleToggleVrZen}
                  perspective={vrPerspective}
                  xrActiveMode={xrStatus.activeMode}
                />

                <XrFrameOverlay
                  enabled={xrVisionOpen}
                  layers={xrLayers}
                  backdropMode={xrBackdropMode}
                  targetStar={activeBarHost}
                  cameraFeedError={cameraFeedError}
                />
              </div>

              <TelescopeOpticsConsole
                enabled={telescopeViewOpen}
                selectedTelescope={selectedTelescope}
                onSelectTelescope={handleSelectTelescope}
                band={observationBand}
                onBandChange={setObservationBand}
                zoom={telescopeZoom}
                onZoomChange={handleZoomChange}
                magCutoffMode={magCutoffMode}
                onMagCutoffModeChange={setMagCutoffMode}
                reticleCursorOn={pointerReticleOn}
                onToggleReticleCursor={() => setPointerReticleOn((v) => !v)}
                targetStar={activeBarHost}
                onClose={() => setActiveTab('orbit_3d')}
              />

              <VrGlassesConsole
                enabled={vrGalaxyOpen}
                displayMode={vrDisplayMode}
                onDisplayModeChange={setVrDisplayMode}
                ipdMm={vrIpdMm}
                onIpdChange={setVrIpdMm}
                headTracking={vrHeadTracking}
                onToggleHeadTracking={() => void handleToggleHeadTracking()}
                perspective={vrPerspective}
                onPerspectiveChange={setVrPerspective}
                zenMode={vrZenMode}
                onToggleZenMode={handleToggleVrZen}
                xrStatus={xrStatus}
                gyroStatus={gyroStatus}
                onLaunchVrHeadset={() => handleLaunchXr('immersive-vr')}
                onResetCamera={() => setVrResetSeq((s) => s + 1)}
              />

              <XrVisionConsole
                enabled={xrVisionOpen}
                layers={xrLayers}
                onToggleLayer={handleToggleXrLayer}
                backdropMode={xrBackdropMode}
                onBackdropChange={handleXrBackdropChange}
                xrStatus={xrStatus}
                cameraFeedError={cameraFeedError}
              />
            </div>

            {activeTab === 'gravity_well' && (
              <GravityWellExplorer
                selectedCatalogStar={selectedStar}
                fallbackCatalogStar={activeHostStar}
                initialBodyId={gravityWellBodyId}
              />
            )}

            {activeTab === 'transit' && (
              <div className="shrink-0">
                <ExoplanetTransitChart
                  hostStar={activeHostStar}
                  config={transitConfig}
                  onConfigChange={setTransitConfig}
                  phaseRef={transitPhaseRef}
                  playing={transitPlaying}
                  onTogglePlay={() => setTransitPlaying((p) => !p)}
                  onPickRandomStar={pickRandomHostStar}
                  compareMode={transitCompareMode}
                  onToggleCompareMode={() => setTransitCompareMode((v) => !v)}
                  compareLabels={transitCompareLabels}
                  onToggleCompareLabel={handleToggleTransitCompareLabel}
                />
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
