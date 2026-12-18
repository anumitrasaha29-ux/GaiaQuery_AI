import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { Minus, MousePointer2, Plus, Rotate3d, RotateCcw, Sparkles } from 'lucide-react';
import type { CelestialBodyInfo } from '../data/solarSystem.ts';
import {
  createGlowSpriteTexture,
  createPlanetTexture,
  createSaturnRingTexture,
} from '../three/proceduralTextures.ts';

export type ProbeOutcome = 'ready' | 'orbiting' | 'elliptical' | 'escaped' | 'impacted';

export interface ProbeTelemetry {
  outcome: ProbeOutcome;
  speedKms: number;
  distanceR: number;
  localEscapeKms: number;
  circularKms: number;
  elapsedSimSec: number;
  compareModeActive?: boolean;
  escapeProbeSpeedKms?: number;
  escapeProbeDistanceR?: number;
  escapeProbeOutcome?: ProbeOutcome;
}

interface GravityWellScene3DProps {
  body: CelestialBodyInfo;
  launchSpeedKms: number;
  launchAngleDeg: number;
  startRadiusMultiple: number;
  launchSeq: number;
  compareSeq: number;
  resetSeq: number;
  onTelemetry: (telemetry: ProbeTelemetry) => void;
}

// Pre-allocated scratch helpers (zero GC inside animation loop)
const _vec1 = new THREE.Vector3();
const _vec2 = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _dummy = new THREE.Object3D();
const _colTmp = new THREE.Color();
const _colRim = new THREE.Color('#1E293B');
const _colMid = new THREE.Color('#38BDF8');

const WELL_MAX_R = 23.5;
const WELL_RADIAL_RINGS = 36;
const WELL_ANGULAR_SEGS = 64;
const WELL_SOFTENING = 2.65;
const TRAIL_MAX_PTS = 360;
const PREVIEW_PTS = 72;
const RIPPLE_PARTICLE_COUNT = 1100;
const LENSING_RAY_COUNT = 10;
const LENSING_RAY_SEGS = 44;
const PHOTONS_PER_RAY = 3;

function computeWellY(r: number, depthScale: number): number {
  const rimOffset = WELL_SOFTENING / Math.sqrt(WELL_MAX_R * WELL_MAX_R + WELL_SOFTENING * WELL_SOFTENING);
  const val = WELL_SOFTENING / Math.sqrt(r * r + WELL_SOFTENING * WELL_SOFTENING);
  return -depthScale * (val - rimOffset);
}

export function computeLocalOrbitThresholds(
  body: CelestialBodyInfo,
  radiusMultiple: number
): { localEscapeKms: number; circularKms: number } {
  const safeR = Math.max(1.25, radiusMultiple);
  const localEscapeKms = body.escapeVelocityKms / Math.sqrt(safeR);
  const circularKms = localEscapeKms / Math.SQRT2;
  return { localEscapeKms, circularKms };
}

