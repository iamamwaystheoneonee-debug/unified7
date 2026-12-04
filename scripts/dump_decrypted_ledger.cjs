const crypto = require('crypto');
const fs = require('fs');

const encryptionKey = process.env.BACKUP_ENCRYPTION_KEY || '';\nif (encryptionKey.length < 32) {\n  throw new Error('BACKUP_ENCRYPTION_KEY_NOT_CONFIGURED');\n}
const encrypted = fs.readFileSync('ledger_db.json', 'utf-8');

try {
  const [ivHex, cipherHex] = encrypted.split(':');
  const iv = Buffer.from(ivHex, 'hex');
  const key = Buffer.from(encryptionKey.slice(0, 32), 'hex').length === 32
    ? Buffer.from(encryptionKey.slice(0, 32), 'hex')
    : crypto.pbkdf2Sync(encryptionKey, 'sovereign_ledger_salt', 100000, 32, 'sha256');
  
  const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
  let decrypted = decipher.update(cipherHex, 'hex', 'utf-8');
  decrypted += decipher.final('utf-8');
  
  const data = JSON.parse(decrypted);
  console.log(JSON.stringify({\n    entryCount: Array.isArray(data.entries) ? data.entries.length : 0,\n    userCount: Array.isArray(data.users) ? data.users.length : undefined,\n    walletCount: Array.isArray(data.wallets) ? data.wallets.length : undefined,\n    transactionCount: Array.isArray(data.transactions) ? data.transactions.length : undefined\n  }, null, 2));
} catch (err) {
  console.error('Decryption failed:', err.message);
}
