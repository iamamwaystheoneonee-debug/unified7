import crypto from 'node:crypto';
import fsSync from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

function sanitizeSessionId(raw: unknown): string {
  if (typeof raw !== 'string') return 'default-studio-session';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned || cleaned.length > 96) return 'default-studio-session';
  return cleaned;
}

export type TermuxScope = 'termux:read' | 'termux:write' | 'termux:exec';

export const ALL_TERMUX_SCOPES: TermuxScope[] = [
  'termux:read',
  'termux:write',
  'termux:exec',
];

export type TermuxTaskType =
  | 'list_dir'
  | 'read_file'
  | 'search_code'
  | 'write_file'
  | 'edit_file'
  | 'apply_patch'
  | 'git_status'
  | 'git_diff'
  | 'run_command';

export type TermuxTaskStatus =
  | 'PENDING_APPROVAL'
  | 'QUEUED'
  | 'RUNNING'
  | 'SUCCEEDED'
  | 'FAILED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'TIMED_OUT';

export type TermuxConnectionState =
  | 'CONNECTED'
  | 'STALE'
  | 'RECONNECTING'
  | 'PAIRING_PENDING'
  | 'DISCONNECTED';

export interface TermuxDeviceRecord {
  deviceId: string;
  sessionId: string;
  deviceName: string;
  platform: string;
  protocol: string;
  pythonVersion: string | null;
  workspaceDir: string;
  tools: string[];
  scopes: TermuxScope[];
  tokenHash: string;
  tokenPrefix: string;
  createdAt: string;
  expiresAt: string;
  lastHeartbeatAt: string | null;
  lastConnectedAt: string | null;
  revoked: boolean;
  revokedAt: string | null;
  revokeReason: string | null;
  activeTaskId: string | null;
  activeProgress: number;
  lastError: string | null;
  recoveryStatus: string;
  heartbeatCount: number;
}

export interface TermuxPairingRecord {
  codeHash: string;
  codePreview: string;
  sessionId: string;
  workspaceDir: string;
  scopes: TermuxScope[];
  createdAt: string;
  expiresAt: string;
  consumed: boolean;
}

export interface TermuxTaskRecord {
  id: string;
  sessionId: string;
  type: TermuxTaskType;
  label: string;
  rationale: string;
  origin: 'user-ui' | 'avery-chat' | 'avery-voice';
  status: TermuxTaskStatus;
  requiresApproval: boolean;
  approvedAt: string | null;
  payload: Record<string, unknown>;
  progress: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  durationMs: number | null;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  output: string;
  diff: string;
  files: Array<{ name: string; type: string; size?: number }>;
  matches: Array<{ path: string; line: number; text: string }>;
  resolvedPath: string | null;
  error: string | null;
}

export interface TermuxErrorEntry {
  at: string;
  source: string;
  message: string;
}

export interface TermuxStatusSnapshot {
  sessionId: string;
  connected: boolean;
  connectionState: TermuxConnectionState;
  device: Omit<TermuxDeviceRecord, 'tokenHash'> | null;
  workspaceDir: string;
  lastHeartbeatAt: string | null;
  activeTask: TermuxTaskRecord | null;
  taskProgress: number;
  pendingApprovals: TermuxTaskRecord[];
  queuedTasks: TermuxTaskRecord[];
  completedTasks: TermuxTaskRecord[];
  errors: TermuxErrorEntry[];
  recoveryStatus: string;
  pairingActive: boolean;
  pairingExpiresAt: string | null;
  pairingCodePreview: string | null;
  agentScriptSha256: string;
  agentScriptBytes: number;
  backendUrl: string;
  isPreviewCookieGated: boolean;
  installCommand: string | null;
}

interface PersistedTermuxSession {
  device: TermuxDeviceRecord | null;
  pairing: TermuxPairingRecord | null;
  workspaceDir: string;
  tasks: TermuxTaskRecord[];
  errors: TermuxErrorEntry[];
}

const STATE_DIR =
  process.env.AVERY_TERMUX_STATE_DIR?.trim() ||
  (fsSync.existsSync('/data')
    ? '/data/avery-termux'
    : path.resolve(process.cwd(), '.avery-memory'));
const STATE_FILE = path.join(STATE_DIR, '.termux-state.json');
const HEARTBEAT_LIVE_MS = 45_000;
const HEARTBEAT_STALE_MS = 120_000;
const PAIRING_TTL_MS = 10 * 60 * 1000;
const DEVICE_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_TASKS_PER_SESSION = 60;
const MAX_ERRORS_PER_SESSION = 25;
const MAX_TEXT_FIELD = 32_000;
export const DEFAULT_TERMUX_WORKSPACE = '~/avery-workspace';

const READ_ONLY_TASK_TYPES = new Set<TermuxTaskType>([
  'list_dir',
  'read_file',
  'search_code',
  'git_status',
  'git_diff',
]);

const PROTECTED_PATH_PATTERNS = [
  /(^|\/)\.env($|\.)/i,
  /(^|\/)\.ssh(\/|$)/i,
  /(^|\/)\.gnupg(\/|$)/i,
  /(^|\/)\.aws(\/|$)/i,
  /(^|\/)\.config\/gcloud(\/|$)/i,
  /(^|\/)\.avery-memory-vault\.json$/i,
  /(^|\/)\.avery-termux(\/|$)/i,
  /(^|\/)\.termux-state\.json$/i,
  /(^|\/)\.termux-config\.json$/i,
  /wallet/i,
  /keystore/i,
  /mnemonic/i,
  /seed[-_ ]?phrase/i,
  /private[-_ ]?key/i,
  /recovery[-_ ]?(record|phrase|key|code)/i,
  /credentials/i,
  /secrets?(\.|$|\/)/i,
  /database\.json$/i,
  /ledger/i,
  /\.(pem|key|p12|pfx|jks|keystore)$/i,
  /(^|\/)id_(rsa|dsa|ecdsa|ed25519)(\.pub)?$/i,
];

const DESTRUCTIVE_COMMAND_PATTERNS = [
  /(^|\s)rm\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\s+(\/|\/\*|~|\$HOME)(\s|$)/i,
  /\brm\s+-rf\s+\.(?!\w)/i,
  /\bmkfs(\.[a-z0-9]+)?\b/i,
  /\bdd\s+if=/i,
  /:\(\)\s*\{\s*:\|:\&\s*\};:/,
  /\b(curl|wget)\b[^|\n]*\|\s*(sh|bash|zsh)\b/i,
  /\bchmod\s+-R\s+777\s+\/(\s|$)/i,
  /\bgit\s+push\b.*--force/i,
  /\bgit\s+reset\s+--hard\b/i,
  /\b(wallet|keystore|seed|mnemonic|private[_-]?key|\.ssh|\.env)\b/i,
  /\b(shutdown|reboot|poweroff|su\s|sudo\s)/i,
];

const ALLOWED_COMMAND_BINARIES = new Set([
  'ls',
  'pwd',
  'cat',
  'head',
  'tail',
  'wc',
  'grep',
  'find',
  'git',
  'node',
  'npm',
  'npx',
  'pnpm',
  'yarn',
  'python',
  'python3',
  'pytest',
  'tsc',
  'vite',
  'echo',
]);

const sessionCache = new Map<string, PersistedTermuxSession>();
let loadedFromDisk = false;

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function timingSafeHexEqual(aHex: string, bHex: string): boolean {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(aHex, 'hex'), Buffer.from(bHex, 'hex'));
  } catch {
    return false;
  }
}

export function redactTermuxSecrets(text: string): string {
  if (!text) return '';
  return text
    .replace(/(avtmx_[A-Za-z0-9_-]{12,})/g, '[REDACTED_TERMUX_TOKEN]')
    .replace(/(gh[pousr]_[A-Za-z0-9_]{12,})/g, '[REDACTED_GITHUB_TOKEN]')
    .replace(/(AIza[0-9A-Za-z\-_]{20,})/g, '[REDACTED_GOOGLE_KEY]')
    .replace(/(sk-[A-Za-z0-9\-_]{16,})/g, '[REDACTED_API_KEY]')
    .replace(/(Bearer\s+)[A-Za-z0-9\-_.~+/=]{12,}/gi, '$1[REDACTED_BEARER]')
    .replace(
      /-----BEGIN[\s\S]*?PRIVATE KEY-----[\s\S]*?-----END[\s\S]*?PRIVATE KEY-----/g,
      '[REDACTED_PRIVATE_KEY]',
    )
    .slice(0, MAX_TEXT_FIELD);
}

export function isProtectedWorkspacePath(rawPath: string): boolean {
  const normalized = (rawPath || '').replace(/\\/g, '/').trim();
  if (!normalized) return false;
  if (normalized.split('/').some((seg) => seg === '..')) return true;
  if (normalized.startsWith('/') || normalized.startsWith('~')) {
    return true;
  }
  return PROTECTED_PATH_PATTERNS.some((re) => re.test(normalized));
}

