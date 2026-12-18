import type { ObservationBand, StarRecord } from '../types.ts';

export type ReticlePattern =
  | 'naked_eye'
  | 'jwst_hex'
  | 'chandra_wolter'
  | 'optical_spider'
  | 'gaia_astrometry'
  | 'fermi_grid'
  | 'array_interferometer';

export type TelescopeVantage = 'ground_earth' | 'space_leo' | 'space_l2' | 'space_heo';

export const EARTH_NAKED_EYE_MAG_LIMIT = 6.5;

export interface ActiveTelescopeSpec {
  id: string;
  shortName: string;
  name: string;
  agencies: string;
  vantage: TelescopeVantage;
  launchedYear: number | string;
  status: string;
  locationOrbit: string;
  aperture: string;
  wavelengthBand: string;
  defaultBand: ObservationBand;
  defaultFovDeg: number;
  limitingMagNumeric: number | null;
  limitingMagLabel: string;
  maxReachLabel: string;
  faintestKnownTarget: string;
  minZoomSceneDist: number;
  maxOpticalZoom: 1 | 2 | 4;
  minZoomDistanceLabel: string;
  angularResolution: string;
  fieldOfView: string;
  reticlePattern: ReticlePattern;
  accentColor: string;
  keyInstruments: string;
  summary: string;
}

