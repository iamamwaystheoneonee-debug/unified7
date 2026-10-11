import { secretsManager } from '../src/lib/secrets-manager';
import { sendServerlessEmail } from '../src/lib/serverless-email';

async function runTest() {
  console.log('🔒 Testing Secrets Manager...');

  // Test getting secret
  const dbKey = await secretsManager.getSecret('SOVEREIGN_DB_ENCRYPTION_KEY', 'default_fallback_key');
  console.log('Fetched DB Encryption Key:', secretsManager.maskSecret(dbKey));

  // Test Inventory
  const inventory = await secretsManager.getSecretsInventory();
  console.log(`Secrets Inventory (${inventory.length} keys mapped):`);
  inventory.forEach((sec) => {
    console.log(` - ${sec.name}: Source=${sec.source}, Configured=${sec.isMasked}`);
  });

  console.log('\n📧 Testing Serverless Email Engine...');
  const emailResult = await sendServerlessEmail({
    category: 'SYSTEM_NOTIFICATION',
    recipientEmail: 'mlaframboisemm@gmail.com',
    recipientName: 'Marcel Laframboise',
    subject: 'Serverless Email Engine Validation Test',
    title: 'Serverless Dispatch Engine Online',
    bodyText: 'Serverless email notification engine initialized and linked with Secrets Manager.',
    metadata: {
      timestamp: new Date().toISOString(),
      service: 'Aegis Serverless Dispatcher',
      environment: 'testing'
    }
  });

  console.log('Email Dispatch Result:', emailResult);
  console.log('✅ Secrets Manager and Serverless Email test completed successfully.');
}

runTest().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
