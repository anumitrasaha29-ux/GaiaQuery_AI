import { useEffect, useRef } from 'react';

interface StarDot {
  x: number;
  y: number;
  r: number;
  baseAlpha: number;
  speed: number;
  phase: number;
  depth: number;
  hue: string;
}

interface OrbitingPlanet {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  tilt: number;
  speed: number;
  phase: number;
  size: number;
  color: string;
  accent: string;
  hasRing: boolean;
  hasMoon: boolean;
}

interface CelestialComet {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  hue: string;
}

export function StarfieldBackground() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const hues = [
      '#FFF4E0', // Cosmic Cream
      '#A855F7', // Cosmic Purple
      '#38BDF8', // Cosmic Blue
      '#FB923C', // Cosmic Orange
      '#F472B6', // Nebula Rose
      '#FDE68A', // Solar Gold
      '#7DD3FC', // Ice Cyan
    ];

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = window.devicePixelRatio || 1;

    const stars: StarDot[] = Array.from({ length: 190 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.55 + Math.random() * 1.45,
      baseAlpha: 0.25 + Math.random() * 0.5,
      speed: 0.5 + Math.random() * 1.5,
      phase: Math.random() * Math.PI * 2,
      depth: 0.25 + (i % 6) * 0.22,
      hue: hues[i % hues.length],
    }));

    const planets: OrbitingPlanet[] = [
      {
        cx: 0.12,
        cy: 0.24,
        rx: 98,
        ry: 38,
        tilt: -0.28,
        speed: 0.16,
        phase: 0.5,
        size: 6.5,
        color: '#FB923C',
        accent: '#FFF4E0',
        hasRing: true,
        hasMoon: false,
      },
      {
        cx: 0.87,
        cy: 0.72,
        rx: 122,
        ry: 52,
        tilt: 0.22,
        speed: -0.11,
        phase: 2.2,
        size: 5.5,
        color: '#38BDF8',
        accent: '#A855F7',
        hasRing: false,
        hasMoon: true,
      },
      {
        cx: 0.84,
        cy: 0.19,
        rx: 76,
        ry: 30,
        tilt: -0.15,
        speed: 0.22,
        phase: 4.1,
        size: 4.4,
        color: '#A855F7',
        accent: '#F472B6',
        hasRing: true,
        hasMoon: false,
      },
    ];

    const comets: CelestialComet[] = Array.from({ length: 4 }, (_, i) => ({
      x: Math.random(),
      y: Math.random(),
      vx: 0.042 + i * 0.014,
      vy: 0.018 + i * 0.008,
      length: 58 + i * 20,
      hue: i % 3 === 0 ? '#A855F7' : i % 3 === 1 ? '#38BDF8' : '#FB923C',
    }));

    let mouseX = 0;
    let mouseY = 0;
    let smoothX = 0;
    let smoothY = 0;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
    };
    resize();

    const onMouseMove = (e: MouseEvent) => {
      mouseX = (e.clientX / Math.max(1, width) - 0.5) * 26;
      mouseY = (e.clientY / Math.max(1, height) - 0.5) * 26;
    };

    window.addEventListener('resize', resize);
    window.addEventListener('mousemove', onMouseMove, { passive: true });

    let rafId = 0;
    let lastTime = performance.now();

    const render = (now: number) => {
      const dt = Math.min((now - lastTime) * 0.001, 0.05);
      lastTime = now;
      const t = now * 0.001;

      smoothX += (mouseX - smoothX) * 0.06;
      smoothY += (mouseY - smoothY) * 0.06;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Multi-color cosmic nebula glows (Purple, Blue, Orange, Cream) over deep space black
      const nebPurple = ctx.createRadialGradient(
        width * 0.18,
        height * 0.25,
        10,
        width * 0.18,
        height * 0.25,
        width * 0.42
      );
      nebPurple.addColorStop(0, 'rgba(168, 85, 247, 0.12)');
      nebPurple.addColorStop(0.55, 'rgba(56, 189, 248, 0.045)');
      nebPurple.addColorStop(1, 'rgba(4, 4, 10, 0)');
      ctx.fillStyle = nebPurple;
      ctx.fillRect(0, 0, width, height);

      const nebOrange = ctx.createRadialGradient(
        width * 0.84,
        height * 0.74,
        10,
        width * 0.84,
        height * 0.74,
        width * 0.36
      );
      nebOrange.addColorStop(0, 'rgba(251, 146, 60, 0.09)');
      nebOrange.addColorStop(0.5, 'rgba(244, 114, 182, 0.04)');
      nebOrange.addColorStop(1, 'rgba(4, 4, 10, 0)');
      ctx.fillStyle = nebOrange;
      ctx.fillRect(0, 0, width, height);

      const nebCream = ctx.createRadialGradient(
        width * 0.52,
        height * 0.1,
        8,
        width * 0.52,
        height * 0.1,
        width * 0.34
      );
      nebCream.addColorStop(0, 'rgba(255, 244, 224, 0.045)');
      nebCream.addColorStop(1, 'rgba(4, 4, 10, 0)');
      ctx.fillStyle = nebCream;
      ctx.fillRect(0, 0, width, height);

      // Background parallax stars
      for (const s of stars) {
        const twinkle = prefersReduced
          ? 1
          : 0.6 + 0.4 * Math.sin(t * s.speed + s.phase);
        const px = ((s.x * width + smoothX * s.depth) % width + width) % width;
        const py = ((s.y * height + smoothY * s.depth) % height + height) % height;

        ctx.globalAlpha = s.baseAlpha * twinkle;
        ctx.fillStyle = s.hue;
        ctx.beginPath();
        ctx.arc(px, py, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Orbiting celestial planets & visible trajectory ellipses
      for (const p of planets) {
        const ox = p.cx * width + smoothX * 0.5;
        const oy = p.cy * height + smoothY * 0.5;

        ctx.save();
        ctx.translate(ox, oy);
        ctx.rotate(p.tilt);

        // Orbit trajectory ring
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.18)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.rx, p.ry, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Central cosmic cream star
        ctx.fillStyle = 'rgba(255, 244, 224, 0.5)';
        ctx.beginPath();
        ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
        ctx.fill();

        const angle = p.phase + (prefersReduced ? 0 : t * p.speed);
        const px = Math.cos(angle) * p.rx;
        const py = Math.sin(angle) * p.ry;

        // Planet glow
        ctx.fillStyle = p.color;
        ctx.globalAlpha = 0.22;
        ctx.beginPath();
        ctx.arc(px, py, p.size * 2.3, 0, Math.PI * 2);
        ctx.fill();

        // Planet sphere
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();

        if (p.hasRing) {
          ctx.strokeStyle = p.accent;
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(px, py, p.size * 2.15, p.size * 0.6, -0.3, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (p.hasMoon) {
          const mAngle = t * 1.8;
          const mx = px + Math.cos(mAngle) * (p.size * 2.4);
          const my = py + Math.sin(mAngle) * (p.size * 1.4);
          ctx.fillStyle = '#FFF4E0';
          ctx.beginPath();
          ctx.arc(mx, my, 1.8, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
      ctx.globalAlpha = 1;

      // Drifting comets / meteor trajectories
      if (!prefersReduced) {
        for (const c of comets) {
          c.x = (c.x + c.vx * dt) % 1.15;
          c.y = (c.y + c.vy * dt) % 1.15;
          const cx = c.x * width;
          const cy = c.y * height;
          const mag = Math.hypot(c.vx, c.vy) || 1;
          const tx = cx - (c.vx / mag) * c.length;
          const ty = cy - (c.vy / mag) * c.length;

          const grad = ctx.createLinearGradient(cx, cy, tx, ty);
          grad.addColorStop(0, c.hue);
          grad.addColorStop(1, 'rgba(4, 4, 10, 0)');
          ctx.strokeStyle = grad;
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(tx, ty);
          ctx.stroke();

          ctx.fillStyle = '#FFF4E0';
          ctx.beginPath();
          ctx.arc(cx, cy, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      if (!prefersReduced) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      window.removeEventListener('mousemove', onMouseMove);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  );
}
