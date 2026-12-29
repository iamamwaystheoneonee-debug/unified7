import crypto from 'node:crypto';
import express from 'express';
import { db } from '../src/db/ledger.js';
import { verifySessionToken } from '../src/lib/auth-security.js';
import { isSessionRevoked } from '../src/lib/session-revocation.js';
import { evaluateSovereignOwnerBinding } from '../src/lib/owner-binding.js';
import {
  approveTermuxTask,
  authenticateTermuxDevice,
  buildTermuxAgentScript,
  createTermuxPairingCode,
  createTermuxTask,
  disconnectTermuxDevice,
  getTermuxAgentScriptMetadata,
  getTermuxStatusSnapshot,
  pollTermuxTasks,
  recordTermuxHeartbeat,
  recordTermuxTaskResult,
  registerTermuxDevice,
  rejectTermuxTask,
  type TermuxTaskType,
} from '../server/avery-termux-bridge.js';

const DEFAULT_PUBLIC_ORIGIN = 'https://sovereigns.ca';
const ALLOWED_PUBLIC_HOSTS = new Set([
  'sovereigns.ca',
  'www.sovereigns.ca',
  'unified7-wszf.onrender.com',
]);

const SOVEREIGN_OPERATOR_EMAILS = new Set([
  'iamamwaystheone@gmail.com',
  'iamamwaystheoneone@gmail.com',
  'mlaframboisemm@gmail.com',
  'whenwerisee@gmail.com',
]);

function sanitizeSessionId(raw: unknown): string {
  if (typeof raw !== 'string') return 'default-studio-session';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned || cleaned.length > 96) return 'default-studio-session';
  return cleaned;
}

function resolveOrigin(req: express.Request): string {
  const configured = String(process.env.APP_URL || '').trim();
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // fall through
    }
  }
  const rawHost = String(req.get('x-forwarded-host') || req.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const hostNoPort = rawHost.split(':')[0];
  if (ALLOWED_PUBLIC_HOSTS.has(hostNoPort)) {
    return `https://${hostNoPort}`;
  }
  if (process.env.NODE_ENV !== 'production' && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(rawHost)) {
    return `http://${rawHost}`;
  }
  return DEFAULT_PUBLIC_ORIGIN;
}

function getCookieValue(req: express.Request, name: string): string | null {
  const rawCookie = req.headers.cookie;
  if (!rawCookie) return null;
  for (const part of String(rawCookie).split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return null;
      }
    }
  }
  return null;
}

function isSameOriginIfPresent(req: express.Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    const parsed = new URL(String(origin));
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_PUBLIC_HOSTS.has(host)) return parsed.protocol === 'https:';
    const reqHost = String(req.get('x-forwarded-host') || req.get('host') || '')
      .split(',')[0]
      .trim()
      .toLowerCase()
      .split(':')[0];
    return host === reqHost;
  } catch {
    return false;
  }
}

function extractBearerToken(req: express.Request): string | null {
  const auth = String(req.headers.authorization || '');
  const m = /^Bearer\s+(\S+)$/i.exec(auth);
  return m ? m[1] : null;
}

function constantTimeEqualSha256(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a, 'utf8').digest();
  const hb = crypto.createHash('sha256').update(b, 'utf8').digest();
  return crypto.timingSafeEqual(ha, hb);
}

