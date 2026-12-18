import { bpRpToStarColor } from '../constants.ts';
import type { StarRecord } from '../types.ts';
import { resolveStarIdentity } from '../utils/starNaming.ts';
import {
  estimateStarLuminositySolar,
  estimateStarTemperatureK,
  formatLuminositySolar,
} from '../utils/starSonification.ts';

export interface InteriorLayerSpec {
  name: string;
  radiusPct: number;
  state: string;
  colorHex: string;
  composition: string;
}

export interface AtmosphereGasSpec {
  gas: string;
  percent: number;
  colorHex: string;
}

export interface CelestialBodyInfo {
  id: string;
  name: string;
  category:
    | 'Star'
    | 'Catalog Star'
    | 'Terrestrial Planet'
    | 'Gas Giant'
    | 'Ice Giant'
    | 'Dwarf Planet';
  distanceAu: number;
  orbitRadiusScene: number;
  radiusScene: number;
  orbitalPeriodDays: number;
  orbitalSpeedRadPerSec: number;
  inclinationDeg: number;
  colorHex: string;
  accentHex: string;
  hasRings?: boolean;
  hasMoon?: boolean;
  surfaceTemp: string;
  diameterKm: string;
  meanRadiusKm: number;
  massKg: number;
  massLabel: string;
  massRelativeEarth: number;
  surfaceGravityMs2: number;
  escapeVelocityKms: number;
  orbitalVelocityKms: number;
  wellDepthRatio: number;
  summary: string;
  funFact: string;
  interiorLayers: InteriorLayerSpec[];
  atmosphereSummary: string;
  atmosphereGases: AtmosphereGasSpec[];
}

