import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VRMLoaderPlugin, type VRM } from '@pixiv/three-vrm';
import type { ClientHardwareReport } from './avery-hardware';
import {
  computeVisemeFrame,
  readSyncedAudioTelemetry,
  type AvatarExpression,
  type SpectralBands,
} from './avery-lipsync';

export type CameraFraming = 'portrait' | 'full';

export interface AveryStageState {
  mode: AvatarExpression;
  framing: CameraFraming;
  audioLevel: number;
  activeWord: string;
  spectral?: SpectralBands;
  pointerX: number;
  pointerY: number;
}

export interface AveryStageController {
  loadVrmOrGlb: (file: File) => Promise<{ name: string; format: 'vrm' | 'glb' }>;
  resetToStudioHuman: () => void;
  setCameraPreset: (framing: CameraFraming) => void;
  dispose: () => void;
}

const _camPosTarget = new THREE.Vector3();
const _lookTarget = new THREE.Vector3();

function createSkinTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#d9ac91';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle warm-cool organic skin variation & freckles/pores
  for (let i = 0; i < 2400; i++) {
    const x = (i * 73) % 256;
    const y = (i * 137) % 256;
    const alpha = (i % 5) * 0.012;
    ctx.fillStyle = i % 2 === 0 ? `rgba(186, 122, 98, ${alpha})` : `rgba(244, 212, 192, ${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createIrisTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const cx = 128;
  const cy = 128;

  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 120);
  grad.addColorStop(0, '#101216');
  grad.addColorStop(0.28, '#101216');
  grad.addColorStop(0.32, '#5c6b4e');
  grad.addColorStop(0.68, '#3b4a36');
  grad.addColorStop(0.92, '#1d241c');
  grad.addColorStop(1, '#101412');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Radial iris fibers
  for (let a = 0; a < 120; a++) {
    const angle = (a / 120) * Math.PI * 2;
    ctx.strokeStyle = a % 3 === 0 ? 'rgba(182, 165, 118, 0.28)' : 'rgba(92, 118, 86, 0.22)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * 38, cy + Math.sin(angle) * 38);
    ctx.lineTo(cx + Math.cos(angle) * 108, cy + Math.sin(angle) * 108);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFabricTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b1e26';
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(255,255,255,0.035)';
  ctx.lineWidth = 1;
  for (let i = -256; i < 512; i += 4) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  return tex;
}

interface ProceduralRig {
  root: THREE.Group;
  hips: THREE.Group;
  torso: THREE.Group;
  head: THREE.Group;
  jaw: THREE.Group;
  upperLip: THREE.Mesh;
  lowerLip: THREE.Mesh;
  leftEye: THREE.Group;
  rightEye: THREE.Group;
  leftUpperLid: THREE.Mesh;
  rightUpperLid: THREE.Mesh;
  leftLowerLid: THREE.Mesh;
  rightLowerLid: THREE.Mesh;
  leftBrow: THREE.Mesh;
  rightBrow: THREE.Mesh;
  leftShoulder: THREE.Group;
  leftElbow: THREE.Group;
  leftWrist: THREE.Group;
  leftFingers: THREE.Group[];
  rightShoulder: THREE.Group;
  rightElbow: THREE.Group;
  rightWrist: THREE.Group;
  rightFingers: THREE.Group[];
  dispose: () => void;
}

function buildProceduralDigitalHuman(maxAniso: number): ProceduralRig {
  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  const skinTex = createSkinTexture();
  skinTex.anisotropy = maxAniso;
  const irisTex = createIrisTexture();
  irisTex.anisotropy = maxAniso;
  const fabricTex = createFabricTexture();
  fabricTex.anisotropy = maxAniso;
  textures.push(skinTex, irisTex, fabricTex);

  const skinMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: skinTex,
      color: 0xf4d6c4,
      roughness: 0.48,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xffc9b0),
      clearcoat: 0.08,
      clearcoatRoughness: 0.55,
    }),
  );

  const lipMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xa95b58,
      roughness: 0.34,
      metalness: 0.0,
      clearcoat: 0.32,
      clearcoatRoughness: 0.35,
    }),
  );

  const hairMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x221814,
      roughness: 0.38,
      metalness: 0.05,
      sheen: 0.72,
      sheenRoughness: 0.35,
      sheenColor: new THREE.Color(0x6e5144),
    }),
  );

  const blazerMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: fabricTex,
      color: 0x1e222b,
      roughness: 0.76,
      metalness: 0.04,
      sheen: 0.4,
      sheenRoughness: 0.7,
      sheenColor: new THREE.Color(0x475063),
    }),
  );

  const blouseMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0xeae5dc,
      roughness: 0.42,
      metalness: 0.02,
    }),
  );

  const trouserMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x15181f,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );

  const shoeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0x111216,
      roughness: 0.25,
      metalness: 0.1,
      clearcoat: 0.5,
    }),
  );

  const scleraMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xf7f5f2,
      roughness: 0.16,
      clearcoat: 0.75,
    }),
  );

  const irisMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: irisTex,
      roughness: 0.2,
      metalness: 0.05,
    }),
  );

  const corneaMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      roughness: 0.04,
      transparent: true,
      opacity: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
    }),
  );

  const root = new THREE.Group();
  root.name = 'AveryDigitalHuman';

  // Grounded hips at ~0.92m above floor (y = 0 is floor plane)
  const hips = new THREE.Group();
  hips.position.set(0, 0.92, 0);
  root.add(hips);

  // Pelvis & Tailored Trousers + Legs + Shoes (full body grounded at y=0)
  const pelvis = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.145, 0.155, 0.16, 28)), trouserMat);
  pelvis.position.y = -0.04;
  pelvis.scale.set(1.12, 1, 0.78);
  pelvis.castShadow = true;
  hips.add(pelvis);

  [-0.088, 0.088].forEach((lx) => {
    const thigh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.068, 0.052, 0.42, 20)), trouserMat);
    thigh.position.set(lx, -0.31, 0);
    thigh.castShadow = true;
    hips.add(thigh);

    const shin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.05, 0.036, 0.42, 20)), trouserMat);
    shin.position.set(lx, -0.71, -0.005);
    shin.castShadow = true;
    hips.add(shin);

    const shoe = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.075, 0.045, 0.18)), shoeMat);
    shoe.position.set(lx, -0.897, 0.04);
    shoe.castShadow = true;
    hips.add(shoe);
  });

  // Torso (Spine + Tailored Blazer + Blouse V-neck)
  const torso = new THREE.Group();
  torso.position.set(0, 0.04, 0);
  hips.add(torso);

  const waist = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.142, 0.122, 0.24, 28)), blazerMat);
  waist.position.y = 0.12;
  waist.scale.set(1.14, 1, 0.74);
  waist.castShadow = true;
  torso.add(waist);

  const chest = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.165, 0.142, 0.26, 28)), blazerMat);
  chest.position.y = 0.34;
  chest.scale.set(1.22, 1, 0.78);
  chest.castShadow = true;
  torso.add(chest);

  // Silk Blouse V-insert
  const blouse = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.085, 0.065, 0.24, 20)), blouseMat);
  blouse.position.set(0, 0.35, 0.048);
  blouse.scale.set(0.95, 1, 0.68);
  torso.add(blouse);

  // Blazer Lapels (Left & Right)
  [-1, 1].forEach((side) => {
    const lapel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.24, 0.025)), blazerMat);
    lapel.position.set(side * 0.068, 0.35, 0.115);
    lapel.rotation.z = side * -0.18;
    lapel.rotation.y = side * 0.22;
    torso.add(lapel);
  });

  // Neck & Clavicle
  const neck = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.047, 0.056, 0.12, 24)), skinMat);
  neck.position.set(0, 0.51, 0.008);
  neck.castShadow = true;
  torso.add(neck);

  // Articulated Arms & 5-Fingered Hands
  const buildArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.205, 0.43, 0);
    torso.add(shoulder);

    const shoulderCap = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 20, 16)), blazerMat);
    shoulderCap.castShadow = true;
    shoulder.add(shoulderCap);

    const upperArm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.048, 0.041, 0.26, 18)), blazerMat);
    upperArm.position.y = -0.13;
    upperArm.castShadow = true;
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.26, 0);
    shoulder.add(elbow);

    const forearm = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.04, 0.031, 0.23, 18)), blazerMat);
    forearm.position.y = -0.115;
    forearm.castShadow = true;
    elbow.add(forearm);

    const silkCuff = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0315, 0.029, 0.022, 18)), blouseMat);
    silkCuff.position.y = -0.228;
    elbow.add(silkCuff);

    const wrist = new THREE.Group();
    wrist.position.set(0, -0.242, 0);
    elbow.add(wrist);

    const palm = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.034, 16, 14)), skinMat);
    palm.scale.set(0.88, 1.12, 0.36);
    palm.position.y = -0.036;
    palm.castShadow = true;
    wrist.add(palm);

    const fingers: THREE.Group[] = [];
    const fingerSpecs = [
      { x: -side * 0.029, y: -0.022, len: 0.042, rotZ: -side * 0.55 },
      { x: -side * 0.018, y: -0.072, len: 0.058, rotZ: 0 },
      { x: -side * 0.004, y: -0.074, len: 0.064, rotZ: 0 },
      { x: side * 0.01, y: -0.072, len: 0.058, rotZ: 0 },
      { x: side * 0.023, y: -0.068, len: 0.046, rotZ: 0 },
    ];
    for (const spec of fingerSpecs) {
      const fGroup = new THREE.Group();
      fGroup.position.set(spec.x, spec.y, 0.002);
      fGroup.rotation.z = spec.rotZ;
      const seg = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.0065, 0.0055, spec.len, 10)), skinMat);
      seg.position.y = -spec.len * 0.5;
      fGroup.add(seg);
      wrist.add(fGroup);
      fingers.push(fGroup);
    }

    return { shoulder, elbow, wrist, fingers };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Head Group
  const head = new THREE.Group();
  head.position.set(0, 0.57, 0.012);
  torso.add(head);

  // Sculpted Cranium & Face
  const craniumGeo = trackGeo(new THREE.SphereGeometry(0.104, 36, 32));
  const posAttr = craniumGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    let x = posAttr.getX(i);
    let y = posAttr.getY(i);
    let z = posAttr.getZ(i);
    // Taper lower face slightly toward cheekbones & chin
    if (y < 0) {
      const t = Math.min(1, -y / 0.104);
      x *= 1 - t * 0.22;
      z *= 1 - t * 0.14;
    }
    // Slight oval elongation vertically
    y *= 1.18;
    // Soft cheek fullness
    if (z > 0.04 && y < 0.02 && y > -0.04) {
      z += 0.008;
    }
    posAttr.setXYZ(i, x, y, z);
  }
  craniumGeo.computeVertexNormals();

  const faceMesh = new THREE.Mesh(craniumGeo, skinMat);
  faceMesh.position.y = 0.095;
  faceMesh.castShadow = true;
  faceMesh.receiveShadow = true;
  head.add(faceMesh);

  // Sculpted Nose
  const nose = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.015, 0.044, 16)), skinMat);
  nose.position.set(0, 0.088, 0.102);
  nose.rotation.x = 0.35;
  head.add(nose);

  // Ears
  [-1, 1].forEach((side) => {
    const ear = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.018, 12, 12)), skinMat);
    ear.scale.set(0.45, 1.25, 0.75);
    ear.position.set(side * 0.098, 0.092, -0.005);
    head.add(ear);
  });

  // Bilateral Eyes (Sclera, Textured Iris, Glossy Cornea, Upper Eyelid, Eyebrow)
  const buildEye = (side: -1 | 1) => {
    const eyeGroup = new THREE.Group();
    eyeGroup.position.set(side * 0.033, 0.114, 0.088);
    head.add(eyeGroup);

    const sclera = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0145, 20, 16)), scleraMat);
    eyeGroup.add(sclera);

    const iris = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.0085, 24)), irisMat);
    iris.position.z = 0.0141;
    eyeGroup.add(iris);

    const cornea = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.0152, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.45)), corneaMat);
    cornea.rotation.x = Math.PI / 2;
    eyeGroup.add(cornea);

    const upperLid = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0158, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.52)),
      skinMat,
    );
    upperLid.position.copy(eyeGroup.position);
    upperLid.rotation.x = 0.22;
    const upperLash = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.0159, 0.00085, 6, 16, Math.PI * 0.75)),
      hairMat,
    );
    upperLash.rotation.x = Math.PI / 2;
    upperLash.rotation.z = Math.PI * 0.125;
    upperLid.add(upperLash);
    head.add(upperLid);

    const lowerLid = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(0.0156, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.34)),
      skinMat,
    );
    lowerLid.position.copy(eyeGroup.position);
    lowerLid.rotation.x = Math.PI - 0.42;
    head.add(lowerLid);

    const brow = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.0032, 0.026, 6, 12)), hairMat);
    brow.rotation.z = Math.PI / 2 - side * 0.08;
    brow.position.set(side * 0.034, 0.138, 0.094);
    head.add(brow);

    return { eyeGroup, upperLid, lowerLid, brow };
  };

  const leftEyeParts = buildEye(-1);
  const rightEyeParts = buildEye(1);

  // Articulated Jaw, Inner Oral Cavity, Teeth & Lips for Real-Time Lip Sync
  const cavityMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x160809,
      roughness: 0.9,
    }),
  );
  const teethMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6dfd6,
      roughness: 0.25,
      clearcoat: 0.45,
    }),
  );

  const oralCavity = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.044, 0.022, 0.024)), cavityMat);
  oralCavity.position.set(0, 0.050, 0.079);
  head.add(oralCavity);

  const upperTeeth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(0.020, 0.020, 0.007, 16, 1, false, -Math.PI * 0.4, Math.PI * 0.8)),
    teethMat,
  );
  upperTeeth.position.set(0, 0.053, 0.075);
  head.add(upperTeeth);

  const upperLip = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.0048, 0.028, 8, 16)), lipMat);
  upperLip.rotation.z = Math.PI / 2;
  upperLip.position.set(0, 0.056, 0.096);
  head.add(upperLip);

  const jaw = new THREE.Group();
  jaw.position.set(0, 0.052, 0.02);
  head.add(jaw);

  const chin = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.044, 20, 16)), skinMat);
  chin.position.set(0, -0.024, 0.048);
  chin.scale.set(1.15, 0.78, 0.92);
  jaw.add(chin);

  const tongueMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x6b282b,
      roughness: 0.42,
    }),
  );
  const tongue = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.015, 14, 10)), tongueMat);
  tongue.scale.set(1.05, 0.38, 1.35);
  tongue.position.set(0, -0.004, 0.056);
  jaw.add(tongue);

  const lowerLip = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.0052, 0.026, 8, 16)), lipMat);
  lowerLip.rotation.z = Math.PI / 2;
  lowerLip.position.set(0, -0.003, 0.075);
  jaw.add(lowerLip);

  // Layered Hair Silhouette (Crown, Side Waves, Shoulder Back)
  const hairCrown = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.111, 32, 24)), hairMat);
  hairCrown.position.set(0, 0.115, -0.012);
  hairCrown.scale.set(1.02, 1.14, 1.06);
  hairCrown.castShadow = true;
  head.add(hairCrown);

  const hairBack = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.105, 0.125, 0.22, 24)), hairMat);
  hairBack.position.set(0, 0.01, -0.038);
  hairBack.scale.set(1.05, 1, 0.75);
  hairBack.castShadow = true;
  head.add(hairBack);

  [-1, 1].forEach((side) => {
    const bang = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.068, 20, 16)), hairMat);
    bang.position.set(side * 0.065, 0.135, 0.048);
    bang.scale.set(0.75, 1.35, 0.85);
    head.add(bang);

    const sideLock = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.032, 0.15, 8, 14)), hairMat);
    sideLock.position.set(side * 0.098, 0.025, 0.008);
    sideLock.rotation.z = side * 0.08;
    head.add(sideLock);
  });

  return {
    root,
    hips,
    torso,
    head,
    jaw,
    upperLip,
    lowerLip,
    leftEye: leftEyeParts.eyeGroup,
    rightEye: rightEyeParts.eyeGroup,
    leftUpperLid: leftEyeParts.upperLid,
    rightUpperLid: rightEyeParts.upperLid,
    leftLowerLid: leftEyeParts.lowerLid,
    rightLowerLid: rightEyeParts.lowerLid,
    leftBrow: leftEyeParts.brow,
    rightBrow: rightEyeParts.brow,
    leftShoulder: leftArm.shoulder,
    leftElbow: leftArm.elbow,
    leftWrist: leftArm.wrist,
    leftFingers: leftArm.fingers,
    rightShoulder: rightArm.shoulder,
    rightElbow: rightArm.elbow,
    rightWrist: rightArm.wrist,
    rightFingers: rightArm.fingers,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}

export function mountAveryStage(
  container: HTMLElement,
  stateRef: { current: AveryStageState },
  hardware: ClientHardwareReport,
  onContextLost: (lost: boolean) => void,
): AveryStageController {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0d11);
  scene.fog = new THREE.FogExp2(0x0b0d11, 0.11);

  const bgLoader = new THREE.TextureLoader();
  let backdropTex: THREE.Texture | null = null;
  bgLoader.load(
    '/src/assets/images/studio_executive_backdrop_1797226982703.jpg',
    (tex) => {
      if (disposed) {
        tex.dispose();
        return;
      }
      tex.colorSpace = THREE.SRGBColorSpace;
      backdropTex = tex;
      scene.background = tex;
    },
    undefined,
    () => {
      // Keep solid #0b0d11 studio background if offline
    },
  );

  const width = container.clientWidth || 720;
  const height = container.clientHeight || 560;
  const camera = new THREE.PerspectiveCamera(28, width / height, 0.05, 50);
  camera.position.set(0, 1.46, 1.45);

  const renderer = new THREE.WebGLRenderer({
    antialias: !hardware.isSoftwareGl,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, hardware.maxPixelRatio));
  renderer.setSize(width, height);
  renderer.shadowMap.enabled = hardware.shadowsEnabled;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.display = 'block';
  renderer.domElement.style.width = '100%';
  renderer.domElement.style.height = '100%';

  container.innerHTML = '';
  container.appendChild(renderer.domElement);

  const handleContextLost = (e: Event) => {
    e.preventDefault();
    onContextLost(true);
  };
  const handleContextRestored = () => {
    onContextLost(false);
  };
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

  // Mandatory Studio Environment Map
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  // Warm/Cool 3-Point Studio Lighting + Softboxes
  const hemiLight = new THREE.HemisphereLight(0xf6f3ee, 0x1c2230, 1.35);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xffe7cf, 2.1);
  keyLight.position.set(1.8, 2.7, 2.4);
  keyLight.castShadow = hardware.shadowsEnabled;
  keyLight.shadow.mapSize.set(1024, 1024);
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 10;
  keyLight.shadow.camera.left = -1.5;
  keyLight.shadow.camera.right = 1.5;
  keyLight.shadow.camera.top = 2.2;
  keyLight.shadow.camera.bottom = -0.5;
  keyLight.shadow.bias = -0.0005;
  keyLight.shadow.normalBias = 0.02;
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight(0x9fb8df, 1.45);
  rimLight.position.set(-2.0, 2.1, -1.8);
  scene.add(rimLight);

  if (!hardware.isSoftwareGl) {
    RectAreaLightUniformsLib.init();
    const softbox = new THREE.RectAreaLight(0xfff1e0, 2.8, 1.8, 2.2);
    softbox.position.set(1.9, 1.6, 1.5);
    softbox.lookAt(0, 1.35, 0);
    scene.add(softbox);
  }

  // Grounded Studio Floor & Radial Contact Shadow Plane
  const floorGeo = new THREE.CircleGeometry(3.2, 48);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x101319,
    roughness: 0.85,
    metalness: 0.05,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 128;
  shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d')!;
  const sg = sctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  sg.addColorStop(0, 'rgba(0,0,0,0.65)');
  sg.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 128, 128);
  const contactTex = new THREE.CanvasTexture(shadowCanvas);
  const contactPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.9, 0.9),
    new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }),
  );
  contactPlane.rotation.x = -Math.PI / 2;
  contactPlane.position.y = 0.004;
  scene.add(contactPlane);

  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const proceduralRig = buildProceduralDigitalHuman(maxAniso);
  scene.add(proceduralRig.root);

  let activeVrm: VRM | null = null;
  let externalGroup: THREE.Object3D | null = null;
  let userDragging = false;
  let cameraTransitionActive = false;

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = !hardware.isSoftwareGl;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 0.65;
  controls.maxDistance = 4.2;
  controls.maxPolarAngle = Math.PI * 0.56;
  controls.minPolarAngle = Math.PI * 0.25;
  controls.target.set(0, 1.44, 0);
  controls.addEventListener('start', () => {
    userDragging = true;
    cameraTransitionActive = false;
  });
  controls.addEventListener('end', () => {
    userDragging = false;
  });

  if (!hardware.isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  let frameId = 0;
  let disposed = false;
  const clock = new THREE.Clock();

  function setCameraPreset(framing: CameraFraming) {
    stateRef.current.framing = framing;
    cameraTransitionActive = true;
  }

  function afterDraw(cb: () => void) {
    if (disposed) return;
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
      if (status === gl.UNSIGNALED) {
        frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        frameId = window.setTimeout(cb, 80);
      }
    };
    frameId = window.setTimeout(poll, 5);
  }

  const reducedMotion =
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let speechEnvelope = 0;
  let stressEnvelope = 0;
  let nextBlinkAt = 2.6;
  let blinkStartAt = -1;
  let blinkVal = 0;
  let saccadeTargetX = 0;
  let saccadeTargetY = 0;
  let nextSaccadeAt = 1.4;
  let eyeYawSmooth = 0;
  let eyePitchSmooth = 0;

  function tick() {
    if (disposed) return;

    const dt = Math.min(clock.getDelta(), 0.1);
    const t = clock.getElapsedTime();
    const s = stateRef.current;

    // Resize sync
    const w = container.clientWidth || 720;
    const h = container.clientHeight || 560;
    if (renderer.domElement.clientWidth !== w || renderer.domElement.clientHeight !== h) {
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }

    // Smooth camera preset damping unless user grabbed OrbitControls
    if (cameraTransitionActive && !userDragging) {
      if (s.framing === 'portrait') {
        _camPosTarget.set(0, 1.48, 1.32);
        _lookTarget.set(0, 1.45, 0);
      } else {
        _camPosTarget.set(0, 1.15, 2.95);
        _lookTarget.set(0, 0.94, 0);
      }
      camera.position.lerp(_camPosTarget, 1 - Math.exp(-5.5 * dt));
      controls.target.lerp(_lookTarget, 1 - Math.exp(-5.5 * dt));
      if (camera.position.distanceTo(_camPosTarget) < 0.015) {
        cameraTransitionActive = false;
      }
    }
    controls.update();

    const liveTel = readSyncedAudioTelemetry();
    const useTel = s.mode === 'speaking' && (liveTel.speaking || liveTel.level > 0);
    const viseme = computeVisemeFrame(
      s.mode,
      useTel ? liveTel.level : s.audioLevel,
      useTel ? liveTel.activeWord : s.activeWord,
      t,
      useTel ? liveTel.spectral : s.spectral,
    );
    speechEnvelope = THREE.MathUtils.damp(
      speechEnvelope,
      viseme.speechEnergy,
      viseme.speechEnergy > speechEnvelope ? 18 : 3.6,
      dt,
    );
    stressEnvelope = THREE.MathUtils.damp(
      stressEnvelope,
      viseme.stress,
      viseme.stress > stressEnvelope ? 22 : 4.2,
      dt,
    );

    // Asymmetrical human blink cadence (65ms close / 145ms open, occasional quick double-blink)
    if (!reducedMotion && t >= nextBlinkAt && blinkStartAt < 0) {
      blinkStartAt = t;
    }
    let targetBlink = 0;
    if (!reducedMotion && blinkStartAt >= 0) {
      const elapsed = t - blinkStartAt;
      if (elapsed < 0.065) {
        targetBlink = elapsed / 0.065;
      } else if (elapsed < 0.21) {
        targetBlink = Math.pow(1 - (elapsed - 0.065) / 0.145, 0.8);
      } else {
        blinkStartAt = -1;
        const jitter = (Math.sin(t * 17.3) + 1) * 0.5;
        nextBlinkAt = t + (jitter < 0.18 ? 0.34 : 2.9 + jitter * 2.8);
      }
    }
    blinkVal = THREE.MathUtils.damp(blinkVal, targetBlink, 32, dt);

    // Hold-and-jump human eye saccadic fixations + thinking glance
    if (!reducedMotion && t >= nextSaccadeAt) {
      const seedA = Math.sin(t * 23.7);
      const seedB = Math.cos(t * 19.1);
      saccadeTargetX = seedA * (s.mode === 'speaking' ? 0.095 : 0.070);
      saccadeTargetY = seedB * (s.mode === 'speaking' ? 0.060 : 0.045);
      nextSaccadeAt = t + (s.mode === 'speaking' ? 0.8 : 1.1) + ((seedA + 1) * 0.5) * 1.2;
    }

    const thinkLookX = s.mode === 'thinking' ? 0.09 : 0;
    const thinkLookY = s.mode === 'thinking' ? 0.065 : 0;
    eyeYawSmooth = THREE.MathUtils.damp(
      eyeYawSmooth,
      THREE.MathUtils.clamp(s.pointerX * 0.24 + saccadeTargetX + thinkLookX, -0.28, 0.28),
      20,
      dt,
    );
    eyePitchSmooth = THREE.MathUtils.damp(
      eyePitchSmooth,
      THREE.MathUtils.clamp(-s.pointerY * 0.18 + saccadeTargetY + thinkLookY, -0.22, 0.22),
      20,
      dt,
    );

    const headTiltTarget = reducedMotion
      ? 0
      : s.mode === 'speaking'
        ? (0.32 + speechEnvelope * 0.68 + stressEnvelope * 0.35) *
          (Math.sin(t * 0.95) * 0.095 + Math.cos(t * 1.85) * 0.042)
        : s.mode === 'listening'
          ? 0.095 + Math.sin(t * 0.8) * 0.015
          : s.mode === 'thinking'
            ? -0.09
            : Math.sin(t * 0.45) * 0.02;

    if (activeVrm) {
      // Drive VRM 1.0 & 0.x humanoid bones and blendshapes
      const exp = activeVrm.expressionManager;
      if (exp) {
        exp.setValue('blink', blinkVal);
        const speaking = s.mode === 'speaking';
        exp.setValue('aa', speaking ? viseme.jawOpen : 0);
        exp.setValue('oh', speaking ? viseme.mouthRound * 0.72 : 0);
        exp.setValue('ih', speaking ? viseme.mouthWidth * 0.55 : 0);
        exp.setValue('ee', speaking && viseme.code === 'E' ? 0.65 * viseme.speechEnergy : 0);
        exp.setValue('ou', speaking && viseme.code === 'U' ? 0.65 * viseme.speechEnergy : 0);
        exp.setValue('happy', viseme.smile * 0.48);
      }
      const headNode = activeVrm.humanoid?.getNormalizedBoneNode('head');
      if (headNode && !reducedMotion) {
        headNode.rotation.y = THREE.MathUtils.damp(
          headNode.rotation.y,
          s.pointerX * 0.24 + (s.mode === 'speaking' ? Math.sin(t * 0.72) * 0.11 * speechEnvelope : 0),
          5,
          dt,
        );
        headNode.rotation.x = THREE.MathUtils.damp(
          headNode.rotation.x,
          -s.pointerY * 0.14 +
            (s.mode === 'speaking'
              ? speechEnvelope * Math.sin(t * 4.5) * 0.065 + stressEnvelope * 0.055
              : 0),
          6,
          dt,
        );
        headNode.rotation.z = THREE.MathUtils.damp(headNode.rotation.z, headTiltTarget, 4.8, dt);
      }
      const leftEyeNode = activeVrm.humanoid?.getNormalizedBoneNode('leftEye');
      const rightEyeNode = activeVrm.humanoid?.getNormalizedBoneNode('rightEye');
      if (leftEyeNode) {
        leftEyeNode.rotation.y = eyeYawSmooth * 0.65;
        leftEyeNode.rotation.x = eyePitchSmooth * 0.65;
      }
      if (rightEyeNode) {
        rightEyeNode.rotation.y = eyeYawSmooth * 0.65;
        rightEyeNode.rotation.x = eyePitchSmooth * 0.65;
      }
      activeVrm.update(dt);
    } else if (proceduralRig.root.visible) {
      // Breathing & speech-driven torso sway + syllable stress lean
      const breath = reducedMotion ? 0 : Math.sin(t * 1.45);
      proceduralRig.torso.position.y = 0.04 + breath * 0.004;
      proceduralRig.torso.rotation.y = THREE.MathUtils.damp(
        proceduralRig.torso.rotation.y,
        reducedMotion ? 0 : Math.sin(t * 0.45) * 0.025 + speechEnvelope * Math.sin(t * 1.1) * 0.045,
        5,
        dt,
      );
      proceduralRig.torso.rotation.x = THREE.MathUtils.damp(
        proceduralRig.torso.rotation.x,
        s.mode === 'speaking'
          ? speechEnvelope * 0.036 + stressEnvelope * 0.032
          : s.mode === 'listening'
            ? 0.028
            : 0,
        5,
        dt,
      );

      // Head gaze + audio-locked conversational nod, sweep & tilt
      const nod =
        reducedMotion
          ? 0
          : s.mode === 'speaking'
            ? speechEnvelope * (0.025 + Math.sin(t * 4.2) * 0.052) + stressEnvelope * 0.058
            : s.mode === 'listening'
              ? 0.05 + Math.sin(t * 1.4) * 0.012
              : Math.sin(t * 0.9) * 0.016;
      const headSweep =
        reducedMotion
          ? 0
          : s.mode === 'speaking'
            ? Math.sin(t * 0.72) * 0.12 * (0.45 + 0.55 * speechEnvelope) + Math.cos(t * 1.35) * 0.05 * stressEnvelope
            : Math.sin(t * 0.52) * 0.045;
      proceduralRig.head.rotation.x = THREE.MathUtils.damp(
        proceduralRig.head.rotation.x,
        -s.pointerY * 0.14 + nod,
        7.5,
        dt,
      );
      proceduralRig.head.rotation.y = THREE.MathUtils.damp(
        proceduralRig.head.rotation.y,
        s.pointerX * 0.25 + headSweep,
        6,
        dt,
      );
      proceduralRig.head.rotation.z = THREE.MathUtils.damp(proceduralRig.head.rotation.z, headTiltTarget, 4.8, dt);

      // Eyes track cursor + micro-saccades slightly ahead of head
      proceduralRig.leftEye.rotation.y = eyeYawSmooth;
      proceduralRig.rightEye.rotation.y = eyeYawSmooth;
      proceduralRig.leftEye.rotation.x = eyePitchSmooth;
      proceduralRig.rightEye.rotation.x = eyePitchSmooth;

      // Natural asymmetrical upper-lid sweep + soft lower-lid Duchenne smile/blink lift
      const smileSquint = Math.max(0, viseme.smile - 0.2) * 0.16;
      const upperLidRot = 0.22 + smileSquint + blinkVal * 1.12;
      const lowerLidRot = Math.PI - 0.42 - smileSquint * 0.55 - blinkVal * 0.18;
      proceduralRig.leftUpperLid.rotation.x = upperLidRot;
      proceduralRig.rightUpperLid.rotation.x = upperLidRot;
      proceduralRig.leftLowerLid.rotation.x = lowerLidRot;
      proceduralRig.rightLowerLid.rotation.x = lowerLidRot;

      // Eyebrows synced tightly to speech emphasis + syllable stress
      const browY = 0.138 + viseme.browLift * 0.0082 + stressEnvelope * 0.0045;
      proceduralRig.leftBrow.position.y = THREE.MathUtils.damp(proceduralRig.leftBrow.position.y, browY, 12, dt);
      proceduralRig.rightBrow.position.y = THREE.MathUtils.damp(proceduralRig.rightBrow.position.y, browY, 12, dt);

      // Lip-sync Jaw & Lip shaping synced tightly to formant visemes + subtle smile lift
      const targetJaw = viseme.jawOpen * 0.38;
      proceduralRig.jaw.rotation.x = THREE.MathUtils.damp(
        proceduralRig.jaw.rotation.x,
        targetJaw,
        targetJaw > proceduralRig.jaw.rotation.x ? 36 : 46,
        dt,
      );
      proceduralRig.lowerLip.scale.x = THREE.MathUtils.damp(
        proceduralRig.lowerLip.scale.x,
        0.84 + viseme.mouthWidth * 0.34 - viseme.mouthRound * 0.24 + viseme.smile * 0.08,
        28,
        dt,
      );
      proceduralRig.upperLip.scale.x = proceduralRig.lowerLip.scale.x;
      proceduralRig.upperLip.position.y =
        0.056 + viseme.jawOpen * 0.0028 - viseme.lipPress * 0.0018 + viseme.smile * 0.0012;
      proceduralRig.lowerLip.position.y = -0.003 + viseme.lipPress * 0.0018;

      // Expressive Up-and-Down Arm, Forearm & Hand Gestures raised visibly into speaker frame
      const gestureAmp = !reducedMotion && s.mode === 'speaking' ? Math.min(1, speechEnvelope + stressEnvelope * 0.40) : 0;
      const rArmBeat = Math.sin(t * 2.65) * 0.24 + Math.cos(t * 4.3) * 0.10;
      const lArmBeat = Math.cos(t * 2.15) * 0.18 + Math.sin(t * 3.4) * 0.08;
      const rShoulderX = THREE.MathUtils.damp(
        proceduralRig.rightShoulder.rotation.x,
        -0.18 - gestureAmp * (0.42 + rArmBeat),
        6,
        dt,
      );
      const lShoulderX = THREE.MathUtils.damp(
        proceduralRig.leftShoulder.rotation.x,
        -0.16 - gestureAmp * (0.30 + lArmBeat),
        6,
        dt,
      );
      proceduralRig.rightShoulder.rotation.x = rShoulderX;
      proceduralRig.leftShoulder.rotation.x = lShoulderX;
      proceduralRig.rightShoulder.rotation.z = 0.08 - gestureAmp * 0.04;
      proceduralRig.leftShoulder.rotation.z = -0.08 + gestureAmp * 0.04;

      proceduralRig.rightElbow.rotation.x = THREE.MathUtils.damp(
        proceduralRig.rightElbow.rotation.x,
        -0.62 - gestureAmp * (0.68 + rArmBeat * 0.85),
        6.5,
        dt,
      );
      proceduralRig.leftElbow.rotation.x = THREE.MathUtils.damp(
        proceduralRig.leftElbow.rotation.x,
        -0.56 - gestureAmp * (0.52 + lArmBeat * 0.75),
        6.5,
        dt,
      );

      proceduralRig.rightWrist.rotation.x = THREE.MathUtils.damp(
        proceduralRig.rightWrist.rotation.x,
        gestureAmp * (0.18 + Math.sin(t * 2.9) * 0.22),
        7.5,
        dt,
      );
      proceduralRig.leftWrist.rotation.x = THREE.MathUtils.damp(
        proceduralRig.leftWrist.rotation.x,
        gestureAmp * (0.12 + Math.cos(t * 2.3) * 0.16),
        7.5,
        dt,
      );
      proceduralRig.rightWrist.rotation.z = THREE.MathUtils.damp(
        proceduralRig.rightWrist.rotation.z,
        0.08 + gestureAmp * Math.sin(t * 3.1) * 0.24,
        7,
        dt,
      );
      proceduralRig.leftWrist.rotation.z = THREE.MathUtils.damp(
        proceduralRig.leftWrist.rotation.z,
        -0.08 - gestureAmp * Math.cos(t * 2.4) * 0.18,
        7,
        dt,
      );

      // Subtle natural finger curl
      proceduralRig.rightFingers.forEach((f, idx) => {
        f.rotation.x = 0.25 + idx * 0.04 + gestureAmp * Math.sin(t * 3.4 + idx) * 0.14;
      });
      proceduralRig.leftFingers.forEach((f, idx) => {
        f.rotation.x = 0.28 + idx * 0.04 + gestureAmp * Math.cos(t * 2.9 + idx) * 0.1;
      });
    }

    renderer.render(scene, camera);

    if (hardware.isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  tick();

  async function loadVrmOrGlb(file: File): Promise<{ name: string; format: 'vrm' | 'glb' }> {
    const buffer = await file.arrayBuffer();
    const loader = new GLTFLoader();
    loader.register((parser) => new VRMLoaderPlugin(parser));

    const gltf = await loader.parseAsync(buffer, '');
    if (externalGroup) {
      scene.remove(externalGroup);
      externalGroup = null;
      activeVrm = null;
    }

    const vrm = (gltf.userData as { vrm?: VRM }).vrm;
    if (vrm) {
      vrm.scene.rotation.y = Math.PI;
      proceduralRig.root.visible = false;
      scene.add(vrm.scene);
      activeVrm = vrm;
      externalGroup = vrm.scene;
      return { name: file.name, format: 'vrm' };
    }

    // Standard GLB framing normalization
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const h = Math.max(0.1, box.max.y - box.min.y);
    const scale = 1.68 / h;
    gltf.scene.scale.setScalar(scale);
    const scaledBox = new THREE.Box3().setFromObject(gltf.scene);
    gltf.scene.position.y -= scaledBox.min.y;

    proceduralRig.root.visible = false;
    scene.add(gltf.scene);
    externalGroup = gltf.scene;
    return { name: file.name, format: 'glb' };
  }

  function resetToStudioHuman() {
    if (externalGroup) {
      scene.remove(externalGroup);
      externalGroup = null;
      activeVrm = null;
    }
    proceduralRig.root.visible = true;
  }

  return {
    loadVrmOrGlb,
    resetToStudioHuman,
    setCameraPreset,
    dispose: () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);
      controls.dispose();
      proceduralRig.dispose();
      floorGeo.dispose();
      floorMat.dispose();
      contactTex.dispose();
      backdropTex?.dispose();
      envTex.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
