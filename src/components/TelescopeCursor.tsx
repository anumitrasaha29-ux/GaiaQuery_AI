import { useEffect, useRef, useState } from 'react';

interface TelescopeCursorProps {
  enabled: boolean;
  stageRef: React.RefObject<HTMLDivElement | null>;
  rangePc: number;
  eyepieceZoom?: 1 | 2 | 4;
  accentColor?: string;
}

/**
 * In-frame rectilinear optical crosshair + animated gimbal telescope reticle
 * strictly scoped inside the 3D Space viewport stage container.
 */
export function TelescopeCursor({
  enabled,
  stageRef,
  rangePc,
  eyepieceZoom = 1,
  accentColor = '#38BDF8',
}: TelescopeCursorProps) {
  const crosshairRef = useRef<HTMLDivElement | null>(null);
  const hLineRef = useRef<HTMLDivElement | null>(null);
  const vLineRef = useRef<HTMLDivElement | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const stage = stageRef.current;
    if (!enabled || !stage) {
      setVisible(false);
      return;
    }

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let rect = stage.getBoundingClientRect();
    let targetX = rect.width * 0.5;
    let targetY = rect.height * 0.44;
    let curX = targetX;
    let curY = targetY;
    let velAngle = 0;
    let rafId = 0;

    setVisible(true);

    const updateFromClient = (clientX: number, clientY: number) => {
      rect = stage.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const lx = Math.max(0, Math.min(rect.width, clientX - rect.left));
      const ly = Math.max(0, Math.min(rect.height, clientY - rect.top));
      const dx = lx - targetX;
      const dy = ly - targetY;
      if (Math.hypot(dx, dy) > 1.5) {
        velAngle = Math.atan2(dy, dx) * (180 / Math.PI) * 0.25;
      }
      targetX = lx;
      targetY = ly;
      setVisible(true);
    };

    const onPointerDown = (e: PointerEvent) => {
      updateFromClient(e.clientX, e.clientY);
    };

    const onPointerMove = (e: PointerEvent) => {
      updateFromClient(e.clientX, e.clientY);
    };

    const onTouchStart = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) updateFromClient(t.clientX, t.clientY);
    };

    const onTouchMove = (e: TouchEvent) => {
      const t = e.touches[0];
      if (t) updateFromClient(t.clientX, t.clientY);
    };

    const onPointerLeave = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      // Smoothly return crosshair back to optical axis center inside the stage on mouse exit
      rect = stage.getBoundingClientRect();
      targetX = rect.width * 0.5;
      targetY = rect.height * 0.44;
    };

    stage.addEventListener('pointerdown', onPointerDown, { passive: true });
    stage.addEventListener('pointermove', onPointerMove, { passive: true });
    stage.addEventListener('touchstart', onTouchStart, { passive: true });
    stage.addEventListener('touchmove', onTouchMove, { passive: true });
    stage.addEventListener('pointerleave', onPointerLeave, { passive: true });

    const tick = (now: number) => {
      const t = now * 0.001;
      const lerp = prefersReduced ? 1 : 0.34;
      curX += (targetX - curX) * lerp;
      curY += (targetY - curY) * lerp;

      if (hLineRef.current) {
        hLineRef.current.style.transform = `translate3d(0, ${curY.toFixed(1)}px, 0)`;
      }
      if (vLineRef.current) {
        vLineRef.current.style.transform = `translate3d(${curX.toFixed(1)}px, 0, 0)`;
      }
      if (crosshairRef.current) {
        crosshairRef.current.style.transform = `translate3d(${curX.toFixed(1)}px, ${curY.toFixed(1)}px, 0)`;
        const scopeEl = crosshairRef.current.querySelector<SVGElement>('[data-telescope-body]');
        if (scopeEl && !prefersReduced) {
          const axisSpin = Math.sin(t * 1.4) * 12 + velAngle;
          scopeEl.style.transform = `rotate(${axisSpin.toFixed(2)}deg)`;
        }
        const orbitRing = crosshairRef.current.querySelector<SVGElement>('[data-orbit-ring-a]');
        if (orbitRing && !prefersReduced) {
          orbitRing.style.transform = `rotate(${(t * 36).toFixed(1)}deg)`;
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      stage.removeEventListener('pointerdown', onPointerDown);
      stage.removeEventListener('pointermove', onPointerMove);
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchmove', onTouchMove);
      stage.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [enabled, stageRef]);

  if (!enabled || !visible) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 z-[18] overflow-hidden"
    >
      {/* Full-viewport Rectilinear Horizontal & Vertical Crosshair Hairlines */}
      <div
        ref={hLineRef}
        className="absolute inset-x-0 top-0 h-px opacity-40"
        style={{
          background: `linear-gradient(90deg, transparent 0%, ${accentColor} 15%, transparent 46%, transparent 54%, ${accentColor} 85%, transparent 100%)`,
        }}
      />
      <div
        ref={vLineRef}
        className="absolute inset-y-0 left-0 w-px opacity-40"
        style={{
          background: `linear-gradient(180deg, transparent 0%, ${accentColor} 15%, transparent 46%, transparent 54%, ${accentColor} 85%, transparent 100%)`,
        }}
      />

      {/* Tracking Gimbal Telescope Reticle */}
      <div
        ref={crosshairRef}
        className="absolute top-0 left-0"
        style={{ marginLeft: '-36px', marginTop: '-36px', width: '72px', height: '72px' }}
      >
        <svg width="72" height="72" viewBox="0 0 72 72" fill="none">
          {/* Rectilinear inner tick guides */}
          <line x1="36" y1="2" x2="36" y2="12" stroke={accentColor} strokeWidth="1.2" strokeOpacity="0.85" />
          <line x1="36" y1="60" x2="36" y2="70" stroke={accentColor} strokeWidth="1.2" strokeOpacity="0.85" />
          <line x1="2" y1="36" x2="12" y2="36" stroke={accentColor} strokeWidth="1.2" strokeOpacity="0.85" />
          <line x1="60" y1="36" x2="70" y2="36" stroke={accentColor} strokeWidth="1.2" strokeOpacity="0.85" />

          {/* Calibrated dashed azimuth ring */}
          <g data-orbit-ring-a="" style={{ transformOrigin: '36px 36px' }}>
            <circle
              cx="36"
              cy="36"
              r="24"
              stroke={accentColor}
              strokeOpacity="0.6"
              strokeWidth="1"
              strokeDasharray="4 6"
            />
          </g>

          {/* Animated miniature telescope gimbal inside reticle */}
          <g data-telescope-body="" style={{ transformOrigin: '36px 36px' }}>
            <g transform="rotate(-30 36 36)">
              <rect
                x="26"
                y="32.5"
                width="18"
                height="7"
                rx="1.2"
                fill="#04040A"
                fillOpacity="0.85"
                stroke="#FFF4E0"
                strokeWidth="1.2"
              />
              <rect
                x="43"
                y="31.5"
                width="4.5"
                height="9"
                rx="0.8"
                fill={accentColor}
                fillOpacity="0.35"
                stroke={accentColor}
                strokeWidth="1.2"
              />
              <rect x="23" y="34" width="3" height="4" rx="0.6" fill="#FB923C" />
            </g>
          </g>
        </svg>

        <div className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded border border-slate-700/80 bg-[#080B16]/90 px-1.5 py-0.2 font-mono text-[9px] tabular-nums text-[#FFF4E0]">
          {rangePc >= 5000 ? 'ALL SKY' : `${Math.round(rangePc * 3.26)} LY`}
          {eyepieceZoom > 1 ? ` · ${eyepieceZoom}×` : ''}
        </div>
      </div>
    </div>
  );
}