export const SOLAR_SYSTEM_BODIES: CelestialBodyInfo[] = [
  {
    id: 'sun',
    name: 'The Sun (Sol)',
    category: 'Star',
    distanceAu: 0,
    orbitRadiusScene: 0,
    radiusScene: 1.55,
    orbitalPeriodDays: 0,
    orbitalSpeedRadPerSec: 0,
    inclinationDeg: 0,
    colorHex: '#FDB813',
    accentHex: '#F59E0B',
    surfaceTemp: '5,778 K (G2V)',
    diameterKm: '1,392,700 km',
    meanRadiusKm: 696340,
    massKg: 1.98847e30,
    massLabel: '1.989 × 10³⁰ kg (1.0 M☉)',
    massRelativeEarth: 333000,
    surfaceGravityMs2: 274.0,
    escapeVelocityKms: 617.7,
    orbitalVelocityKms: 220.0,
    wellDepthRatio: 0.92,
    summary:
      'Our home G2V star holds 99.86% of the Solar System mass, carving a deep spacetime gravity well that binds every planet along a 3D galactic helix.',
    funFact:
      'Because the Sun continuously travels toward the Solar Apex at ~220 km/s, planets trace 3D helical corkscrew trajectories inside its moving well.',
    interiorLayers: [
      { name: 'Thermonuclear Core', radiusPct: 25, state: 'Fusing Plasma (15M K)', colorHex: '#FFFBEB', composition: 'Helium + Hydrogen' },
      { name: 'Radiative Zone', radiusPct: 45, state: 'Dense Ionized Plasma', colorHex: '#FDE047', composition: 'Photon-scattering H/He' },
      { name: 'Convective Zone', radiusPct: 29, state: 'Boiling Plasma Cells', colorHex: '#F97316', composition: 'Rising plasma plumes' },
      { name: 'Photosphere & Corona', radiusPct: 1, state: 'Glowing Gas Surface', colorHex: '#EA580C', composition: 'Hydrogen & Helium' },
    ],
    atmosphereSummary: 'Hot ionized solar plasma envelope driving the solar wind.',
    atmosphereGases: [
      { gas: 'Hydrogen (H)', percent: 73.5, colorHex: '#FBBF24' },
      { gas: 'Helium (He)', percent: 24.9, colorHex: '#FB923C' },
      { gas: 'Oxygen / Carbon / Iron', percent: 1.6, colorHex: '#38BDF8' },
    ],
  },
  {
    id: 'mercury',
    name: 'Mercury',
    category: 'Terrestrial Planet',
    distanceAu: 0.39,
    orbitRadiusScene: 2.7,
    radiusScene: 0.18,
    orbitalPeriodDays: 88,
    orbitalSpeedRadPerSec: 1.45,
    inclinationDeg: 7.0,
    colorHex: '#94A3B8',
    accentHex: '#CBD5E1',
    surfaceTemp: '440 K (mean)',
    diameterKm: '4,879 km',
    meanRadiusKm: 2439.7,
    massKg: 3.3011e23,
    massLabel: '3.30 × 10²³ kg (0.055 M⊕)',
    massRelativeEarth: 0.055,
    surfaceGravityMs2: 3.7,
    escapeVelocityKms: 4.25,
    orbitalVelocityKms: 47.36,
    wellDepthRatio: 0.16,
    summary:
      'The innermost rocky world races fastest around the Sun at 47.4 km/s, yet its tiny mass creates a shallow local gravity well.',
    funFact:
      'With an escape speed of just 4.25 km/s and fierce solar heat, Mercury cannot hold onto a thick atmosphere.',
    interiorLayers: [
      { name: 'Solid Inner Core', radiusPct: 40, state: 'Crystalline Iron', colorHex: '#E2E8F0', composition: 'Iron-Nickel alloy' },
      { name: 'Molten Outer Core', radiusPct: 43, state: 'Liquid Metal', colorHex: '#F59E0B', composition: 'Iron + Sulfur' },
      { name: 'Thin Silicate Mantle & Crust', radiusPct: 17, state: 'Solid Rock', colorHex: '#64748B', composition: 'Magnesium silicates' },
    ],
    atmosphereSummary: 'Ultra-thin surface-bound exosphere blasted off rock by the solar wind.',
    atmosphereGases: [
      { gas: 'Oxygen (O₂)', percent: 42.0, colorHex: '#38BDF8' },
      { gas: 'Sodium (Na)', percent: 29.0, colorHex: '#FBBF24' },
      { gas: 'Hydrogen & Helium', percent: 29.0, colorHex: '#94A3B8' },
    ],
  },
  {
    id: 'venus',
    name: 'Venus',
    category: 'Terrestrial Planet',
    distanceAu: 0.72,
    orbitRadiusScene: 3.7,
    radiusScene: 0.28,
    orbitalPeriodDays: 225,
    orbitalSpeedRadPerSec: 1.02,
    inclinationDeg: 3.4,
    colorHex: '#FDE68A',
    accentHex: '#F59E0B',
    surfaceTemp: '737 K',
    diameterKm: '12,104 km',
    meanRadiusKm: 6051.8,
    massKg: 4.8675e24,
    massLabel: '4.87 × 10²⁴ kg (0.815 M⊕)',
    massRelativeEarth: 0.815,
    surfaceGravityMs2: 8.87,
    escapeVelocityKms: 10.36,
    orbitalVelocityKms: 35.02,
    wellDepthRatio: 0.34,
    summary:
      'Earth’s near-twin in size and gravity well depth, blanketed in crushing carbon dioxide clouds under runaway greenhouse heating.',
    funFact:
      'Gravity on Venus is 90% as strong as Earth, so its deep atmosphere stays trapped despite high thermal energy.',
    interiorLayers: [
      { name: 'Metallic Iron Core', radiusPct: 52, state: 'Liquid / Solid Iron', colorHex: '#FBBF24', composition: 'Iron-Nickel core' },
      { name: 'Rocky Silicate Mantle', radiusPct: 46, state: 'Hot Ductile Rock', colorHex: '#EA580C', composition: 'Magnesium-Iron silicates' },
      { name: 'Basalt Volcanic Crust', radiusPct: 2, state: 'Solid Basalt', colorHex: '#92400E', composition: 'Volcanic plains' },
    ],
    atmosphereSummary: 'Crushing CO₂ atmosphere (92× Earth surface pressure) with sulfuric-acid cloud decks.',
    atmosphereGases: [
      { gas: 'Carbon Dioxide (CO₂)', percent: 96.5, colorHex: '#F59E0B' },
      { gas: 'Nitrogen (N₂)', percent: 3.5, colorHex: '#38BDF8' },
    ],
  },
  {
    id: 'earth',
    name: 'Earth',
    category: 'Terrestrial Planet',
    distanceAu: 1.0,
    orbitRadiusScene: 5.0,
    radiusScene: 0.32,
    orbitalPeriodDays: 365.25,
    orbitalSpeedRadPerSec: 0.78,
    inclinationDeg: 0.0,
    colorHex: '#38BDF8',
    accentHex: '#34D399',
    hasMoon: true,
    surfaceTemp: '288 K',
    diameterKm: '12,742 km',
    meanRadiusKm: 6371.0,
    massKg: 5.97219e24,
    massLabel: '5.97 × 10²⁴ kg (1.00 M⊕)',
    massRelativeEarth: 1.0,
    surfaceGravityMs2: 9.81,
    escapeVelocityKms: 11.19,
    orbitalVelocityKms: 29.78,
    wellDepthRatio: 0.38,
    summary:
      'Our reference 1.00 g gravity well! Fast enough (11.19 km/s escape) to lock in oceans and nitrogen-oxygen air while letting rockets reach orbit.',
    funFact:
      'At 7.9 km/s you stay in Low-Earth Orbit inside Earth’s well; reach 11.19 km/s and a probe climbs free into the Sun’s well.',
    interiorLayers: [
      { name: 'Solid Inner Core', radiusPct: 19, state: 'Superhot Solid Iron', colorHex: '#FEF08A', composition: 'Iron-Nickel alloy' },
      { name: 'Liquid Outer Core', radiusPct: 35, state: 'Convecting Metal', colorHex: '#F97316', composition: 'Molten Iron (Geodynamo)' },
      { name: 'Silicate Mantle', radiusPct: 45, state: 'Convecting Rock', colorHex: '#DC2626', composition: 'Peridotite minerals' },
      { name: 'Oceanic & Continental Crust', radiusPct: 1, state: 'Rigid Plate Shell', colorHex: '#38BDF8', composition: 'Granite, Basalt & Water' },
    ],
    atmosphereSummary: 'Breathable nitrogen-oxygen shield protecting liquid oceans.',
    atmosphereGases: [
      { gas: 'Nitrogen (N₂)', percent: 78.1, colorHex: '#38BDF8' },
      { gas: 'Oxygen (O₂)', percent: 20.9, colorHex: '#34D399' },
      { gas: 'Argon / CO₂ / H₂O', percent: 1.0, colorHex: '#A855F7' },
    ],
  },
  {
    id: 'mars',
    name: 'Mars',
    category: 'Terrestrial Planet',
    distanceAu: 1.52,
    orbitRadiusScene: 6.4,
    radiusScene: 0.24,
    orbitalPeriodDays: 687,
    orbitalSpeedRadPerSec: 0.56,
    inclinationDeg: 1.85,
    colorHex: '#FB7185',
    accentHex: '#EA580C',
    surfaceTemp: '210 K',
    diameterKm: '6,779 km',
    meanRadiusKm: 3389.5,
    massKg: 6.4171e23,
    massLabel: '6.42 × 10²³ kg (0.107 M⊕)',
    massRelativeEarth: 0.107,
    surfaceGravityMs2: 3.72,
    escapeVelocityKms: 5.03,
    orbitalVelocityKms: 24.07,
    wellDepthRatio: 0.21,
    summary:
      'With 38% of Earth’s surface gravity and half the escape speed (5.03 km/s), Mars lost most of its early thick air and surface water.',
    funFact:
      'Low gravity allowed Olympus Mons to tower 21.9 km high—nearly three times Mount Everest’s altitude.',
    interiorLayers: [
      { name: 'Iron-Sulfur Liquid Core', radiusPct: 54, state: 'Molten Metal', colorHex: '#FB923C', composition: 'Iron, Nickel & Sulfur' },
      { name: 'Silicate Mantle', radiusPct: 43, state: 'Dormant Solid Rock', colorHex: '#B91C1C', composition: 'Iron-rich silicates' },
      { name: 'Iron-Oxide Crust', radiusPct: 3, state: 'Thick Rigid Crust', colorHex: '#FB7185', composition: 'Basalt & Hematite dust' },
    ],
    atmosphereSummary: 'Thin, cold carbon dioxide blanket less than 1% of Earth sea-level pressure.',
    atmosphereGases: [
      { gas: 'Carbon Dioxide (CO₂)', percent: 95.3, colorHex: '#FB7185' },
      { gas: 'Nitrogen (N₂)', percent: 2.6, colorHex: '#38BDF8' },
      { gas: 'Argon (Ar)', percent: 1.9, colorHex: '#94A3B8' },
    ],
  },
  {
    id: 'jupiter',
    name: 'Jupiter',
    category: 'Gas Giant',
    distanceAu: 5.2,
    orbitRadiusScene: 8.6,
    radiusScene: 0.68,
    orbitalPeriodDays: 4333,
    orbitalSpeedRadPerSec: 0.32,
    inclinationDeg: 1.3,
    colorHex: '#FDBA74',
    accentHex: '#D97706',
    surfaceTemp: '165 K (cloud tops)',
    diameterKm: '139,820 km',
    meanRadiusKm: 69911,
    massKg: 1.89813e27,
    massLabel: '1.898 × 10²⁷ kg (317.8 M⊕)',
    massRelativeEarth: 317.8,
    surfaceGravityMs2: 24.79,
    escapeVelocityKms: 59.5,
    orbitalVelocityKms: 13.07,
    wellDepthRatio: 0.72,
    summary:
      'The planetary heavyweight: 318 Earth masses carve a massive gravity well with a 59.5 km/s escape barrier that captures passing comets and moons.',
    funFact:
      'A 70 kg person weighs 177 kg-force above Jupiter’s cloud tops—and any probe escaping Jupiter needs over 5× Earth’s escape speed.',
    interiorLayers: [
      { name: 'Dilute Rocky/Icy Core', radiusPct: 16, state: 'Super-Compressed', colorHex: '#94A3B8', composition: 'Heavy elements & Rock' },
      { name: 'Metallic Hydrogen Sea', radiusPct: 62, state: 'Liquid Conducting H', colorHex: '#38BDF8', composition: 'Ionized liquid hydrogen' },
      { name: 'Molecular Hydrogen Envelope', radiusPct: 22, state: 'Supercritical Fluid/Gas', colorHex: '#FDBA74', composition: 'H₂, He & Ammonia bands' },
    ],
    atmosphereSummary: 'Deep turbulent hydrogen-helium atmosphere painted with ammonia storms.',
    atmosphereGases: [
      { gas: 'Molecular Hydrogen (H₂)', percent: 89.8, colorHex: '#FDBA74' },
      { gas: 'Helium (He)', percent: 10.2, colorHex: '#F59E0B' },
    ],
  },
  {
    id: 'saturn',
    name: 'Saturn',
    category: 'Gas Giant',
    distanceAu: 9.58,
    orbitRadiusScene: 11.4,
    radiusScene: 0.56,
    orbitalPeriodDays: 10759,
    orbitalSpeedRadPerSec: 0.22,
    inclinationDeg: 2.48,
    colorHex: '#FDE047',
    accentHex: '#CA8A04',
    hasRings: true,
    surfaceTemp: '134 K',
    diameterKm: '116,460 km',
    meanRadiusKm: 58232,
    massKg: 5.6834e26,
    massLabel: '5.68 × 10²⁶ kg (95.2 M⊕)',
    massRelativeEarth: 95.16,
    surfaceGravityMs2: 10.44,
    escapeVelocityKms: 35.5,
    orbitalVelocityKms: 9.68,
    wellDepthRatio: 0.60,
    summary:
      '95 Earth masses spread over a huge radius give Saturn mild 1.06 g cloud-top pull yet a deep 35.5 km/s escape funnel holding icy rings in orbit.',
    funFact:
      'Moons inside Saturn’s Roche Zone are stretched by tidal gradients in the well, feeding the gleaming ring particles.',
    interiorLayers: [
      { name: 'Silicate-Ice Core', radiusPct: 22, state: 'Dense Core', colorHex: '#CBD5E1', composition: 'Rock & Water Ice' },
      { name: 'Metallic Hydrogen Layer', radiusPct: 40, state: 'Conductive Fluid', colorHex: '#60A5FA', composition: 'Compressed Hydrogen' },
      { name: 'Molecular H₂ Outer Mantle', radiusPct: 38, state: 'Gas-Liquid Transition', colorHex: '#FDE047', composition: 'Hydrogen & Helium' },
    ],
    atmosphereSummary: 'Golden hazy hydrogen envelope swept by 1,800 km/h equatorial jet streams.',
    atmosphereGases: [
      { gas: 'Molecular Hydrogen (H₂)', percent: 96.3, colorHex: '#FDE047' },
      { gas: 'Helium (He)', percent: 3.3, colorHex: '#CA8A04' },
      { gas: 'Methane & Ammonia', percent: 0.4, colorHex: '#38BDF8' },
    ],
  },
  {
    id: 'uranus',
    name: 'Uranus',
    category: 'Ice Giant',
    distanceAu: 19.2,
    orbitRadiusScene: 13.8,
    radiusScene: 0.4,
    orbitalPeriodDays: 30687,
    orbitalSpeedRadPerSec: 0.14,
    inclinationDeg: 0.77,
    colorHex: '#67E8F9',
    accentHex: '#06B6D4',
    surfaceTemp: '76 K',
    diameterKm: '50,724 km',
    meanRadiusKm: 25362,
    massKg: 8.681e25,
    massLabel: '8.68 × 10²⁵ kg (14.5 M⊕)',
    massRelativeEarth: 14.54,
    surfaceGravityMs2: 8.87,
    escapeVelocityKms: 21.3,
    orbitalVelocityKms: 6.8,
    wellDepthRatio: 0.48,
    summary:
      'An ice giant tilted 98° on its side: nearly twice Earth’s escape speed (21.3 km/s), yet broad radius keeps cloud-top gravity slightly lighter than Earth.',
    funFact:
      'Beneath Uranus’s cyan methane haze lies a hot, high-pressure supercritical ocean of water, ammonia, and methane ices.',
    interiorLayers: [
      { name: 'Rocky Silicate Core', radiusPct: 20, state: 'Dense Core', colorHex: '#94A3B8', composition: 'Iron & Silicates' },
      { name: 'Ionic Ice Mantle', radiusPct: 60, state: 'Hot Fluid Ices', colorHex: '#06B6D4', composition: 'H₂O, NH₃ & CH₄' },
      { name: 'Hydrogen-Helium Atmosphere', radiusPct: 20, state: 'Cold Gas Layer', colorHex: '#A5F3FC', composition: 'H₂, He & Methane haze' },
    ],
    atmosphereSummary: 'Frigid hydrogen-helium sky tinted cyan by methane absorbing red sunlight.',
    atmosphereGases: [
      { gas: 'Molecular Hydrogen (H₂)', percent: 82.5, colorHex: '#67E8F9' },
      { gas: 'Helium (He)', percent: 15.2, colorHex: '#06B6D4' },
      { gas: 'Methane (CH₄)', percent: 2.3, colorHex: '#38BDF8' },
    ],
  },
  {
    id: 'neptune',
    name: 'Neptune',
    category: 'Ice Giant',
    distanceAu: 30.05,
    orbitRadiusScene: 16.0,
    radiusScene: 0.38,
    orbitalPeriodDays: 60190,
    orbitalSpeedRadPerSec: 0.1,
    inclinationDeg: 1.77,
    colorHex: '#60A5FA',
    accentHex: '#2563EB',
    surfaceTemp: '72 K',
    diameterKm: '49,244 km',
    meanRadiusKm: 24622,
    massKg: 1.02413e26,
    massLabel: '1.024 × 10²⁶ kg (17.1 M⊕)',
    massRelativeEarth: 17.15,
    surfaceGravityMs2: 11.15,
    escapeVelocityKms: 23.5,
    orbitalVelocityKms: 5.43,
    wellDepthRatio: 0.51,
    summary:
      'Slightly more massive and compact than Uranus, Neptune packs a 23.5 km/s escape barrier at the icy frontier 30 AU from the Sun.',
    funFact:
      'Neptune orbits the Sun at only 5.43 km/s, taking 165 Earth years to complete one wide turn of its helical vortex.',
    interiorLayers: [
      { name: 'Rocky Iron Core', radiusPct: 24, state: 'Compressed Rock', colorHex: '#94A3B8', composition: 'Iron, Nickel & Silicates' },
      { name: 'Superheated Ice Mantle', radiusPct: 58, state: 'Dense Fluid Ices', colorHex: '#2563EB', composition: 'Water, Ammonia & Methane' },
      { name: 'Deep Blue Gas Envelope', radiusPct: 18, state: 'Supersonic Gas', colorHex: '#60A5FA', composition: 'H₂, He & Methane storms' },
    ],
    atmosphereSummary: 'Dynamic deep-blue methane-hydrogen atmosphere driven by internal heat.',
    atmosphereGases: [
      { gas: 'Molecular Hydrogen (H₂)', percent: 80.0, colorHex: '#60A5FA' },
      { gas: 'Helium (He)', percent: 19.0, colorHex: '#3B82F6' },
      { gas: 'Methane (CH₄)', percent: 1.5, colorHex: '#38BDF8' },
    ],
  },
];