export function validateWorkspaceRelativePath(rawPath: string): {
  ok: boolean;
  path?: string;
  error?: string;
} {
  const clean = (rawPath || '.').replace(/\\/g, '/').trim().replace(/^\.\/+/, '');
  if (!clean || clean === '.') return { ok: true, path: '.' };
  if (clean.startsWith('/') || clean.startsWith('~')) {
    return { ok: false, error: 'ABSOLUTE_OR_HOME_PATH_FORBIDDEN' };
  }
  if (clean.includes('\0')) {
    return { ok: false, error: 'NULL_BYTE_IN_PATH' };
  }
  if (clean.split('/').some((seg) => seg === '..')) {
    return { ok: false, error: 'PATH_TRAVERSAL_FORBIDDEN' };
  }
  if (PROTECTED_PATH_PATTERNS.some((re) => re.test(clean))) {
    return { ok: false, error: 'PROTECTED_SENSITIVE_PATH' };
  }
  return { ok: true, path: clean };
}

export function validateTermuxWorkspaceDir(rawDir: string | undefined): string {
  const trimmed = (rawDir || '').trim();
  if (!trimmed) return DEFAULT_TERMUX_WORKSPACE;
  const safe = trimmed.replace(/[^A-Za-z0-9_./~-]/g, '');
  if (!safe || safe.includes('..')) return DEFAULT_TERMUX_WORKSPACE;
  return safe.slice(0, 128);
}

export function validateTermuxCommand(command: string): {
  ok: boolean;
  reason?: string;
  binary?: string;
} {
  const clean = (command || '').trim();
  if (!clean) return { ok: false, reason: 'EMPTY_COMMAND' };
  if (clean.length > 1000) return { ok: false, reason: 'COMMAND_TOO_LONG' };
  if (/[;&|`$<>]/.test(clean) || clean.includes('\n') || clean.includes('\r')) {
    return { ok: false, reason: 'SHELL_METACHARACTERS_BLOCKED' };
  }
  if (DESTRUCTIVE_COMMAND_PATTERNS.some((re) => re.test(clean))) {
    return { ok: false, reason: 'DESTRUCTIVE_OR_SENSITIVE_COMMAND_BLOCKED' };
  }
  const firstToken = clean.split(/\s+/)[0] || '';
  if (!ALLOWED_COMMAND_BINARIES.has(firstToken)) {
    return { ok: false, reason: `COMMAND_NOT_IN_ALLOWLIST:${firstToken}` };
  }
  return { ok: true, binary: firstToken };
}

export function isPreviewCookieGatedHost(urlOrHost: string): boolean {
  const lower = (urlOrHost || '').toLowerCase();
  return lower.includes('ais-dev-') && lower.includes('.run.app');
}

async function ensureLoaded(): Promise<void> {
  if (loadedFromDisk) return;
  loadedFromDisk = true;
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Record<string, PersistedTermuxSession>;
    if (parsed && typeof parsed === 'object') {
      for (const [k, v] of Object.entries(parsed)) {
        if (v && typeof v === 'object') {
          sessionCache.set(sanitizeSessionId(k), {
            device: v.device ?? null,
            pairing: v.pairing ?? null,
            workspaceDir: validateTermuxWorkspaceDir(v.workspaceDir),
            tasks: Array.isArray(v.tasks) ? v.tasks.slice(0, MAX_TASKS_PER_SESSION) : [],
            errors: Array.isArray(v.errors) ? v.errors.slice(0, MAX_ERRORS_PER_SESSION) : [],
          });
        }
      }
    }
  } catch {
    // Starts cleanly when state file does not exist yet
  }
}

async function persistState(): Promise<void> {
  try {
    await fs.mkdir(STATE_DIR, { recursive: true, mode: 0o700 });
    const obj: Record<string, PersistedTermuxSession> = {};
    for (const [sid, data] of sessionCache.entries()) {
      obj[sid] = data;
    }
    const tmp = `${STATE_FILE}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
    await fs.rename(tmp, STATE_FILE);
  } catch {
    // Non-fatal in ephemeral read-only environments
  }
}

function getOrCreateSession(sessionId: string): PersistedTermuxSession {
  const sid = sanitizeSessionId(sessionId);
  let state = sessionCache.get(sid);
  if (!state) {
    state = {
      device: null,
      pairing: null,
      workspaceDir: DEFAULT_TERMUX_WORKSPACE,
      tasks: [],
      errors: [],
    };
    sessionCache.set(sid, state);
  }
  return state;
}

function pushError(state: PersistedTermuxSession, source: string, message: string): void {
  state.errors.unshift({
    at: new Date().toISOString(),
    source,
    message: redactTermuxSecrets(message).slice(0, 300),
  });
  if (state.errors.length > MAX_ERRORS_PER_SESSION) {
    state.errors.length = MAX_ERRORS_PER_SESSION;
  }
}

function computeConnectionState(state: PersistedTermuxSession): TermuxConnectionState {
  const dev = state.device;
  if (dev && !dev.revoked && Date.now() < Date.parse(dev.expiresAt)) {
    if (dev.lastHeartbeatAt) {
      const age = Date.now() - Date.parse(dev.lastHeartbeatAt);
      if (Number.isFinite(age) && age <= HEARTBEAT_LIVE_MS) return 'CONNECTED';
      if (Number.isFinite(age) && age <= HEARTBEAT_STALE_MS) return 'STALE';
      return 'RECONNECTING';
    }
    return 'RECONNECTING';
  }
  if (state.pairing && !state.pairing.consumed && Date.now() < Date.parse(state.pairing.expiresAt)) {
    return 'PAIRING_PENDING';
  }
  return 'DISCONNECTED';
}

export async function createTermuxPairingCode(
  sessionId: string,
  options?: { workspaceDir?: string; scopes?: TermuxScope[]; backendUrl?: string },
): Promise<{
  sessionId: string;
  pairingCode: string;
  expiresAt: string;
  workspaceDir: string;
  scopes: TermuxScope[];
  installCommand: string;
  agentScriptSha256: string;
}> {
  await ensureLoaded();
  const sid = sanitizeSessionId(sessionId);
  const state = getOrCreateSession(sid);
  const rawBytes = crypto.randomBytes(6).toString('hex').toUpperCase();
  const pairingCode = `${rawBytes.slice(0, 4)}-${rawBytes.slice(4, 8)}-${rawBytes.slice(8, 12)}`;
  const now = Date.now();
  const workspaceDir = validateTermuxWorkspaceDir(options?.workspaceDir || state.workspaceDir);
  const scopes =
    Array.isArray(options?.scopes) && options!.scopes.length > 0
      ? options!.scopes.filter((s): s is TermuxScope => ALL_TERMUX_SCOPES.includes(s))
      : [...ALL_TERMUX_SCOPES];

  state.workspaceDir = workspaceDir;
  state.pairing = {
    codeHash: sha256Hex(pairingCode),
    codePreview: `${pairingCode.slice(0, 4)}-****-${pairingCode.slice(-4)}`,
    sessionId: sid,
    workspaceDir,
    scopes: scopes.length > 0 ? scopes : [...ALL_TERMUX_SCOPES],
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + PAIRING_TTL_MS).toISOString(),
    consumed: false,
  };
  await persistState();

  const backendUrl = (options?.backendUrl || 'https://www.sovereigns.ca').replace(/\/+$/, '');
  const meta = getTermuxAgentScriptMetadata(backendUrl);
  return {
    sessionId: sid,
    pairingCode,
    expiresAt: state.pairing.expiresAt,
    workspaceDir,
    scopes: state.pairing.scopes,
    installCommand: buildTermuxInstallCommand(backendUrl, pairingCode, workspaceDir, sid),
    agentScriptSha256: meta.sha256,
  };
}

export async function registerTermuxDevice(params: {
  sessionId?: string;
  pairingCode: string;
  deviceId?: string;
  deviceName?: string;
  platform?: string;
  protocol?: string;
  pythonVersion?: string;
  workspaceDir?: string;
  tools?: string[];
}): Promise<
  | {
      ok: true;
      deviceId: string;
      deviceToken: string;
      sessionId: string;
      workspaceDir: string;
      scopes: TermuxScope[];
      expiresAt: string;
      heartbeatIntervalSec: number;
    }
  | { ok: false; status: number; error: string }