function isAuthorizedAdminEmail(user: { id?: unknown; email?: unknown }): boolean {
  const ownerBinding = evaluateSovereignOwnerBinding(user);
  if (ownerBinding === 'match') return true;
  const email = String(user.email || '').trim().toLowerCase();
  if (!email) return false;
  const configuredAdmins = String(process.env.SOVEREIGN_ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (configuredAdmins.includes(email)) return true;
  return ownerBinding === 'unconfigured' && SOVEREIGN_OPERATOR_EMAILS.has(email);
}

function requireTermuxOwner(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const bearer = extractBearerToken(req);
  const adminToken = String(process.env.AVERY_TERMUX_ADMIN_TOKEN || '').trim();
  if (bearer && adminToken.length >= 16 && constantTimeEqualSha256(bearer, adminToken)) {
    return next();
  }

  const cookieToken = getCookieValue(req, 'cb_session');
  if (cookieToken && !isSameOriginIfPresent(req)) {
    return res.status(403).json({ ok: false, error: 'FORBIDDEN_ORIGIN' });
  }
  const token = bearer || cookieToken;
  if (!token) {
    return res.status(401).json({
      ok: false,
      error: 'OWNER_AUTH_REQUIRED',
      message: 'Authenticate with an MFA owner session or AVERY_TERMUX_ADMIN_TOKEN Bearer header.',
    });
  }

  const jwtSecret = String(process.env.JWT_SECRET || '').trim();
  if (jwtSecret.length < 32) {
    return res.status(503).json({
      ok: false,
      error: 'AUTH_CONFIG_UNAVAILABLE',
    });
  }

  const claims = verifySessionToken(token, jwtSecret);
  if (!claims || !claims.sub) {
    return res.status(401).json({
      ok: false,
      error: 'INVALID_OR_EXPIRED_SESSION',
    });
  }

  try {
    if (isSessionRevoked(claims.sid)) {
      return res.status(401).json({ ok: false, error: 'INVALID_OR_EXPIRED_SESSION' });
    }
  } catch {
    // A failed persistent revocation lookup must never authorize a session.
    return res.status(503).json({ ok: false, error: 'AUTH_CHECK_UNAVAILABLE' });
  }

  if (!claims.mfa) {
    return res.status(403).json({
      ok: false,
      error: 'MFA_REQUIRED',
    });
  }

  try {
    const rows = db.execute('SELECT * FROM users WHERE id = ?', [String(claims.sub)]) as any[];
    const user = Array.isArray(rows) ? rows[0] : null;
    if (!user) {
      return res.status(401).json({ ok: false, error: 'USER_NOT_FOUND' });
    }
    const accountMfaVersion = Number.isSafeInteger(Number(user.mfaVersion))
      ? Number(user.mfaVersion)
      : 0;
    const tokenMfaVersion = Number.isSafeInteger(Number(claims.mfaVersion))
      ? Number(claims.mfaVersion)
      : 0;
    if (!user.twoFactorEnabled || tokenMfaVersion !== accountMfaVersion) {
      return res.status(403).json({ ok: false, error: 'MFA_REQUIRED' });
    }
    if (!isAuthorizedAdminEmail({ id: user.id, email: user.email })) {
      return res.status(403).json({ ok: false, error: 'OWNER_FORBIDDEN' });
    }
    return next();
  } catch {
    return res.status(500).json({ ok: false, error: 'AUTH_CHECK_FAILED' });
  }
}

export const averyTermuxRouter = express.Router();

// 1. GET /api/avery/termux/health (public machine-to-machine health check, no cookies)
averyTermuxRouter.get('/health', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const origin = resolveOrigin(req);
  const meta = getTermuxAgentScriptMetadata(origin);
  return res.status(200).json({
    ok: true,
    service: 'avery-termux-bridge',
    version: meta.version,
    protocol: 'termux-native-v2',
    authMode: 'bearer-device-token',
    cookieRequired: false,
    agentScriptPath: '/api/avery/termux/agent-script',
    agentScriptSha256: meta.sha256,
    agentScriptBytes: meta.bytes,
    isPreviewCookieGated: false,
    timestamp: new Date().toISOString(),
  });
});

// 2. GET /api/avery/termux/agent-script (returns reviewed Python 3 source with matching SHA-256)
averyTermuxRouter.get('/agent-script', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const origin = resolveOrigin(req);
  const script = buildTermuxAgentScript(origin);
  const meta = getTermuxAgentScriptMetadata(origin);
  res.setHeader('X-Agent-SHA256', meta.sha256);
  res.setHeader('Content-Disposition', 'attachment; filename="avery_termux_agent.py"');
  return res.type('text/x-python; charset=utf-8').send(script);
});

// Owner control: issue single-use, expiring pairing code + copy-paste Termux installer command
averyTermuxRouter.post('/pair', requireTermuxOwner, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const sessionId = sanitizeSessionId(req.body?.sessionId);
  const origin = resolveOrigin(req);
  const backendUrl =
    typeof req.body?.backendUrl === 'string' && /^https:\/\//i.test(req.body.backendUrl.trim())
      ? req.body.backendUrl.trim().replace(/\/+$/, '')
      : origin;
  const workspaceDir =
    typeof req.body?.workspaceDir === 'string' ? req.body.workspaceDir : undefined;
  const paired = await createTermuxPairingCode(sessionId, { workspaceDir, backendUrl });
  const snapshot = await getTermuxStatusSnapshot(sessionId, backendUrl);
  return res.json({
    ok: true,
    ...paired,
    backendUrl,
    isPreviewCookieGated: false,
    snapshot,
  });
});