export function buildGravityWellProfileForStar(star: StarRecord): CelestialBodyInfo {
  const identity = resolveStarIdentity(star);
  const tempK = estimateStarTemperatureK(star);
  const lumSolar = estimateStarLuminositySolar(star);
  const starColor = bpRpToStarColor(star.bp_rp);
  const bpRp = star.bp_rp ?? 0.8;
  const isWhiteDwarf = star.abs_mag !== null && star.abs_mag > 9.5 && bpRp < 1.1;

  let massSolar = 1;
  let radiusSolar = 1;

  if (isWhiteDwarf) {
    massSolar = 0.68;
    radiusSolar = 0.011; // ~Earth radius ultra-dense degenerate remnant!
  } else {
    massSolar = Math.min(32, Math.max(0.12, Math.pow(lumSolar, 0.28)));
    radiusSolar = Math.min(
      140,
      Math.max(0.14, Math.sqrt(Math.max(0.0004, lumSolar)) * Math.pow(5778 / Math.max(2400, tempK), 2))
    );
  }

  const meanRadiusKm = Math.round(696340 * radiusSolar);
  const escapeVelocityKms = Number((617.7 * Math.sqrt(massSolar / radiusSolar)).toFixed(1));
  const surfaceGravityMs2 = Number((274.0 * (massSolar / (radiusSolar * radiusSolar))).toFixed(2));
  const massRelativeEarth = Math.round(333000 * massSolar);
  const wellDepthRatio = Math.min(
    0.99,
    Math.max(0.56, 0.54 + Math.log10(Math.max(20, escapeVelocityKms) / 20) * 0.22)
  );

  return {
    id: `star-${star.source_id}`,
    name: identity.properName,
    category: 'Catalog Star',
    distanceAu: (star.distance_pc ?? 50) * 206265,
    orbitRadiusScene: 0,
    radiusScene: 1.55,
    orbitalPeriodDays: 0,
    orbitalSpeedRadPerSec: 0,
    inclinationDeg: 0,
    colorHex: starColor,
    accentHex: isWhiteDwarf ? '#E879F9' : '#38BDF8',
    surfaceTemp: `${tempK.toLocaleString()} K (${identity.spectralClass})`,
    diameterKm: `${(meanRadiusKm * 2).toLocaleString()} km`,
    meanRadiusKm,
    massKg: massSolar * 1.98847e30,
    massLabel: `${massSolar.toFixed(2)} M☉ (${formatLuminositySolar(lumSolar)})`,
    massRelativeEarth,
    surfaceGravityMs2,
    escapeVelocityKms,
    orbitalVelocityKms: Number((Math.hypot(star.pm ?? 12, star.radial_velocity ?? 18)).toFixed(1)),
    wellDepthRatio,
    summary: isWhiteDwarf
      ? `Compact degenerate stellar core (${identity.catalogDesignation}) packing ~0.68 solar masses into an Earth-sized sphere with an extreme gravity well.`
      : `${identity.spectralClass}-Class Gaia star (${identity.agencies.join(' · ')}) bending spacetime proportionally to ${massSolar.toFixed(2)}× our Sun’s mass.`,
    funFact: isWhiteDwarf
      ? `Escaping a white dwarf surface requires ${escapeVelocityKms.toLocaleString()} km/s—over 1.7% the speed of light.`
      : `At this star’s photosphere, an object must accelerate to ${escapeVelocityKms.toLocaleString()} km/s to break completely free of its gravitational pull.`,
    interiorLayers: isWhiteDwarf
      ? [
          { name: 'Degenerate Carbon-Oxygen Core', radiusPct: 92, state: 'Electron-Degenerate Solid', colorHex: '#E879F9', composition: 'Carbon & Oxygen ions' },
          { name: 'Thin Helium-Hydrogen Skin', radiusPct: 8, state: 'Ultradense Gas Crust', colorHex: '#F8FAFC', composition: 'Helium & Hydrogen' },
        ]
      : [
          { name: 'Fusion Core', radiusPct: 24, state: 'Nuclear Plasma', colorHex: '#FFFBEB', composition: 'Helium & CNO / pp-chain' },
          { name: 'Radiative & Convective Envelope', radiusPct: 74, state: 'Ionized Plasma', colorHex: starColor, composition: 'Hydrogen & Helium' },
          { name: 'Photosphere', radiusPct: 2, state: `${tempK.toLocaleString()} K Surface`, colorHex: '#FFFFFF', composition: 'Blackbody radiating gas' },
        ],
    atmosphereSummary: isWhiteDwarf
      ? 'Paper-thin high-gravity hydrogen/helium atmosphere compressed centimeters thick.'
      : `Radiating ${identity.spectralClass}-class stellar photosphere indexed by ${identity.primaryAgency}.`,
    atmosphereGases: isWhiteDwarf
      ? [
          { gas: 'Helium (He)', percent: 72.0, colorHex: '#C084FC' },
          { gas: 'Hydrogen (H)', percent: 28.0, colorHex: '#38BDF8' },
        ]
      : [
          { gas: 'Hydrogen (H)', percent: 73.0, colorHex: starColor },
          { gas: 'Helium (He)', percent: 25.2, colorHex: '#F59E0B' },
          { gas: 'Heavy Elements (Metals)', percent: 1.8, colorHex: '#94A3B8' },
        ],
  };
}