export const ACTIVE_TELESCOPES: ActiveTelescopeSpec[] = [
  {
    id: 'earth_naked_eye',
    shortName: 'Earth Eye',
    name: 'Human Naked Eye (From Earth Ground)',
    agencies: 'Earth Dark-Sky Baseline',
    vantage: 'ground_earth',
    launchedYear: 'Baseline',
    status: 'Bortle 1–3 Ground Sky',
    locationOrbit: 'Earth Surface (Through Atmosphere)',
    aperture: '~7 mm dark-adapted pupil',
    wavelengthBand: 'Visible Optical (380 – 700 nm)',
    defaultBand: 'natural',
    defaultFovDeg: 62,
    limitingMagNumeric: 6.5,
    limitingMagLabel: '6.5 mag (Dark Ground Sky)',
    maxReachLabel: '~4,000 ly stars · 2.54M ly (M31)',
    faintestKnownTarget: 'Andromeda Galaxy (M31, integral mag 3.4)',
    minZoomSceneDist: 28,
    maxOpticalZoom: 1,
    minZoomDistanceLabel: '149.6M km Earth Orbit (1× Naked Eye Only)',
    angularResolution: '~60 arcsec (1 arcmin)',
    fieldOfView: '~120° peripheral · 60° focused',
    reticlePattern: 'naked_eye',
    accentColor: '#FFF4E0',
    keyInstruments: 'Human Retina (Rods & Cones)',
    summary:
      'What a human observer sees standing on Earth at night: roughly 6,000 bright stars down to 6.5 mag without optical magnification.',
  },
  {
    id: 'backyard_dob',
    shortName: '8" Backyard',
    name: '8-Inch Backyard / Amateur Reflector',
    agencies: 'Ground Amateur Optics',
    vantage: 'ground_earth',
    launchedYear: 'Classic Ground',
    status: 'Active Ground Telescope',
    locationOrbit: 'Earth Ground Backyard / Star Party',
    aperture: '0.20 m (200 mm) Newtonian Mirror',
    wavelengthBand: 'Visible Optical (400 – 700 nm)',
    defaultBand: 'natural',
    defaultFovDeg: 32,
    limitingMagNumeric: 14.2,
    limitingMagLabel: '14.2 mag (Earth Ground)',
    maxReachLabel: '~25M ly (Bright Galaxies)',
    faintestKnownTarget: 'Whirlpool Galaxy & faint globular cluster stars',
    minZoomSceneDist: 22,
    maxOpticalZoom: 2,
    minZoomDistanceLabel: '149.6M km Ground Horizon (Up to 2×)',
    angularResolution: '0.58 arcsec diffraction limit',
    fieldOfView: '~1.2° with 25mm eyepiece',
    reticlePattern: 'optical_spider',
    accentColor: '#94A3B8',
    keyInstruments: 'Visual Eyepiece / DSLR Prime Focus',
    summary:
      'Normal backyard ground telescope revealing faint white dwarfs and star clusters from Earth up to its amateur optical zoom stop.',
  },
  {
    id: 'jwst',
    shortName: 'JWST',
    name: 'James Webb Space Telescope',
    agencies: 'NASA · ESA · CSA',
    vantage: 'space_l2',
    launchedYear: 2021,
    status: 'Active at Sun-Earth L2',
    locationOrbit: 'Sun-Earth L2 (~1.5 million km)',
    aperture: '6.5 m (18 gold-coated beryllium hex segments)',
    wavelengthBand: 'Infrared (0.6 – 28.3 μm)',
    defaultBand: 'infrared',
    defaultFovDeg: 14,
    limitingMagNumeric: 34.0,
    limitingMagLabel: '34.0 AB mag (~100B× fainter than Earth eye)',
    maxReachLabel: '13.5+ Billion Light-Years',
    faintestKnownTarget: 'JADES-GS-z14-0 (290 Myr after Big Bang)',
    minZoomSceneDist: 16.5,
    maxOpticalZoom: 4,
    minZoomDistanceLabel: '16.5M km Sun-Shield Envelope (Sun-Earth L2)',
    angularResolution: '0.10 arcsec (at 2 μm)',
    fieldOfView: '2.2′ × 2.2′ (NIRCam)',
    reticlePattern: 'jwst_hex',
    accentColor: '#FBBF24',
    keyInstruments: 'NIRCam, NIRSpec, MIRI, FGS/NIRISS',
    summary:
      'Farthest-seeing infrared observatory at Sun-Earth L2; locked outside its 16.5M km thermal solar-shield corridor so optics never point inward toward the Sun.',
  },
  {
    id: 'chandra',
    shortName: 'Chandra',
    name: 'Chandra X-Ray Observatory',
    agencies: 'NASA (SAO)',
    vantage: 'space_heo',
    launchedYear: 1999,
    status: 'Active High-Earth Orbit',
    locationOrbit: 'Elliptical HEO (14,000 – 133,000 km)',
    aperture: '1.2 m (4 nested iridium Wolter Type-I mirrors)',
    wavelengthBand: 'High-Energy Coronal & UV Plasma',
    defaultBand: 'uv_nebula',
    defaultFovDeg: 20,
    limitingMagNumeric: 25.5,
    limitingMagLabel: '4×10⁻¹⁶ erg/cm²/s (~25.5 eq. mag)',
    maxReachLabel: '12.8 Billion Light-Years',
    faintestKnownTarget: 'UHZ1 distant quasar black hole (z ≈ 10.1)',
    minZoomSceneDist: 17.5,
    maxOpticalZoom: 4,
    minZoomDistanceLabel: '133,000 km HEO (45° Solar Keep-Out Stop)',
    angularResolution: '0.50 arcsec (Wolter Type-I)',
    fieldOfView: '30′ × 30′ (ACIS-I) / 17′ × 17′ (ACIS-S)',
    reticlePattern: 'chandra_wolter',
    accentColor: '#38BDF8',
    keyInstruments: 'ACIS, HRC, HETG, LETG',
    summary:
      'High-Earth-orbit deep-space observatory resolving super-heated plasma, white dwarf binaries, and distant active black holes beyond solar keep-out.',
  },
  {
    id: 'hubble',
    shortName: 'Hubble',
    name: 'Hubble Space Telescope (HST)',
    agencies: 'NASA · ESA',
    vantage: 'space_leo',
    launchedYear: 1990,
    status: 'Active Low-Earth Orbit',
    locationOrbit: '535 km Low-Earth Orbit',
    aperture: '2.4 m Ritchey-Chrétien primary mirror',
    wavelengthBand: 'UV · Optical · Near-IR (115 – 2500 nm)',
    defaultBand: 'uv_nebula',
    defaultFovDeg: 18,
    limitingMagNumeric: 31.5,
    limitingMagLabel: '31.5 AB mag (Ultra Deep Field)',
    maxReachLabel: '13.4 Billion Light-Years',
    faintestKnownTarget: 'Earendel single star (z=6.2) & GN-z11',
    minZoomSceneDist: 16.0,
    maxOpticalZoom: 4,
    minZoomDistanceLabel: '535 km LEO (50° Sun Avoidance Stop)',
    angularResolution: '0.04 – 0.05 arcsec (UV/Optical)',
    fieldOfView: '3.4′ × 3.4′ (ACS) / 2.7′ × 2.7′ (WFC3)',
    reticlePattern: 'optical_spider',
    accentColor: '#C084FC',
    keyInstruments: 'WFC3, ACS, COS, STIS',
    summary:
      'Iconic UV and optical observatory free of Earth’s atmosphere; tracks distant galaxies out to 13.4 billion light-years while respecting a 50° solar safety boundary.',
  },
  {
    id: 'astrosat',
    shortName: 'ISRO AstroSat',
    name: 'ISRO AstroSat + Devasthal 3.6m Optical',
    agencies: 'ISRO · ARIES · IIA · IUCAA',
    vantage: 'space_leo',
    launchedYear: 2015,
    status: 'Active Multi-Wavelength India',
    locationOrbit: '650 km Orbit + Devasthal 2,450 m & Hanle 4,500 m',
    aperture: 'Twin 0.38 m UVIT + LAXPC X-Ray + 3.6 m Ground Mirror',
    wavelengthBand: 'UV · Optical · Multi-Band Space & India Ground',
    defaultBand: 'uv_nebula',
    defaultFovDeg: 22,
    limitingMagNumeric: 24.5,
    limitingMagLabel: '24.5 AB mag (UVIT / 3.6m DOT)',
    maxReachLabel: '10.0+ Billion Light-Years',
    faintestKnownTarget: 'AUDFs01 extreme-UV galaxy (z=1.42, 9.3B ly)',
    minZoomSceneDist: 17.0,
    maxOpticalZoom: 4,
    minZoomDistanceLabel: '650 km LEO / 2,450 m Devasthal Range Limit',
    angularResolution: '1.4 arcsec UVIT · 0.6 arcsec DOT',
    fieldOfView: '28′ circular (UVIT) · 10′ (DOT)',
    reticlePattern: 'optical_spider',
    accentColor: '#A855F7',
    keyInstruments: 'UVIT, SXT, LAXPC, CZTI, 3.6m DOT TANSPEC',
    summary:
      'India’s ISRO multi-wavelength space observatory & Himalayan ground telescopes tracking UV white dwarfs and ancient clusters beyond Earth-sun range.',
  },
  {
    id: 'keck',
    shortName: 'Keck I & II',
    name: 'W. M. Keck Observatory',
    agencies: 'NASA · Caltech · Univ. of California',
    vantage: 'ground_earth',
    launchedYear: 1993,
    status: 'Active on Maunakea (4,145 m)',
    locationOrbit: 'Maunakea Summit, Hawaiʻi (Earth Ground)',
    aperture: 'Twin 10.0 m (36 hexagonal segments each)',
    wavelengthBand: 'Optical & Near-IR Adaptive Optics (0.3 – 5 μm)',
    defaultBand: 'infrared',
    defaultFovDeg: 16,
    limitingMagNumeric: 27.5,
    limitingMagLabel: '27.5 V/K mag (Earth Ground AO)',
    maxReachLabel: '13.0 Billion Light-Years',
    faintestKnownTarget: 'Galactic Center S-stars & high-z Lyman emitters',
    minZoomSceneDist: 15.5,
    maxOpticalZoom: 4,
    minZoomDistanceLabel: '149.6M km Maunakea Ground Distance Stop',
    angularResolution: '0.04 arcsec (Laser Guide Star AO)',
    fieldOfView: '20′ × 20′ (DEIMOS) / 40″ Narrow AO',
    reticlePattern: 'jwst_hex',
    accentColor: '#FB923C',
    keyInstruments: 'HIRES, OSIRIS, NIRC2, KCWI',
    summary:
      'NASA/Caltech twin 10 m ground mirrors shooting sodium laser stars into the sky to cancel atmospheric blur at Maunakea’s deep-sky distance limit.',
  },
  {
    id: 'vlt_alma',
    shortName: 'ESO VLT/ALMA',
    name: 'ESO Very Large Telescope & ALMA',
    agencies: 'ESO · NSF · NAOJ',
    vantage: 'ground_earth',
    launchedYear: 1998,
    status: 'Active in Atacama Desert, Chile',
    locationOrbit: 'Paranal (2,635 m) & Chajnantor (5,058 m)',
    aperture: '4 × 8.2 m Optical + 66 × 12 m Radio Interferometers',
    wavelengthBand: 'Optical · IR · Sub-mm Radio (0.3 μm – 3.6 mm)',
    defaultBand: 'radio',
    defaultFovDeg: 18,
    limitingMagNumeric: 29.0,
    limitingMagLabel: '29.0 V mag (Atacama Ground)',
    maxReachLabel: '13.2 Billion Light-Years',
    faintestKnownTarget: 'Protoplanetary rings (HL Tau) & ionized [O III] z=9 galaxies',
    minZoomSceneDist: 15.5,
    maxOpticalZoom: 4,
    minZoomDistanceLabel: '149.6M km Atacama Array Baseline Limit',
    angularResolution: '0.002 arcsec (VLTI) / 0.01 arcsec (ALMA)',
    fieldOfView: '6.8′ × 6.8′',
    reticlePattern: 'array_interferometer',
    accentColor: '#34D399',
    keyInstruments: 'ESPRESSO, GRAVITY, MUSE, SPHERE, ALMA Bands',
    summary:
      'High-altitude Chilean observatory uniting optical interferometers and millimeter radio dishes, stopping safely outside inner solar glow.',
  },
  {
    id: 'eht_fast',
    shortName: 'EHT / FAST',
    name: 'Event Horizon Telescope (IP-VLBI) & FAST Radio',
    agencies: 'EHT Collaboration · NAOC · NSF',
    vantage: 'ground_earth',
    launchedYear: 2016,
    status: 'Active Earth-Sized Radio Array',
    locationOrbit: 'Global IP-Synced Baseline (Atacama to South Pole)',
    aperture: 'Earth-Diameter ~12,742 km VLBI + 500 m FAST Dish',
    wavelengthBand: 'Radio / Millimeter (1.3 mm · 230 GHz & L-Band)',
    defaultBand: 'radio',
    defaultFovDeg: 15,
    limitingMagNumeric: 28.0,
    limitingMagLabel: '20 micro-arcsec VLBI · μJy Radio Sensitivity',
    maxReachLabel: '55M ly Horizon · 11.5B ly FRBs',
    faintestKnownTarget: 'M87* & Sgr A* Black Hole Shadows + Distant Pulsars',
    minZoomSceneDist: 16.5,
    maxOpticalZoom: 4,
    minZoomDistanceLabel: '12,742 km Earth-Diameter IP-VLBI Baseline Stop',
    angularResolution: '0.00002 arcsec (Highest resolution in astronomy)',
    fieldOfView: '~120 micro-arcsec VLBI core',
    reticlePattern: 'array_interferometer',
    accentColor: '#2DD4BF',
    keyInstruments: 'Atomic Hydrogen-Maser Clocks, Correlators, 500m Dish',
    summary:
      'Links atomic-clock-synchronized IP radio dishes across Earth into a planet-sized array resolving distant black hole shadows and millisecond pulsars.',
  },
  {
    id: 'rubin',
    shortName: 'Vera Rubin',
    name: 'Vera C. Rubin Observatory (LSST)',
    agencies: 'NSF · US DOE · NOIRLab',
    vantage: 'ground_earth',
    launchedYear: 2025,
    status: 'Commissioning in Chile',
    locationOrbit: 'Cerro Pachón, Chile (2,682 m Earth Ground)',
    aperture: '8.4 m Simonyi Survey Telescope + 3.2-Gigapixel Camera',
    wavelengthBand: 'Optical-IR u g r i z y (320 – 1050 nm)',
    defaultBand: 'natural',
    defaultFovDeg: 36,
    limitingMagNumeric: 27.5,
    limitingMagLabel: '24.5 single visit · 27.5 mag (10-yr stack)',
    maxReachLabel: '12.0+ Billion Light-Years',
    faintestKnownTarget: '20 Billion Galaxies & Near-Earth Asteroids',
    minZoomSceneDist: 18.0,
    maxOpticalZoom: 2,
    minZoomDistanceLabel: '149.6M km Ground Wide-Survey Distance Stop',
    angularResolution: '0.20 arcsec per pixel',
    fieldOfView: '3.5° wide-field circular (9.6 sq deg)',
    reticlePattern: 'gaia_astrometry',
    accentColor: '#60A5FA',
    keyInstruments: '3,200 Megapixel LSST Camera',
    summary:
      'Photographs the Southern sky every few nights with a 3.2-Gigapixel camera from Earth ground orbit.',
  },
  {
    id: 'palomar',
    shortName: 'Palomar 200"',
    name: 'Palomar 200-Inch Hale Telescope',
    agencies: 'Caltech · JPL (Historic Ground Giant)',
    vantage: 'ground_earth',
    launchedYear: 1949,
    status: 'Active Historic Observatory',
    locationOrbit: 'Palomar Mountain, California (1,712 m)',
    aperture: '5.08 m (200-inch) Pyrex Honeycomb Mirror',
    wavelengthBand: 'Optical & Near-IR (350 – 2500 nm)',
    defaultBand: 'natural',
    defaultFovDeg: 22,
    limitingMagNumeric: 24.5,
    limitingMagLabel: '24.5 V mag (Earth Ground)',
    maxReachLabel: '~8.0 Billion Light-Years',
    faintestKnownTarget: '3C 273 First Quasar Discovered (2.4B ly)',
    minZoomSceneDist: 17.5,
    maxOpticalZoom: 4,
    minZoomDistanceLabel: '149.6M km Palomar Mountain Ground Stop',
    angularResolution: '0.30 arcsec (Adaptive Optics)',
    fieldOfView: '15′ × 15′ (LFC / WaSP)',
    reticlePattern: 'optical_spider',
    accentColor: '#F472B6',
    keyInstruments: 'DBSP Spectrograph, PALM-3000 AO, Cosmic Web Imager',
    summary:
      'Legendary glass eye on Earth that proved quasars lie billions of light-years away within its 200-inch mountain optical envelope.',
  },
  {
    id: 'gaia',
    shortName: 'ESA Gaia',
    name: 'ESA Gaia Astrometric Observatory',
    agencies: 'ESA',
    vantage: 'space_l2',
    launchedYear: 2013,
    status: 'Active Full-Sky Survey at L2',
    locationOrbit: 'Sun-Earth L2 (~1.5 million km)',
    aperture: '2 × (1.45 m × 0.50 m) rectangular SiC mirrors',
    wavelengthBand: 'Optical G-Band (330 – 1050 nm)',
    defaultBand: 'natural',
    defaultFovDeg: 38,
    limitingMagNumeric: 21.0,
    limitingMagLabel: '21.0 G mag (Full-Sky Catalog Depth)',
    maxReachLabel: '300k ly Parallax · 10B+ ly Quasars',
    faintestKnownTarget: '2 Billion Milky Way Stars + Quasar Reference Frame',
    minZoomSceneDist: 18.0,
    maxOpticalZoom: 2,
    minZoomDistanceLabel: '1.5M km L2 Orbit (45° Solar Spin-Axis Stop)',
    angularResolution: '20 micro-arcsec parallax precision',
    fieldOfView: '0.7° × 0.7° dual telescopes (106.5° apart)',
    reticlePattern: 'gaia_astrometry',
    accentColor: '#38BDF8',
    keyInstruments: '106-CCD Astrometric Array, BP/RP Photometer, RVS',
    summary:
      'ESA’s billion-pixel surveyor at L2 spinning at a fixed 45° solar angle to chart stars cleanly without ever looking toward the Sun.',
  },
  {
    id: 'xrism',
    shortName: 'XRISM / Fermi',
    name: 'XRISM X-Ray & Fermi Gamma Observatories',
    agencies: 'NASA · JAXA · ESA · US DOE',
    vantage: 'space_leo',
    launchedYear: 2023,
    status: 'Active High-Energy Fleet',
    locationOrbit: '535–550 km Low-Earth Orbit',
    aperture: 'X-Ray Foil Mirrors + LAT Pair-Conversion Silicon Tracker',
    wavelengthBand: 'High-Energy Plasma & Gamma Burst Band',
    defaultBand: 'uv_nebula',
    defaultFovDeg: 24,
    limitingMagNumeric: 23.0,
    limitingMagLabel: '5 eV Resolution · 3×10⁻⁹ ph/cm²/s',
    maxReachLabel: '12.5 Billion Light-Years',
    faintestKnownTarget: 'Distant Gamma-Ray Bursts & Galaxy Cluster Plasma',
    minZoomSceneDist: 17.5,
    maxOpticalZoom: 4,
    minZoomDistanceLabel: '550 km LEO High-Energy Corridor Stop',
    angularResolution: '1.3 arcmin · 0.15° Gamma',
    fieldOfView: '38′ Xtend · 2.4 sr All-Sky LAT',
    reticlePattern: 'fermi_grid',
    accentColor: '#818CF8',
    keyInstruments: 'Resolve Microcalorimeter, Xtend, LAT, GBM',
    summary:
      'High-energy space fleet tracking the hottest plasma winds, supernova shockwaves, pulsar flashes, and gamma-ray bursts across billions of light-years.',
  },
  {
    id: 'tess',
    shortName: 'NASA TESS',
    name: 'Transiting Exoplanet Survey Satellite',
    agencies: 'NASA (MIT)',
    vantage: 'space_heo',
    launchedYear: 2018,
    status: 'Active Exoplanet Hunter',
    locationOrbit: 'Elliptical 13.7-day Lunar-Resonant Orbit',
    aperture: '4 × 10.5 cm wide-field 7-element refractive lenses',
    wavelengthBand: 'Red-Optical Passband (600 – 1000 nm)',
    defaultBand: 'natural',
    defaultFovDeg: 46,
    limitingMagNumeric: 16.0,
    limitingMagLabel: '16.0 TESS mag (Transit Survey)',
    maxReachLabel: '~1,500 Light-Years (Exoplanet Neighborhood)',
    faintestKnownTarget: 'Earth-sized & temperate worlds around nearby M/G stars',
    minZoomSceneDist: 20.0,
    maxOpticalZoom: 2,
    minZoomDistanceLabel: '373,000 km Lunar-Resonant Orbit (Wide 2× Cap)',
    angularResolution: '21 arcsec per pixel',
    fieldOfView: '24° × 96° instantaneous strip',
    reticlePattern: 'gaia_astrometry',
    accentColor: '#FACC15',
    keyInstruments: '4 Wide-Field CCD Cameras (16.8 MP each)',
    summary:
      'Stares at bright nearby stars from high lunar-resonant orbit to catch tiny exoplanet transit dips like Kepler-186f and TRAPPIST-1e.',
  },
];

