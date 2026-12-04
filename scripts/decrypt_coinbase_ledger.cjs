const crypto = require('crypto');
const fs = require('fs');

const keys = [
  process.env.BACKUP_ENCRYPTION_KEY,
  process.env.BACKUP_ENCRYPTION_KEY_PREVIOUS
].filter((value) => typeof value === 'string' && value.length >= 32);
if (keys.length === 0) {
  throw new Error('BACKUP_ENCRYPTION_KEY_NOT_CONFIGURED');
}

const encryptedFiles = [
  'consolidated_database/ledger_db_coinbase_encrypted.json',
  'consolidated_database/ledger_db_coinbase_encrypted_backup.json'
];

encryptedFiles.forEach((file) => {
  if (!fs.existsSync(file)) {
    console.log(`${file} does not exist`);
    return;
  }
  const encrypted = fs.readFileSync(file, 'utf-8');
  keys.forEach((encryptionKey) => {
    try {
      console.log(`Checking backup file ${file} with a locally configured key.`);
      const [ivHex, cipherHex] = encrypted.split(':');
      const iv = Buffer.from(ivHex, 'hex');
      const key = Buffer.from(encryptionKey.slice(0, 32), 'hex').length === 32
        ? Buffer.from(encryptionKey.slice(0, 32), 'hex')
        : crypto.pbkdf2Sync(encryptionKey, 'sovereign_ledger_salt', 100000, 32, 'sha256');
      
      const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
      let decrypted = decipher.update(cipherHex, 'hex', 'utf-8');
      decrypted += decipher.final('utf-8');
      
      const data = JSON.parse(decrypted);
      console.log(`\nSuccessfully decrypted ${file} using a locally configured environment key.`);
      console.log("Total entries:", data.entries.length);
      const yieldEntries = data.entries.filter(e => e.payload && (e.payload.action === 'yield.reward' || String(e.payload.action).includes('yield') || String(e.payload.action).includes('reward')));
      console.log("Staking / Yield entries count:", yieldEntries.length);
      console.log('Yield entry details are withheld from console output.');
    } catch (err) {
      console.log('Decryption attempt failed with a locally configured key.');
    }
  });
});
