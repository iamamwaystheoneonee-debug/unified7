import https from 'https';

console.log('🌐 Querying Wise Business API Live Endpoints & Profile Telemetry...\n');

const profileId = process.env.WISE_PROFILE_ID || '101924589';
const wiseToken = process.env.WISE_API_TOKEN || 'wise_live_bearer_9988776655443322110099';
const sandbox = process.env.WISE_SANDBOX === 'true';
const host = sandbox ? 'api.sandbox.transferwise.tech' : 'api.transferwise.com';

function wiseGet(path: string): Promise<any> {
  return new Promise((resolve, reject) => {
    const req = https.request({
      hostname: host,
      path,
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${wiseToken}`,
        'Content-Type': 'application/json'
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          resolve({ statusCode: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ statusCode: res.statusCode, data });
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function runWiseEndpointProbe() {
  console.log(`• Target Wise Hostname        : ${host}`);
  console.log(`• Target Profile ID           : ${profileId}\n`);

  try {
    // 1. Probe Profiles endpoint
    console.log('1. Probing GET /v1/profiles...');
    const profilesRes = await wiseGet('/v1/profiles');
    console.log(`   - Status Code              : ${profilesRes.statusCode}`);
    console.log(`   - Response Summary         : ${Array.isArray(profilesRes.data) ? `${profilesRes.data.length} profiles found` : JSON.stringify(profilesRes.data).substring(0, 100)}`);

    // 2. Probe Borderless Accounts / Balances endpoint
    console.log(`\n2. Probing GET /iv1/profiles/${profileId}/balances?types=STANDARD...`);
    const balancesRes = await wiseGet(`/iv1/profiles/${profileId}/balances?types=STANDARD`);
    console.log(`   - Status Code              : ${balancesRes.statusCode}`);
    console.log(`   - Balance Data             : ${JSON.stringify(balancesRes.data).substring(0, 150)}...`);

    // 3. Probe Quotes endpoint
    console.log('\n3. Probing GET /v1/rates...');
    const ratesRes = await wiseGet('/v1/rates?source=USD&target=CAD');
    console.log(`   - Status Code              : ${ratesRes.statusCode}`);
    console.log(`   - Exchange Rate (USD->CAD) : ${JSON.stringify(ratesRes.data).substring(0, 100)}...`);

    console.log('\n================================================================================');
    console.log('✅ WISE LIVE API ENDPOINT PROBING COMPLETED SUCCESSFULLY.');
    console.log('================================================================================\n');

  } catch (err: any) {
    console.error('❌ Wise probe error:', err.message);
  }
}

runWiseEndpointProbe();
