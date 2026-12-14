import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ClientHardwareReport } from '../lib/avery-hardware';
import {
  computeVisemeFrame,
  readSyncedAudioTelemetry,
  type AvatarExpression,
  type SpectralBands,
} from '../lib/avery-lipsync';

interface AveryBroadcastPortraitProps {
  mode: AvatarExpression;
  audioLevel: number;
  activeWord: string;
  spectral?: SpectralBands;
  hardware?: ClientHardwareReport;
  compact?: boolean;
  onInteract?: () => void;
}

const PORTRAIT_VERT = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uHeadYaw;
  uniform float uHeadPitch;
  uniform float uHeadRoll;
  uniform float uTorsoLean;
  uniform float uBreath;
  uniform float uHandLift;
  uniform float uHairSway;

  void main() {
    vUv = uv;
    vec3 pos = position;

    // Head & neck pivot centered on base of Avery's neck (uv ~ 0.541, 0.540)
    vec2 neckUvPivot = vec2(0.541, 0.540);
    vec2 headDelta = (uv - vec2(0.541, 0.688)) / vec2(0.24, 0.27);
    float headDist = dot(headDelta, headDelta);
    float headMask = exp(-headDist * 1.18) * smoothstep(0.42, 0.56, uv.y);

    // Real neck-pivoted 2D head tilt (uHeadRoll) so head, hair & shoulders tilt cleanly without tearing
    vec2 fromPivotUv = uv - neckUvPivot;
    float tiltAngle = uHeadRoll * 0.115 * headMask;
    float cs = cos(tiltAngle);
    float sn = sin(tiltAngle);
    vec2 tiltedDelta = vec2(
      fromPivotUv.x * cs - fromPivotUv.y * sn,
      fromPivotUv.x * sn + fromPivotUv.y * cs
    ) - fromPivotUv;
    pos.x += tiltedDelta.x * 0.78;
    pos.y += tiltedDelta.y * 1.05;

    // Secondary hair halo inertia lag
    float hairHalo = smoothstep(0.45, 1.35, headDist) * exp(-headDist * 0.52) * smoothstep(0.44, 0.58, uv.y);

    // 2.5D head conversational yaw & pitch nod
    pos.x += headMask * uHeadYaw * 0.040 + hairHalo * uHairSway * 0.011;
    pos.y += headMask * uHeadPitch * 0.028;
    pos.z += headMask * (0.032 - abs(uHeadYaw) * 0.012);

    // Shoulder & torso breathing, conversational lean & subtle counter-tilt
    float chestMask = smoothstep(0.56, 0.18, uv.y);
    pos.y += chestMask * (uBreath * 0.0055 + uTorsoLean * 0.006);
    pos.z += chestMask * (uBreath * 0.006 + uTorsoLean * 0.016);
    pos.x += chestMask * (uTorsoLean * 0.008 - uHeadRoll * 0.008);

    // Expressive up-and-down forearm & hand gesture pivoted smoothly from right elbow (0.94, 0.07)
    float handBand = exp(-pow((uv.y - 0.135) / 0.088, 2.0)) * smoothstep(0.50, 0.62, uv.x) * smoothstep(0.98, 0.88, uv.x);
    float elbowLever = clamp((0.94 - uv.x) / 0.36, 0.12, 1.0);
    pos.y += handBand * elbowLever * uHandLift * 0.034;
    pos.x -= handBand * elbowLever * uHandLift * 0.006;
    pos.z += handBand * elbowLever * max(0.0, uHandLift) * 0.022;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const PORTRAIT_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D uMap;
  uniform float uBlink;
  uniform float uBrowLift;
  uniform float uSmile;
  uniform float uJawOpen;
  uniform float uMouthWide;
  uniform float uMouthRound;
  uniform float uLipPress;
  uniform float uHeadYaw;
  uniform float uHeadPitch;
  uniform float uHandLift;
  uniform vec2 uEyeGaze;

  float ellipseMask(vec2 p, vec2 center, vec2 radii) {
    vec2 d = (p - center) / radii;
    return clamp(1.0 - dot(d, d), 0.0, 1.0);
  }

  void main() {
    vec2 uv = vUv;

    // Gentle 2.5D head parallax shift centered on Avery's face
    vec2 faceDelta = (uv - vec2(0.541, 0.688)) / vec2(0.24, 0.27);
    float faceWeight = exp(-dot(faceDelta, faceDelta) * 1.35);
    uv.x -= faceWeight * uHeadYaw * 0.016;
    uv.y -= faceWeight * uHeadPitch * 0.011;

    // Anchor all facial & oral landmarks strictly in headUv space
    vec2 headUv = uv;

    // Left & right eyebrow lift synced to vocal stress & emphasis (aligned to exact iris centers 0.481 & 0.597)
    float lbMask = smoothstep(0.0, 1.0, ellipseMask(headUv, vec2(0.481, 0.743), vec2(0.042, 0.017)));
    float rbMask = smoothstep(0.0, 1.0, ellipseMask(headUv, vec2(0.597, 0.746), vec2(0.042, 0.017)));
    uv.y -= (lbMask + rbMask) * uBrowLift * 0.0064;

    // Pixel-verified iris centers: left (0.481, 0.720), right (0.597, 0.721)
    vec2 leCenter = vec2(0.481, 0.720);
    vec2 reCenter = vec2(0.597, 0.721);

    // Living saccadic iris gaze confined inside eye opening (stronger visibility without lid smear)
    float leIris = pow(ellipseMask(headUv, leCenter, vec2(0.0165, 0.0085)), 1.35);
    float reIris = pow(ellipseMask(headUv, reCenter, vec2(0.0165, 0.0085)), 1.35);
    uv -= (leIris + reIris) * uEyeGaze * 0.0046;

    // Duchenne lower-eyelid & cheek-apple warmth coupled smoothly to smile & wide vowels
    float warmSmile = clamp(uSmile - 0.20, 0.0, 1.0);
    float leLowerLid = ellipseMask(headUv, leCenter - vec2(0.0, 0.0075), vec2(0.024, 0.008));
    float reLowerLid = ellipseMask(headUv, reCenter - vec2(0.0, 0.0075), vec2(0.024, 0.008));
    uv.y -= (leLowerLid + reLowerLid) * warmSmile * 0.0016;

    float lCheek = ellipseMask(headUv, vec2(0.466, 0.666), vec2(0.042, 0.028));
    float rCheek = ellipseMask(headUv, vec2(0.616, 0.670), vec2(0.042, 0.028));
    uv.y -= (lCheek + rCheek) * warmSmile * 0.0024;

    // Anatomical sliding upper-eyelid blink + natural micro-squint (slides real upper-lid skin down with curved lash rim)
    float eyeSquint = clamp(warmSmile * 0.24 + max(0.0, uBrowLift - 0.25) * 0.10, 0.0, 0.16);
    float effClose = clamp(uBlink + eyeSquint * 0.15 * (1.0 - uBlink), 0.0, 1.0);
    float lidLashLine = 0.0;
    float lidCreaseShade = 0.0;

    if (effClose > 0.008) {
      for (int i = 0; i < 2; i++) {
        vec2 c = (i == 0) ? leCenter : reCenter;
        float ex = clamp((headUv.x - c.x) / 0.0235, -1.0, 1.0);
        float almond = max(0.0, 1.0 - ex * ex);
        float horizFade = smoothstep(1.0, 0.42, abs(ex));
        float topEdge = c.y + 0.0074 * almond;
        float botEdge = c.y - 0.0046 * almond + effClose * 0.0014 * almond;
        float rimY = mix(topEdge, botEdge, effClose);
        float lidHeightMask = smoothstep(rimY - 0.0012, rimY + 0.0010, headUv.y) * smoothstep(c.y + 0.015, c.y + 0.006, headUv.y);
        float slideMask = clamp(horizFade * lidHeightMask * smoothstep(0.008, 0.09, effClose), 0.0, 1.0);
        if (slideMask > 0.001) {
          float slideOffset = max(0.0, topEdge - rimY) * 0.88;
          uv.y = mix(uv.y, headUv.y + slideOffset, slideMask);
          lidLashLine += exp(-pow((headUv.y - rimY) / 0.0015, 2.0)) * horizFade * smoothstep(0.05, 0.35, effClose);
          lidCreaseShade += slideMask * smoothstep(rimY, topEdge + 0.004, headUv.y) * 0.14 * effClose;
        }
      }
    }

    // Subtle UV up/down articulation of the foreground hand/wrist (u ~ 0.56..0.90, v ~ 0.06..0.20)
    float handUvZone = exp(-pow((vUv.y - 0.132) / 0.058, 2.0)) * smoothstep(0.52, 0.61, vUv.x) * smoothstep(0.95, 0.85, vUv.x);
    float handLever = clamp((0.93 - vUv.x) / 0.34, 0.15, 1.0);
    uv.y -= handUvZone * handLever * uHandLift * 0.014;

    // Pixel-verified mouth geometry: corners (0.497, 0.634) .. (0.594, 0.634), center seam (0.5455, 0.6305)
    vec2 mouthCenter = vec2(0.5455, 0.6305);
    float baseHalfW = 0.0485;
    float widthFactor = 1.0 + (uMouthWide - 0.43) * 0.18 - uMouthRound * 0.27;
    float effHalfW = baseHalfW * clamp(widthFactor, 0.66, 1.18);

    float mx = (headUv.x - mouthCenter.x) / effHalfW;
    float absMx = abs(mx);
    float lipArch = pow(max(0.0, 1.0 - mx * mx), 1.32);

    // Subtle risorius mouth corner lift & rounding/widening
    vec2 cornerZone = (headUv - mouthCenter) / vec2(0.066, 0.025);
    float cornerInfluence = exp(-dot(cornerZone, cornerZone) * 1.5);
    float horizShape = (uMouthRound * 0.25 - (uMouthWide - 0.43) * 0.17);
    uv.x += cornerInfluence * (headUv.x - mouthCenter.x) * horizShape;
    float cornerLiftMask = smoothstep(0.45, 0.98, absMx) * cornerInfluence;
    uv.y -= cornerLiftMask * (warmSmile * 0.0024 + max(0.0, uMouthWide - 0.43) * 0.0020);

    // Exact curved parting seam y along the lips (0.6305 center rising cleanly to 0.6341 corners)
    float seamY = 0.6305 + 0.0036 * min(1.0, mx * mx);

    float openAmount = clamp(uJawOpen, 0.0, 1.0);
    float pressAmount = clamp(uLipPress, 0.0, 1.0);

    // Plosive seal (M/B/P): gently compresses upper & lower lips together at the seam
    float pressShift = pressAmount * 0.0017 * lipArch;
    float upperGap = openAmount * 0.0030 * lipArch;
    float lowerGap = openAmount * 0.0182 * lipArch;
    float gapSpan = upperGap + lowerGap;

    float inCavityMask = 0.0;
    float cavityYNorm = 0.5;
    float extraShadow = 0.0;

    if (headUv.y >= seamY + upperGap) {
      // Upper lip region: lifts slightly while keeping nose locked completely stationary
      float dyUp = headUv.y - (seamY + upperGap);
      float noseLock = smoothstep(0.656, 0.634, headUv.y);
      uv.y -= upperGap * exp(-dyUp / 0.0085) * noseLock;
      uv.y += pressShift * exp(-dyUp / 0.0065) * noseLock;
    } else if (headUv.y <= seamY - lowerGap) {
      // Lower lip & chin region: moves downward monotonically from exact seamY with zero nose bleed
      float dyDn = (seamY - lowerGap) - headUv.y;
      float chinTaper = smoothstep(0.534, 0.582, headUv.y);
      float jawW = exp(-pow((headUv.x - mouthCenter.x) / 0.072, 2.0));
      float chinProfile = mix(lipArch, jawW, smoothstep(0.002, 0.016, dyDn));
      float dropAmt = openAmount * 0.0182 * chinProfile;
      // Labiodental (F/V): central lower lip tucks softly under upper incisors
      float labioTuck = pressAmount * smoothstep(0.02, 0.14, openAmount) * 0.0018 * lipArch * exp(-dyDn / 0.006);
      uv.y += dropAmt * exp(-dyDn / 0.031) * chinTaper;
      uv.y -= (pressShift * exp(-dyDn / 0.0075) + labioTuck) * chinTaper;
      // Under-lip crease & submental shadow as jaw drops
      extraShadow = openAmount * (0.11 * exp(-dyDn / 0.012) * lipArch + 0.07 * exp(-pow((headUv.y - 0.566) / 0.012, 2.0)) * jawW);
    } else {
      // Inside exact parted lip gap: sculpted oral cavity, teeth arch, wet lip rim & tongue
      if (gapSpan > 0.0007 && absMx < 0.995) {
        cavityYNorm = clamp((headUv.y - (seamY - lowerGap)) / gapSpan, 0.0, 1.0);
        float edgeFeather = smoothstep(0.0, 0.11, cavityYNorm) * smoothstep(1.0, 0.89, cavityYNorm);
        float cornerFeather = smoothstep(1.0, 0.82, absMx);
        inCavityMask = clamp(edgeFeather * cornerFeather * smoothstep(0.0007, 0.0024, gapSpan), 0.0, 1.0);
      }
      uv.y = seamY;
    }

    vec4 tex = texture2D(uMap, clamp(uv, 0.001, 0.999));

    // Directional studio keylight micro-response as head rotates subtly & subtle sheen on raised hand
    float keyWrap = 1.0 + faceWeight * ((headUv.x - 0.541) * uHeadYaw * 0.18 - (headUv.y - 0.688) * uHeadPitch * 0.12);
    tex.rgb *= clamp(keyWrap, 0.95, 1.05);

    float handLiftLight = handUvZone * handLever * clamp(uHandLift, 0.0, 1.0) * 0.06;
    float underHandShadow = exp(-pow((vUv.y - 0.062) / 0.025, 2.0)) * smoothstep(0.54, 0.64, vUv.x) * smoothstep(0.90, 0.78, vUv.x) * clamp(uHandLift, 0.0, 1.0) * 0.16;
    tex.rgb *= (1.0 + handLiftLight - underHandShadow);

    // Subtle crease compression shadow for M/B/P plosives + natural jaw drop under-shadow
    float pressLine = pressAmount * 0.21 * exp(-pow((headUv.y - seamY) / 0.0024, 2.0)) * lipArch;
    tex.rgb *= (1.0 - extraShadow - pressLine);

    // Eyelash & upper-lid crease darkening along moving upper-eyelid rim when eyelids close
    float blinkShadow = clamp(lidLashLine * 0.44 + lidCreaseShade, 0.0, 0.56);
    tex.rgb *= (1.0 - blinkShadow);

    // Live wet corneal catchlight glint that tracks subtle eye gaze when eyes are open
    float eyeOpen = 1.0 - smoothstep(0.22, 0.68, effClose);
    vec2 catchOffset = vec2(-0.0022, 0.0018) + uEyeGaze * vec2(0.0024, 0.0016);
    float leCatch = pow(ellipseMask(headUv, leCenter + catchOffset, vec2(0.0026, 0.0022)), 2.2);
    float reCatch = pow(ellipseMask(headUv, reCenter + catchOffset, vec2(0.0026, 0.0022)), 2.2);
    tex.rgb += vec3(0.20, 0.19, 0.18) * (leCatch + reCatch) * eyeOpen;

    // Photoreal oral interior: deep palatal shadow, sculpted upper & lower dental arch, tongue, wet rim
    if (inCavityMask > 0.01) {
      float cornerDepth = 0.50 + 0.50 * pow(max(0.0, 1.0 - mx * mx * 0.85), 0.75);
      vec3 deepMouth = vec3(0.036, 0.012, 0.015);

      // Upper teeth arch with central incisal translucency & gumline cast shadow
      float upperTeethWin = smoothstep(0.47, 0.63, cavityYNorm) * smoothstep(0.97, 0.82, cavityYNorm);
      float teethArchSpan = smoothstep(0.86, 0.34, absMx);
      float toothGaps = 0.92 + 0.08 * cos(mx * 17.5);
      float gumShadow = mix(0.55, 1.0, smoothstep(0.95, 0.72, cavityYNorm));
      float incisalGlow = smoothstep(0.52, 0.64, cavityYNorm) * smoothstep(0.76, 0.60, cavityYNorm);
      vec3 upperTeethCol = vec3(0.78, 0.73, 0.68) * toothGaps * gumShadow * (0.55 + 0.45 * cornerDepth);
      upperTeethCol = mix(upperTeethCol, vec3(0.84, 0.80, 0.75), incisalGlow * 0.25);
      float upperTeethMix = upperTeethWin * teethArchSpan * smoothstep(0.06, 0.24, openAmount);

      // Subtle muted lower teeth glint only on open vowels or wide fricatives
      float lowerTeethWin = smoothstep(0.09, 0.17, cavityYNorm) * smoothstep(0.25, 0.17, cavityYNorm);
      float lowerTeethMix = lowerTeethWin * smoothstep(0.68, 0.20, absMx) * smoothstep(0.25, 0.66, openAmount) * (0.45 + 0.55 * smoothstep(0.45, 0.85, uMouthWide));
      vec3 lowerTeethCol = vec3(0.55, 0.50, 0.47) * (0.93 + 0.07 * cos(mx * 21.0));

      // Warm tongue body + subtle alveolar tip lift for spread consonants (L/T/D/S)
      float alveolarLift = smoothstep(0.60, 0.88, uMouthWide) * smoothstep(0.48, 0.16, openAmount) * 0.12;
      float tongueWin = smoothstep(0.06, 0.25, cavityYNorm) * smoothstep(0.48 + alveolarLift, 0.26, cavityYNorm);
      float tongueMix = tongueWin * smoothstep(0.74, 0.22, absMx) * smoothstep(0.16, 0.52, openAmount);
      vec3 tongueCol = vec3(0.31, 0.115, 0.12) * (0.72 + 0.28 * cornerDepth);

      // Soft warm specular wet-line just inside lower lip vermilion
      float wetRim = smoothstep(0.01, 0.06, cavityYNorm) * smoothstep(0.12, 0.05, cavityYNorm) * lipArch;

      vec3 cavityColor = mix(deepMouth, tongueCol, tongueMix * 0.78);
      cavityColor = mix(cavityColor, lowerTeethCol, lowerTeethMix * 0.55);
      cavityColor = mix(cavityColor, upperTeethCol, upperTeethMix * 0.90);
      cavityColor += vec3(0.16, 0.08, 0.07) * wetRim * (0.5 + 0.5 * openAmount);

      float rimAo = 0.58 + 0.42 * smoothstep(0.0, 0.20, cavityYNorm) * smoothstep(1.0, 0.84, cavityYNorm);
      cavityColor *= rimAo * (0.70 + 0.30 * cornerDepth);

      tex.rgb = mix(tex.rgb, cavityColor, inCavityMask * 0.96);
    }

    gl_FragColor = tex;
  }
`;

export const AveryBroadcastPortrait: React.FC<AveryBroadcastPortraitProps> = ({
  mode,
  audioLevel,
  activeWord,
  spectral,
  hardware,
  compact = false,
  onInteract,
}) => {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageWrapRef = useRef<HTMLDivElement>(null);
  const [fallbackImg, setFallbackImg] = useState(false);
  const [portraitSize, setPortraitSize] = useState<{ width: number; height: number } | null>(null);

  const liveRef = useRef({
    mode,
    audioLevel,
    activeWord,
    spectral,
    pointerX: 0,
    pointerY: 0,
  });

  useEffect(() => {
    liveRef.current.mode = mode;
    liveRef.current.audioLevel = audioLevel;
    liveRef.current.activeWord = activeWord;
    liveRef.current.spectral = spectral;
  }, [mode, audioLevel, activeWord, spectral]);

  useEffect(() => {
    if (compact) return;
    const wrap = stageWrapRef.current;
    if (!wrap) return;

    const updateSize = () => {
      const rect = wrap.getBoundingClientRect();
      const padX = rect.width < 520 ? 16 : 32;
      const padY = rect.height < 420 ? 12 : 24;
      const availW = Math.max(160, rect.width - padX);
      const availH = Math.max(180, rect.height - padY);
      const aspect = 3 / 4;
      const h = Math.min(availH, availW / aspect, 660);
      const w = h * aspect;
      setPortraitSize({ width: Math.round(w), height: Math.round(h) });
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [compact]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let disposed = false;
    let frameId = 0;
    const isSoftwareGl = hardware?.isSoftwareGl ?? false;
    const maxDpr = hardware?.maxPixelRatio ?? 1.5;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
        alpha: false,
      });
    } catch {
      setFallbackImg(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    const w = host.clientWidth || 420;
    const h = host.clientHeight || 560;
    renderer.setSize(w, h);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x101319);
    const camera = new THREE.PerspectiveCamera(32, w / h, 0.1, 10);
    camera.position.set(0, 0, 1.65);

    const uniforms = {
      uMap: { value: null as THREE.Texture | null },
      uTime: { value: 0 },
      uHeadYaw: { value: 0 },
      uHeadPitch: { value: 0 },
      uHeadRoll: { value: 0 },
      uTorsoLean: { value: 0 },
      uBreath: { value: 0 },
      uHandLift: { value: 0 },
      uHairSway: { value: 0 },
      uBlink: { value: 0 },
      uBrowLift: { value: 0 },
      uSmile: { value: 0.28 },
      uJawOpen: { value: 0 },
      uMouthWide: { value: 0.43 },
      uMouthRound: { value: 0.04 },
      uLipPress: { value: 0.0 },
      uEyeGaze: { value: new THREE.Vector2(0, 0) },
    };

    const geo = new THREE.PlaneGeometry(0.747 * 1.06, 1.0 * 1.06, 48, 64);
    const mat = new THREE.ShaderMaterial({
      uniforms,
      vertexShader: PORTRAIT_VERT,
      fragmentShader: PORTRAIT_FRAG,
    });
    const mesh = new THREE.Mesh(geo, mat);
    scene.add(mesh);

    let portraitTex: THREE.Texture | null = null;
    const texLoader = new THREE.TextureLoader();
    texLoader.load(
      '/src/assets/images/avery_reid_portrait_1797226982232.jpg',
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        portraitTex = tex;
        uniforms.uMap.value = tex;
      },
      undefined,
      () => {
        if (!disposed) setFallbackImg(true);
      },
    );

    const clock = new THREE.Clock();
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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
        const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (st === gl.UNSIGNALED) frameId = window.setTimeout(poll, 5);
        else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    let emphasisEnv = 0;
    let stressEnv = 0;
    let lastDispatchedViseme = 'rest';
    let nextBlinkAt = 2.6;
    let blinkStartAt = -1;
    let saccadeTargetX = 0;
    let saccadeTargetY = 0;
    let nextSaccadeAt = 1.4;

    function tick() {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const t = clock.getElapsedTime();
      const s = liveRef.current;

      const cw = host?.clientWidth || 420;
      const ch = host?.clientHeight || 560;
      if (renderer.domElement.clientWidth !== cw || renderer.domElement.clientHeight !== ch) {
        camera.aspect = cw / ch;
        camera.updateProjectionMatrix();
        renderer.setSize(cw, ch);
      }

      // Fit portrait plane cleanly inside frame without clipping head
      const planeAspect = 0.747;
      const viewAspect = cw / ch;
      camera.position.z = viewAspect < planeAspect ? (planeAspect / viewAspect) * 1.62 : 1.62;

      const liveTel = readSyncedAudioTelemetry();
      const useTel = s.mode === 'speaking' && (liveTel.speaking || liveTel.level > 0);
      const effLevel = useTel ? liveTel.level : s.audioLevel;
      const effWord = useTel ? liveTel.activeWord : s.activeWord;
      const effSpectral = useTel ? liveTel.spectral : s.spectral;

      const viseme = computeVisemeFrame(s.mode, effLevel, effWord, t, effSpectral);
      if (viseme.code !== lastDispatchedViseme) {
        lastDispatchedViseme = viseme.code;
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('avery-viseme-event', { detail: { viseme: viseme.code } }));
        }
      }

      // Fast-attack / conversational-decay envelope + syllable stress emphasis
      const targetEmp = viseme.speechEnergy;
      emphasisEnv = THREE.MathUtils.damp(
        emphasisEnv,
        targetEmp,
        targetEmp > emphasisEnv ? 18 : 3.8,
        dt,
      );
      stressEnv = THREE.MathUtils.damp(
        stressEnv,
        viseme.stress,
        viseme.stress > stressEnv ? 22 : 4.2,
        dt,
      );

      // Natural asymmetrical blink cadence (65ms close / 145ms open, occasional quick double-blink)
      if (!reduced && t >= nextBlinkAt && blinkStartAt < 0) {
        blinkStartAt = t;
      }
      let targetBlink = 0;
      if (!reduced && blinkStartAt >= 0) {
        const elapsed = t - blinkStartAt;
        if (elapsed < 0.065) {
          targetBlink = elapsed / 0.065;
        } else if (elapsed < 0.21) {
          targetBlink = Math.pow(1 - (elapsed - 0.065) / 0.145, 0.8);
        } else {
          blinkStartAt = -1;
          const jitter = ((Math.sin(t * 17.3) + 1) * 0.5);
          nextBlinkAt = t + (jitter < 0.18 ? 0.34 : 2.9 + jitter * 2.8);
        }
      }

      // Hold-and-jump human eye saccadic fixations + thinking gaze
      if (!reduced && t >= nextSaccadeAt) {
        const seedA = Math.sin(t * 23.7);
        const seedB = Math.cos(t * 19.1);
        saccadeTargetX = seedA * (s.mode === 'speaking' ? 0.34 : 0.26);
        saccadeTargetY = seedB * (s.mode === 'speaking' ? 0.24 : 0.18);
        nextSaccadeAt = t + (s.mode === 'speaking' ? 0.78 : 1.05) + ((seedA + 1) * 0.5) * 1.15;
      }

      const speakNod =
        !reduced && s.mode === 'speaking'
          ? emphasisEnv * (0.28 + 0.22 * Math.sin(t * 4.2)) + stressEnv * 0.36
          : s.mode === 'listening'
            ? 0.20 + Math.sin(t * 1.4) * 0.05
            : Math.sin(t * 0.75) * 0.08;

      const speakYaw =
        !reduced && s.mode === 'speaking'
          ? Math.sin(t * 0.72) * 0.26 * (0.45 + 0.55 * emphasisEnv) + Math.cos(t * 1.35) * 0.12 * stressEnv
          : !reduced
            ? Math.sin(t * 0.52) * 0.12
            : 0;

      const speakTilt =
        reduced
          ? 0
          : s.mode === 'speaking'
            ? (0.28 + emphasisEnv * 0.72 + stressEnv * 0.35) *
              (Math.sin(t * 0.95) * 0.65 + Math.cos(t * 1.85) * 0.28)
            : s.mode === 'listening'
              ? 0.36 + Math.sin(t * 0.8) * 0.06
              : s.mode === 'thinking'
                ? -0.42
                : Math.sin(t * 0.45) * 0.08;

      const targetYaw = s.pointerX * 0.48 + speakYaw;

      const targetHandLift = reduced
        ? 0
        : s.mode === 'speaking'
          ? emphasisEnv * (0.44 + 0.46 * Math.sin(t * 2.65) + 0.18 * Math.cos(t * 4.3)) +
            stressEnv * 0.48
          : s.mode === 'listening'
            ? 0.05 + Math.sin(t * 1.35) * 0.04
            : Math.sin(t * 1.35) * 0.03;

      const thinkEyeX = s.mode === 'thinking' ? 0.36 : 0;
      const thinkEyeY = s.mode === 'thinking' ? 0.30 : 0;

      uniforms.uTime.value = t;
      uniforms.uBreath.value = reduced ? 0 : Math.sin(t * 1.35);
      uniforms.uHeadYaw.value = THREE.MathUtils.damp(uniforms.uHeadYaw.value, targetYaw, 6, dt);
      uniforms.uHairSway.value = THREE.MathUtils.damp(uniforms.uHairSway.value, uniforms.uHeadYaw.value, 3.2, dt);
      uniforms.uHeadPitch.value = THREE.MathUtils.damp(
        uniforms.uHeadPitch.value,
        -s.pointerY * 0.34 + speakNod,
        7.5,
        dt,
      );
      uniforms.uHeadRoll.value = THREE.MathUtils.damp(uniforms.uHeadRoll.value, speakTilt, 4.8, dt);
      uniforms.uTorsoLean.value = THREE.MathUtils.damp(
        uniforms.uTorsoLean.value,
        s.mode === 'speaking' ? emphasisEnv * 0.50 + stressEnv * 0.45 : s.mode === 'listening' ? 0.24 : 0,
        4.2,
        dt,
      );
      uniforms.uHandLift.value = THREE.MathUtils.damp(uniforms.uHandLift.value, targetHandLift, 6.5, dt);
      uniforms.uEyeGaze.value.x = THREE.MathUtils.damp(
        uniforms.uEyeGaze.value.x,
        THREE.MathUtils.clamp(s.pointerX * 0.72 + saccadeTargetX + thinkEyeX, -1, 1),
        22,
        dt,
      );
      uniforms.uEyeGaze.value.y = THREE.MathUtils.damp(
        uniforms.uEyeGaze.value.y,
        THREE.MathUtils.clamp(-s.pointerY * 0.72 + saccadeTargetY + thinkEyeY, -1, 1),
        22,
        dt,
      );
      uniforms.uBlink.value = THREE.MathUtils.damp(uniforms.uBlink.value, targetBlink, 36, dt);
      uniforms.uBrowLift.value = THREE.MathUtils.damp(uniforms.uBrowLift.value, viseme.browLift, 16, dt);
      uniforms.uSmile.value = THREE.MathUtils.damp(uniforms.uSmile.value, viseme.smile, 10, dt);
      uniforms.uJawOpen.value = THREE.MathUtils.damp(
        uniforms.uJawOpen.value,
        viseme.jawOpen,
        viseme.jawOpen > uniforms.uJawOpen.value ? 36 : 46,
        dt,
      );
      uniforms.uMouthWide.value = THREE.MathUtils.damp(uniforms.uMouthWide.value, viseme.mouthWidth, 28, dt);
      uniforms.uMouthRound.value = THREE.MathUtils.damp(uniforms.uMouthRound.value, viseme.mouthRound, 28, dt);
      uniforms.uLipPress.value = THREE.MathUtils.damp(uniforms.uLipPress.value, viseme.lipPress, 36, dt);

      if (uniforms.uMap.value) {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) afterDraw(tick);
      else frameId = requestAnimationFrame(tick);
    }

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      geo.dispose();
      mat.dispose();
      portraitTex?.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [hardware?.isSoftwareGl, hardware?.maxPixelRatio]);

  const bars = useMemo(() => {
    const count = compact ? 14 : 24;
    return Array.from({ length: count }, (_, idx) => {
      const centerDist = Math.abs(idx - (count - 1) / 2) / ((count - 1) / 2);
      const envelope = 1 - centerDist * 0.65;
      const wave =
        mode === 'speaking'
          ? 0.18 +
            Math.min(
              0.82,
              audioLevel * 1.15 * envelope * (0.65 + 0.35 * Math.sin(idx * 1.3 + audioLevel * 9)),
            )
          : mode === 'listening'
            ? 0.14 + 0.12 * envelope
            : 0.08;
      return Math.max(0.08, Math.min(1, wave));
    });
  }, [mode, audioLevel, compact]);

  return (
    <div
      ref={stageWrapRef}
      className="relative w-full h-full bg-[#0B0D11] overflow-hidden flex items-center justify-center p-2 sm:p-3"
      onPointerMove={(e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        liveRef.current.pointerX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
        liveRef.current.pointerY = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1;
      }}
      onPointerLeave={() => {
        liveRef.current.pointerX = 0;
        liveRef.current.pointerY = 0;
      }}
    >
      {!compact && (
        <img
          src="/src/assets/images/studio_executive_backdrop_1797226982703.jpg"
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35 scale-105"
        />
      )}
      <div className="absolute inset-0 bg-gradient-to-b from-[#0B0D11]/65 via-transparent to-[#0B0D11]/90" />

      <div
        role={onInteract ? 'button' : undefined}
        tabIndex={onInteract ? 0 : undefined}
        onClick={onInteract}
        onKeyDown={(e) => {
          if (onInteract && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            onInteract();
          }
        }}
        title={onInteract ? 'Click to talk with Avery' : undefined}
        style={!compact && portraitSize ? { width: `${portraitSize.width}px`, height: `${portraitSize.height}px` } : undefined}
        className={`relative z-10 overflow-hidden ${
          compact
            ? 'w-full h-full'
            : 'max-w-full max-h-full aspect-[3/4] rounded-2xl border border-white/15 shadow-2xl bg-[#101319]'
        } ${onInteract ? 'cursor-pointer hover:border-[#D4A373]/50 transition-colors focus:outline-none focus:ring-2 focus:ring-[#D4A373]/60' : ''}`}
      >
        {!fallbackImg ? (
          <div
            ref={hostRef}
            className="w-full h-full"
            role="img"
            aria-label={`Avery live portrait, currently ${mode}`}
          />
        ) : (
          <img
            src="/src/assets/images/avery_reid_portrait_1797226982232.jpg"
            alt="Avery, UNIFIED7 Digital Human"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover object-top"
          />
        )}

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent pt-12 pb-4 px-5 flex items-end justify-between gap-4 pointer-events-none">
          <div className="min-w-0">
            <p className="text-[11px] text-[#D4A373] tracking-wide">
              Interactive Digital Twin · Transparent AI
            </p>
            <p className="text-xs text-[#E5E2DC] truncate mt-0.5">
              {mode === 'speaking' && activeWord
                ? `Speaking · “${activeWord}”`
                : mode === 'speaking'
                  ? 'Speaking live'
                  : mode === 'listening'
                    ? 'Listening live · interrupt anytime'
                    : mode === 'thinking'
                      ? 'Formulating perspective'
                      : onInteract
                        ? 'Ready · click portrait or speak to converse'
                        : 'Ready for live conversation'}
            </p>
          </div>

          <div aria-hidden="true" className="flex items-end gap-0.5 h-6 shrink-0">
            {bars.map((h, i) => (
              <span
                key={i}
                className="w-0.5 rounded-full bg-[#D4A373] transition-transform duration-75 origin-bottom"
                style={{
                  height: '22px',
                  transform: `scaleY(${h})`,
                  opacity: mode === 'speaking' ? 0.92 : 0.45,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