> {
  await ensureLoaded();
  const cleanedCode = (params.pairingCode || '').trim().toUpperCase();
  if (!cleanedCode) {
    return { ok: false, status: 401, error: 'PAIRING_CODE_REQUIRED' };
  }
  const codeHash = sha256Hex(cleanedCode);

  let matchedSid: string | null = null;
  if (params.sessionId) {
    const sid = sanitizeSessionId(params.sessionId);
    const candidate = sessionCache.get(sid);
    if (
      candidate?.pairing &&
      !candidate.pairing.consumed &&
      Date.now() < Date.parse(candidate.pairing.expiresAt) &&
      timingSafeHexEqual(candidate.pairing.codeHash, codeHash)
    ) {
      matchedSid = sid;
    }
  } else {
    for (const [sid, candidate] of sessionCache.entries()) {
      if (
        candidate.pairing &&
        !candidate.pairing.consumed &&
        Date.now() < Date.parse(candidate.pairing.expiresAt) &&
        timingSafeHexEqual(candidate.pairing.codeHash, codeHash)
      ) {
        matchedSid = sid;
        break;
      }
    }
  }

  if (!matchedSid) {
    return { ok: false, status: 401, error: 'INVALID_OR_EXPIRED_PAIRING_CODE' };
  }

  const state = sessionCache.get(matchedSid)!;
  const pairing = state.pairing!;
  pairing.consumed = true;

  const now = Date.now();
  const deviceToken = `avtmx_${crypto.randomBytes(28).toString('base64url')}`;
  const rawSuppliedId = typeof params.deviceId === 'string' ? params.deviceId.trim() : '';
  const deviceId = /^[A-Za-z0-9_-]{8,64}$/.test(rawSuppliedId)
    ? rawSuppliedId
    : `tmx_${crypto.randomBytes(6).toString('hex')}`;
  const workspaceDir = validateTermuxWorkspaceDir(params.workspaceDir || pairing.workspaceDir);
  const safeName = (params.deviceName || 'Android-Termux').trim().slice(0, 64);
  const protocol = (params.protocol || 'avery-termux-v1').trim().slice(0, 32);

  const device: TermuxDeviceRecord = {
    deviceId,
    sessionId: matchedSid,
    deviceName: safeName,
    platform: (params.platform || 'Android').trim().slice(0, 80),
    protocol,
    pythonVersion: params.pythonVersion ? String(params.pythonVersion).slice(0, 24) : null,
    workspaceDir,
    tools: Array.isArray(params.tools)
      ? params.tools.filter((t) => typeof t === 'string').slice(0, 16).map((t) => t.slice(0, 24))
      : [],
    scopes: [...pairing.scopes],
    tokenHash: sha256Hex(deviceToken),
    tokenPrefix: `${deviceToken.slice(0, 10)}...`,
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + DEVICE_TOKEN_TTL_MS).toISOString(),
    lastHeartbeatAt: new Date(now).toISOString(),
    lastConnectedAt: new Date(now).toISOString(),
    revoked: false,
    revokedAt: null,
    revokeReason: null,
    activeTaskId: null,
    activeProgress: 0,
    lastError: null,
    recoveryStatus: 'Healthy',
    heartbeatCount: 1,
  };

  state.device = device;
  state.workspaceDir = workspaceDir;
  await persistState();

  return {
    ok: true,
    deviceId,
    deviceToken,
    sessionId: matchedSid,
    workspaceDir,
    scopes: device.scopes,
    expiresAt: device.expiresAt,
    heartbeatIntervalSec: 15,
  };
}

export async function authenticateTermuxDevice(
  authHeader: string | undefined,
  requiredScope?: TermuxScope,
): Promise<
  | { ok: true; sessionId: string; device: TermuxDeviceRecord }
  | { ok: false; status: number; error: string }
> {
  await ensureLoaded();
  if (!authHeader || !authHeader.toLowerCase().startsWith('bearer ')) {
    return { ok: false, status: 401, error: 'DEVICE_BEARER_TOKEN_REQUIRED' };
  }
  const rawToken = authHeader.slice(7).trim();
  if (!rawToken.startsWith('avtmx_') || rawToken.length < 24) {
    return { ok: false, status: 401, error: 'INVALID_DEVICE_TOKEN_FORMAT' };
  }
  const candidateHash = sha256Hex(rawToken);

  for (const [sid, state] of sessionCache.entries()) {
    const dev = state.device;
    if (!dev) continue;
    if (!timingSafeHexEqual(dev.tokenHash, candidateHash)) continue;
    if (dev.revoked) {
      return { ok: false, status: 401, error: 'DEVICE_TOKEN_REVOKED' };
    }
    if (Date.now() >= Date.parse(dev.expiresAt)) {
      dev.revoked = true;
      dev.revokeReason = 'TOKEN_EXPIRED';
      await persistState();
      return { ok: false, status: 401, error: 'DEVICE_TOKEN_EXPIRED' };
    }
    if (requiredScope && !dev.scopes.includes(requiredScope)) {
      return { ok: false, status: 403, error: `MISSING_DEVICE_SCOPE_${requiredScope}` };
    }
    return { ok: true, sessionId: sid, device: dev };
  }
  return { ok: false, status: 401, error: 'DEVICE_TOKEN_NOT_RECOGNIZED' };
}

export async function recordTermuxHeartbeat(
  sessionId: string,
  payload: {
    workspaceDir?: string;
    activeTaskId?: string | null;
    progress?: number;
    recoveryStatus?: string;
    lastError?: string | null;
    tools?: string[];
    platform?: string;
    pythonVersion?: string;
  },
): Promise<{
  ok: true;
  serverTime: string;
  pendingTaskCount: number;
  tokenExpiresAt: string;
}> {
  await ensureLoaded();
  const state = getOrCreateSession(sessionId);
  const now = new Date().toISOString();
  if (state.device) {
    state.device.lastHeartbeatAt = now;
    if (!state.device.lastConnectedAt) state.device.lastConnectedAt = now;
    state.device.heartbeatCount = (state.device.heartbeatCount || 0) + 1;
    if (payload.workspaceDir) {
      state.device.workspaceDir = validateTermuxWorkspaceDir(payload.workspaceDir);
      state.workspaceDir = state.device.workspaceDir;
    }
    if (payload.activeTaskId !== undefined) {
      state.device.activeTaskId = payload.activeTaskId ? String(payload.activeTaskId).slice(0, 64) : null;
    }
    if (typeof payload.progress === 'number' && Number.isFinite(payload.progress)) {
      state.device.activeProgress = Math.max(0, Math.min(100, Math.round(payload.progress)));
    }
    if (payload.recoveryStatus) {
      state.device.recoveryStatus = String(payload.recoveryStatus).slice(0, 80);
    } else if (!payload.lastError) {
      state.device.recoveryStatus = 'Healthy';
    }
    if (payload.lastError) {
      state.device.lastError = redactTermuxSecrets(String(payload.lastError)).slice(0, 240);
      pushError(state, 'heartbeat', state.device.lastError);
    } else if (payload.lastError === null) {
      state.device.lastError = null;
    }
    if (Array.isArray(payload.tools)) {
      state.device.tools = payload.tools.filter((t) => typeof t === 'string').slice(0, 16);
    }
    if (payload.platform) {
      state.device.platform = String(payload.platform).slice(0, 80);
    }
    if (payload.pythonVersion) {
      state.device.pythonVersion = String(payload.pythonVersion).slice(0, 24);
    }
    await persistState();
  }
  const pendingTaskCount = state.tasks.filter((t) => t.status === 'QUEUED').length;
  return {
    ok: true,
    serverTime: now,
    pendingTaskCount,
    tokenExpiresAt: state.device?.expiresAt || now,
  };
}