// 3. POST /api/avery/termux/register (machine-to-machine pairing code -> scoped expiring Bearer device token)
averyTermuxRouter.post('/register', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const pairingCode =
    typeof req.body?.pairingCode === 'string'
      ? req.body.pairingCode
      : typeof req.get('x-termux-pairing-code') === 'string'
        ? req.get('x-termux-pairing-code') || ''
        : '';
  const result = await registerTermuxDevice({
    sessionId: typeof req.body?.sessionId === 'string' ? req.body.sessionId : undefined,
    pairingCode,
    deviceId:
      typeof req.body?.deviceId === 'string'
        ? req.body.deviceId
        : typeof req.body?.device_id === 'string'
          ? req.body.device_id
          : undefined,
    deviceName:
      typeof req.body?.deviceName === 'string'
        ? req.body.deviceName
        : typeof req.body?.device_name === 'string'
          ? req.body.device_name
          : undefined,
    platform: typeof req.body?.platform === 'string' ? req.body.platform : undefined,
    protocol: typeof req.body?.protocol === 'string' ? req.body.protocol : undefined,
    pythonVersion:
      typeof req.body?.pythonVersion === 'string' ? req.body.pythonVersion : undefined,
    workspaceDir:
      typeof req.body?.workspaceDir === 'string'
        ? req.body.workspaceDir
        : typeof req.body?.workspace === 'string'
          ? req.body.workspace
          : undefined,
    tools: Array.isArray(req.body?.tools) ? req.body.tools : undefined,
  });
  if (result.ok === false) {
    return res.status(result.status).json(result);
  }
  const snapshot = await getTermuxStatusSnapshot(result.sessionId, resolveOrigin(req));
  return res.json({ ...result, snapshot });
});

// 4. POST /api/avery/termux/heartbeat (Bearer device token, no cookies)
averyTermuxRouter.post('/heartbeat', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const auth = await authenticateTermuxDevice(req.headers.authorization);
  if (auth.ok === false) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }
  const hb = await recordTermuxHeartbeat(auth.sessionId, {
    workspaceDir:
      typeof req.body?.workspaceDir === 'string' ? req.body.workspaceDir : undefined,
    activeTaskId:
      req.body?.activeTaskId === null || typeof req.body?.activeTaskId === 'string'
        ? req.body.activeTaskId
        : undefined,
    progress: typeof req.body?.progress === 'number' ? req.body.progress : undefined,
    recoveryStatus:
      typeof req.body?.recoveryStatus === 'string' ? req.body.recoveryStatus : undefined,
    lastError:
      req.body?.lastError === null || typeof req.body?.lastError === 'string'
        ? req.body.lastError
        : undefined,
    tools: Array.isArray(req.body?.tools) ? req.body.tools : undefined,
    platform: typeof req.body?.platform === 'string' ? req.body.platform : undefined,
    pythonVersion:
      typeof req.body?.pythonVersion === 'string' ? req.body.pythonVersion : undefined,
  });
  return res.json(hb);
});

// 5. GET /api/avery/termux/tasks (Bearer device token, termux:read)
averyTermuxRouter.get('/tasks', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const auth = await authenticateTermuxDevice(req.headers.authorization, 'termux:read');
  if (auth.ok === false) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }
  const tasks = await pollTermuxTasks(auth.sessionId, 3);
  return res.json({ ok: true, tasks });
});

// Owner control: create authorized development task
averyTermuxRouter.post('/tasks', requireTermuxOwner, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const sessionId = sanitizeSessionId(req.body?.sessionId);
  const rawType = typeof req.body?.type === 'string' ? req.body.type.trim() : '';
  const validTypes: TermuxTaskType[] = [
    'list_dir',
    'read_file',
    'search_code',
    'write_file',
    'edit_file',
    'apply_patch',
    'git_status',
    'git_diff',
    'run_command',
  ];
  if (!validTypes.includes(rawType as TermuxTaskType)) {
    return res.status(400).json({ ok: false, error: 'INVALID_TASK_TYPE' });
  }
  const created = await createTermuxTask(sessionId, {
    type: rawType as TermuxTaskType,
    payload:
      req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {},
    rationale: typeof req.body?.rationale === 'string' ? req.body.rationale : undefined,
    label: typeof req.body?.label === 'string' ? req.body.label : undefined,
    origin: 'user-ui',
  });
  if (created.ok === false) {
    return res.status(created.status).json(created);
  }
  const snapshot = await getTermuxStatusSnapshot(sessionId, resolveOrigin(req));
  return res.json({ ok: true, task: created.task, snapshot });
});

averyTermuxRouter.post('/tasks/:taskId/approve', requireTermuxOwner, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const sessionId = sanitizeSessionId(req.body?.sessionId);
  const approved = await approveTermuxTask(sessionId, String(req.params.taskId || ''));
  if (approved.ok === false) {
    return res.status(approved.status).json(approved);
  }
  const snapshot = await getTermuxStatusSnapshot(sessionId, resolveOrigin(req));
  return res.json({ ok: true, task: approved.task, snapshot });
});

