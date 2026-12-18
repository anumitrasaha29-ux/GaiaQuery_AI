export interface ConstellationNode {
  raOffsetDeg: number;
  decOffsetDeg: number;
  mag: number;
  color: string;
  label?: string;
}

export interface CelestialFormation {
  id: string;
  name: string;
  subtitle: string;
  kind: 'constellation' | 'celestial_being';
  culture: string;
  raDeg: number;
  decDeg: number;
  distancePc: number;
  colorHex: string;
  accentHex: string;
  mythShort: string;
  scienceTip: string;
  nodes: ConstellationNode[];
  edges: Array<[number, number]>;
}

export const CELESTIAL_FORMATIONS: CelestialFormation[] = [
  {
    id: 'orion',
    name: 'Orion',
    subtitle: 'The Great Hunter',
    kind: 'constellation',
    culture: 'Ancient Greek & Mesopotamian',
    raDeg: 83.82,
    decDeg: -5.39,
    distancePc: 48,
    colorHex: '#38BDF8',
    accentHex: '#FB923C',
    mythShort:
      'In Greek legend, Orion was a mighty giant hunter placed among the stars beside his hunting dogs. His famous three-star belt points toward Sirius, the brightest star in Earth’s night sky.',
    scienceTip:
      'Below Orion’s Belt sits the Orion Nebula (M42), a glowing purple-pink stellar nursery where thousands of hot young blue O and B stars are forming.',
    nodes: [
      { raOffsetDeg: -4.5, decOffsetDeg: 7.5, mag: 0.5, color: '#FB923C', label: 'Betelgeuse' },
      { raOffsetDeg: 4.2, decOffsetDeg: 6.2, mag: 1.6, color: '#BAE6FD', label: 'Bellatrix' },
      { raOffsetDeg: -1.4, decOffsetDeg: 0.4, mag: 1.7, color: '#38BDF8', label: 'Alnitak' },
      { raOffsetDeg: 0.0, decOffsetDeg: 0.0, mag: 1.7, color: '#60A5FA', label: 'Alnilam' },
      { raOffsetDeg: 1.4, decOffsetDeg: -0.4, mag: 2.2, color: '#93C5FD', label: 'Mintaka' },
      { raOffsetDeg: -3.5, decOffsetDeg: -8.2, mag: 2.1, color: '#7DD3FC', label: 'Saiph' },
      { raOffsetDeg: 4.8, decOffsetDeg: -7.8, mag: 0.1, color: '#38BDF8', label: 'Rigel' },
    ],
    edges: [
      [0, 1],
      [0, 2],
      [1, 4],
      [2, 3],
      [3, 4],
      [2, 5],
      [4, 6],
      [5, 6],
    ],
  },
  {
    id: 'pleiades',
    name: 'Pleiades (M45)',
    subtitle: 'The Seven Sisters',
    kind: 'constellation',
    culture: 'Greek, Māori (Matariki) & Japanese (Subaru)',
    raDeg: 56.75,
    decDeg: 24.12,
    distancePc: 42,
    colorHex: '#A855F7',
    accentHex: '#BAE6FD',
    mythShort:
      'Known worldwide as the Seven Sisters or Matariki, these stars represent seven celestial sisters pursued across the sky. Many ancient cultures used their seasonal rising to mark harvest and navigation calendars.',
    scienceTip:
      'The Pleiades is an open cluster of hot blue B-type sibling stars born together ~100 million years ago, wrapped in wispy blue reflection dust.',
    nodes: [
      { raOffsetDeg: 0.0, decOffsetDeg: 0.0, mag: 2.9, color: '#38BDF8', label: 'Alcyone' },
      { raOffsetDeg: -1.8, decOffsetDeg: 1.2, mag: 3.7, color: '#BAE6FD', label: 'Electra' },
      { raOffsetDeg: -1.2, decOffsetDeg: 2.4, mag: 3.9, color: '#A855F7', label: 'Maia' },
      { raOffsetDeg: 0.6, decOffsetDeg: 2.1, mag: 4.3, color: '#93C5FD', label: 'Taygeta' },
      { raOffsetDeg: 1.9, decOffsetDeg: -0.6, mag: 3.6, color: '#FFF4E0', label: 'Atlas' },
      { raOffsetDeg: 2.2, decOffsetDeg: 0.4, mag: 5.0, color: '#FDE68A', label: 'Pleione' },
      { raOffsetDeg: -0.8, decOffsetDeg: -1.3, mag: 4.1, color: '#60A5FA', label: 'Merope' },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 4],
      [4, 5],
      [0, 6],
    ],
  },
  {
    id: 'cassiopeia',
    name: 'Cassiopeia',
    subtitle: 'The Starlit Queen',
    kind: 'constellation',
    culture: 'Greek & Arctic Sky Lore',
    raDeg: 14.2,
    decDeg: 60.2,
    distancePc: 46,
    colorHex: '#FFF4E0',
    accentHex: '#A855F7',
    mythShort:
      'Forming a bright zigzag “W” near the North Star, Cassiopeia was a proud queen seated on a celestial throne. Sailors relied on her easy-to-spot W shape whenever clouds hid the Big Dipper.',
    scienceTip:
      'Because Cassiopeia lies inside the plane of the Milky Way, scanning across its W reveals rich star clusters and supernova remnants.',
    nodes: [
      { raOffsetDeg: -8.0, decOffsetDeg: 2.2, mag: 2.3, color: '#FFF4E0', label: 'Caph' },
      { raOffsetDeg: -3.5, decOffsetDeg: -2.0, mag: 2.2, color: '#FB923C', label: 'Schedar' },
      { raOffsetDeg: 0.5, decOffsetDeg: 1.8, mag: 2.1, color: '#38BDF8', label: 'Navi' },
      { raOffsetDeg: 4.5, decOffsetDeg: -1.9, mag: 2.7, color: '#E0F2FE', label: 'Ruchbah' },
      { raOffsetDeg: 8.5, decOffsetDeg: 2.4, mag: 3.3, color: '#A855F7', label: 'Segin' },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  {
    id: 'cygnus',
    name: 'Cygnus',
    subtitle: 'The Cosmic Swan',
    kind: 'constellation',
    culture: 'Greek & Celtic Astronomy',
    raDeg: 306.5,
    decDeg: 42.0,
    distancePc: 44,
    colorHex: '#60A5FA',
    accentHex: '#F472B6',
    mythShort:
      'Cygnus glides wing-spread straight down the glowing river of the Milky Way. Also nicknamed the Northern Cross, its tail star Deneb forms one corner of the bright Summer Triangle.',
    scienceTip:
      'Cygnus hosts Cygnus X-1, the first cosmic source widely confirmed to be a black hole feeding on a nearby blue supergiant companion.',
    nodes: [
      { raOffsetDeg: 0.0, decOffsetDeg: 6.5, mag: 1.25, color: '#FFF4E0', label: 'Deneb' },
      { raOffsetDeg: 0.0, decOffsetDeg: 0.0, mag: 2.2, color: '#FDE68A', label: 'Sadr' },
      { raOffsetDeg: 0.0, decOffsetDeg: -9.0, mag: 3.0, color: '#FB923C', label: 'Albireo' },
      { raOffsetDeg: -8.5, decOffsetDeg: 1.2, mag: 2.9, color: '#38BDF8', label: 'Delta Cyg' },
      { raOffsetDeg: 8.5, decOffsetDeg: -1.2, mag: 2.5, color: '#FB923C', label: 'Gienah' },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
    ],
  },
  {
    id: 'scorpius',
    name: 'Scorpius',
    subtitle: 'The Celestial Scorpion',
    kind: 'constellation',
    culture: 'Polynesian (Maui’s Fishhook) & Greek',
    raDeg: 247.4,
    decDeg: -26.4,
    distancePc: 45,
    colorHex: '#FB923C',
    accentHex: '#F43F5E',
    mythShort:
      'Polynesian navigators called this sweeping curve Maui’s Fishhook, used to pull islands up from the ocean floor. In Greek tales, it rises on the opposite side of the sky from Orion.',
    scienceTip:
      'Its glowing red heart, Antares, is a colossal red supergiant hundreds of times wider than our Sun, near the Milky Way galactic center.',
    nodes: [
      { raOffsetDeg: -5.5, decOffsetDeg: 4.5, mag: 2.3, color: '#38BDF8', label: 'Dschubba' },
      { raOffsetDeg: 0.0, decOffsetDeg: 1.0, mag: 1.0, color: '#FB923C', label: 'Antares' },
      { raOffsetDeg: 3.8, decOffsetDeg: -4.2, mag: 2.3, color: '#FDE68A', label: 'Larawag' },
      { raOffsetDeg: 6.2, decOffsetDeg: -8.5, mag: 1.9, color: '#FFF4E0', label: 'Sargas' },
      { raOffsetDeg: 9.2, decOffsetDeg: -6.8, mag: 1.6, color: '#38BDF8', label: 'Shaula' },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  {
    id: 'lyra',
    name: 'Lyra',
    subtitle: 'The Golden Harp',
    kind: 'constellation',
    culture: 'Ancient Greek & Persian',
    raDeg: 279.2,
    decDeg: 38.8,
    distancePc: 36,
    colorHex: '#A855F7',
    accentHex: '#FFF4E0',
    mythShort:
      'Lyra represents the enchanted golden harp of Orpheus, whose music could calm storms and move stones. Its jewel star Vega shines brilliantly overhead on summer nights.',
    scienceTip:
      'Vega sits just ~7.7 parsecs from Earth and serves as astronomy’s classic brightness calibration star (magnitude ~0.0), alongside the Ring Nebula (M57).',
    nodes: [
      { raOffsetDeg: 0.0, decOffsetDeg: 3.5, mag: 0.03, color: '#E0F2FE', label: 'Vega' },
      { raOffsetDeg: 2.2, decOffsetDeg: 0.8, mag: 4.3, color: '#A855F7', label: 'Zeta Lyr' },
      { raOffsetDeg: 2.6, decOffsetDeg: -3.2, mag: 3.5, color: '#BAE6FD', label: 'Sheliak' },
      { raOffsetDeg: -1.5, decOffsetDeg: -3.6, mag: 3.2, color: '#FFF4E0', label: 'Sulafat' },
      { raOffsetDeg: -1.8, decOffsetDeg: 0.4, mag: 4.5, color: '#FDE68A', label: 'Delta Lyr' },
    ],
    edges: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [4, 1],
    ],
  },
  {
    id: 'sentinel-being',
    name: 'Aetheris Voyager',
    subtitle: 'Interstellar Celestial Explorer',
    kind: 'celestial_being',
    culture: 'Modern Spacefaring Lore',
    raDeg: 165.0,
    decDeg: 18.0,
    distancePc: 28,
    colorHex: '#38BDF8',
    accentHex: '#A855F7',
    mythShort:
      'Inspired by real star-mapping probes like ESA Gaia and Voyager, this luminous celestial sentinel sweeps across interstellar space collecting ancient starlight.',
    scienceTip:
      'Real spacecraft at the Sun-Earth L2 point measure stellar angles down to millionths of an arcsecond to map our 3D Milky Way.',
    nodes: [],
    edges: [],
  },
  {
    id: 'nebula-spirit',
    name: 'Astral Nebula Spirit',
    subtitle: 'Cosmic Dust & Starlight Entity',
    kind: 'celestial_being',
    culture: 'Astrophysics Imagination',
    raDeg: 35.0,
    decDeg: -22.0,
    distancePc: 32,
    colorHex: '#A855F7',
    accentHex: '#FB923C',
    mythShort:
      'Shaped like a spinning cosmic guardian of purple plasma, cream starlight, and orange dust, this celestial entity celebrates how dying stars seed space with elements for new planets.',
    scienceTip:
      'Every carbon atom in our bodies and iron atom in Earth’s core was forged inside ancient stars and scattered across space by stellar winds.',
    nodes: [],
    edges: [],
  },
];