export function GravityWellScene3D({
  body,
  launchSpeedKms,
  launchAngleDeg,
  startRadiusMultiple,
  launchSeq,
  compareSeq,
  resetSeq,
  onTelemetry,
}: GravityWellScene3DProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [autoRotate360, setAutoRotate360] = useState<boolean>(false);
  const [cursor360, setCursor360] = useState<boolean>(true);
  const [showLensingRipples, setShowLensingRipples] = useState<boolean>(true);

  const bodyRef = useRef(body);
  const speedKmsRef = useRef(launchSpeedKms);
  const angleDegRef = useRef(launchAngleDeg);
  const startMultRef = useRef(startRadiusMultiple);
  const onTelemetryRef = useRef(onTelemetry);
  const autoRotate360Ref = useRef(autoRotate360);
  const cursor360Ref = useRef(cursor360);
  const showLensingRipplesRef = useRef(showLensingRipples);

  const applyBodyVisualRef = useRef<(() => void) | null>(null);
  const resetProbeRef = useRef<(() => void) | null>(null);
  const launchProbeRef = useRef<(() => void) | null>(null);
  const launchCompareRef = useRef<(() => void) | null>(null);
  const updatePreviewArcRef = useRef<(() => void) | null>(null);
  const zoomControlRef = useRef<((factor: number | 'reset') => void) | null>(null);

  useEffect(() => {
    autoRotate360Ref.current = autoRotate360;
  }, [autoRotate360]);

  useEffect(() => {
    cursor360Ref.current = cursor360;
  }, [cursor360]);

  useEffect(() => {
    showLensingRipplesRef.current = showLensingRipples;
  }, [showLensingRipples]);

  useEffect(() => {
    bodyRef.current = body;
    applyBodyVisualRef.current?.();
    resetProbeRef.current?.();
  }, [body]);

  useEffect(() => {
    speedKmsRef.current = launchSpeedKms;
    updatePreviewArcRef.current?.();
  }, [launchSpeedKms]);

  useEffect(() => {
    angleDegRef.current = launchAngleDeg;
    updatePreviewArcRef.current?.();
  }, [launchAngleDeg]);

  useEffect(() => {
    startMultRef.current = startRadiusMultiple;
    updatePreviewArcRef.current?.();
  }, [startRadiusMultiple]);

  useEffect(() => {
    onTelemetryRef.current = onTelemetry;
  }, [onTelemetry]);

  useEffect(() => {
    if (launchSeq > 0) {
      launchProbeRef.current?.();
    }
  }, [launchSeq]);

  useEffect(() => {
    if (compareSeq > 0) {
      launchCompareRef.current?.();
    }
  }, [compareSeq]);

  useEffect(() => {
    if (resetSeq > 0) {
      resetProbeRef.current?.();
    }
  }, [resetSeq]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      const probe = document.createElement('canvas').getContext('webgl2');
      if (!probe) return true;
      const ext = probe.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
      const gpu = String(probe.getParameter(param));
      probe.getExtension('WEBGL_lose_context')?.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL is unavailable in this browser environment.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.setSize(container.clientWidth || 760, container.clientHeight || 500);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.touchAction = 'none';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost. Refresh view to restore Gravity Well.');
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#04040A');
    scene.fog = new THREE.FogExp2('#04040A', 0.0016);

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    scene.environment = pmremGenerator.fromScene(new RoomEnvironment(), 0.04).texture;
    pmremGenerator.dispose();

    const camera = new THREE.PerspectiveCamera(
      46,
      (container.clientWidth || 760) / (container.clientHeight || 500),
      0.2,
      650
    );
    camera.position.set(0, 17, 29);

    const isCoarsePointer =
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches;

    // Full 360-degree horizontal and vertical orbital inspection
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.enableRotate = true;
    controls.rotateSpeed = isCoarsePointer ? 1.85 : 0.95;
    controls.zoomSpeed = isCoarsePointer ? 1.45 : 1.15;
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: THREE.TOUCH.DOLLY_PAN,
    };
    controls.minDistance = 4.5;
    controls.maxDistance = 88;
    controls.minPolarAngle = 0.06;
    controls.maxPolarAngle = Math.PI - 0.06;
    controls.autoRotateSpeed = 2.6;
    controls.target.set(0, -2.8, 0);

    let zoomTargetRadius: number | null = null;
    let presetFlyPos: THREE.Vector3 | null = null;
    let isUserDragging = false;
    let lastWheelAt = 0;
    let lastZoomInteractionAt = 0;
    let lastOrbitEndAt = 0;

    let cursorNormX = 0;
    let cursorNormY = 0;
    let cursorSteerActive = false;
    let prevSteerClientX: number | null = null;
    let prevSteerClientY: number | null = null;
    let cursorDeltaYaw = 0;
    let cursorDeltaPitch = 0;
    let yawRateRadSec = 0;
    let pitchRateRadSec = 0;

    controls.addEventListener('start', () => {
      zoomTargetRadius = null;
      presetFlyPos = null;
      isUserDragging = true;
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;
    });
    controls.addEventListener('end', () => {
      isUserDragging = false;
      lastOrbitEndAt = performance.now();
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
    });

    const steerHost = viewportRef.current ?? container;
    const onSteerPointerMove = (e: PointerEvent) => {
      if (!cursor360Ref.current || isUserDragging) {
        cursorSteerActive = false;
        cursorDeltaYaw = 0;
        cursorDeltaPitch = 0;
        prevSteerClientX = e.clientX;
        prevSteerClientY = e.clientY;
        return;
      }
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('button, input, a, select, [role="tab"], [data-ui-dock]')) {
        cursorSteerActive = false;
        prevSteerClientX = null;
        prevSteerClientY = null;
        return;
      }
      const rect = steerHost.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
      cursorNormX = THREE.MathUtils.clamp(nx, -1, 1);
      cursorNormY = THREE.MathUtils.clamp(ny, -1, 1);
      cursorSteerActive = true;

      if (prevSteerClientX !== null && prevSteerClientY !== null) {
        const dx = (e.clientX - prevSteerClientX) / rect.width;
        const dy = (e.clientY - prevSteerClientY) / rect.height;
        if (Math.abs(dx) < 0.28 && Math.abs(dy) < 0.28) {
          const gain = e.pointerType === 'touch' ? 2.1 : 1.35;
          cursorDeltaYaw += dx * gain;
          cursorDeltaPitch += dy * (gain * 0.62);
        }
      }
      prevSteerClientX = e.clientX;
      prevSteerClientY = e.clientY;
    };
    const onSteerPointerLeave = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      cursorSteerActive = false;
      cursorNormX = 0;
      cursorNormY = 0;
      prevSteerClientX = null;
      prevSteerClientY = null;
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;
    };
    const onSteerPointerDown = (e: PointerEvent) => {
      const targetEl = e.target as HTMLElement | null;
      if (targetEl?.closest('button, input, a, select, [role="tab"], [data-ui-dock]')) {
        return;
      }
      prevSteerClientX = e.clientX;
      prevSteerClientY = e.clientY;
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;
    };
    const onWindowPointerEnd = () => {
      if (isUserDragging) {
        isUserDragging = false;
        lastOrbitEndAt = performance.now();
      }
    };
    const onCanvasWheel = () => {
      const now = performance.now();
      lastWheelAt = now;
      lastZoomInteractionAt = now;
      zoomTargetRadius = null;
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;
    };

    steerHost.addEventListener('pointerdown', onSteerPointerDown, { passive: true });
    steerHost.addEventListener('pointermove', onSteerPointerMove, { passive: true });
    steerHost.addEventListener('pointerleave', onSteerPointerLeave, { passive: true });
    renderer.domElement.addEventListener('wheel', onCanvasWheel, { passive: true });
    window.addEventListener('pointerup', onWindowPointerEnd, { passive: true });
    window.addEventListener('pointercancel', onWindowPointerEnd, { passive: true });

    zoomControlRef.current = (factor: number | 'reset') => {
      lastZoomInteractionAt = performance.now();
      cursorDeltaYaw = 0;
      cursorDeltaPitch = 0;
      yawRateRadSec = 0;
      pitchRateRadSec = 0;
      if (factor === 'reset') {
        zoomTargetRadius = null;
        controls.target.set(0, -2.8, 0);
        presetFlyPos = new THREE.Vector3(0, 17, 29);
        return;
      }
      presetFlyPos = null;
      const liveDist = camera.position.distanceTo(controls.target);
      const curDist = zoomTargetRadius ?? Math.max(4.5, liveDist);
      zoomTargetRadius = THREE.MathUtils.clamp(curDist * factor, 4.5, 84);
    };

    const hemiLight = new THREE.HemisphereLight('#7DD3FC', '#090714', 0.9);
    const keyLight = new THREE.DirectionalLight('#FFF4E0', 2.4);
    keyLight.position.set(16, 28, 18);
    const rimLight = new THREE.DirectionalLight('#38BDF8', 1.1);
    rimLight.position.set(-20, 14, -18);
    scene.add(hemiLight, keyLight, rimLight);

    const disposables: Array<{ dispose: () => void }> = [];
    const maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const glowTex = createGlowSpriteTexture();
    disposables.push(glowTex);

    // Subtle deep-sky background stars safely outside max zoom-out radius
    const bgCount = 640;
    const bgPos = new Float32Array(bgCount * 3);
    for (let i = 0; i < bgCount; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const rad = 108 + Math.random() * 80;
      bgPos[i * 3] = rad * Math.sin(ph) * Math.cos(th);
      bgPos[i * 3 + 1] = rad * Math.cos(ph);
      bgPos[i * 3 + 2] = rad * Math.sin(ph) * Math.sin(th);
    }
    const bgGeo = new THREE.BufferGeometry();
    bgGeo.setAttribute('position', new THREE.BufferAttribute(bgPos, 3));
    const bgMat = new THREE.PointsMaterial({
      size: 0.48,
      color: '#CBD5E1',
      transparent: true,
      opacity: 0.55,
    });
    scene.add(new THREE.Points(bgGeo, bgMat));
    disposables.push(bgGeo, bgMat);

    // 1. Deformed Spacetime Funnel Grid Mesh
    const vertCount = (WELL_RADIAL_RINGS + 1) * (WELL_ANGULAR_SEGS + 1);
    const meshPositions = new Float32Array(vertCount * 3);
    const meshColors = new Float32Array(vertCount * 3);
    const indices: number[] = [];

    for (let ring = 0; ring <= WELL_RADIAL_RINGS; ring++) {
      const t = ring / WELL_RADIAL_RINGS;
      const r = 1.6 + t * (WELL_MAX_R - 1.6);
      for (let seg = 0; seg <= WELL_ANGULAR_SEGS; seg++) {
        const phi = (seg / WELL_ANGULAR_SEGS) * Math.PI * 2;
        const idx = ring * (WELL_ANGULAR_SEGS + 1) + seg;
        meshPositions[idx * 3] = Math.cos(phi) * r;
        meshPositions[idx * 3 + 1] = 0;
        meshPositions[idx * 3 + 2] = Math.sin(phi) * r;
      }
    }

    for (let ring = 0; ring < WELL_RADIAL_RINGS; ring++) {
      for (let seg = 0; seg < WELL_ANGULAR_SEGS; seg++) {
        const a = ring * (WELL_ANGULAR_SEGS + 1) + seg;
        const b = a + 1;
        const c = a + (WELL_ANGULAR_SEGS + 1);
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }

    const wellGeo = new THREE.BufferGeometry();
    wellGeo.setAttribute('position', new THREE.BufferAttribute(meshPositions, 3));
    wellGeo.setAttribute('color', new THREE.BufferAttribute(meshColors, 3));
    wellGeo.setIndex(indices);

    const wellMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      wireframe: true,
      transparent: true,
      opacity: 0.34,
    });
    const wellMesh = new THREE.Mesh(wellGeo, wellMat);
    scene.add(wellMesh);
    disposables.push(wellGeo, wellMat);

    // Concentric equipotential contour rings
    const equipotentialRadii = [3.6, 6.2, 9.6, 13.8, 18.6, WELL_MAX_R];
    const equipotentialRings: Array<{
      r: number;
      geo: THREE.BufferGeometry;
      positions: Float32Array;
      mat: THREE.LineBasicMaterial;
    }> = [];
    for (let i = 0; i < equipotentialRadii.length; i++) {
      const r = equipotentialRadii[i];
      const pts = new Float32Array(WELL_ANGULAR_SEGS * 3);
      for (let s = 0; s < WELL_ANGULAR_SEGS; s++) {
        const a = (s / WELL_ANGULAR_SEGS) * Math.PI * 2;
        pts[s * 3] = Math.cos(a) * r;
        pts[s * 3 + 1] = 0;
        pts[s * 3 + 2] = Math.sin(a) * r;
      }
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const rMat = new THREE.LineBasicMaterial({
        color: i === 0 ? '#F59E0B' : '#38BDF8',
        transparent: true,
        opacity: i === 0 ? 0.85 : 0.45 - i * 0.04,
      });
      const loop = new THREE.LineLoop(rGeo, rMat);
      scene.add(loop);
      equipotentialRings.push({ r, geo: rGeo, positions: pts, mat: rMat });
      disposables.push(rGeo, rMat);
    }

    // 1B. Dynamic Spacetime Particle Ripples riding the deformed well surface
    const rippleR = new Float32Array(RIPPLE_PARTICLE_COUNT);
    const ripplePhi = new Float32Array(RIPPLE_PARTICLE_COUNT);
    const ripplePos = new Float32Array(RIPPLE_PARTICLE_COUNT * 3);
    const rippleCol = new Float32Array(RIPPLE_PARTICLE_COUNT * 3);
    for (let i = 0; i < RIPPLE_PARTICLE_COUNT; i++) {
      const frac = Math.sqrt((i + 0.5) / RIPPLE_PARTICLE_COUNT);
      const r = 2.0 + frac * (WELL_MAX_R - 2.0);
      const phi = i * 2.3999632; // golden-angle spiral distribution for silky wave coherence
      rippleR[i] = r;
      ripplePhi[i] = phi;
      ripplePos[i * 3] = Math.cos(phi) * r;
      ripplePos[i * 3 + 1] = 0;
      ripplePos[i * 3 + 2] = Math.sin(phi) * r;
    }
    const rippleGeo = new THREE.BufferGeometry();
    rippleGeo.setAttribute('position', new THREE.BufferAttribute(ripplePos, 3));
    rippleGeo.setAttribute('color', new THREE.BufferAttribute(rippleCol, 3));
    const rippleMat = new THREE.PointsMaterial({
      size: 0.34,
      map: glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const ripplePoints = new THREE.Points(rippleGeo, rippleMat);
    scene.add(ripplePoints);
    disposables.push(rippleGeo, rippleMat);

    // 1C. Gravitational Lensing Light-Bending Geodesics, Photons & Einstein Ring
    const lensingGroup = new THREE.Group();
    scene.add(lensingGroup);

    // Custom Einstein Lensing Arc Ring Shader around the central mass
    const einsteinGeo = new THREE.RingGeometry(1.9, 3.65, 64);
    const einsteinMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uStrength: { value: 0.6 },
        uColor: { value: new THREE.Color('#7DD3FC') },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vLocalPos;
        void main() {
          vUv = uv;
          vLocalPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uStrength;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vLocalPos;
        void main() {
          float r = length(vLocalPos.xy);
          float angle = atan(vLocalPos.y, vLocalPos.x);
          float ringRadius = 2.35 + uStrength * 0.55;
          float band = exp(-pow((r - ringRadius) / (0.24 + uStrength * 0.14), 2.0));
          float arcMod = 0.55 + 0.45 * sin(angle * 2.0 - uTime * 1.6);
          float shimmer = 0.78 + 0.22 * sin(angle * 6.0 + uTime * 3.0);
          float alpha = band * arcMod * shimmer * (0.28 + uStrength * 0.62);
          gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.96, 0.88), band * 0.65), alpha);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const einsteinRingMesh = new THREE.Mesh(einsteinGeo, einsteinMat);
    lensingGroup.add(einsteinRingMesh);
    disposables.push(einsteinGeo, einsteinMat);

    // 10 Geodesic Light Rays curving around the gravity well
    const rayTiltAngles = [-0.52, -0.34, -0.18, -0.06, 0.06, 0.18, 0.34, 0.52, -0.78, 0.78];
    const rayImpactParams = [5.8, 4.2, 3.0, 2.35, 2.35, 3.0, 4.2, 5.8, 6.8, 6.8];
    const lensingRays: Array<{
      geo: THREE.BufferGeometry;
      positions: Float32Array;
      mat: THREE.LineBasicMaterial;
      impactB: number;
      tiltRad: number;
      sign: number;
    }> = [];

    for (let i = 0; i < LENSING_RAY_COUNT; i++) {
      const pts = new Float32Array((LENSING_RAY_SEGS + 1) * 3);
      const rGeo = new THREE.BufferGeometry();
      rGeo.setAttribute('position', new THREE.BufferAttribute(pts, 3));
      const rMat = new THREE.LineBasicMaterial({
        color: i % 2 === 0 ? '#7DD3FC' : '#FDE68A',
        transparent: true,
        opacity: 0.48,
      });
      const rLine = new THREE.Line(rGeo, rMat);
      rLine.frustumCulled = false;
      lensingGroup.add(rLine);
      lensingRays.push({
        geo: rGeo,
        positions: pts,
        mat: rMat,
        impactB: rayImpactParams[i],
        tiltRad: rayTiltAngles[i],
        sign: i < 4 || i === 8 ? -1 : 1,
      });
      disposables.push(rGeo, rMat);
    }

    const photonGeo = new THREE.SphereGeometry(0.16, 10, 10);
    const photonMat = new THREE.MeshBasicMaterial({
      color: '#FFFBEB',
      transparent: true,
      opacity: 0.95,
    });
    const photonInstanced = new THREE.InstancedMesh(
      photonGeo,
      photonMat,
      LENSING_RAY_COUNT * PHOTONS_PER_RAY
    );
    photonInstanced.frustumCulled = false;
    lensingGroup.add(photonInstanced);
    disposables.push(photonGeo, photonMat);

    // 2. Central Celestial Body Sphere + Optional Rings + Corona
    const bodyGroup = new THREE.Group();
    scene.add(bodyGroup);

    const bodyGeo = new THREE.SphereGeometry(1.55, 36, 36);
    const bodyMat = new THREE.MeshStandardMaterial({
      roughness: 0.45,
      metalness: 0.12,
    });
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyGroup.add(bodyMesh);

    const coronaMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#F59E0B',
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const coronaSprite = new THREE.Sprite(coronaMat);
    coronaSprite.scale.set(6.2, 6.2, 1);
    bodyGroup.add(coronaSprite);

    const saturnTex = createSaturnRingTexture(maxAnisotropy);
    const ringsGeo = new THREE.RingGeometry(2.1, 3.85, 56);
    const ringsMat = new THREE.MeshStandardMaterial({
      map: saturnTex,
      side: THREE.DoubleSide,
      transparent: true,
      roughness: 0.65,
    });
    const ringsMesh = new THREE.Mesh(ringsGeo, ringsMat);
    ringsMesh.rotation.x = Math.PI / 2.25;
    ringsMesh.visible = false;
    bodyGroup.add(ringsMesh);

    disposables.push(bodyGeo, bodyMat, coronaMat, saturnTex, ringsGeo, ringsMat);

    // 3. Primary Probe Sphere, Aim Vector Arrow, Predicted Trajectory Curve & Orbital Trail
    const probeGroup = new THREE.Group();
    const probeCoreGeo = new THREE.SphereGeometry(0.34, 18, 18);
    const probeCoreMat = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: '#38BDF8',
      emissiveIntensity: 1.4,
      roughness: 0.18,
      metalness: 0.5,
    });
    const probeCore = new THREE.Mesh(probeCoreGeo, probeCoreMat);
    const probeHaloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#38BDF8',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const probeHalo = new THREE.Sprite(probeHaloMat);
    probeHalo.scale.set(1.85, 1.85, 1);
    probeGroup.add(probeCore, probeHalo);
    scene.add(probeGroup);

    const aimArrow = new THREE.ArrowHelper(
      new THREE.Vector3(0, 0, 1),
      new THREE.Vector3(0, 0, 0),
      2.6,
      '#34D399',
      0.55,
      0.32
    );
    scene.add(aimArrow);

    const previewPositions = new Float32Array(PREVIEW_PTS * 3);
    const previewGeo = new THREE.BufferGeometry();
    previewGeo.setAttribute('position', new THREE.BufferAttribute(previewPositions, 3));
    const previewMat = new THREE.LineDashedMaterial({
      color: '#34D399',
      dashSize: 0.6,
      gapSize: 0.35,
      transparent: true,
      opacity: 0.72,
    });
    const previewLine = new THREE.Line(previewGeo, previewMat);
    previewLine.frustumCulled = false;
    scene.add(previewLine);

    const trailPositions = new Float32Array(TRAIL_MAX_PTS * 3);
    const trailGeo = new THREE.BufferGeometry();
    trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
    const trailMat = new THREE.LineBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.92,
    });
    const trailLine = new THREE.Line(trailGeo, trailMat);
    trailLine.frustumCulled = false;
    scene.add(trailLine);

    // 4. Simultaneous Escape Comparison Probe (Amber Escape vs Emerald Capture Demo)
    const escProbeGroup = new THREE.Group();
    const escCoreMat = new THREE.MeshStandardMaterial({
      color: '#FFFBEB',
      emissive: '#F59E0B',
      emissiveIntensity: 1.5,
      roughness: 0.18,
      metalness: 0.5,
    });
    const escCore = new THREE.Mesh(probeCoreGeo, escCoreMat);
    const escHaloMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: '#F59E0B',
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const escHalo = new THREE.Sprite(escHaloMat);
    escHalo.scale.set(2.0, 2.0, 1);
    escProbeGroup.add(escCore, escHalo);
    escProbeGroup.visible = false;
    scene.add(escProbeGroup);

    const escTrailPositions = new Float32Array(TRAIL_MAX_PTS * 3);
    const escTrailGeo = new THREE.BufferGeometry();
    escTrailGeo.setAttribute('position', new THREE.BufferAttribute(escTrailPositions, 3));
    const escTrailMat = new THREE.LineBasicMaterial({
      color: '#F59E0B',
      transparent: true,
      opacity: 0.92,
    });
    const escTrailLine = new THREE.Line(escTrailGeo, escTrailMat);
    escTrailLine.frustumCulled = false;
    escTrailLine.visible = false;
    scene.add(escTrailLine);

    disposables.push(
      probeCoreGeo,
      probeCoreMat,
      probeHaloMat,
      previewGeo,
      previewMat,
      trailGeo,
      trailMat,
      escCoreMat,
      escHaloMat,
      escTrailGeo,
      escTrailMat
    );

    let activeBodyTex: THREE.Texture | null = null;
    let currentDepthScale = 4 + bodyRef.current.wellDepthRatio * 11.5;

    const reshapeWellGeometry = (depthScale: number, rippleTime = 0, ripplesOn = false) => {
      const posAttr = wellGeo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = wellGeo.getAttribute('color') as THREE.BufferAttribute;
      _colTmp.set(bodyRef.current.colorHex);
      const rippleAmp = ripplesOn ? 0.08 + bodyRef.current.wellDepthRatio * 0.16 : 0;

      for (let ring = 0; ring <= WELL_RADIAL_RINGS; ring++) {
        const t = ring / WELL_RADIAL_RINGS;
        const r = 1.6 + t * (WELL_MAX_R - 1.6);
        const baseY = computeWellY(r, depthScale);
        const throatBlend = Math.pow(1 - t, 1.6);

        for (let seg = 0; seg <= WELL_ANGULAR_SEGS; seg++) {
          const idx = ring * (WELL_ANGULAR_SEGS + 1) + seg;
          const phi = (seg / WELL_ANGULAR_SEGS) * Math.PI * 2;
          const wave =
            rippleAmp > 0
              ? (Math.sin(r * 1.15 - rippleTime * 2.6 + phi * 2.0) * 0.72 +
                  Math.cos(r * 2.05 - rippleTime * 3.7) * 0.28) *
                rippleAmp *
                (1 - t * 0.45)
              : 0;
          meshPositions[idx * 3 + 1] = baseY + wave;
          const crestBoost = ripplesOn ? Math.max(0, wave) * 0.9 : 0;
          meshColors[idx * 3] = THREE.MathUtils.clamp(
            THREE.MathUtils.lerp(
              THREE.MathUtils.lerp(_colRim.r, _colMid.r, 1 - t * 0.65),
              _colTmp.r,
              throatBlend
            ) + crestBoost * 0.45,
            0,
            1
          );
          meshColors[idx * 3 + 1] = THREE.MathUtils.clamp(
            THREE.MathUtils.lerp(
              THREE.MathUtils.lerp(_colRim.g, _colMid.g, 1 - t * 0.65),
              _colTmp.g,
              throatBlend
            ) + crestBoost * 0.75,
            0,
            1
          );
          meshColors[idx * 3 + 2] = THREE.MathUtils.clamp(
            THREE.MathUtils.lerp(
              THREE.MathUtils.lerp(_colRim.b, _colMid.b, 1 - t * 0.65),
              _colTmp.b,
              throatBlend
            ) + crestBoost,
            0,
            1
          );
        }
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;

      // Update dynamic spacetime ripple particles riding the gravity well surface
      if (ripplesOn) {
        const rPosAttr = rippleGeo.getAttribute('position') as THREE.BufferAttribute;
        const rColAttr = rippleGeo.getAttribute('color') as THREE.BufferAttribute;
        for (let i = 0; i < RIPPLE_PARTICLE_COUNT; i++) {
          const r = rippleR[i];
          const phi = ripplePhi[i] + rippleTime * (0.35 / Math.sqrt(Math.max(2, r)));
          const t = (r - 2.0) / (WELL_MAX_R - 2.0);
          const wave =
            (Math.sin(r * 1.15 - rippleTime * 2.6 + phi * 2.0) * 0.72 +
              Math.cos(r * 2.05 - rippleTime * 3.7) * 0.28) *
            rippleAmp *
            (1 - t * 0.45);
          const y = computeWellY(r, depthScale) + wave + 0.14;
          ripplePos[i * 3] = Math.cos(phi) * r;
          ripplePos[i * 3 + 1] = y;
          ripplePos[i * 3 + 2] = Math.sin(phi) * r;

          const glow = 0.42 + Math.max(0, wave / Math.max(0.05, rippleAmp)) * 0.58;
          const throat = Math.pow(1 - t, 1.35);
          rippleCol[i * 3] = THREE.MathUtils.lerp(0.22, _colTmp.r, throat) * glow;
          rippleCol[i * 3 + 1] = THREE.MathUtils.lerp(0.74, _colTmp.g, throat) * glow;
          rippleCol[i * 3 + 2] = THREE.MathUtils.lerp(0.98, _colTmp.b, throat) * glow;
        }
        rPosAttr.needsUpdate = true;
        rColAttr.needsUpdate = true;
      }

      for (const ring of equipotentialRings) {
        const y = computeWellY(ring.r, depthScale) + 0.04;
        const rPosAttr = ring.geo.getAttribute('position') as THREE.BufferAttribute;
        for (let s = 0; s < WELL_ANGULAR_SEGS; s++) {
          ring.positions[s * 3 + 1] = y;
        }
        rPosAttr.needsUpdate = true;
      }

      bodyGroup.position.set(0, computeWellY(1.9, depthScale) + 0.45, 0);
    };

    const applyBodyVisual = () => {
      const b = bodyRef.current;
      if (activeBodyTex) {
        activeBodyTex.dispose();
        activeBodyTex = null;
      }
      const texKey = b.category === 'Catalog Star' ? 'sun' : b.id;
      activeBodyTex = createPlanetTexture(texKey, b.colorHex, b.accentHex, maxAnisotropy);
      bodyMat.map = activeBodyTex;
      if (b.category === 'Star' || b.category === 'Catalog Star') {
        bodyMat.emissive.set(b.colorHex);
        bodyMat.emissiveIntensity = 0.65;
        coronaMat.opacity = 0.85;
        coronaSprite.scale.set(7.4, 7.4, 1);
      } else {
        bodyMat.emissive.set(b.accentHex);
        bodyMat.emissiveIntensity = 0.14;
        coronaMat.opacity = 0.36;
        coronaSprite.scale.set(4.8, 4.8, 1);
      }
      bodyMat.needsUpdate = true;
      coronaMat.color.set(b.colorHex);
      ringsMesh.visible = Boolean(b.hasRings);
      equipotentialRings[0].mat.color.set(b.accentHex);
    };
    applyBodyVisualRef.current = applyBodyVisual;
    applyBodyVisual();
    reshapeWellGeometry(currentDepthScale);

    interface SimProbe {
      active: boolean;
      outcome: ProbeOutcome;
      x: number;
      z: number;
      vx: number;
      vz: number;
      muScene: number;
      kmsPerSceneVel: number;
      minR: number;
      trailLen: number;
      trailAccum: number;
    }

    const probeState: SimProbe = {
      active: false,
      outcome: 'ready',
      x: 7.4,
      z: 0,
      vx: 0,
      vz: 0,
      muScene: 100,
      kmsPerSceneVel: 1,
      minR: 2.2,
      trailLen: 0,
      trailAccum: 0,
    };

    const escProbeState: SimProbe = {
      active: false,
      outcome: 'ready',
      x: 7.4,
      z: 0,
      vx: 0,
      vz: 0,
      muScene: 100,
      kmsPerSceneVel: 1,
      minR: 2.2,
      trailLen: 0,
      trailAccum: 0,
    };

    let compareModeActive = false;
    let elapsedSim = 0;
    let lastUiReport = 0;

    const multToSceneR = (mult: number) => THREE.MathUtils.clamp(mult * 2.25 + 1.4, 3.6, 16.5);
    const sceneRToMult = (r: number) => Math.max(1.0, (r - 1.4) / 2.25);

    const pushTrailPoint = (
      state: SimProbe,
      arr: Float32Array,
      geo: THREE.BufferGeometry,
      x: number,
      z: number,
      depthScale: number
    ) => {
      const r = Math.hypot(x, z);
      const y = computeWellY(Math.max(1.8, r), depthScale) + 0.36;
      if (state.trailLen < TRAIL_MAX_PTS) {
        const i = state.trailLen * 3;
        arr[i] = x;
        arr[i + 1] = y;
        arr[i + 2] = z;
        state.trailLen++;
      } else {
        arr.copyWithin(0, 3, TRAIL_MAX_PTS * 3);
        const i = (TRAIL_MAX_PTS - 1) * 3;
        arr[i] = x;
        arr[i + 1] = y;
        arr[i + 2] = z;
      }
      geo.setDrawRange(0, state.trailLen);
      (geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    };

    const updatePreviewArc = () => {
      if (probeState.active || compareModeActive) {
        previewLine.visible = false;
        return;
      }

      const b = bodyRef.current;
      const r0 = multToSceneR(startMultRef.current);
      const mult = sceneRToMult(r0);
      const { localEscapeKms, circularKms } = computeLocalOrbitThresholds(b, mult);

      const vCircScene = 4.2;
      const muScene = vCircScene * vCircScene * r0;
      const vEscScene = Math.sqrt((2 * muScene) / r0);
      const kmsPerSceneVel = localEscapeKms / vEscScene;

      const radAngle = THREE.MathUtils.degToRad(angleDegRef.current);
      const speedScene = speedKmsRef.current / Math.max(1e-6, kmsPerSceneVel);

      let px = r0;
      let pz = 0;
      let pvx = -Math.cos(radAngle) * speedScene;
      let pvz = Math.sin(radAngle) * speedScene;

      let count = 0;
      const dt = 0.085;
      for (let i = 0; i < PREVIEW_PTS; i++) {
        const rr = Math.hypot(px, pz);
        if (rr < 1.9 || rr > WELL_MAX_R + 3.5) break;
        const yy = computeWellY(Math.max(1.8, rr), currentDepthScale) + 0.38;
        previewPositions[count * 3] = px;
        previewPositions[count * 3 + 1] = yy;
        previewPositions[count * 3 + 2] = pz;
        count++;

        const sub = 4;
        const sdt = dt / sub;
        for (let s = 0; s < sub; s++) {
          const r2 = px * px + pz * pz;
          const r = Math.sqrt(r2);
          const invR3 = -muScene / Math.max(1.5, r2 * r);
          const ax = px * invR3;
          const az = pz * invR3;
          px += pvx * sdt + 0.5 * ax * sdt * sdt;
          pz += pvz * sdt + 0.5 * az * sdt * sdt;
          const nr2 = px * px + pz * pz;
          const nr = Math.sqrt(nr2);
          const nInvR3 = -muScene / Math.max(1.5, nr2 * nr);
          pvx += 0.5 * (ax + px * nInvR3) * sdt;
          pvz += 0.5 * (az + pz * nInvR3) * sdt;
        }
      }

      previewGeo.setDrawRange(0, count);
      (previewGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
      previewLine.computeLineDistances();

      const previewCol =
        speedKmsRef.current >= localEscapeKms
          ? '#F59E0B'
          : speedKmsRef.current < circularKms * 0.58
            ? '#FB7185'
            : Math.abs(speedKmsRef.current - circularKms) < circularKms * 0.16 &&
                Math.abs(angleDegRef.current - 90) < 18
              ? '#34D399'
              : '#38BDF8';
      previewMat.color.set(previewCol);
      previewLine.visible = count > 2;
    };
    updatePreviewArcRef.current = updatePreviewArc;

    const syncReadyProbe = () => {
      const b = bodyRef.current;
      const r0 = multToSceneR(startMultRef.current);
      const mult = sceneRToMult(r0);
      const { localEscapeKms, circularKms } = computeLocalOrbitThresholds(b, mult);

      compareModeActive = false;
      probeState.active = false;
      probeState.outcome = 'ready';
      probeState.x = r0;
      probeState.z = 0;
      probeState.vx = 0;
      probeState.vz = 0;
      probeState.trailLen = 0;
      trailGeo.setDrawRange(0, 0);

      escProbeState.active = false;
      escProbeState.trailLen = 0;
      escTrailGeo.setDrawRange(0, 0);
      escProbeGroup.visible = false;
      escTrailLine.visible = false;

      elapsedSim = 0;

      const y0 = computeWellY(r0, currentDepthScale) + 0.38;
      probeGroup.position.set(r0, y0, 0);

      const radAngle = THREE.MathUtils.degToRad(angleDegRef.current);
      _vec1.set(-Math.cos(radAngle), 0, Math.sin(radAngle)).normalize();
      aimArrow.position.set(r0, y0, 0);
      aimArrow.setDirection(_vec1);
      const speedRatio = THREE.MathUtils.clamp(
        speedKmsRef.current / Math.max(1, localEscapeKms),
        0.2,
        1.8
      );
      aimArrow.setLength(1.2 + speedRatio * 2.4, 0.55, 0.32);
      const arrowColor =
        speedKmsRef.current >= localEscapeKms
          ? '#F59E0B'
          : Math.abs(speedKmsRef.current - circularKms) < circularKms * 0.14 &&
              Math.abs(angleDegRef.current - 90) < 20
            ? '#34D399'
            : '#38BDF8';
      aimArrow.setColor(arrowColor);
      aimArrow.visible = true;

      probeCoreMat.emissive.set('#38BDF8');
      probeHaloMat.color.set('#38BDF8');
      trailMat.color.set('#38BDF8');

      updatePreviewArc();

      onTelemetryRef.current({
        outcome: 'ready',
        speedKms: speedKmsRef.current,
        distanceR: mult,
        localEscapeKms,
        circularKms,
        elapsedSimSec: 0,
        compareModeActive: false,
      });
    };

    resetProbeRef.current = syncReadyProbe;
    syncReadyProbe();

    launchProbeRef.current = () => {
      const b = bodyRef.current;
      const r0 = multToSceneR(startMultRef.current);
      const mult = sceneRToMult(r0);
      const { localEscapeKms, circularKms } = computeLocalOrbitThresholds(b, mult);

      compareModeActive = false;
      escProbeState.active = false;
      escProbeGroup.visible = false;
      escTrailLine.visible = false;

      const vCircScene = 4.2;
      const muScene = vCircScene * vCircScene * r0;
      const vEscScene = Math.sqrt((2 * muScene) / r0);
      const kmsPerSceneVel = localEscapeKms / vEscScene;

      const launchSpeedScene = speedKmsRef.current / Math.max(1e-6, kmsPerSceneVel);
      const radAngle = THREE.MathUtils.degToRad(angleDegRef.current);

      probeState.active = true;
      probeState.outcome =
        speedKmsRef.current >= localEscapeKms
          ? 'escaped'
          : Math.abs(speedKmsRef.current - circularKms) < circularKms * 0.16 &&
              Math.abs(angleDegRef.current - 90) < 18
            ? 'orbiting'
            : 'elliptical';
      probeState.x = r0;
      probeState.z = 0;
      probeState.vx = -Math.cos(radAngle) * launchSpeedScene;
      probeState.vz = Math.sin(radAngle) * launchSpeedScene;
      probeState.muScene = muScene;
      probeState.kmsPerSceneVel = kmsPerSceneVel;
      probeState.trailLen = 0;
      probeState.trailAccum = 0;
      elapsedSim = 0;

      aimArrow.visible = false;
      previewLine.visible = false;
      pushTrailPoint(probeState, trailPositions, trailGeo, probeState.x, probeState.z, currentDepthScale);

      const stateColor =
        probeState.outcome === 'escaped'
          ? '#F59E0B'
          : probeState.outcome === 'orbiting'
            ? '#34D399'
            : '#38BDF8';
      probeCoreMat.emissive.set(stateColor);
      probeHaloMat.color.set(stateColor);
      trailMat.color.set(stateColor);

      onTelemetryRef.current({
        outcome: probeState.outcome,
        speedKms: speedKmsRef.current,
        distanceR: mult,
        localEscapeKms,
        circularKms,
        elapsedSimSec: 0,
        compareModeActive: false,
      });
    };

    // Dual-Probe Side-by-Side Escape vs Capture Demo
    launchCompareRef.current = () => {
      const b = bodyRef.current;
      const r0 = multToSceneR(startMultRef.current);
      const mult = sceneRToMult(r0);
      const { localEscapeKms, circularKms } = computeLocalOrbitThresholds(b, mult);

      compareModeActive = true;

      const vCircScene = 4.2;
      const muScene = vCircScene * vCircScene * r0;
      const vEscScene = Math.sqrt((2 * muScene) / r0);
      const kmsPerSceneVel = localEscapeKms / vEscScene;

      // Probe 1 (Emerald): Tangential Capture Orbit (v = circularKms at 90°)
      probeState.active = true;
      probeState.outcome = 'orbiting';
      probeState.x = r0;
      probeState.z = 0;
      probeState.vx = 0;
      probeState.vz = vCircScene;
      probeState.muScene = muScene;
      probeState.kmsPerSceneVel = kmsPerSceneVel;
      probeState.trailLen = 0;
      probeState.trailAccum = 0;
      probeCoreMat.emissive.set('#34D399');
      probeHaloMat.color.set('#34D399');
      trailMat.color.set('#34D399');
      pushTrailPoint(probeState, trailPositions, trailGeo, probeState.x, probeState.z, currentDepthScale);

      // Probe 2 (Amber): Escape Trajectory (v = 1.18 * v_esc at 96°)
      const escLaunchScene = vEscScene * 1.18;
      const escRad = THREE.MathUtils.degToRad(96);
      escProbeState.active = true;
      escProbeState.outcome = 'escaped';
      escProbeState.x = r0;
      escProbeState.z = 0;
      escProbeState.vx = -Math.cos(escRad) * escLaunchScene;
      escProbeState.vz = Math.sin(escRad) * escLaunchScene;
      escProbeState.muScene = muScene;
      escProbeState.kmsPerSceneVel = kmsPerSceneVel;
      escProbeState.trailLen = 0;
      escProbeState.trailAccum = 0;
      escProbeGroup.visible = true;
      escTrailLine.visible = true;
      escProbeGroup.position.set(r0, computeWellY(r0, currentDepthScale) + 0.38, 0);
      pushTrailPoint(
        escProbeState,
        escTrailPositions,
        escTrailGeo,
        escProbeState.x,
        escProbeState.z,
        currentDepthScale
      );

      elapsedSim = 0;
      aimArrow.visible = false;
      previewLine.visible = false;

      onTelemetryRef.current({
        outcome: 'orbiting',
        speedKms: circularKms,
        distanceR: mult,
        localEscapeKms,
        circularKms,
        elapsedSimSec: 0,
        compareModeActive: true,
        escapeProbeSpeedKms: localEscapeKms * 1.18,
        escapeProbeDistanceR: mult,
        escapeProbeOutcome: 'escaped',
      });
    };

    const integrateProbe = (
      p: SimProbe,
      group: THREE.Group,
      trailArr: Float32Array,
      tGeo: THREE.BufferGeometry,
      cMat: THREE.MeshStandardMaterial,
      hMat: THREE.SpriteMaterial,
      lMat: THREE.LineBasicMaterial,
      delta: number
    ) => {
      if (!p.active) return;

      const subSteps = 8;
      const subDt = delta / subSteps;

      for (let s = 0; s < subSteps; s++) {
        const r2 = p.x * p.x + p.z * p.z;
        const r = Math.sqrt(r2);

        if (r <= p.minR) {
          p.active = false;
          p.outcome = 'impacted';
          cMat.emissive.set('#FB7185');
          hMat.color.set('#FB7185');
          lMat.color.set('#FB7185');
          break;
        }

        if (r >= WELL_MAX_R + 4.5) {
          p.active = false;
          p.outcome = 'escaped';
          cMat.emissive.set('#F59E0B');
          hMat.color.set('#F59E0B');
          lMat.color.set('#F59E0B');
          break;
        }

        const invR3 = -p.muScene / (r2 * r);
        const ax1 = p.x * invR3;
        const az1 = p.z * invR3;

        const nx = p.x + p.vx * subDt + 0.5 * ax1 * subDt * subDt;
        const nz = p.z + p.vz * subDt + 0.5 * az1 * subDt * subDt;

        const nr2 = nx * nx + nz * nz;
        const nr = Math.sqrt(nr2);
        const nInvR3 = -p.muScene / Math.max(1.5, nr2 * nr);
        const ax2 = nx * nInvR3;
        const az2 = nz * nInvR3;

        p.x = nx;
        p.z = nz;
        p.vx += 0.5 * (ax1 + ax2) * subDt;
        p.vz += 0.5 * (az1 + az2) * subDt;
      }

      const rCur = Math.hypot(p.x, p.z);
      const yCur = computeWellY(Math.max(1.8, rCur), currentDepthScale) + 0.36;
      group.position.set(p.x, yCur, p.z);

      p.trailAccum += delta;
      if (p.trailAccum >= 0.03 || !p.active) {
        p.trailAccum = 0;
        pushTrailPoint(p, trailArr, tGeo, p.x, p.z, currentDepthScale);
      }
    };

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const resizeObserver = new ResizeObserver(onResize);
    resizeObserver.observe(container);

    const clock = new THREE.Clock();
    let frameId = 0;
    let disposed = false;

    const stepScene = (delta: number, elapsed: number) => {
      const nowMs = performance.now();
      const safeDelta = Math.max(delta, 1 / 240);
      const fxOn = showLensingRipplesRef.current;
      ripplePoints.visible = fxOn;
      lensingGroup.visible = fxOn;

      const wheelCoolingDown = nowMs - lastWheelAt < 140;
      controls.autoRotate =
        autoRotate360Ref.current && !isUserDragging && !presetFlyPos && !wheelCoolingDown;

      const steerReady =
        !isUserDragging &&
        !presetFlyPos &&
        nowMs - lastZoomInteractionAt > 220 &&
        nowMs - lastOrbitEndAt > 160;

      if (steerReady) {
        const curRadius = camera.position.distanceTo(controls.target);
        const distScale = THREE.MathUtils.clamp(curRadius / 24, 0.45, 1.0);

        let targetYawRate = 0;
        let targetPitchRate = 0;

        if (cursor360Ref.current && cursorSteerActive) {
          const impYaw = THREE.MathUtils.clamp(cursorDeltaYaw, -0.14, 0.14) * distScale;
          const impPitch = THREE.MathUtils.clamp(cursorDeltaPitch, -0.09, 0.09) * distScale;
          targetYawRate -= impYaw / safeDelta;
          targetPitchRate -= impPitch / safeDelta;
          cursorDeltaYaw = 0;
          cursorDeltaPitch = 0;

          const inTopRightHud = cursorNormX > 0.52 && cursorNormY < -0.55;
          const inBottomDock = cursorNormY > 0.78;
          if (!inTopRightHud && !inBottomDock) {
            const absX = Math.abs(cursorNormX);
            const absY = Math.abs(cursorNormY);
            if (absX > 0.91) {
              const edgeX = (absX - 0.91) / 0.09;
              targetYawRate -= Math.sign(cursorNormX) * edgeX * 0.95;
            }
            if (absY > 0.92) {
              const edgeY = (absY - 0.92) / 0.08;
              targetPitchRate -= Math.sign(cursorNormY) * edgeY * 0.45;
            }
          }
        } else {
          cursorDeltaYaw = 0;
          cursorDeltaPitch = 0;
        }

        const rateBlend = 1 - Math.exp(-16 * safeDelta);
        yawRateRadSec = THREE.MathUtils.lerp(yawRateRadSec, targetYawRate, rateBlend);
        pitchRateRadSec = THREE.MathUtils.lerp(pitchRateRadSec, targetPitchRate, rateBlend);

        const stepYaw = THREE.MathUtils.clamp(yawRateRadSec * safeDelta, -0.055, 0.055);
        const stepPitch = THREE.MathUtils.clamp(pitchRateRadSec * safeDelta, -0.038, 0.038);

        if (Math.abs(stepYaw) > 1e-5 || Math.abs(stepPitch) > 1e-5) {
          _vec1.copy(camera.position).sub(controls.target);
          if (Math.abs(stepYaw) > 1e-5) {
            _vec1.applyAxisAngle(_upAxis, stepYaw);
          }
          if (Math.abs(stepPitch) > 1e-5) {
            const radius = _vec1.length();
            if (radius > 0.01) {
              const curPolar = Math.acos(THREE.MathUtils.clamp(_vec1.y / radius, -1, 1));
              const nextPolar = THREE.MathUtils.clamp(curPolar + stepPitch, 0.12, Math.PI - 0.12);
              const dPolar = nextPolar - curPolar;
              if (Math.abs(dPolar) > 1e-5) {
                _vec2.crossVectors(_vec1, _upAxis);
                if (_vec2.lengthSq() > 1e-6) {
                  _vec2.normalize();
                  _vec1.applyAxisAngle(_vec2, dPolar);
                }
              }
            }
          }
          camera.position.copy(controls.target).add(_vec1);
        }
      } else {
        cursorDeltaYaw = 0;
        cursorDeltaPitch = 0;
        yawRateRadSec = 0;
        pitchRateRadSec = 0;
      }

      const targetDepth = 3.8 + bodyRef.current.wellDepthRatio * 11.4;
      if (Math.abs(currentDepthScale - targetDepth) > 0.02 || fxOn) {
        currentDepthScale = THREE.MathUtils.damp(currentDepthScale, targetDepth, 6.2, delta);
        reshapeWellGeometry(currentDepthScale, elapsed, fxOn);
        if (!probeState.active && probeState.outcome === 'ready') {
          updatePreviewArc();
        }
      }

      // Update Gravitational Lensing Rays, Photon Wavepackets & Einstein Ring
      if (fxOn) {
        const lensStrength = 0.25 + bodyRef.current.wellDepthRatio * 1.45;
        const bodyY = bodyGroup.position.y;
        const camAzimuth = Math.atan2(
          camera.position.x - controls.target.x,
          camera.position.z - controls.target.z
        );
        lensingGroup.position.set(0, bodyY, 0);
        lensingGroup.rotation.y = camAzimuth;

        einsteinRingMesh.lookAt(camera.position);
        einsteinMat.uniforms.uTime.value = elapsed;
        einsteinMat.uniforms.uStrength.value = bodyRef.current.wellDepthRatio;
        einsteinMat.uniforms.uColor.value.set(bodyRef.current.accentHex);

        let photonIdx = 0;
        for (let rIdx = 0; rIdx < lensingRays.length; rIdx++) {
          const ray = lensingRays[rIdx];
          const b = ray.impactB;
          const deflectTotal = (lensStrength * 4.4) / Math.max(1.8, b);
          const cosT = Math.cos(ray.tiltRad);
          const sinT = Math.sin(ray.tiltRad);

          for (let s = 0; s <= LENSING_RAY_SEGS; s++) {
            const u = (s / LENSING_RAY_SEGS) * 2 - 1; // -1 (background) -> +1 (observer)
            const z = u * 21.0;
            const bendWeight = 0.5 * (1 + Math.tanh(z * 0.22));
            const closestBoost = Math.exp(-(z * z) / (b * b * 3.8 + 14.0));
            const lateralB = Math.max(
              1.65,
              b - ray.sign * deflectTotal * bendWeight * 1.45 - deflectTotal * closestBoost * 0.55
            );
            const rawX = ray.sign * lateralB;
            const rx = rawX * cosT;
            const ry = rawX * sinT + closestBoost * -0.45 * lensStrength;
            const pIdx = s * 3;
            ray.positions[pIdx] = rx;
            ray.positions[pIdx + 1] = ry;
            ray.positions[pIdx + 2] = z;
          }
          (ray.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
          ray.mat.opacity = 0.26 + bodyRef.current.wellDepthRatio * 0.34;

          for (let p = 0; p < PHOTONS_PER_RAY; p++) {
            const tFrac = ((elapsed * 0.36 + rIdx * 0.13 + p / PHOTONS_PER_RAY) % 1);
            const segFloat = tFrac * LENSING_RAY_SEGS;
            const segA = Math.min(LENSING_RAY_SEGS - 1, Math.floor(segFloat));
            const alpha = segFloat - segA;
            const iA = segA * 3;
            const iB = (segA + 1) * 3;
            _vec1.set(
              ray.positions[iA],
              ray.positions[iA + 1],
              ray.positions[iA + 2]
            );
            _vec2.set(
              ray.positions[iB],
              ray.positions[iB + 1],
              ray.positions[iB + 2]
            );
            _dummy.position.copy(_vec1).lerp(_vec2, alpha);
            const fadeScale = Math.sin(tFrac * Math.PI) * 1.15;
            _dummy.scale.setScalar(Math.max(0.05, fadeScale));
            _dummy.updateMatrix();
            photonInstanced.setMatrixAt(photonIdx++, _dummy.matrix);
          }
        }
        photonInstanced.instanceMatrix.needsUpdate = true;
      }

      bodyMesh.rotation.y += delta * 0.28;

      if (presetFlyPos) {
        camera.position.lerp(presetFlyPos, 1 - Math.exp(-9 * delta));
        if (camera.position.distanceTo(presetFlyPos) < 0.18) {
          presetFlyPos = null;
        }
      } else if (zoomTargetRadius !== null) {
        _vec1.copy(camera.position).sub(controls.target);
        const curR = _vec1.length();
        if (curR > 0.01) {
          const nextR = THREE.MathUtils.lerp(
            curR,
            zoomTargetRadius,
            1 - Math.exp(-10 * delta)
          );
          _vec1.setLength(nextR);
          camera.position.copy(controls.target).add(_vec1);
          if (Math.abs(nextR - zoomTargetRadius) < 0.08) {
            zoomTargetRadius = null;
          }
        } else {
          zoomTargetRadius = null;
        }
      }

      if (!probeState.active && !escProbeState.active) {
        if (probeState.outcome === 'ready') {
          const r0 = multToSceneR(startMultRef.current);
          const y0 = computeWellY(r0, currentDepthScale) + 0.38;
          probeGroup.position.set(r0, y0, 0);
          aimArrow.position.set(r0, y0, 0);
          const { localEscapeKms, circularKms } = computeLocalOrbitThresholds(
            bodyRef.current,
            sceneRToMult(r0)
          );
          const radAngle = THREE.MathUtils.degToRad(angleDegRef.current);
          _vec1.set(-Math.cos(radAngle), 0, Math.sin(radAngle)).normalize();
          aimArrow.setDirection(_vec1);
          const ratio = THREE.MathUtils.clamp(
            speedKmsRef.current / Math.max(1, localEscapeKms),
            0.2,
            1.8
          );
          aimArrow.setLength(1.2 + ratio * 2.4, 0.55, 0.32);
          const col =
            speedKmsRef.current >= localEscapeKms
              ? '#F59E0B'
              : Math.abs(speedKmsRef.current - circularKms) < circularKms * 0.14 &&
                  Math.abs(angleDegRef.current - 90) < 20
                ? '#34D399'
                : '#38BDF8';
          aimArrow.setColor(col);
        }
      } else {
        elapsedSim += delta;
        integrateProbe(
          probeState,
          probeGroup,
          trailPositions,
          trailGeo,
          probeCoreMat,
          probeHaloMat,
          trailMat,
          delta
        );

        if (compareModeActive) {
          integrateProbe(
            escProbeState,
            escProbeGroup,
            escTrailPositions,
            escTrailGeo,
            escCoreMat,
            escHaloMat,
            escTrailMat,
            delta
          );
        }

        const now = performance.now();
        if (now - lastUiReport > 70 || (!probeState.active && !escProbeState.active)) {
          lastUiReport = now;
          const rCur = Math.hypot(probeState.x, probeState.z);
          const vScene = Math.hypot(probeState.vx, probeState.vz);
          const vKms = vScene * probeState.kmsPerSceneVel;
          const mult = sceneRToMult(rCur);
          const { localEscapeKms, circularKms } = computeLocalOrbitThresholds(
            bodyRef.current,
            mult
          );
          const specificEnergy = 0.5 * vScene * vScene - probeState.muScene / Math.max(1.8, rCur);
          if (probeState.active) {
            probeState.outcome =
              specificEnergy >= 0
                ? 'escaped'
                : Math.abs(vKms - circularKms) < circularKms * 0.14
                  ? 'orbiting'
                  : 'elliptical';
          }

          const escR = Math.hypot(escProbeState.x, escProbeState.z);
          const escVKms =
            Math.hypot(escProbeState.vx, escProbeState.vz) * escProbeState.kmsPerSceneVel;

          onTelemetryRef.current({
            outcome: probeState.outcome,
            speedKms: vKms,
            distanceR: mult,
            localEscapeKms,
            circularKms,
            elapsedSimSec: elapsedSim,
            compareModeActive,
            escapeProbeSpeedKms: compareModeActive ? escVKms : undefined,
            escapeProbeDistanceR: compareModeActive ? sceneRToMult(escR) : undefined,
            escapeProbeOutcome: compareModeActive ? escProbeState.outcome : undefined,
          });
        }
      }

      controls.update(delta);
      renderer.render(scene, camera);
    };

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    const tick = () => {
      if (disposed) return;
      const delta = Math.min(clock.getDelta(), 0.08);
      const elapsed = clock.getElapsedTime();
      stepScene(delta, elapsed);
      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }
    frameId = requestAnimationFrame(tick);

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      resizeObserver.disconnect();
      renderer.domElement.removeEventListener('wheel', onCanvasWheel);
      steerHost.removeEventListener('pointerdown', onSteerPointerDown);
      steerHost.removeEventListener('pointermove', onSteerPointerMove);
      steerHost.removeEventListener('pointerleave', onSteerPointerLeave);
      window.removeEventListener('pointerup', onWindowPointerEnd);
      window.removeEventListener('pointercancel', onWindowPointerEnd);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      controls.dispose();
      if (activeBodyTex) activeBodyTex.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglError) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#04040A] p-6 text-center text-sm text-[#FFF4E0]">
        {webglError}
      </div>
    );
  }

  return (
    <div ref={viewportRef} className="relative h-full w-full overflow-hidden bg-[#04040A]">
      <div ref={mountRef} className="h-full w-full" />

      {/* Lensing/Ripples + Cursor 360° + 360° Spin + Camera Zoom Controls */}
      <div
        data-ui-dock="true"
        className="pointer-events-auto absolute top-2 right-2 z-20 flex flex-wrap items-center justify-end gap-0.5 sm:top-3 sm:right-3 sm:gap-1 rounded-lg border border-slate-700/80 bg-[#080B16]/92 p-0.5 sm:p-1 shadow-lg max-w-[calc(100%-16px)]"
      >
        <button
          type="button"
          onClick={() => setShowLensingRipples((v) => !v)}
          aria-label="Toggle particle ripples and gravitational lensing"
          title="Toggle spacetime particle ripples and gravitational lensing light bending"
          className={`inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap ${
            showLensingRipples
              ? 'bg-amber-400 text-slate-950 font-semibold'
              : 'text-slate-200 hover:bg-slate-800 hover:text-amber-300'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Lensing &amp; Ripples</span>
          <span className="sm:hidden">Lensing</span>
        </button>
        <button
          type="button"
          onClick={() => setCursor360((v) => !v)}
          aria-label="Toggle cursor-steered 360-degree Gravity Well rotation"
          title="Move cursor or swipe across the gravity well to steer 360°"
          className={`inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap ${
            cursor360
              ? 'bg-emerald-400 text-slate-950 font-semibold'
              : 'text-slate-200 hover:bg-slate-800 hover:text-emerald-300'
          }`}
        >
          <MousePointer2 className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Cursor 360°</span>
          <span className="sm:hidden">Cursor</span>
        </button>
        <button
          type="button"
          onClick={() => setAutoRotate360((v) => !v)}
          aria-label="Toggle 360-degree Gravity Well auto-spin"
          title="Auto-rotate 360° around the gravity well"
          className={`inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium transition-colors whitespace-nowrap ${
            autoRotate360
              ? 'bg-sky-500 text-slate-950 font-semibold'
              : 'text-slate-200 hover:bg-slate-800 hover:text-sky-300'
          }`}
        >
          <Rotate3d className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">360° Spin</span>
          <span className="sm:hidden">360°</span>
        </button>
        <button
          type="button"
          onClick={() => zoomControlRef.current?.(0.75)}
          aria-label="Zoom in gravity well"
          className="rounded px-1.5 sm:px-2 py-1 text-slate-200 transition-colors hover:bg-slate-800 hover:text-sky-300"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomControlRef.current?.(1.32)}
          aria-label="Zoom out gravity well"
          className="rounded px-1.5 sm:px-2 py-1 text-slate-200 transition-colors hover:bg-slate-800 hover:text-sky-300"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomControlRef.current?.('reset')}
          aria-label="Reset gravity well camera"
          className="inline-flex items-center gap-1 rounded px-1.5 sm:px-2 py-1 text-[10px] sm:text-[11px] font-medium text-slate-300 transition-colors hover:bg-slate-800 hover:text-[#FFF4E0]"
        >
          <RotateCcw className="h-3 w-3" />
          <span className="hidden sm:inline">Reset</span>
        </button>
      </div>
    </div>
  );
}