export async function createTermuxTask(
  sessionId: string,
  input: {
    type: TermuxTaskType;
    payload?: Record<string, unknown>;
    rationale?: string;
    origin?: 'user-ui' | 'avery-chat' | 'avery-voice';
    label?: string;
  },
): Promise<{ ok: true; task: TermuxTaskRecord } | { ok: false; status: number; error: string }> {
  await ensureLoaded();
  const sid = sanitizeSessionId(sessionId);
  const state = getOrCreateSession(sid);
  if (!state.device || state.device.revoked || Date.now() >= Date.parse(state.device.expiresAt)) {
    return { ok: false, status: 409, error: 'TERMUX_DEVICE_NOT_CONNECTED' };
  }

  const payload = input.payload && typeof input.payload === 'object' ? { ...input.payload } : {};
  const tType = input.type;

  // Validate paths for file/search tasks
  if (
    tType === 'list_dir' ||
    tType === 'read_file' ||
    tType === 'search_code' ||
    tType === 'write_file' ||
    tType === 'edit_file'
  ) {
    const rawPath = typeof payload.path === 'string' ? payload.path : '.';
    const check = validateWorkspaceRelativePath(rawPath);
    if (!check.ok) {
      return { ok: false, status: 400, error: check.error || 'INVALID_PATH' };
    }
    payload.path = check.path;
  }

  if (tType === 'apply_patch') {
    const patchText = typeof payload.patch === 'string' ? payload.patch : '';
    if (!patchText.trim()) return { ok: false, status: 400, error: 'EMPTY_PATCH' };
    // Check referenced file paths in unified diff headers
    const headerRe = /^(?:---|\+\+\+)\s+(?:[ab]\/)?([^\t\n]+)/gm;
    let m: RegExpExecArray | null;
    while ((m = headerRe.exec(patchText)) !== null) {
      const target = m[1].trim();
      if (target === '/dev/null') continue;
      const check = validateWorkspaceRelativePath(target);
      if (!check.ok) {
        return { ok: false, status: 400, error: `PATCH_${check.error || 'INVALID_PATH'}` };
      }
    }
  }

  if (tType === 'run_command') {
    const cmd = typeof payload.command === 'string' ? payload.command.trim() : '';
    const cmdCheck = validateTermuxCommand(cmd);
    if (!cmdCheck.ok) {
      return { ok: false, status: 400, error: cmdCheck.reason || 'COMMAND_BLOCKED' };
    }
    payload.command = cmd;
  }

  // Enforce device scopes
  if (READ_ONLY_TASK_TYPES.has(tType) && !state.device.scopes.includes('termux:read')) {
    return { ok: false, status: 403, error: 'MISSING_DEVICE_SCOPE_termux:read' };
  }
  if (
    (tType === 'write_file' || tType === 'edit_file' || tType === 'apply_patch') &&
    !state.device.scopes.includes('termux:write')
  ) {
    return { ok: false, status: 403, error: 'MISSING_DEVICE_SCOPE_termux:write' };
  }
  if (tType === 'run_command' && !state.device.scopes.includes('termux:exec')) {
    return { ok: false, status: 403, error: 'MISSING_DEVICE_SCOPE_termux:exec' };
  }

  const requiresApproval = !READ_ONLY_TASK_TYPES.has(tType);
  const label =
    (input.label || '').trim().slice(0, 80) ||
    `${tType}${typeof payload.path === 'string' ? ` ${payload.path}` : typeof payload.command === 'string' ? `: ${payload.command}` : ''}`.slice(0, 80);

  const task: TermuxTaskRecord = {
    id: `tmxtask_${crypto.randomBytes(5).toString('hex')}`,
    sessionId: sid,
    type: tType,
    label,
    rationale: (input.rationale || 'Authorized development task').slice(0, 240),
    origin: input.origin || 'user-ui',
    status: requiresApproval ? 'PENDING_APPROVAL' : 'QUEUED',
    requiresApproval,
    approvedAt: requiresApproval ? null : new Date().toISOString(),
    payload,
    progress: 0,
    createdAt: new Date().toISOString(),
    startedAt: null,
    completedAt: null,
    durationMs: null,
    exitCode: null,
    stdout: '',
    stderr: '',
    output: '',
    diff: '',
    files: [],
    matches: [],
    resolvedPath: null,
    error: null,
  };

  state.tasks.unshift(task);
  if (state.tasks.length > MAX_TASKS_PER_SESSION) {
    state.tasks.length = MAX_TASKS_PER_SESSION;
  }
  await persistState();
  return { ok: true, task };
}

export async function approveTermuxTask(
  sessionId: string,
  taskId: string,
): Promise<{ ok: true; task: TermuxTaskRecord } | { ok: false; status: number; error: string }> {
  await ensureLoaded();
  const state = getOrCreateSession(sessionId);
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return { ok: false, status: 404, error: 'TASK_NOT_FOUND' };
  if (task.status !== 'PENDING_APPROVAL') {
    return { ok: false, status: 400, error: 'TASK_NOT_PENDING_APPROVAL' };
  }
  task.status = 'QUEUED';
  task.approvedAt = new Date().toISOString();
  await persistState();
  return { ok: true, task };
}

export async function rejectTermuxTask(
  sessionId: string,
  taskId: string,
): Promise<{ ok: true; task: TermuxTaskRecord } | { ok: false; status: number; error: string }> {
  await ensureLoaded();
  const state = getOrCreateSession(sessionId);
  const task = state.tasks.find((t) => t.id === taskId);
  if (!task) return { ok: false, status: 404, error: 'TASK_NOT_FOUND' };
  if (task.status !== 'PENDING_APPROVAL' && task.status !== 'QUEUED') {
    return { ok: false, status: 400, error: 'TASK_NOT_CANCELLABLE' };
  }
  task.status = 'REJECTED';
  task.completedAt = new Date().toISOString();
  task.error = 'Rejected by owner in Avery UI';
  await persistState();
  return { ok: true, task };
}

export async function pollTermuxTasks(
  sessionId: string,
  maxBatch = 3,
): Promise<TermuxTaskRecord[]> {
  await ensureLoaded();
  const state = getOrCreateSession(sessionId);
  const delivered: TermuxTaskRecord[] = [];
  const now = new Date().toISOString();

  // Deliver oldest queued tasks first
  for (let i = state.tasks.length - 1; i >= 0 && delivered.length < maxBatch; i--) {
    const task = state.tasks[i];
    if (task.status === 'QUEUED') {
      task.status = 'RUNNING';
      task.startedAt = now;
      task.progress = 10;
      delivered.push(task);
    }
  }

  if (delivered.length > 0 && state.device) {
    state.device.activeTaskId = delivered[0].id;
    state.device.activeProgress = 10;
    state.device.lastHeartbeatAt = now;
    await persistState();
  }
  return delivered;
}

export async function recordTermuxTaskResult(
  sessionId: string,
  payload: {
    taskId: string;
    status?: TermuxTaskStatus;
    progress?: number;
    exitCode?: number | null;
    durationMs?: number | null;
    stdout?: string;
    stderr?: string;
    output?: string;
    diff?: string;
    files?: Array<{ name: string; type: string; size?: number }>;
    matches?: Array<{ path: string; line: number; text: string }>;
    resolvedPath?: string | null;
    error?: string | null;
  },
): Promise<{ ok: true; task: TermuxTaskRecord } | { ok: false; status: number; error: string }> {
  await ensureLoaded();
  const state = getOrCreateSession(sessionId);
  const task = state.tasks.find((t) => t.id === payload.taskId);
  if (!task) return { ok: false, status: 404, error: 'TASK_NOT_FOUND' };

  const allowedStatuses = new Set<TermuxTaskStatus>([
    'RUNNING',
    'SUCCEEDED',
    'FAILED',
    'TIMED_OUT',
    'CANCELLED',
  ]);
  const nextStatus: TermuxTaskStatus =
    payload.status && allowedStatuses.has(payload.status) ? payload.status : 'SUCCEEDED';

  task.status = nextStatus;
  task.progress =
    nextStatus === 'RUNNING'
      ? Math.max(0, Math.min(99, Math.round(payload.progress ?? task.progress)))
      : 100;
  if (nextStatus !== 'RUNNING') {
    task.completedAt = new Date().toISOString();
  }
  if (typeof payload.exitCode === 'number') task.exitCode = payload.exitCode;
  if (typeof payload.durationMs === 'number') task.durationMs = payload.durationMs;
  if (typeof payload.stdout === 'string') task.stdout = redactTermuxSecrets(payload.stdout);
  if (typeof payload.stderr === 'string') task.stderr = redactTermuxSecrets(payload.stderr);
  if (typeof payload.output === 'string') task.output = redactTermuxSecrets(payload.output);
  if (typeof payload.diff === 'string') task.diff = redactTermuxSecrets(payload.diff);
  if (Array.isArray(payload.files)) {
    task.files = payload.files.slice(0, 200).map((f) => ({
      name: String(f.name || '').slice(0, 120),
      type: String(f.type || 'file').slice(0, 16),
      size: typeof f.size === 'number' ? f.size : undefined,
    }));
  }
  if (Array.isArray(payload.matches)) {
    task.matches = payload.matches.slice(0, 100).map((m) => ({
      path: String(m.path || '').slice(0, 160),
      line: typeof m.line === 'number' ? m.line : 0,
      text: redactTermuxSecrets(String(m.text || '')).slice(0, 240),
    }));
  }
  if (typeof payload.resolvedPath === 'string') {
    task.resolvedPath = payload.resolvedPath.slice(0, 200);
  }
  if (payload.error) {
    task.error = redactTermuxSecrets(String(payload.error)).slice(0, 300);
    pushError(state, `task:${task.id}`, task.error);
  }

  if (state.device) {
    state.device.lastHeartbeatAt = new Date().toISOString();
    if (nextStatus === 'RUNNING') {
      state.device.activeTaskId = task.id;
      state.device.activeProgress = task.progress;
    } else if (state.device.activeTaskId === task.id) {
      state.device.activeTaskId = null;
      state.device.activeProgress = 0;
    }
    if (nextStatus === 'FAILED' || nextStatus === 'TIMED_OUT') {
      state.device.lastError = task.error || `Task ${task.id} ${nextStatus}`;
    } else if (nextStatus === 'SUCCEEDED') {
      state.device.recoveryStatus = 'Healthy';
    }
  }

  await persistState();
  return { ok: true, task };
}