averyTermuxRouter.post('/tasks/:taskId/reject', requireTermuxOwner, async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const sessionId = sanitizeSessionId(req.body?.sessionId);
  const rejected = await rejectTermuxTask(sessionId, String(req.params.taskId || ''));
  if (rejected.ok === false) {
    return res.status(rejected.status).json(rejected);
  }
  const snapshot = await getTermuxStatusSnapshot(sessionId, resolveOrigin(req));
  return res.json({ ok: true, task: rejected.task, snapshot });
});

// 6. POST /api/avery/termux/results (Bearer device token, no cookies)
averyTermuxRouter.post('/results', async (req, res) => {
  res.setHeader('Cache-Control', 'private, no-store');
  const auth = await authenticateTermuxDevice(req.headers.authorization);
  if (auth.ok === false) {
    return res.status(auth.status).json({ ok: false, error: auth.error });
  }
  const taskId = typeof req.body?.taskId === 'string' ? req.body.taskId : '';
  if (!taskId) {
    return res.status(400).json({ ok: false, error: 'MISSING_TASK_ID' });
  }
  const recorded = await recordTermuxTaskResult(auth.sessionId, {
    taskId,
    status: typeof req.body?.status === 'string' ? (req.body.status as any) : undefined,
    progress: typeof req.body?.progress === 'number' ? req.body.progress : undefined,
    exitCode: typeof req.body?.exitCode === 'number' ? req.body.exitCode : null,
    durationMs: typeof req.body?.durationMs === 'number' ? req.body.durationMs : null,
    stdout: typeof req.body?.stdout === 'string' ? req.body.stdout : undefined,
    stderr: typeof req.body?.stderr === 'string' ? req.body.stderr : undefined,
    output: typeof req.body?.output === 'string' ? req.body.output : undefined,
    diff: typeof req.body?.diff === 'string' ? req.body.diff : undefined,
    files: Array.isArray(req.body?.files) ? req.body.files : undefined,
    matches: Array.isArray(req.body?.matches) ? req.body.matches : undefined,
    resolvedPath:
      typeof req.body?.resolvedPath === 'string' ? req.body.resolvedPath : null,
    error: typeof req.body?.error === 'string' ? req.body.error : null,
  });
  if (recorded.ok === false) {
    return res.status(recorded.status).json(recorded);
  }
  return res.json({ ok: true, task: recorded.task });
});

// 7. GET /api/avery/termux/status (Bearer device token OR owner auth)
averyTermuxRouter.get('/status', async (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.headers.authorization?.toLowerCase().startsWith('bearer avtmx_')) {
    const auth = await authenticateTermuxDevice(req.headers.authorization, 'termux:read');
    if (auth.ok === false) {
      return res.status(auth.status).json({ ok: false, error: auth.error });
    }
    const snapshot = await getTermuxStatusSnapshot(auth.sessionId, resolveOrigin(req));
    return res.json({ ok: true, snapshot });
  }
  return requireTermuxOwner(req, res, () => {
    void (async () => {
      try {
        const sessionId = sanitizeSessionId(req.query.sessionId);
        const snapshot = await getTermuxStatusSnapshot(sessionId, resolveOrigin(req));
        return res.json({ ok: true, snapshot });
      } catch (err) {
        return next(err);
      }
    })();
  });
});

// 8. POST /api/avery/termux/disconnect (Bearer device token OR owner auth)
averyTermuxRouter.post('/disconnect', async (req, res, next) => {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.headers.authorization?.toLowerCase().startsWith('bearer avtmx_')) {
    const auth = await authenticateTermuxDevice(req.headers.authorization);
    if (auth.ok === false) {
      return res.status(auth.status).json({ ok: false, error: auth.error });
    }
    const disconnected = await disconnectTermuxDevice(
      auth.sessionId,
      'Device requested disconnect',
    );
    const snapshot = await getTermuxStatusSnapshot(auth.sessionId, resolveOrigin(req));
    return res.json({ ok: true, disconnected: disconnected.disconnected, snapshot });
  }
  return requireTermuxOwner(req, res, () => {
    void (async () => {
      try {
        const sessionId = sanitizeSessionId(req.body?.sessionId);
        const disconnected = await disconnectTermuxDevice(
          sessionId,
          'Owner disconnected device',
        );
        const snapshot = await getTermuxStatusSnapshot(sessionId, resolveOrigin(req));
        return res.json({ ok: true, disconnected: disconnected.disconnected, snapshot });
      } catch (err) {
        return next(err);
      }
    })();
  });
});

export default averyTermuxRouter;
