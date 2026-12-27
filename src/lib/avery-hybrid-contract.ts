export const HYBRID_UNIFIED7_BACKEND_ORIGIN = 'https://sovereigns.ca';
export const HYBRID_TERMUX_HEALTH_PATH = '/api/avery/termux/health';
export const HYBRID_TERMUX_EXPECTED_PROTOCOL = 'termux-native-v2';
export const HYBRID_TERMUX_EXPECTED_AUTH_MODE = 'bearer-device-token';
export const HYBRID_TERMUX_EXPECTED_VERSION = '2.0.0';

export const NATIVE_DEV_ALLOWED_SCOPES = [
  'termux:read',
  'termux:write',
  'termux:exec',
] as const;

export type NativeDevScope = (typeof NATIVE_DEV_ALLOWED_SCOPES)[number];

export type HybridInitiationSource =
  | 'authenticated-owner-ui'
  | 'trust-mesh-signed-intent'
  | 'termux-agent'
  | 'voice-transcript'
  | 'memory-vault'
  | 'gemini-tool';

export interface TermuxHealthPayload {
  ok?: boolean;
  service?: string;
  version?: string;
  protocol?: string;
  authMode?: string;
  cookieRequired?: boolean;
  agentScriptPath?: string;
  agentScriptSha256?: string;
  agentScriptBytes?: number;
  isPreviewCookieGated?: boolean;
  timestamp?: string;
}

export interface TermuxBridgeCompatibilityReport {
  compatible: boolean;
  mismatches: string[];
  warnings: string[];
  cloudOrigin: string;
  cloudReachable: boolean;
  cloudHttpStatus: number | null;
  cloudProtocol: string | null;
  cloudVersion: string | null;
  cloudAuthMode: string | null;
  cloudCookieRequired: boolean | null;
  cloudPreviewCookieGated: boolean | null;
  cloudAgentScriptSha256: string | null;
  localAgentScriptSha256: string | null;
  scriptShaMatches: boolean | null;
  checkedAt: string;
}

export interface FinancialSigningVerificationInput {
  source: HybridInitiationSource;
  mfaVerified: boolean;
  ownerBindingMatched: boolean;
  signerMatchesAuthority: boolean;
  signerMatchesConnectedWallet: boolean;
  ed25519IntentVerified: boolean;
  grantActiveAndUnrevoked: boolean;
  providerLiveVerified: boolean;
}

export interface ReconciliationDomainSummary {
  domain: 'persistent-memory' | 'voice-recognition' | 'trust-mesh' | 'authentication' | 'signer-interface';
  primaryAveryFiles: string[];
  unified7MainFiles: string[];
  syncOwnerRuntimeBranch: 'not-found-on-remote-github';
  isolationPolicy: string;
}

export const HYBRID_RECONCILIATION_MATRIX: readonly ReconciliationDomainSummary[] = [
  {
    domain: 'persistent-memory',
    primaryAveryFiles: ['server/avery-crypto-memory.ts'],
    unified7MainFiles: [
      'src/lib/avery-memory.ts',
      'ops/portable/sql/004-avery-memory.sql',
      'scripts/test-avery-memory.ts',
    ],
    syncOwnerRuntimeBranch: 'not-found-on-remote-github',
    isolationPolicy:
      'Keep local AES-256-GCM vault primary and isolated from PostgreSQL unified7_avery_memory. Both enforce monotonic revisions and owner-tag isolation with zero ledger/signing permissions.',
  },
  {
    domain: 'voice-recognition',
    primaryAveryFiles: ['src/lib/avery-voice-duplex.ts', 'server/avery-identity-session.ts'],
    unified7MainFiles: [
      'src/lib/avery-voice-engine.ts',
      'src/lib/avery-voice.ts',
      'src/lib/voice-navigation.ts',
    ],
    syncOwnerRuntimeBranch: 'not-found-on-remote-github',
    isolationPolicy:
      'Preserve Gemini Live/TTS voice config (Kore) and salted scrypt voice passphrase check. Transcription and navigation commands remain strictly separated from authentication and signing.',
  },
  {
    domain: 'trust-mesh',
    primaryAveryFiles: ['server/avery-execution-gate.ts', 'server/avery-connection-registry.ts'],
    unified7MainFiles: [
      'ops/portable/sql/002-trust-mesh.sql',
      'src/lib/transaction-intent.ts',
      'src/lib/trust-provider.ts',
      'src/lib/trusted-intent-executor.ts',
      'src/lib/integration-trust.ts',
    ],
    syncOwnerRuntimeBranch: 'not-found-on-remote-github',
    isolationPolicy:
      'Studio handoff tickets never substitute for UNIFIED7 Ed25519 SignedTransactionIntent verification, active trust grants, and LIVE_VERIFIED settlement evidence.',
  },
  {
    domain: 'authentication',
    primaryAveryFiles: ['server/avery-identity-session.ts', 'server/avery-termux-bridge.ts'],
    unified7MainFiles: [
      'src/lib/auth-security.ts',
      'api/auth-session.ts',
      'src/lib/owner-binding.ts',
      'api/avery-termux.ts',
    ],
    syncOwnerRuntimeBranch: 'not-found-on-remote-github',
    isolationPolicy:
      'Keep three auth planes isolated: Avery owner session (avown_), UNIFIED7 owner MFA session (cb_session + mfaVersion + owner-binding), and Termux dev device token (avtmx_).',
  },
  {
    domain: 'signer-interface',
    primaryAveryFiles: ['server/avery-execution-gate.ts'],
    unified7MainFiles: [
      'src/lib/vault-storage.ts',
      'api/live-execution-gate.ts',
      'scripts/test-evm-signer-authorization.ts',
    ],
    syncOwnerRuntimeBranch: 'not-found-on-remote-github',
    isolationPolicy:
      'Financial signing remains independently authenticated via MFA, owner binding, verifyWalletSignerForExecution (authority + connected wallet match), and Ed25519 Trust Mesh intent. Primary Avery stays non-custodial.',
  },
];