export async function disconnectTermuxDevice(
  sessionId: string,
  reason = 'Disconnected by user',
): Promise<{ ok: true; disconnected: boolean }> {
  await ensureLoaded();
  const state = getOrCreateSession(sessionId);
  const now = new Date().toISOString();
  let hadActive = false;

  if (state.device) {
    hadActive = !state.device.revoked;
    state.device.revoked = true;
    state.device.revokedAt = now;
    state.device.revokeReason = reason.slice(0, 120);
    state.device.activeTaskId = null;
    state.device.activeProgress = 0;
    state.device.recoveryStatus = 'Disconnected';
  }
  if (state.pairing) {
    state.pairing.consumed = true;
  }
  for (const task of state.tasks) {
    if (task.status === 'PENDING_APPROVAL' || task.status === 'QUEUED' || task.status === 'RUNNING') {
      task.status = 'CANCELLED';
      task.completedAt = now;
      task.error = 'Device disconnected';
    }
  }
  await persistState();
  return { ok: true, disconnected: hadActive };
}

export async function getTermuxStatusSnapshot(
  sessionId: string,
  backendUrl = 'https://www.sovereigns.ca',
): Promise<TermuxStatusSnapshot> {
  await ensureLoaded();
  const sid = sanitizeSessionId(sessionId);
  const state = getOrCreateSession(sid);
  const cleanUrl = backendUrl.replace(/\/+$/, '');
  const connectionState = computeConnectionState(state);
  const connected = connectionState === 'CONNECTED';
  const meta = getTermuxAgentScriptMetadata(cleanUrl);

  const safeDevice = state.device
    ? (() => {
        const { tokenHash: _omit, ...rest } = state.device!;
        return rest;
      })()
    : null;

  const activeTask =
    state.tasks.find((t) => t.status === 'RUNNING') ||
    (state.device?.activeTaskId
      ? state.tasks.find((t) => t.id === state.device!.activeTaskId) || null
      : null);

  const pendingApprovals = state.tasks.filter((t) => t.status === 'PENDING_APPROVAL');
  const queuedTasks = state.tasks.filter((t) => t.status === 'QUEUED');
  const completedTasks = state.tasks
    .filter((t) =>
      t.status === 'SUCCEEDED' ||
      t.status === 'FAILED' ||
      t.status === 'REJECTED' ||
      t.status === 'CANCELLED' ||
      t.status === 'TIMED_OUT',
    )
    .slice(0, 20);

  const pairingActive = Boolean(
    state.pairing && !state.pairing.consumed && Date.now() < Date.parse(state.pairing.expiresAt),
  );

  return {
    sessionId: sid,
    connected,
    connectionState,
    device: safeDevice,
    workspaceDir: state.device?.workspaceDir || state.workspaceDir || DEFAULT_TERMUX_WORKSPACE,
    lastHeartbeatAt: state.device?.lastHeartbeatAt || null,
    activeTask,
    taskProgress: activeTask?.progress ?? state.device?.activeProgress ?? 0,
    pendingApprovals,
    queuedTasks,
    completedTasks,
    errors: state.errors.slice(0, 12),
    recoveryStatus:
      connectionState === 'CONNECTED'
        ? state.device?.recoveryStatus || 'Healthy'
        : connectionState === 'RECONNECTING'
          ? 'Awaiting automatic heartbeat reconnection'
          : connectionState === 'STALE'
            ? 'Heartbeat delayed — monitoring connection'
            : connectionState === 'PAIRING_PENDING'
              ? 'Waiting for Termux device registration'
              : 'Disconnected',
    pairingActive,
    pairingExpiresAt: pairingActive ? state.pairing!.expiresAt : null,
    pairingCodePreview: pairingActive ? state.pairing!.codePreview : null,
    agentScriptSha256: meta.sha256,
    agentScriptBytes: meta.bytes,
    backendUrl: cleanUrl,
    isPreviewCookieGated: isPreviewCookieGatedHost(cleanUrl),
    installCommand: null,
  };
}

