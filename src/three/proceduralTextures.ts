import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

export function createGlowSpriteTexture(): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.22, 'rgba(255, 235, 180, 0.85)');
  grad.addColorStop(0.5, 'rgba(245, 158, 11, 0.25)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createPlanetTexture(
  id: string,
  colorHex: string,
  accentHex: string,
  maxAnisotropy: number
): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 256);

  if (id === 'sun') {
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#F59E0B');
    grad.addColorStop(0.5, '#FDE047');
    grad.addColorStop(1, '#EA580C');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    for (let i = 0; i < 240; i++) {
      const x = (i * 73) % 512;
      const y = (i * 41) % 256;
      const r = 4 + (i % 14);
      ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.22)' : 'rgba(180,83,9,0.28)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'earth') {
    ctx.fillStyle = '#0F4C81';
    ctx.fillRect(0, 0, 512, 256);

    // Stylized continents
    ctx.fillStyle = '#2E7D5B';
    const patches = [
      [110, 85, 58, 34],
      [145, 138, 36, 46],
      [270, 78, 72, 42],
      [310, 130, 44, 38],
      [410, 155, 38, 24],
    ];
    for (const [cx, cy, rx, ry] of patches) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Polar caps
    ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
    ctx.fillRect(0, 0, 512, 18);
    ctx.fillRect(0, 238, 512, 18);

    // Atmospheric cloud wisps
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    for (let i = 0; i < 26; i++) {
      ctx.beginPath();
      ctx.ellipse((i * 59) % 512, 32 + ((i * 23) % 192), 45, 6, 0.1, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (id === 'jupiter' || id === 'saturn') {
    ctx.fillStyle = colorHex;
    ctx.fillRect(0, 0, 512, 256);

    const bandCount = id === 'jupiter' ? 14 : 10;
    for (let b = 0; b < bandCount; b++) {
      const y = (b / bandCount) * 256;
      const h = 256 / bandCount;
      ctx.fillStyle = b % 2 === 0 ? accentHex : colorHex;
      ctx.globalAlpha = b % 3 === 0 ? 0.55 : 0.28;
      ctx.fillRect(0, y, 512, h);
    }
    ctx.globalAlpha = 1;

    if (id === 'jupiter') {
      // Great Red Spot
      ctx.fillStyle = '#C2410C';
      ctx.beginPath();
      ctx.ellipse(320, 156, 26, 14, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FDBA74';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else {
    // Procedural rocky / ice-giant gradient + surface details
    const grad = ctx.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, accentHex);
    grad.addColorStop(0.5, colorHex);
    grad.addColorStop(1, accentHex);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 256);

    for (let i = 0; i < 90; i++) {
      const x = (i * 67) % 512;
      const y = (i * 37) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.14)';
      ctx.beginPath();
      ctx.ellipse(x, y, 12 + (i % 16), 4 + (i % 8), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createSaturnRingTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const [canvas, ctx] = createCanvas(512, 32);
  const grad = ctx.createLinearGradient(0, 0, 512, 0);
  grad.addColorStop(0, 'rgba(253, 224, 71, 0)');
  grad.addColorStop(0.14, 'rgba(217, 179, 108, 0.55)');
  grad.addColorStop(0.38, 'rgba(253, 230, 138, 0.88)');
  grad.addColorStop(0.54, 'rgba(180, 135, 75, 0.72)');
  // Cassini Division gap
  grad.addColorStop(0.62, 'rgba(20, 20, 30, 0.08)');
  grad.addColorStop(0.68, 'rgba(243, 212, 138, 0.8)');
  grad.addColorStop(0.92, 'rgba(217, 179, 108, 0.45)');
  grad.addColorStop(1, 'rgba(253, 224, 71, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  return tex;
}