const FORBIDDEN_NATIVE_SCOPE_PATTERN =
  /(sign|wallet|vault|ledger|transfer|withdraw|swap|trade|payout|bank|card|admin|owner|trust|secret|key|credential|memory)/i;

export function assertNativeDevScopesRestricted(scopes: readonly string[]): {
  ok: boolean;
  allowed: NativeDevScope[];
  rejected: string[];
} {
  const allowedSet = new Set<string>(NATIVE_DEV_ALLOWED_SCOPES);
  const allowed: NativeDevScope[] = [];
  const rejected: string[] = [];

  for (const raw of scopes) {
    const scope = String(raw || '').trim();
    if (!scope) continue;
    if (allowedSet.has(scope) && !FORBIDDEN_NATIVE_SCOPE_PATTERN.test(scope)) {
      if (!allowed.includes(scope as NativeDevScope)) {
        allowed.push(scope as NativeDevScope);
      }
    } else {
      rejected.push(scope);
    }
  }

  return {
    ok: rejected.length === 0 && allowed.length > 0,
    allowed,
    rejected,
  };
}

export function verifyIndependentFinancialSigningBoundary(
  input: FinancialSigningVerificationInput,
): { authorized: boolean; reasons: string[] } {
  const reasons: string[] = [];

  if (
    input.source === 'termux-agent' ||
    input.source === 'voice-transcript' ||
    input.source === 'memory-vault' ||
    input.source === 'gemini-tool'
  ) {
    reasons.push(`SOURCE_NOT_PERMITTED_FOR_SIGNING:${input.source}`);
  }
  if (!input.mfaVerified) reasons.push('MFA_VERIFICATION_REQUIRED');
  if (!input.ownerBindingMatched) reasons.push('OWNER_BINDING_MISMATCH');
  if (!input.signerMatchesAuthority) reasons.push('SIGNER_AUTHORITY_MISMATCH');
  if (!input.signerMatchesConnectedWallet) reasons.push('CONNECTED_WALLET_MISMATCH');
  if (!input.ed25519IntentVerified) reasons.push('ED25519_INTENT_UNVERIFIED');
  if (!input.grantActiveAndUnrevoked) reasons.push('TRUST_GRANT_INACTIVE');
  if (!input.providerLiveVerified) reasons.push('PROVIDER_NOT_LIVE_VERIFIED');

  return { authorized: reasons.length === 0, reasons };
}