export function buildTermuxAgentScript(defaultServerOrigin?: string): string {
  const safeOrigin = (defaultServerOrigin || '')
    .trim()
    .replace(/\/+$/, '')
    .replace(/[^A-Za-z0-9:/._-]/g, '');

  const originLiteral =
    safeOrigin.startsWith('https://') || safeOrigin.startsWith('http://127.0.0.1') || safeOrigin.startsWith('http://localhost')
      ? safeOrigin
      : 'https://www.sovereigns.ca';

  return `#!/usr/bin/env python3
"""
Avery Native Android Termux Agent (v2.0)
Stdlib-only Python 3 agent for secure, scoped development tasks via Avery.

Features:
- Machine-to-machine pairing & Bearer token auth (no browser cookies).
- Persistent config in ~/.avery-termux/config.json (chmod 600).
- Background automatic heartbeat & exponential-backoff reconnection.
- Isolated workspace with realpath containment & protected-file guard.
- Directory listing, file reading, code search, file create/edit, patch apply.
- Git status & diff inspection.
- Allowlisted dev/build/lint/test command runner with local [y/N] confirmation.
- Secret redaction & execution result/error reporting.
"""

import argparse
import getpass
import json
import os
import platform
import re
import shlex
import shutil
import socket
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

DEFAULT_SERVER = "${originLiteral}"
CONFIG_DIR = os.path.expanduser("~/.avery-termux")
CONFIG_PATH = os.path.join(CONFIG_DIR, "config.json")
DEFAULT_WORKSPACE = os.path.expanduser("~/avery-workspace")
HEARTBEAT_INTERVAL = 20
POLL_INTERVAL = 4
MAX_OUTPUT = 30000
MAX_READ_BYTES = 120000

SKIP_DIRS = {".git", "node_modules", "dist", "build", "__pycache__", ".venv", "venv"}
DETECT_TOOLS = ("git", "node", "npm", "npx", "python3", "pytest", "bash", "curl")

PROTECTED_PATTERNS = [
    re.compile(r"(^|/)\\.env($|\\.)", re.IGNORECASE),
    re.compile(r"(^|/)\\.ssh(/|$)", re.IGNORECASE),
    re.compile(r"(^|/)\\.gnupg(/|$)", re.IGNORECASE),
    re.compile(r"(^|/)\\.aws(/|$)", re.IGNORECASE),
    re.compile(r"(^|/)\\.config/gcloud(/|$)", re.IGNORECASE),
    re.compile(r"(^|/)\\.avery-termux(/|$)", re.IGNORECASE),
    re.compile(r"(^|/)\\.avery-memory-vault\\.json$", re.IGNORECASE),
    re.compile(r"wallet", re.IGNORECASE),
    re.compile(r"keystore", re.IGNORECASE),
    re.compile(r"mnemonic", re.IGNORECASE),
    re.compile(r"seed[-_ ]?phrase", re.IGNORECASE),
    re.compile(r"private[-_ ]?key", re.IGNORECASE),
    re.compile(r"recovery[-_ ]?(record|phrase|key|code)", re.IGNORECASE),
    re.compile(r"credentials", re.IGNORECASE),
    re.compile(r"secrets?(\\.|$|/)", re.IGNORECASE),
    re.compile(r"database\\.json$", re.IGNORECASE),
    re.compile(r"ledger", re.IGNORECASE),
    re.compile(r"\\.(pem|key|p12|pfx|jks|keystore)$", re.IGNORECASE),
    re.compile(r"(^|/)id_(rsa|dsa|ecdsa|ed25519)(\\.pub)?$", re.IGNORECASE),
]

DESTRUCTIVE_PATTERNS = [
    re.compile(r"(^|\\s)rm\\s+-[a-zA-Z]*r[a-zA-Z]*f[a-zA-Z]*\\s+(/|/\\*|~|\\$HOME)(\\s|$)", re.IGNORECASE),
    re.compile(r"\\bmkfs(\\.[a-z0-9]+)?\\b", re.IGNORECASE),
    re.compile(r"\\bdd\\s+if=", re.IGNORECASE),
    re.compile(r":\\(\\)\\s*\\{\\s*:\\|:\\&\\s*\\};:"),
    re.compile(r"\\b(curl|wget)\\b[^|\\n]*\\|\\s*(sh|bash|zsh)\\b", re.IGNORECASE),
    re.compile(r"\\bchmod\\s+-R\\s+777\\s+/(\\s|$)", re.IGNORECASE),
    re.compile(r"\\bgit\\s+push\\b.*--force", re.IGNORECASE),
    re.compile(r"\\bgit\\s+reset\\s+--hard\\b", re.IGNORECASE),
    re.compile(r"\\b(wallet|keystore|seed|mnemonic|private[_-]?key|\\.ssh|\\.env)\\b", re.IGNORECASE),
    re.compile(r"\\b(shutdown|reboot|poweroff|sudo|su)\\b", re.IGNORECASE),
]

ALLOWED_BINARIES = {
    "ls", "pwd", "cat", "head", "tail", "wc", "grep", "find",
    "git", "node", "npm", "npx", "pnpm", "yarn", "python", "python3",
    "pytest", "tsc", "vite", "echo",
}

SECRET_REDACT_PATTERNS = [
    (re.compile(r"avtmx_[A-Za-z0-9_-]{12,}"), "[REDACTED_TERMUX_TOKEN]"),
    (re.compile(r"gh[pousr]_[A-Za-z0-9_]{12,}"), "[REDACTED_GITHUB_TOKEN]"),
    (re.compile(r"AIza[0-9A-Za-z\\-_]{20,}"), "[REDACTED_GOOGLE_KEY]"),
    (re.compile(r"sk-[A-Za-z0-9\\-_]{16,}"), "[REDACTED_API_KEY]"),
    (re.compile(r"(Bearer\\s+)[A-Za-z0-9\\-_.~+/=]{12,}", re.IGNORECASE), r"\\1[REDACTED_BEARER]"),
    (
        re.compile(r"-----BEGIN[\\s\\S]*?PRIVATE KEY-----[\\s\\S]*?-----END[\\s\\S]*?PRIVATE KEY-----"),
        "[REDACTED_PRIVATE_KEY]",
    ),
]


def redact(text: str) -> str:
    if not text:
        return ""
    out = str(text)
    for pat, repl in SECRET_REDACT_PATTERNS:
        out = pat.sub(repl, out)
    return out[:MAX_OUTPUT]


def validate_server_url(raw_url: str) -> str:
    url = raw_url.strip().rstrip("/")
    parsed = urllib.parse.urlparse(url)
    host = (parsed.hostname or "").lower()
    if parsed.scheme == "https" and parsed.netloc:
        return f"{parsed.scheme}://{parsed.netloc}"
    if parsed.scheme == "http" and host in ("127.0.0.1", "localhost"):
        return f"{parsed.scheme}://{parsed.netloc}"
    raise ValueError(f"Server URL must use https:// (got: {url})")


def is_protected_rel_path(rel_path: str) -> bool:
    norm = rel_path.replace("\\\\", "/").strip()
    return any(p.search(norm) for p in PROTECTED_PATTERNS)


def resolve_safe_path(workspace_real: str, rel_path: str) -> str:
    cleaned = (rel_path or ".").replace("\\\\", "/").strip()
    if not cleaned or cleaned == ".":
        return workspace_real
    if cleaned.startswith("/") or cleaned.startswith("~") or "\\x00" in cleaned:
        raise PermissionError("Absolute, home, or null-byte paths are blocked.")
    if any(seg == ".." for seg in cleaned.split("/")):
        raise PermissionError("Path traversal outside workspace is blocked.")
    if is_protected_rel_path(cleaned):
        raise PermissionError(f"Protected sensitive path blocked: {cleaned}")
    joined = os.path.join(workspace_real, cleaned)
    real = os.path.realpath(joined)
    if real != workspace_real and not real.startswith(workspace_real + os.sep):
        raise PermissionError("Resolved symlink escapes the workspace boundary.")
    rel_final = os.path.relpath(real, workspace_real).replace("\\\\", "/")
    if rel_final != "." and is_protected_rel_path(rel_final):
        raise PermissionError(f"Protected sensitive path blocked: {rel_final}")
    return real


def load_config() -> dict:
    try:
        with open(CONFIG_PATH, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:
        return {}


def save_config(cfg: dict) -> None:
    os.makedirs(CONFIG_DIR, mode=0o700, exist_ok=True)
    tmp_path = CONFIG_PATH + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as fh:
        json.dump(cfg, fh, indent=2)
    os.chmod(tmp_path, 0o600)
    os.replace(tmp_path, CONFIG_PATH)


def detect_tools() -> list:
    return [t for t in DETECT_TOOLS if shutil.which(t)]


def api_json(method: str, url: str, token: str | None = None, payload=None, timeout: int = 20):
    headers = {
        "Accept": "application/json",
        "User-Agent": "avery-termux-native/2.0",
    }
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        ctype = (resp.headers.get("Content-Type") or "").lower()
        body = resp.read().decode("utf-8", errors="replace")
        if "text/html" in ctype or body.lstrip().lower().startswith("<!doctype html"):
            raise RuntimeError(
                "Received HTML instead of JSON API response. "
                "The backend URL may be behind a browser cookie-check gate (e.g. preview URL). "
                "Publish the app or use a standalone HTTPS backend URL."
            )
        return json.loads(body) if body else {}


def prompt_approval(title: str, detail: str, auto_approve: bool = False) -> bool:
    print("\\n" + "=" * 60)
    print(f"[APPROVAL REQUIRED] {title}")
    print(detail[:1200])
    print("=" * 60)
    if auto_approve:
        print("[AUTO] Approved by explicit CLI flag.")
        return True
    if not sys.stdin.isatty():
        print("[DENIED] Non-interactive terminal cannot auto-approve sensitive operation.")
        return False
    try:
        ans = input("Allow this operation? [y/N]: ").strip().lower()
    except EOFError:
        return False
    return ans in ("y", "yes")


def handle_list_dir(ws: str, payload: dict) -> dict:
    target = resolve_safe_path(ws, str(payload.get("path") or "."))
    if not os.path.isdir(target):
        raise FileNotFoundError("Directory not found in workspace.")
    entries = []
    for name in sorted(os.listdir(target))[:200]:
        if name in SKIP_DIRS or is_protected_rel_path(name):
            continue
        full = os.path.join(target, name)
        is_dir = os.path.isdir(full)
        entries.append({
            "name": name,
            "type": "dir" if is_dir else "file",
            "size": None if is_dir else os.path.getsize(full),
        })
    return {
        "status": "SUCCEEDED",
        "files": entries,
        "resolvedPath": os.path.relpath(target, ws),
        "output": f"Listed {len(entries)} item(s) in {os.path.relpath(target, ws)}",
    }


def handle_read_file(ws: str, payload: dict) -> dict:
    target = resolve_safe_path(ws, str(payload.get("path") or ""))
    if not os.path.isfile(target):
        raise FileNotFoundError("File not found in workspace.")
    size = os.path.getsize(target)
    if size > MAX_READ_BYTES:
        raise ValueError(f"File too large ({size} bytes; max {MAX_READ_BYTES}).")
    with open(target, "r", encoding="utf-8", errors="replace") as fh:
        content = fh.read()
    rel = os.path.relpath(target, ws).replace("\\\\", "/")
    return {
        "status": "SUCCEEDED",
        "resolvedPath": rel,
        "output": redact(content),
    }


def handle_search_code(ws: str, payload: dict) -> dict:
    query = str(payload.get("query") or "").strip()
    if not query:
        raise ValueError("Search query is required.")
    start = resolve_safe_path(ws, str(payload.get("path") or "."))
    matches = []
    q_lower = query.lower()
    for root, dirs, files in os.walk(start):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for fname in files:
            rel_full = os.path.relpath(os.path.join(root, fname), ws).replace("\\\\", "/")
            if is_protected_rel_path(rel_full):
                continue
            fpath = os.path.join(root, fname)
            try:
                if os.path.getsize(fpath) > MAX_READ_BYTES:
                    continue
                with open(fpath, "r", encoding="utf-8", errors="replace") as fh:
                    for idx, line in enumerate(fh, 1):
                        if q_lower in line.lower():
                            matches.append({"path": rel_full, "line": idx, "text": redact(line.strip())[:240]})
                            if len(matches) >= 80:
                                break
            except Exception:
                continue
            if len(matches) >= 80:
                break
        if len(matches) >= 80:
            break
    return {
        "status": "SUCCEEDED",
        "matches": matches,
        "output": f"Found {len(matches)} match(es) for '{query}'.",
    }


def handle_write_file(ws: str, payload: dict, auto_approve: bool) -> dict:
    target = resolve_safe_path(ws, str(payload.get("path") or ""))
    rel = os.path.relpath(target, ws).replace("\\\\", "/")
    content = str(payload.get("content") or "")
    if not prompt_approval("Write File", f"Path: {rel}\\nBytes: {len(content.encode('utf-8'))}", auto_approve):
        return {"status": "FAILED", "error": "DECLINED_ON_DEVICE", "stderr": "Write declined in Termux."}
    os.makedirs(os.path.dirname(target) or ws, exist_ok=True)
    tmp = target + ".avery.tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(content)
    os.replace(tmp, target)
    return {
        "status": "SUCCEEDED",
        "resolvedPath": rel,
        "output": f"Wrote {len(content.encode('utf-8'))} bytes to {rel}.",
    }


def handle_edit_file(ws: str, payload: dict, auto_approve: bool) -> dict:
    target = resolve_safe_path(ws, str(payload.get("path") or ""))
    rel = os.path.relpath(target, ws).replace("\\\\", "/")
    find_str = str(payload.get("find") or "")
    replace_str = str(payload.get("replace") or "")
    if not find_str:
        raise ValueError("'find' text is required for edit_file.")
    with open(target, "r", encoding="utf-8") as fh:
        original = fh.read()
    count = original.count(find_str)
    if count == 0:
        raise ValueError("Target snippet not found in file.")
    detail = f"Path: {rel}\\nReplacements: {count}\\n---\\n{find_str[:400]}\\n+++\\n{replace_str[:400]}"
    if not prompt_approval("Edit File", detail, auto_approve):
        return {"status": "FAILED", "error": "DECLINED_ON_DEVICE", "stderr": "Edit declined in Termux."}
    updated = original.replace(find_str, replace_str, 1)
    tmp = target + ".avery.tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        fh.write(updated)
    os.replace(tmp, target)
    return {
        "status": "SUCCEEDED",
        "resolvedPath": rel,
        "output": f"Updated {rel} (replaced first occurrence).",
    }


def handle_apply_patch(ws: str, payload: dict, auto_approve: bool) -> dict:
    patch_text = str(payload.get("patch") or "")
    if not patch_text.strip():
        raise ValueError("Empty patch.")
    for match in re.finditer(r"^(?:---|\\+\\+\\+)\\s+(?:[ab]/)?([^\\t\\n]+)", patch_text, re.MULTILINE):
        candidate = match.group(1).strip()
        if candidate == "/dev/null":
            continue
        resolve_safe_path(ws, candidate)
    if not shutil.which("git"):
        raise RuntimeError("git is required to apply patches.")
    if not prompt_approval("Apply Patch", patch_text[:1000], auto_approve):
        return {"status": "FAILED", "error": "DECLINED_ON_DEVICE", "stderr": "Patch declined in Termux."}
    with tempfile.NamedTemporaryFile("w", suffix=".patch", delete=False, encoding="utf-8") as tf:
        tf.write(patch_text)
        patch_file = tf.name
    try:
        chk = subprocess.run(["git", "apply", "--check", patch_file], cwd=ws, capture_output=True, text=True, timeout=30)
        if chk.returncode != 0:
            return {"status": "FAILED", "exitCode": chk.returncode, "stderr": redact(chk.stderr), "error": "PATCH_CHECK_FAILED"}
        app = subprocess.run(["git", "apply", patch_file], cwd=ws, capture_output=True, text=True, timeout=30)
        return {
            "status": "SUCCEEDED" if app.returncode == 0 else "FAILED",
            "exitCode": app.returncode,
            "stdout": redact(app.stdout),
            "stderr": redact(app.stderr),
            "output": "Patch applied cleanly." if app.returncode == 0 else "Patch failed.",
        }
    finally:
        try:
            os.unlink(patch_file)
        except Exception:
            pass


def handle_git_status(ws: str) -> dict:
    proc = subprocess.run(["git", "status", "--short", "--branch"], cwd=ws, capture_output=True, text=True, timeout=20)
    return {
        "status": "SUCCEEDED" if proc.returncode == 0 else "FAILED",
        "exitCode": proc.returncode,
        "stdout": redact(proc.stdout),
        "stderr": redact(proc.stderr),
        "output": redact(proc.stdout or proc.stderr),
    }


def handle_git_diff(ws: str, payload: dict) -> dict:
    args = ["git", "diff"]
    rel = payload.get("path")
    if isinstance(rel, str) and rel.strip():
        target = resolve_safe_path(ws, rel.strip())
        args.extend(["--", os.path.relpath(target, ws)])
    proc = subprocess.run(args, cwd=ws, capture_output=True, text=True, timeout=25)
    return {
        "status": "SUCCEEDED" if proc.returncode == 0 else "FAILED",
        "exitCode": proc.returncode,
        "diff": redact(proc.stdout),
        "stderr": redact(proc.stderr),
        "output": redact(proc.stdout or "No uncommitted changes."),
    }


def handle_run_command(ws: str, payload: dict, auto_approve: bool) -> dict:
    cmd = str(payload.get("command") or "").strip()
    if not cmd:
        raise ValueError("Empty command.")
    if any(ch in cmd for ch in (";", "&", "|", "\`", "$", "<", ">", "\\n", "\\r")):
        raise PermissionError("Shell chaining/metacharacters are blocked.")
    if any(pat.search(cmd) for pat in DESTRUCTIVE_PATTERNS):
        raise PermissionError("Destructive or sensitive command blocked by Termux safety guard.")
    argv = shlex.split(cmd)
    if not argv or argv[0] not in ALLOWED_BINARIES:
        raise PermissionError(f"Command binary not allowlisted: {argv[0] if argv else 'none'}")
    if not prompt_approval("Run Command", f"CWD: {ws}\\nCMD: {cmd}", auto_approve):
        return {"status": "FAILED", "exitCode": 125, "error": "DECLINED_ON_DEVICE", "stderr": "Command declined in Termux."}
    timeout_sec = max(5, min(int(payload.get("timeoutSec") or 90), 300))
    proc = subprocess.run(argv, cwd=ws, capture_output=True, text=True, timeout=timeout_sec)
    return {
        "status": "SUCCEEDED" if proc.returncode == 0 else "FAILED",
        "exitCode": proc.returncode,
        "stdout": redact(proc.stdout),
        "stderr": redact(proc.stderr),
        "output": redact(proc.stdout or proc.stderr),
    }


def execute_task(ws: str, task: dict, auto_approve: bool) -> dict:
    t_type = str(task.get("type") or "")
    payload = task.get("payload") if isinstance(task.get("payload"), dict) else {}
    started = time.monotonic()
    try:
        if t_type == "list_dir":
            res = handle_list_dir(ws, payload)
        elif t_type == "read_file":
            res = handle_read_file(ws, payload)
        elif t_type == "search_code":
            res = handle_search_code(ws, payload)
        elif t_type == "write_file":
            res = handle_write_file(ws, payload, auto_approve)
        elif t_type == "edit_file":
            res = handle_edit_file(ws, payload, auto_approve)
        elif t_type == "apply_patch":
            res = handle_apply_patch(ws, payload, auto_approve)
        elif t_type == "git_status":
            res = handle_git_status(ws)
        elif t_type == "git_diff":
            res = handle_git_diff(ws, payload)
        elif t_type == "run_command":
            res = handle_run_command(ws, payload, auto_approve)
        else:
            res = {"status": "FAILED", "error": f"UNSUPPORTED_TASK_TYPE:{t_type}"}
    except subprocess.TimeoutExpired:
        res = {"status": "TIMED_OUT", "exitCode": 124, "error": "COMMAND_TIMEOUT"}
    except Exception as err:
        res = {"status": "FAILED", "error": redact(str(err)), "stderr": redact(str(err))}
    res["taskId"] = str(task.get("id") or "")
    res["durationMs"] = int((time.monotonic() - started) * 1000)
    res["progress"] = 100
    return res


class AgentRuntime:
    def __init__(self, server: str, token: str, workspace: str, device_name: str):
        self.server = server
        self.token = token
        self.workspace = workspace
        self.device_name = device_name
        self.stop_event = threading.Event()
        self.active_task_id = None
        self.active_progress = 0
        self.last_error = None
        self.recovery_status = "Healthy"
        self.lock = threading.Lock()
        self.pending_results = []

    def heartbeat_once(self):
        with self.lock:
            payload = {
                "workspaceDir": self.workspace,
                "activeTaskId": self.active_task_id,
                "progress": self.active_progress,
                "recoveryStatus": self.recovery_status,
                "lastError": self.last_error,
                "tools": detect_tools(),
                "platform": f"Termux / Android ({platform.system()} {platform.release()})",
                "pythonVersion": platform.python_version(),
            }
        return api_json("POST", f"{self.server}/api/avery/termux/heartbeat", self.token, payload, timeout=15)

    def heartbeat_loop(self):
        backoff = 2
        while not self.stop_event.is_set():
            try:
                self.heartbeat_once()
                with self.lock:
                    self.recovery_status = "Healthy"
                    self.last_error = None
                backoff = 2
                self.stop_event.wait(HEARTBEAT_INTERVAL)
            except urllib.error.HTTPError as err:
                if err.code == 401:
                    print("[DISCONNECTED] Device token revoked or expired (HTTP 401).", file=sys.stderr)
                    self.stop_event.set()
                    return
                with self.lock:
                    self.recovery_status = f"Reconnecting (HTTP {err.code})"
                    self.last_error = f"Heartbeat HTTP {err.code}"
                self.stop_event.wait(backoff)
                backoff = min(30, backoff * 2)
            except Exception as err:
                with self.lock:
                    self.recovery_status = "Reconnecting"
                    self.last_error = redact(str(err))[:180]
                self.stop_event.wait(backoff)
                backoff = min(30, backoff * 2)

    def flush_pending_results(self):
        remaining = []
        while self.pending_results:
            item = self.pending_results.pop(0)
            try:
                api_json("POST", f"{self.server}/api/avery/termux/results", self.token, item, timeout=20)
            except Exception:
                remaining.append(item)
        self.pending_results.extend(remaining)


def main() -> int:
    parser = argparse.ArgumentParser(description="Avery Native Android Termux Agent")
    parser.add_argument("--server", default="")
    parser.add_argument("--pair-code", default="")
    parser.add_argument("--device-id", default="")
    parser.add_argument("--workspace", default="")
    parser.add_argument("--device-name", default="")
    parser.add_argument("--protocol", default="avery-termux-v1")
    parser.add_argument("--register-only", action="store_true")
    parser.add_argument("--check-heartbeat", action="store_true")
    parser.add_argument("--auto-approve", action="store_true", help="Only use inside isolated sandbox workspaces")
    args = parser.parse_args()

    cfg = load_config()
    raw_server = args.server or os.environ.get("AVERY_BACKEND_URL") or cfg.get("server") or DEFAULT_SERVER
    try:
        server = validate_server_url(raw_server)
    except ValueError as err:
        print(f"[ERROR] {err}", file=sys.stderr)
        return 1

    workspace_raw = args.workspace or os.environ.get("TERMUX_WORKSPACE") or cfg.get("workspace") or DEFAULT_WORKSPACE
    workspace_expanded = os.path.expanduser(workspace_raw)
    os.makedirs(workspace_expanded, exist_ok=True)
    workspace_real = os.path.realpath(workspace_expanded)
    device_id = (args.device_id or cfg.get("device_id") or cfg.get("deviceId") or "").strip()
    device_name = args.device_name or cfg.get("device_name") or cfg.get("deviceName") or socket.gethostname() or "Android-Termux"
    protocol = args.protocol or cfg.get("protocol") or "avery-termux-v1"

    token = cfg.get("deviceToken") if cfg.get("server") == server else None
    if args.pair_code or not token:
        pair_code = (args.pair_code or os.environ.get("AVERY_PAIR_CODE") or "").strip().upper()
        if not pair_code:
            pair_code = getpass.getpass("Enter Avery Termux pairing code: ").strip().upper()
        if not pair_code:
            print("[ERROR] Pairing code required.", file=sys.stderr)
            return 1
        try:
            reg = api_json(
                "POST",
                f"{server}/api/avery/termux/register",
                None,
                {
                    "pairingCode": pair_code,
                    "device_id": device_id or None,
                    "device_name": device_name,
                    "platform": f"Android ({platform.system()} {platform.release()})",
                    "protocol": protocol,
                    "pythonVersion": platform.python_version(),
                    "workspace": workspace_raw,
                    "tools": detect_tools(),
                },
                timeout=20,
            )
            token = reg["deviceToken"]
            cfg = {
                "server": server,
                "device_id": reg["deviceId"],
                "deviceId": reg["deviceId"],
                "device_name": device_name,
                "deviceName": device_name,
                "platform": "Android",
                "protocol": protocol,
                "deviceToken": token,
                "sessionId": reg["sessionId"],
                "workspace": workspace_raw,
                "scopes": reg.get("scopes", []),
                "expiresAt": reg.get("expiresAt"),
            }
            save_config(cfg)
            print(f"[PAIRED] Device {reg['deviceId']} saved to {CONFIG_PATH}")
        except Exception as err:
            print(f"[ERROR] Registration failed: {err}", file=sys.stderr)
            return 1

    runtime = AgentRuntime(server, token, workspace_raw, device_name)
    try:
        hb = runtime.heartbeat_once()
        print(f"[HEARTBEAT OK] Connected to {server} (pending={hb.get('pendingTaskCount', 0)})")
    except Exception as err:
        print(f"[ERROR] Initial heartbeat failed: {err}", file=sys.stderr)
        return 1

    if args.register_only or args.check_heartbeat:
        return 0

    print(f"[ACTIVE] Workspace: {workspace_real}")
    print("[ACTIVE] Polling tasks... Press Ctrl+C to disconnect cleanly.")
    hb_thread = threading.Thread(target=runtime.heartbeat_loop, daemon=True)
    hb_thread.start()

    backoff = 2
    try:
        while not runtime.stop_event.is_set():
            try:
                runtime.flush_pending_results()
                resp = api_json("GET", f"{server}/api/avery/termux/tasks", token, timeout=20)
                backoff = 2
                tasks = resp.get("tasks") or []
                for task in tasks:
                    tid = str(task.get("id") or "")
                    with runtime.lock:
                        runtime.active_task_id = tid
                        runtime.active_progress = 20
                    result = execute_task(workspace_real, task, args.auto_approve)
                    try:
                        api_json("POST", f"{server}/api/avery/termux/results", token, result, timeout=20)
                    except Exception:
                        runtime.pending_results.append(result)
                    with runtime.lock:
                        runtime.active_task_id = None
                        runtime.active_progress = 0
                runtime.stop_event.wait(POLL_INTERVAL)
            except urllib.error.HTTPError as err:
                if err.code == 401:
                    print("[DISCONNECTED] Device credential rejected (HTTP 401).", file=sys.stderr)
                    break
                with runtime.lock:
                    runtime.recovery_status = f"Reconnecting (HTTP {err.code})"
                    runtime.last_error = f"Poll HTTP {err.code}"
                runtime.stop_event.wait(backoff)
                backoff = min(30, backoff * 2)
            except Exception as err:
                with runtime.lock:
                    runtime.recovery_status = "Reconnecting"
                    runtime.last_error = redact(str(err))[:180]
                runtime.stop_event.wait(backoff)
                backoff = min(30, backoff * 2)
    except KeyboardInterrupt:
        print("\\n[STOPPING] Disconnecting from Avery...")
    finally:
        runtime.stop_event.set()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
`;
}

