import { createHash, randomBytes, pbkdf2Sync } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { getAddress, verifyMessage, ZeroAddress } from 'ethers';
import { EncryptedStorage } from '../../src/lib/encrypted-db.js';
import { verifyPassword } from '../../src/lib/auth-security.js';

const sha = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');
const nonce = () => randomBytes(32).toString('hex');
function requireOk(ok: unknown, code: string) { if (!ok) throw Error(code); }
export function prepare(bytes: Buffer, digest: string, address: string, password: string) {
  requireOk(sha(bytes) === digest, 'SOURCE_MISMATCH');
  const d = JSON.parse(bytes.toString('utf8'));
  requireOk(['users','transactions','auditLogs','wallets','assets','yieldDestinations'].every(k=>Array.isArray(d[k])) &&
    d.users.length === 1 && d.wallets.length === 1 && d.assets.length === 3389, 'WRONG_SNAPSHOT');
  const u = d.users[0], w = d.wallets[0], a = getAddress(address);
  requireOk(a !== ZeroAddress && w.type === 'EVM' && getAddress(w.address) === a &&
    getAddress(d.owner.primaryWallet) === a && u.id && u.id === d.owner.id && u.id === w.userId &&
    u.email?.trim() && u.email === d.owner.email, 'OWNER_MISMATCH');
  requireOk(!('salt' in u || 'passwordHash' in u), 'EXISTING_CREDENTIALS');
  requireOk(password.length >= 16 && password.length <= 128 && password === password.trim(), 'INVALID_PASSWORD');
  const salt = nonce();
  const passwordHash = pbkdf2Sync(password,salt,100000,64,'sha512').toString('hex');
  const expires = Date.now()+600000;
  const message = ['sovereigns.ca | UNIFIED7 owner recovery','Authorize one local password setup for my archived account.',
    'No transaction, transfer, spending approval or deployment.', 'Wallet: '+a,'Source SHA256: '+digest,
    'Credential commitment: '+sha(salt+passwordHash),'Nonce: '+nonce(),'Expires: '+new Date(expires).toISOString()].join('\n');
  let used = false;
  return { message, finish(signature:string,key:string) {
    requireOk(!used && Date.now() < expires, 'USED_OR_EXPIRED');
    requireOk(verifyMessage(message,signature) === a, 'SIGNER_MISMATCH');
    requireOk(key.trim().length >= 32 && verifyPassword(password,salt,passwordHash), 'INVALID_INPUT');
    used = true;
    Object.assign(u,{salt,passwordHash});
    const raw = JSON.stringify(d);
    const ciphertext = EncryptedStorage.encrypt(raw,key);
    requireOk(EncryptedStorage.decrypt(ciphertext,key) === raw,'ROUNDTRIP_FAILED');
    return {format:'unified7-encrypted-ledger-v1',sha256:sha(ciphertext),ciphertext};
  }};
}
async function main() {
  process.umask(0o077);
  const [file,digest,address,dir] = process.argv.slice(2);
  requireOk(file && digest && address && dir && process.stdin.isTTY && process.stdout.isTTY,'TTY_AND_ARGUMENTS_REQUIRED');
  const key = process.env.SOVEREIGN_DB_ENCRYPTION_KEY || process.env.SOVEREIGN_ENCRYPTION_KEY || '';
  requireOk(key.trim().length>=32,'ORIGINAL_KEY_REQUIRED');
  const rl = createInterface({input:process.stdin,output:new Writable({write(_c,_e,done){done()}}),terminal:true,historySize:0});
  async function hidden(label:string){process.stdout.write(label);const value=await rl.question('');console.log();return value}
  try {
    const p = await hidden('New password (16–128 characters): ');
    requireOk(p === await hidden('Repeat password: '),'PASSWORD_MISMATCH');
    const request = prepare(readFileSync(file),digest,address,p);
    console.log('Sign these exact lines with personal_sign (no trailing newline):\n'+request.message);
    const result = request.finish((await hidden('Message signature: ')).trim(),key);
    mkdirSync(dir,{mode:0o700});
    writeFileSync(dir+'/candidate.archive.json',JSON.stringify(result),{flag:'wx',mode:0o600});
    console.log(JSON.stringify({status:'STAGED_ONLY',source:digest,ciphertextSha256:result.sha256}));
  } finally { rl.close() }
}
if (process.argv[1]?.endsWith('/owner-stage.cjs')) main().catch(()=>{console.error('Staging failed. No database operation performed.');process.exitCode=1});