export function evaluateTermuxBridgeCompatibility(
  localHealth: TermuxHealthPayload,
  cloudHealth: TermuxHealthPayload | null,
  cloudHttpStatus: number | null,
): TermuxBridgeCompatibilityReport {
  const mismatches: string[] = [];
  const warnings: string[] = [];

  const cloudReachable = Boolean(cloudHealth && cloudHttpStatus === 200 && cloudHealth.ok === true);
  if (!cloudReachable) {
    mismatches.push(`CLOUD_TERMUX_HEALTH_UNAVAILABLE:HTTP_${cloudHttpStatus ?? 'NONE'}`);
  } else if (cloudHealth) {
    if (cloudHealth.service !== 'avery-termux-bridge') {
      mismatches.push(`SERVICE_MISMATCH:${String(cloudHealth.service)}`);
    }
    if (cloudHealth.protocol !== localHealth.protocol) {
      mismatches.push(`PROTOCOL_MISMATCH:local=${String(localHealth.protocol)},cloud=${String(cloudHealth.protocol)}`);
    }
    if (cloudHealth.authMode !== localHealth.authMode) {
      mismatches.push(`AUTH_MODE_MISMATCH:local=${String(localHealth.authMode)},cloud=${String(cloudHealth.authMode)}`);
    }
    if (cloudHealth.version !== localHealth.version) {
      mismatches.push(`VERSION_MISMATCH:local=${String(localHealth.version)},cloud=${String(cloudHealth.version)}`);
    }
    if (cloudHealth.cookieRequired !== false) {
      mismatches.push('CLOUD_COOKIE_REQUIRED_UNEXPECTED');
    }
    if (cloudHealth.isPreviewCookieGated === true) {
      mismatches.push('CLOUD_ENDPOINT_IS_PREVIEW_COOKIE_GATED');
    }
  }

  const cloudSha = cloudHealth?.agentScriptSha256 || null;
  const localSha = localHealth.agentScriptSha256 || null;
  const scriptShaMatches = cloudSha && localSha ? cloudSha === localSha : null;
  if (scriptShaMatches === false) {
    warnings.push(
      'AGENT_SCRIPT_SHA_DIFFERS_BY_HOST_CONFIG: expected when cloud embeds https://sovereigns.ca, Render /data state dir, and tuned poll/heartbeat intervals.',
    );
  }
  if (localHealth.isPreviewCookieGated === true) {
    warnings.push(
      'LOCAL_DEV_HOST_PREVIEW_COOKIE_GATED: use https://sovereigns.ca for native Termux machine-to-machine connections.',
    );
  }

  return {
    compatible: mismatches.length === 0,
    mismatches,
    warnings,
    cloudOrigin: HYBRID_UNIFIED7_BACKEND_ORIGIN,
    cloudReachable,
    cloudHttpStatus,
    cloudProtocol: cloudHealth?.protocol ?? null,
    cloudVersion: cloudHealth?.version ?? null,
    cloudAuthMode: cloudHealth?.authMode ?? null,
    cloudCookieRequired:
      typeof cloudHealth?.cookieRequired === 'boolean' ? cloudHealth.cookieRequired : null,
    cloudPreviewCookieGated:
      typeof cloudHealth?.isPreviewCookieGated === 'boolean'
        ? cloudHealth.isPreviewCookieGated
        : null,
    cloudAgentScriptSha256: cloudSha,
    localAgentScriptSha256: localSha,
    scriptShaMatches,
    checkedAt: new Date().toISOString(),
  };
}

export async function probeHybridBackendStatus(
  localHealth: TermuxHealthPayload,
): Promise<{
  backendOrigin: string;
  primaryImplementation: 'current-avery-app';
  legacyAveryStudioDemoReverted: false;
  termuxCompatibility: TermuxBridgeCompatibilityReport;
  reconciliationMatrix: readonly ReconciliationDomainSummary[];
}> {
  let cloudHealth: TermuxHealthPayload | null = null;
  let cloudHttpStatus: number | null = null;

  try {
    const res = await fetch(
      `${HYBRID_UNIFIED7_BACKEND_ORIGIN}${HYBRID_TERMUX_HEALTH_PATH}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'avery-hybrid-reconciliation-probe',
        },
        signal: AbortSignal.timeout(6000),
      },
    );
    cloudHttpStatus = res.status;
    if (res.ok) {
      cloudHealth = (await res.json()) as TermuxHealthPayload;
    }
  } catch {
    cloudHealth = null;
  }

  return {
    backendOrigin: HYBRID_UNIFIED7_BACKEND_ORIGIN,
    primaryImplementation: 'current-avery-app',
    legacyAveryStudioDemoReverted: false,
    termuxCompatibility: evaluateTermuxBridgeCompatibility(
      localHealth,
      cloudHealth,
      cloudHttpStatus,
    ),
    reconciliationMatrix: HYBRID_RECONCILIATION_MATRIX,
  };
}