export function getTermuxAgentScriptMetadata(defaultServerOrigin?: string): {
  sha256: string;
  bytes: number;
  version: string;
} {
  const script = buildTermuxAgentScript(defaultServerOrigin);
  const buf = Buffer.from(script, 'utf8');
  return {
    sha256: crypto.createHash('sha256').update(buf).digest('hex'),
    bytes: buf.byteLength,
    version: '2.0.0',
  };
}

export function buildTermuxInstallCommand(
  backendUrl: string,
  pairingCode: string,
  workspaceDir = DEFAULT_TERMUX_WORKSPACE,
  _sessionId?: string,
): string {
  const cleanUrl = backendUrl.replace(/\/+$/, '');
  const safeWs = validateTermuxWorkspaceDir(workspaceDir);
  const safeCode = pairingCode.replace(/[^A-Z0-9-]/gi, '').toUpperCase();
  return [
    `pkg update -y && pkg install -y python curl git`,
    `mkdir -p ~/.avery-termux ${safeWs}`,
    `curl -fsSL "${cleanUrl}/api/avery/termux/agent-script" -o ~/.avery-termux/avery_termux_agent.py`,
    `head -n 1 ~/.avery-termux/avery_termux_agent.py | grep -q "python3"`,
    `EXPECTED_SHA=$(curl -fsSL "${cleanUrl}/api/avery/termux/health" | python3 -c "import sys,json;print(json.load(sys.stdin)['agentScriptSha256'])")`,
    `ACTUAL_SHA=$(sha256sum ~/.avery-termux/avery_termux_agent.py | awk '{print $1}')`,
    `test "$EXPECTED_SHA" = "$ACTUAL_SHA"`,
    `python3 -m py_compile ~/.avery-termux/avery_termux_agent.py`,
    `python3 ~/.avery-termux/avery_termux_agent.py --server "${cleanUrl}" --pair-code "${safeCode}" --workspace "${safeWs}"`,
  ].join(' && ');
}

export function clearTermuxStateForTests(sessionId?: string): void {
  if (sessionId) {
    sessionCache.delete(sanitizeSessionId(sessionId));
  } else {
    sessionCache.clear();
  }
}