export function evaluateTelescopeVisibility(
  telescope: ActiveTelescopeSpec,
  star: StarRecord | null,
  magLimitOverride?: number | null
): { visible: boolean; headline: string; detail: string; earthVisible: boolean } {
  const effectiveLimit = magLimitOverride ?? telescope.limitingMagNumeric;
  if (!star) {
    return {
      visible: true,
      earthVisible: true,
      headline: `Depth: ${telescope.limitingMagLabel}`,
      detail: 'Click any star to compare Earth naked-eye visibility (6.5 mag) vs this telescope.',
    };
  }
  const gMag = star.phot_g_mean_mag;
  if (gMag === null || !Number.isFinite(gMag)) {
    return {
      visible: true,
      earthVisible: false,
      headline: `Observable (${telescope.shortName})`,
      detail: 'Magnitude unlisted; target lies inside instrument bandpass.',
    };
  }
  const earthVisible = gMag <= EARTH_NAKED_EYE_MAG_LIMIT;
  if (effectiveLimit === null) {
    return {
      visible: true,
      earthVisible,
      headline: earthVisible ? 'Visible to Earth Eye & Scope' : 'Needs Telescope Optics',
      detail: `Star G=${gMag.toFixed(2)} mag vs Earth naked eye (≤6.5 mag).`,
    };
  }
  const margin = effectiveLimit - gMag;
  const visible = margin >= 0;
  return {
    visible,
    earthVisible,
    headline: visible
      ? earthVisible
        ? `Visible to Earth Eye & ${telescope.shortName}`
        : `Captured by ${telescope.shortName} (+${margin.toFixed(1)} mag margin)`
      : `Too dim for limit (${Math.abs(margin).toFixed(1)} mag fainter)`,
    detail: earthVisible
      ? `Bright enough from Earth’s ground (G=${gMag.toFixed(2)} ≤ 6.5 mag); ${telescope.shortName} adds ${telescope.angularResolution} resolution.`
      : `Invisible to Earth’s naked eye (G=${gMag.toFixed(2)} > 6.5 mag), requiring ${telescope.shortName} (${effectiveLimit.toFixed(1)} mag limit).`,
  };
}
