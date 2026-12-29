export type RenderTier = 'high' | 'balanced' | 'eco' | 'software';

export interface ClientHardwareReport {
  platform: 'Windows' | 'Android' | 'macOS' | 'Linux' | 'iOS' | 'Unknown';
  cpuCores: number;
  deviceMemoryGb: number | null;
  gpuRenderer: string;
  isSoftwareGl: boolean;
  webgpuAvailable: boolean;
  webgl2Available: boolean;
  online: boolean;
  tier: RenderTier;
  maxPixelRatio: number;
  targetFps: number;
  shadowsEnabled: boolean;
}

function detectPlatform(): ClientHardwareReport['platform'] {
  if (typeof navigator === 'undefined') return 'Unknown';
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) return 'Android';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iOS';
  if (/Win/i.test(ua)) return 'Windows';
  if (/Mac/i.test(ua)) return 'macOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Unknown';
}

export function detectClientHardware(overrideTier?: RenderTier | 'auto'): ClientHardwareReport {
  let gpuRenderer = 'Unavailable';
  let webgl2Available = false;
  let isSoftwareGl = false;

  if (typeof document !== 'undefined') {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (gl) {
      webgl2Available = true;
      const debugExt = gl.getExtension('WEBGL_debug_renderer_info');
      const param = debugExt ? debugExt.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      gpuRenderer = String(gl.getParameter(param) || 'WebGL2 Device');
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpuRenderer);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    } else {
      isSoftwareGl = true;
    }
  }

  const cpuCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const navMem =
    typeof navigator !== 'undefined' && 'deviceMemory' in navigator
      ? Number((navigator as Navigator & { deviceMemory?: number }).deviceMemory || 0) || null
      : null;
  const webgpuAvailable = typeof navigator !== 'undefined' && 'gpu' in navigator;
  const online = typeof navigator !== 'undefined' ? navigator.onLine : true;

  let computedTier: RenderTier = 'balanced';
  if (isSoftwareGl || !webgl2Available) {
    computedTier = 'software';
  } else if (cpuCores >= 8 && (navMem === null || navMem >= 8) && /NVIDIA|Radeon|Apple|RTX|RX /i.test(gpuRenderer)) {
    computedTier = 'high';
  } else if (cpuCores <= 4 || (navMem !== null && navMem <= 4)) {
    computedTier = 'eco';
  }

  const tier: RenderTier =
    overrideTier && overrideTier !== 'auto' ? overrideTier : computedTier;

  const settingsByTier: Record<
    RenderTier,
    { maxPixelRatio: number; targetFps: number; shadowsEnabled: boolean }
  > = {
    high: { maxPixelRatio: 2, targetFps: 60, shadowsEnabled: true },
    balanced: { maxPixelRatio: 1.5, targetFps: 45, shadowsEnabled: true },
    eco: { maxPixelRatio: 1, targetFps: 30, shadowsEnabled: false },
    software: { maxPixelRatio: 1, targetFps: 15, shadowsEnabled: false },
  };

  return {
    platform: detectPlatform(),
    cpuCores,
    deviceMemoryGb: navMem,
    gpuRenderer,
    isSoftwareGl,
    webgpuAvailable,
    webgl2Available,
    online,
    tier,
    ...settingsByTier[tier],
  };
}
