import * as THREE from 'three';

const TRAIL_CAPACITY = 260;

interface BodyTrailSlot {
  id: string;
  label: string;
  color: THREE.Color;
  positions: Float32Array;
  colors: Float32Array;
  geometry: THREE.BufferGeometry;
  material: THREE.PointsMaterial;
  points: THREE.Points;
  head: number;
  count: number;
  lastSample: THREE.Vector3;
  hasLastSample: boolean;
}

/**
 * Manages persistent GPU particle trails (THREE.Points with soft additive glow
 * sprites and age-based brightness falloff) for selected celestial bodies,
 * satellites, and Gaia catalog stars in 3D Space.
 */
export class PersistentOrbitalTrailManager {
  readonly root = new THREE.Group();
  private readonly glowTex: THREE.Texture;
  private readonly maxSlots: number;
  private readonly slots = new Map<string, BodyTrailSlot>();
  private readonly order: string[] = [];

  constructor(glowTex: THREE.Texture, maxSlots = 8) {
    this.glowTex = glowTex;
    this.maxSlots = maxSlots;
  }

  ensureBody(id: string, label: string, colorHex: string): BodyTrailSlot {
    const existing = this.slots.get(id);
    if (existing) {
      existing.color.set(colorHex);
      existing.label = label;
      return existing;
    }

    if (this.order.length >= this.maxSlots) {
      const oldestId = this.order.shift();
      if (oldestId) this.removeBody(oldestId);
    }

    const positions = new Float32Array(TRAIL_CAPACITY * 3);
    const colors = new Float32Array(TRAIL_CAPACITY * 3);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.setDrawRange(0, 0);

    const material = new THREE.PointsMaterial({
      size: 0.44,
      map: this.glowTex,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
    });

    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    this.root.add(points);

    const slot: BodyTrailSlot = {
      id,
      label,
      color: new THREE.Color(colorHex),
      positions,
      colors,
      geometry,
      material,
      points,
      head: 0,
      count: 0,
      lastSample: new THREE.Vector3(),
      hasLastSample: false,
    };

    this.slots.set(id, slot);
    this.order.push(id);
    return slot;
  }

  hasBody(id: string): boolean {
    return this.slots.has(id);
  }

  getTrackedIds(): string[] {
    return [...this.order];
  }

  /**
   * Appends a live 3D world position sample to a tracked body's persistent
   * orbital particle trail if it has moved enough since the previous sample.
   */
  recordSample(id: string, pos: THREE.Vector3, minStep = 0.035): void {
    const slot = this.slots.get(id);
    if (!slot) return;

    if (slot.hasLastSample && slot.lastSample.distanceToSquared(pos) < minStep * minStep) {
      return;
    }

    slot.lastSample.copy(pos);
    slot.hasLastSample = true;

    const writeIdx = slot.head;
    slot.positions[writeIdx * 3] = pos.x;
    slot.positions[writeIdx * 3 + 1] = pos.y;
    slot.positions[writeIdx * 3 + 2] = pos.z;

    slot.head = (slot.head + 1) % TRAIL_CAPACITY;
    if (slot.count < TRAIL_CAPACITY) {
      slot.count += 1;
    }

    // Recompute age-based brightness fade so newest particles gleam brightly
    // and oldest particles gracefully dissolve into deep space.
    const count = slot.count;
    const baseR = slot.color.r;
    const baseG = slot.color.g;
    const baseB = slot.color.b;

    for (let i = 0; i < count; i++) {
      // Distance in steps behind head (0 = newest, count-1 = oldest)
      const age = (slot.head - 1 - i + TRAIL_CAPACITY) % TRAIL_CAPACITY;
      const t = 1 - Math.min(1, age / Math.max(1, count));
      const intensity = 0.1 + t * t * 1.15;
      const cIdx = i * 3;
      slot.colors[cIdx] = Math.min(1, baseR * intensity + (t > 0.92 ? 0.25 : 0));
      slot.colors[cIdx + 1] = Math.min(1, baseG * intensity + (t > 0.92 ? 0.25 : 0));
      slot.colors[cIdx + 2] = Math.min(1, baseB * intensity + (t > 0.92 ? 0.25 : 0));
    }

    slot.geometry.setDrawRange(0, count);
    (slot.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (slot.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  /**
   * Seeds an initial orbital arc behind a freshly selected body so users see an
   * immediate luminous particle trail that then extends organically in real time.
   */
  seedTrailPoints(id: string, points: THREE.Vector3[]): void {
    const slot = this.slots.get(id);
    if (!slot || slot.count > 0) return;
    for (const p of points) {
      this.recordSample(id, p, 0.001);
    }
  }

  removeBody(id: string): void {
    const slot = this.slots.get(id);
    if (!slot) return;
    this.root.remove(slot.points);
    slot.geometry.dispose();
    slot.material.dispose();
    this.slots.delete(id);
    const idx = this.order.indexOf(id);
    if (idx !== -1) this.order.splice(idx, 1);
  }

  clearAll(): void {
    for (const id of [...this.order]) {
      this.removeBody(id);
    }
  }

  dispose(): void {
    this.clearAll();
  }
}
