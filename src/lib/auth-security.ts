import crypto from 'crypto';

export interface SessionClaims {
  sub: string;
  email: string;
  name?: string;
  sid: string;
  mfa: boolean;
  mfaVersion?: number;
  iat: number;
  exp: number;
}

function base64UrlEncode(input: string | Buffer): string {
  const buffer = Buffer.isBuffer(input) ? input : Buffer.from(input, 'utf8');
  return buffer
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): Buffer {
  let normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  while (normalized.length % 4) normalized += '=';
  return Buffer.from(normalized, 'base64');
}

export function signSessionToken(claims: Omit<SessionClaims, 'iat' | 'exp'>, secret: string, ttlSeconds = 900): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: SessionClaims = {
    ...claims,
    iat: now,
    exp: now + ttlSeconds
  };

  const header = { alg: 'HS256', typ: 'JWT' };
  const encodedHeader = base64UrlEncode(JSON.stringify(header));
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${encodedHeader}.${encodedPayload}`)
    .digest();

  return `${encodedHeader}.${encodedPayload}.${base64UrlEncode(signature)}`;
}

export function verifySessionToken(token: string, secret: string): SessionClaims | null {
  try {
    if (typeof token !== 'string' || typeof secret !== 'string' || secret.length === 0) return null;

    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerPart, payloadPart, signaturePart] = parts;
    if (!headerPart || !payloadPart || !signaturePart) return null;

    const expectedSignature = crypto
      .createHmac('sha256', secret)
      .update(`${headerPart}.${payloadPart}`)
      .digest();
    const actualSignature = base64UrlDecode(signaturePart);

    if (expectedSignature.length !== actualSignature.length) return null;
    if (!crypto.timingSafeEqual(expectedSignature, actualSignature)) return null;

    const header = JSON.parse(base64UrlDecode(headerPart).toString('utf8'));
    if (!header || typeof header !== 'object' || Array.isArray(header)) return null;
    if (header.alg !== 'HS256' || header.typ !== 'JWT') return null;

    const payload = JSON.parse(base64UrlDecode(payloadPart).toString('utf8'));
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;

    const now = Math.floor(Date.now() / 1000);
    if (typeof payload.sub !== 'string' || payload.sub.trim().length === 0) return null;
    if (typeof payload.email !== 'string' || payload.email.trim().length === 0) return null;
    if (typeof payload.sid !== 'string' || payload.sid.trim().length === 0) return null;
    if (typeof payload.mfa !== 'boolean') return null;
    if (payload.mfaVersion !== undefined && (!Number.isSafeInteger(payload.mfaVersion) || payload.mfaVersion < 0)) return null;
    if (!Number.isSafeInteger(payload.iat) || !Number.isSafeInteger(payload.exp)) return null;
    if (payload.iat > now + 60 || payload.exp <= now || payload.exp <= payload.iat) return null;
    if (payload.name !== undefined && typeof payload.name !== 'string') return null;

    return payload as SessionClaims;
  } catch {
    return null;
  }
}

export function generateSessionId(): string {
  return `sess_${crypto.randomUUID()}`;
}

export function verifyPassword(password: string, salt: string, expectedHashHex: string): boolean {
  const normalizedHash = String(expectedHashHex || '').trim();
  if (!/^[0-9a-f]+$/i.test(normalizedHash) || normalizedHash.length % 2 !== 0) {
    return false;
  }

  const candidateIterations = [100000, 10000, 1000];
  const expected = Buffer.from(normalizedHash, 'hex');
  if (expected.length === 0) {
    return false;
  }

  for (const iterations of candidateIterations) {
    const computed = crypto.pbkdf2Sync(password, salt, iterations, 64, 'sha512');
    if (computed.length === expected.length && crypto.timingSafeEqual(computed, expected)) {
      return true;
    }
  }

  return false;
}

function decodeBase32(secret: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const normalized = secret.toUpperCase().replace(/=+$/g, '').replace(/\s+/g, '');
  let bits = '';

  for (const char of normalized) {
    const idx = alphabet.indexOf(char);
    if (idx < 0) continue;
    bits += idx.toString(2).padStart(5, '0');
  }

  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }

  return Buffer.from(bytes);
}

function hotp(secretBase32: string, counter: number, digits = 6): string {
  const key = decodeBase32(secretBase32);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto.createHmac('sha1', key).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = (code % 10 ** digits).toString().padStart(digits, '0');
  return otp;
}

export function verifyTotpCode(secretBase32: string, code: string, windowSteps = 1, stepSeconds = 30): boolean {
  return verifyTotpCodeCounter(secretBase32, code, -1, windowSteps, stepSeconds) !== null;
}

export function verifyTotpCodeCounter(
  secretBase32: string,
  code: string,
  lastAcceptedCounter = -1,
  windowSteps = 1,
  stepSeconds = 30,
  nowMs = Date.now()
): number | null {
  if (!/^[A-Z2-7]+$/i.test(secretBase32) || !/^\d{6}$/.test(code) ||
      !Number.isSafeInteger(lastAcceptedCounter) || !Number.isInteger(windowSteps) || windowSteps < 0 ||
      !Number.isInteger(stepSeconds) || stepSeconds <= 0 || !Number.isFinite(nowMs)) return null;

  const nowCounter = Math.floor(nowMs / 1000 / stepSeconds);

  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const counter = nowCounter + offset;
    if (counter <= lastAcceptedCounter || counter < 0) continue;

    const expected = Buffer.from(hotp(secretBase32, counter));
    const actual = Buffer.from(code);
    if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
      return counter;
    }
  }

  return null;
}

export function generateTotpSecret(): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bytes = crypto.randomBytes(20);
  let output = '';
  let buffer = 0;
  let bitsInBuffer = 0;

  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bitsInBuffer += 8;
    while (bitsInBuffer >= 5) {
      bitsInBuffer -= 5;
      output += alphabet[(buffer >>> bitsInBuffer) & 31];
    }
  }
  if (bitsInBuffer > 0) output += alphabet[(buffer << (5 - bitsInBuffer)) & 31];
  return output;
}

const TOTP_ENVELOPE_PREFIX = 'u7totp:v1:';

function deriveTotpEncryptionKey(masterKey: string): Buffer | null {
  const normalizedKey = String(masterKey || '').trim();
  if (Buffer.byteLength(normalizedKey, 'utf8') < 32) return null;
  return crypto.createHmac('sha256', normalizedKey).update('UNIFIED7:TOTP_ENCRYPTION:v1').digest();
}

export function encryptTotpSecret(secretBase32: string, masterKey: string): string {
  if (!/^[A-Z2-7]{16,128}$/i.test(secretBase32)) throw new Error('TOTP_SECRET_INVALID');
  const key = deriveTotpEncryptionKey(masterKey);
  if (!key) throw new Error('TOTP_ENCRYPTION_KEY_REQUIRED');

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(secretBase32.toUpperCase(), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${TOTP_ENVELOPE_PREFIX}${iv.toString('base64url')}:${tag.toString('base64url')}:${ciphertext.toString('base64url')}`;
}

