import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';

const serverMarker = 'const localPinOwnerSessionProofs = new Map';
const clientMarker = 'const retainedOwnerProof = await safeJsonFetch';
const ownerRoute = "app.post('/api/auth/pin/owner-session',";
const challengeRoute = "app.post('/api/auth/pin/challenge',";
const enrollRoute = "app.post('/api/auth/pin/enroll',";
const unlockRoute = "app.post('/api/auth/pin/unlock',";
function once(text, from, to, name) {
  if (text.split(from).length !== 2) throw new Error('Expected one ' + name + ' anchor; nothing written.');
  return text.replace(from, () => to);
}
function section(text, start, end, transform) {
  const a = text.indexOf(start);
  const b = text.indexOf(end, a + start.length);
  if (a < 0 || b < 0 || text.indexOf(start, a + start.length) !== -1)
    throw new Error('Unexpected PIN route layout; nothing written.');
  return text.slice(0, a) + transform(text.slice(a, b)) + text.slice(b);
}
function buildPatch(server, client) {
  if (server.includes(serverMarker) || client.includes(clientMarker)) {
    if (!server.includes(serverMarker) || !client.includes(clientMarker))
      throw new Error('Partial previous patch; inspect backup before continuing.');
    return { server, client, already: true };
  }
  server = section(server, ownerRoute, challengeRoute, code => {
    code = once(code,
      'const { token, expiresIn } = issueSessionForUser({',
      'const { token, sessionId, expiresIn } = issueSessionForUser({',
      'owner session token');
    code = once(code,
      'setLocalSessionCookie(res, token, expiresIn);',
      `// Preserve the already verified one-time signature for this one server session.
    // No signing key or PIN is retained here. Never extend the original expiry.
    for (const [sid, proof] of localPinOwnerSessionProofs) {
      if (proof.expiresAt <= Date.now()) localPinOwnerSessionProofs.delete(sid);
    }
    if (localPinOwnerSessionProofs.size >= 128) {
      const oldest = localPinOwnerSessionProofs.keys().next().value;
      if (oldest !== undefined) localPinOwnerSessionProofs.delete(oldest);
    }
    localPinOwnerSessionProofs.set(sessionId, {
      challengeId, signature, expiresAt: challenge.expiresAt, ownerId: binding.authUserId
    });
    setLocalSessionCookie(res, token, expiresIn);`,
      'owner session cookie');
    return `// Short-lived owner authorization retained only for its issuing session.
const localPinOwnerSessionProofs = new Map<string, {
  challengeId: string; signature: string; expiresAt: number; ownerId: string
}>();

` + code + `
// Return only the still-valid proof to the SAME authenticated local owner session.
app.post('/api/auth/pin/owner-proof', strictLimiter, requireLocalPinRequest, requireAuth, (req: any, res: any) => {
  res.setHeader('Cache-Control', 'no-store');
  const sid = String(req.user?.sid || '');
  const proof = localPinOwnerSessionProofs.get(sid);
  if (!proof || proof.expiresAt <= Date.now()) {
    localPinOwnerSessionProofs.delete(sid);
    return res.json({ available: false });
  }
  try {
    const challenge = localPinChallenges.get(proof.challengeId);
    const binding = currentPinOwnerBinding();
    if (!challenge || !challenge.ownerSessionIssued || challenge.expiresAt <= Date.now() ||
        !samePinOwnerBinding(challenge.binding, binding) ||
        proof.ownerId !== binding.authUserId ||
        String(req.user?.id || '') !== binding.authUserId ||
        String(req.user?.email || '').trim().toLowerCase() !== binding.email ||
        ethers.getAddress(ethers.verifyMessage(challenge.message, proof.signature)) !== binding.address) {
      localPinOwnerSessionProofs.delete(sid);
      return res.json({ available: false });
    }
    return res.json({
      available: true, challengeId: proof.challengeId, signature: proof.signature,
      message: challenge.message, expectedAddress: binding.address,
      expiresAt: Math.min(proof.expiresAt, challenge.expiresAt),
      user: { id: req.user.id, email: req.user.email, name: req.user.name }
    });
  } catch {
    localPinOwnerSessionProofs.delete(sid);
    return res.json({ available: false });
  }
});

`;
  });
  server = section(server, enrollRoute, unlockRoute, code => once(code,
    'const challenge = localPinChallenges.get(challengeId);\n    localPinChallenges.delete(challengeId);',
    `const challenge = localPinChallenges.get(challengeId);
    // First-enrollment proofs must stay bound to the server session that verified them.
    if (challenge?.ownerSessionIssued) {
      const sid = String(req.user?.sid || '');
      const proof = localPinOwnerSessionProofs.get(sid);
      if (!proof || proof.challengeId !== challengeId ||
          proof.signature.toLowerCase() !== signature.toLowerCase() ||
          proof.expiresAt <= Date.now() ||
          proof.ownerId !== String(req.user?.id || '')) {
        return res.status(403).json({ error: 'PIN_OWNER_SESSION_MISMATCH',
          message: 'The verified PIN authorization is unavailable for this session.' });
      }
      localPinOwnerSessionProofs.delete(sid);
    }
    localPinChallenges.delete(challengeId);`,
    'PIN enrollment challenge'));
  client = once(client,
    'if (hasValidOwnerSession) {\n          await beginPinEnrollment(activeUser, existingToken, true);',
    `if (hasValidOwnerSession) {
          // The server has already verified this signature for the current session.
          // Retrieve only that unexpired proof before looking for a browser provider.
          const retainedOwnerProof = await safeJsonFetch('/api/auth/pin/owner-proof', {
            method: 'POST', credentials: 'include',
            headers: existingToken ? { Authorization: 'Bearer ' + existingToken } : {},
            body: JSON.stringify({})
          });
          if (retainedOwnerProof?.available === true) {
            rememberPinAuthorization({
              challengeId: retainedOwnerProof.challengeId,
              signature: retainedOwnerProof.signature,
              message: retainedOwnerProof.message,
              expectedAddress: retainedOwnerProof.expectedAddress,
              expiresAt: retainedOwnerProof.expiresAt,
              token: existingToken,
              user: retainedOwnerProof.user || activeUser
            });
          } else {
            await beginPinEnrollment(activeUser, existingToken, true);
          }`,
    'Save PIN owner session fallback');
  return { server, client, already: false };
}
function selfTest() {
  const server = `app.post('/api/auth/pin/owner-session', handler, () => {
    const { token, expiresIn } = issueSessionForUser({
    }, false);
    setLocalSessionCookie(res, token, expiresIn);
});
app.post('/api/auth/pin/challenge', handler);
app.post('/api/auth/pin/enroll', handler, () => {
    const challenge = localPinChallenges.get(challengeId);
    localPinChallenges.delete(challengeId);
    const recoveredAddress = ethers.getAddress(ethers.verifyMessage(challenge.message, signature));
    security.seal(pin, ownerPayload, binding.address, device.device, 4);
});
app.post('/api/auth/pin/unlock', handler);
`;
  const client = `if (hasValidOwnerSession) {
          await beginPinEnrollment(activeUser, existingToken, true);
          const refreshed = getPendingPinAuthorization();
}`;
  const p = buildPatch(server, client);
  assert(p.server.includes('const { token, sessionId, expiresIn }'));
  assert(p.server.includes("app.post('/api/auth/pin/owner-proof', strictLimiter, requireLocalPinRequest, requireAuth"));
  assert(p.server.includes('proof.signature.toLowerCase() !== signature.toLowerCase()'));
  assert(p.server.includes('security.seal(pin, ownerPayload, binding.address, device.device, 4)'));
  assert(p.client.includes('retainedOwnerProof?.available === true'));
  assert(buildPatch(p.server, p.client).already);
  assert.throws(() => buildPatch(server, 'unknown layout'));
  assert.throws(() => buildPatch(p.server, client));
  console.log('PASS: patch anchors, one-time session binding, existing verification preserved, idempotence and fail-closed source mismatch.');
}
if (process.argv.includes('--self-test')) {
  selfTest();
} else {
  const apply = process.argv.includes('--apply');
  const root = path.resolve(process.cwd());
  const serverPath = path.join(root, 'server.ts');
  const clientPath = path.join(root, 'src/components/AuthScreen.tsx');
  const oldServer = fs.readFileSync(serverPath, 'utf8');
  const oldClient = fs.readFileSync(clientPath, 'utf8');
  const fix = buildPatch(oldServer, oldClient);
  if (fix.already) console.log('Owner-session proof handoff patch already present.');
  else if (!apply) console.log('Source anchors match. Run with --apply in the reconciliation checkout to apply.');
  else {
    const backup = fs.mkdtempSync(path.join(os.tmpdir(), 'u7-owner-proof-backup-'));
    fs.chmodSync(backup, 0o700);
    fs.writeFileSync(path.join(backup, 'server.ts'), oldServer, { mode: 0o600 });
    fs.writeFileSync(path.join(backup, 'AuthScreen.tsx'), oldClient, { mode: 0o600 });
    const write = (target, data) => {
      const temporary = target + '.u7-proof-' + process.pid;
      fs.writeFileSync(temporary, data, { mode: fs.statSync(target).mode & 0o777, flag:'wx' });
      fs.renameSync(temporary, target);
    };
    try {
      write(serverPath, fix.server);
      write(clientPath, fix.client);
    } catch (error) {
      fs.writeFileSync(serverPath, oldServer);
      fs.writeFileSync(clientPath, oldClient);
      throw error;
    }
    console.log('Session-bound PIN proof handoff applied. Original source backups: ' + backup);
    console.log('Build and test before restarting. Proofs from before restart or expired proofs cannot be recovered.');
  }
}
