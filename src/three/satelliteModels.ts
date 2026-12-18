import * as THREE from 'three';
import { AGENCY_COLORS, type SpaceSatelliteInfo } from '../data/satellites.ts';

type Disposable = { dispose: () => void };

/**
 * Builds a composite 3-to-8 part procedural 3D satellite group with varied PBR
 * roughness/metalness so each spacecraft has an authentic recognizable silhouette.
 */
export function createProceduralSatelliteMesh(
  sat: SpaceSatelliteInfo,
  disposables: Disposable[]
): THREE.Group {
  const root = new THREE.Group();

  const goldFoilMat = new THREE.MeshStandardMaterial({
    color: '#F59E0B',
    metalness: 0.88,
    roughness: 0.24,
  });
  const silverHullMat = new THREE.MeshStandardMaterial({
    color: '#E2E8F0',
    metalness: 0.85,
    roughness: 0.22,
  });
  const solarPanelMat = new THREE.MeshStandardMaterial({
    color: '#1D4ED8',
    emissive: '#0C4A6E',
    emissiveIntensity: 0.55,
    metalness: 0.52,
    roughness: 0.34,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: sat.colorHex,
    emissive: sat.colorHex,
    emissiveIntensity: 0.45,
    metalness: 0.4,
    roughness: 0.42,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: '#1E293B',
    metalness: 0.45,
    roughness: 0.65,
  });

  disposables.push(goldFoilMat, silverHullMat, solarPanelMat, accentMat, darkMat);

  const scale = sat.parentBodyId === 'sun' ? 0.46 : 0.22;

  switch (sat.archetype) {
    case 'telescope_shield': {
      // Multi-layer kite sunshield + gold segmented primary mirror + secondary tripod
      const shieldShape = new THREE.Shape();
      shieldShape.moveTo(0, 1.35);
      shieldShape.lineTo(0.82, 0);
      shieldShape.lineTo(0, -1.15);
      shieldShape.lineTo(-0.82, 0);
      shieldShape.closePath();
      const shieldGeo = new THREE.ExtrudeGeometry(shieldShape, {
        depth: 0.08,
        bevelEnabled: false,
      });
      shieldGeo.rotateX(Math.PI / 2);
      const shield = new THREE.Mesh(shieldGeo, silverHullMat);
      shield.position.y = -0.12;

      const mirrorGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.08, 6);
      const mirror = new THREE.Mesh(mirrorGeo, goldFoilMat);
      mirror.rotation.x = Math.PI / 2;
      mirror.position.set(0, 0.32, 0.08);

      const boomGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.62, 8);
      const boom = new THREE.Mesh(boomGeo, darkMat);
      boom.rotation.x = Math.PI / 2.2;
      boom.position.set(0, 0.36, 0.36);

      const busGeo = new THREE.BoxGeometry(0.4, 0.22, 0.4);
      const bus = new THREE.Mesh(busGeo, darkMat);
      bus.position.y = -0.24;

      root.add(shield, mirror, boom, bus);
      disposables.push(shieldGeo, mirrorGeo, boomGeo, busGeo);
      break;
    }

    case 'station_truss': {
      // Long integrated truss + pressurized cylinder core + 4 solar wing arrays
      const trussGeo = new THREE.BoxGeometry(2.3, 0.1, 0.1);
      const truss = new THREE.Mesh(trussGeo, silverHullMat);

      const moduleGeo = new THREE.CylinderGeometry(0.16, 0.16, 1.15, 14);
      const coreMod = new THREE.Mesh(moduleGeo, silverHullMat);
      coreMod.rotation.x = Math.PI / 2;

      const wingGeo = new THREE.BoxGeometry(0.32, 0.03, 1.35);
      const wingOffsets = [-0.95, -0.58, 0.58, 0.95];
      wingOffsets.forEach((ox) => {
        const wing = new THREE.Mesh(wingGeo, solarPanelMat);
        wing.position.set(ox, 0, 0);
        root.add(wing);
      });

      const nodeGeo = new THREE.SphereGeometry(0.2, 12, 12);
      const node = new THREE.Mesh(nodeGeo, accentMat);
      root.add(truss, coreMod, node);
      disposables.push(trussGeo, moduleGeo, wingGeo, nodeGeo);
      break;
    }

    case 'dish_probe': {
      // Parabolic high-gain dish + octagonal foil bus + RTG/magnetometer boom
      const dishGeo = new THREE.CylinderGeometry(0.58, 0.12, 0.22, 18, 1, true);
      const dish = new THREE.Mesh(dishGeo, silverHullMat);
      dish.position.y = 0.28;

      const busGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.34, 8);
      const bus = new THREE.Mesh(busGeo, goldFoilMat);

      const boomGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.35, 8);
      const boom = new THREE.Mesh(boomGeo, darkMat);
      boom.rotation.z = Math.PI / 2;
      boom.position.set(0.68, -0.05, 0);

      const feedGeo = new THREE.SphereGeometry(0.09, 10, 10);
      const feed = new THREE.Mesh(feedGeo, accentMat);
      feed.position.y = 0.44;

      root.add(dish, bus, boom, feed);
      disposables.push(dishGeo, busGeo, boomGeo, feedGeo);
      break;
    }

    case 'starlink_flat': {
      // Flat rectangular chassis + single long folded-out solar array wing + phased-array underside
      const chassisGeo = new THREE.BoxGeometry(0.75, 0.08, 0.48);
      const chassis = new THREE.Mesh(chassisGeo, silverHullMat);

      const wingGeo = new THREE.BoxGeometry(1.45, 0.03, 0.42);
      const wing = new THREE.Mesh(wingGeo, solarPanelMat);
      wing.position.set(1.05, 0.12, 0);
      wing.rotation.z = 0.18;

      const antennaGeo = new THREE.BoxGeometry(0.55, 0.04, 0.32);
      const antenna = new THREE.Mesh(antennaGeo, darkMat);
      antenna.position.y = -0.06;

      root.add(chassis, wing, antenna);
      disposables.push(chassisGeo, wingGeo, antennaGeo);
      break;
    }

    case 'capsule': {
      // Conical crew/orbital capsule + cylindrical solar trunk + docking nose
      const coneGeo = new THREE.CylinderGeometry(0.16, 0.38, 0.56, 16);
      const cone = new THREE.Mesh(coneGeo, silverHullMat);
      cone.position.y = 0.32;

      const trunkGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.48, 16);
      const trunk = new THREE.Mesh(trunkGeo, darkMat);
      trunk.position.y = -0.2;

      const solarBandGeo = new THREE.CylinderGeometry(0.4, 0.4, 0.38, 16, 1, true, 0, Math.PI);
      const solarBand = new THREE.Mesh(solarBandGeo, solarPanelMat);
      solarBand.position.y = -0.2;

      const finGeo = new THREE.BoxGeometry(0.95, 0.18, 0.04);
      const fin = new THREE.Mesh(finGeo, accentMat);
      fin.position.y = -0.25;

      root.add(cone, trunk, solarBand, fin);
      disposables.push(coneGeo, trunkGeo, solarBandGeo, finGeo);
      break;
    }

    case 'roadster': {
      // Cherry-red Tesla Roadster silhouette + cockpit windshield + 4 wheels + Starman helmet
      const cherryMat = new THREE.MeshStandardMaterial({
        color: '#E11D48',
        metalness: 0.78,
        roughness: 0.18,
      });
      const glassMat = new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        metalness: 0.3,
        roughness: 0.15,
      });
      disposables.push(cherryMat, glassMat);

      const bodyGeo = new THREE.BoxGeometry(1.18, 0.24, 0.56);
      const body = new THREE.Mesh(bodyGeo, cherryMat);

      const hoodGeo = new THREE.BoxGeometry(0.42, 0.14, 0.5);
      const hood = new THREE.Mesh(hoodGeo, cherryMat);
      hood.position.set(0.32, 0.14, 0);

      const windGeo = new THREE.BoxGeometry(0.08, 0.2, 0.46);
      const windshield = new THREE.Mesh(windGeo, glassMat);
      windshield.position.set(0.08, 0.2, 0);
      windshield.rotation.z = -0.45;

      const helmetGeo = new THREE.SphereGeometry(0.11, 12, 12);
      const helmet = new THREE.Mesh(helmetGeo, silverHullMat);
      helmet.position.set(-0.08, 0.24, 0.08);

      const wheelGeo = new THREE.CylinderGeometry(0.13, 0.13, 0.09, 12);
      const wheelPos: Array<[number, number, number]> = [
        [0.36, -0.11, 0.28],
        [0.36, -0.11, -0.28],
        [-0.36, -0.11, 0.28],
        [-0.36, -0.11, -0.28],
      ];
      wheelPos.forEach(([wx, wy, wz]) => {
        const w = new THREE.Mesh(wheelGeo, darkMat);
        w.rotation.x = Math.PI / 2;
        w.position.set(wx, wy, wz);
        root.add(w);
      });

      const mountGeo = new THREE.CylinderGeometry(0.28, 0.35, 0.16, 14);
      const mount = new THREE.Mesh(mountGeo, darkMat);
      mount.position.y = -0.2;

      root.add(body, hood, windshield, helmet, mount);
      disposables.push(bodyGeo, hoodGeo, windGeo, helmetGeo, wheelGeo, mountGeo);
      break;
    }

    case 'gaia_hat': {
      // ESA Gaia iconic wide circular sunshield brim + octagonal dual-telescope dome
      const brimGeo = new THREE.CylinderGeometry(0.95, 0.95, 0.06, 24);
      const brim = new THREE.Mesh(brimGeo, silverHullMat);
      brim.position.y = -0.12;

      const crownGeo = new THREE.CylinderGeometry(0.42, 0.48, 0.44, 8);
      const crown = new THREE.Mesh(crownGeo, darkMat);
      crown.position.y = 0.14;

      const bandGeo = new THREE.TorusGeometry(0.46, 0.04, 8, 20);
      const band = new THREE.Mesh(bandGeo, accentMat);
      band.rotation.x = Math.PI / 2;
      band.position.y = 0.22;

      const underSolarGeo = new THREE.CylinderGeometry(0.7, 0.7, 0.04, 18);
      const underSolar = new THREE.Mesh(underSolarGeo, solarPanelMat);
      underSolar.position.y = -0.17;

      root.add(brim, crown, band, underSolar);
      disposables.push(brimGeo, crownGeo, bandGeo, underSolarGeo);
      break;
    }

    case 'solar_wings':
    default: {
      // Cylindrical optical/science payload + gold service bus + twin wide solar wings
      const barrelGeo = new THREE.CylinderGeometry(0.24, 0.26, 0.88, 16);
      const barrel = new THREE.Mesh(barrelGeo, silverHullMat);

      const collarGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.24, 12);
      const collar = new THREE.Mesh(collarGeo, goldFoilMat);
      collar.position.y = -0.22;

      const wingGeo = new THREE.BoxGeometry(1.65, 0.03, 0.34);
      const wings = new THREE.Mesh(wingGeo, solarPanelMat);
      wings.position.y = -0.1;

      const apertureGeo = new THREE.TorusGeometry(0.24, 0.04, 8, 16);
      const aperture = new THREE.Mesh(apertureGeo, accentMat);
      aperture.rotation.x = Math.PI / 2;
      aperture.position.y = 0.44;

      root.add(barrel, collar, wings, aperture);
      disposables.push(barrelGeo, collarGeo, wingGeo, apertureGeo);
      break;
    }
  }

  // Subtle agency beacon ring so satellites remain discoverable in deep space
  const beaconGeo = new THREE.TorusGeometry(1.15, 0.045, 8, 24);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: AGENCY_COLORS[sat.agency] ?? sat.colorHex,
    transparent: true,
    opacity: 0.52,
  });
  const beaconRing = new THREE.Mesh(beaconGeo, beaconMat);
  beaconRing.rotation.x = Math.PI / 2;
  root.add(beaconRing);
  disposables.push(beaconGeo, beaconMat);

  root.scale.setScalar(scale);
  return root;
}