export function isEncryptedTotpSecret(value: string): boolean {
  return String(value || '').startsWith(TOTP_ENVELOPE_PREFIX);
}

export function decryptTotpSecret(encryptedSecret: string, masterKey: string): string | null {
  const value = String(encryptedSecret || '');
  if (!isEncryptedTotpSecret(value)) return null;
  const key = deriveTotpEncryptionKey(masterKey);
  if (!key) return null;

  try {
    const parts = value.slice(TOTP_ENVELOPE_PREFIX.length).split(':');
    if (parts.length !== 3) return null;
    const [ivPart, tagPart, ciphertextPart] = parts;
    const iv = Buffer.from(ivPart, 'base64url');
    const tag = Buffer.from(tagPart, 'base64url');
    const ciphertext = Buffer.from(ciphertextPart, 'base64url');
    if (iv.length !== 12 || tag.length !== 16 || ciphertext.length < 16 || ciphertext.length > 128) return null;

    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const secret = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return /^[A-Z2-7]{16,128}$/.test(secret) ? secret : null;
  } catch {
    return null;
  }
}

export function generateTotpCode(secretBase32: string, forTimeMs = Date.now(), stepSeconds = 30): string {
  const counter = Math.floor(forTimeMs / 1000 / stepSeconds);
  return hotp(secretBase32, counter);
}
