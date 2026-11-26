/**
 * Google Wallet loyalty-pass integration.
 *
 * This creates an "Add to Google Wallet" JWT for a loyalty pass. It does NOT
 * authorize card payments, provision a payment credential, or move funds.
 * Missing/invalid Google credentials fail closed; no demo key or HS256 fallback.
 */
import crypto from 'crypto';
import jwt from 'jsonwebtoken';

export interface WalletPassData {
  userId: string;
  userName: string;
  userEmail: string;
  usdBalance: number;
  totalPortfolioUsd: number;
  walletAddress: string;
  topHoldings: Array<{ symbol: string; amount: number }>;
  wiseLiveSynced?: boolean;
  wiseCADBalance?: number;
  wiseUSDBalance?: number;
  wiseTotalUSD?: number;
}

interface WalletSigningConfig {
  issuerId: string;
  serviceAccountEmail: string;
  privateKey: string;
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Google Wallet is not configured: missing ${name}`);
  return value;
}

function getSigningConfig(): WalletSigningConfig {
  const issuerId = requiredEnv('GOOGLE_WALLET_ISSUER_ID');
  const serviceAccountEmail = requiredEnv('GOOGLE_WALLET_SERVICE_ACCOUNT_EMAIL');
  const privateKey = requiredEnv('GOOGLE_WALLET_PRIVATE_KEY').replace(/\\n/g, '\n');

  if (!/^\d{5,30}$/.test(issuerId)) {
    throw new Error('Google Wallet issuer ID must be the numeric issuer ID from the Wallet console');
  }
  if (!/^[^\s@]+@[^\s@]+\.iam\.gserviceaccount\.com$/.test(serviceAccountEmail)) {
    throw new Error('Google Wallet service account email is invalid');
  }

  let key: crypto.KeyObject;
  try {
    key = crypto.createPrivateKey(privateKey);
  } catch {
    throw new Error('Google Wallet private key is missing or invalid');
  }
  if (key.asymmetricKeyType !== 'rsa' || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
    throw new Error('Google Wallet requires an RSA private key of at least 2048 bits');
  }

  return { issuerId, serviceAccountEmail, privateKey };
}

function validatePassData(data: WalletPassData): void {
  if (!data || !data.userId?.trim() || !data.userName?.trim()) {
    throw new Error('Google Wallet pass requires an authenticated user and display name');
  }
  for (const [name, value] of [
    ['usdBalance', data.usdBalance],
    ['totalPortfolioUsd', data.totalPortfolioUsd]
  ] as const) {
    if (!Number.isFinite(value) || value < 0) {
      throw new Error(`Google Wallet pass rejected invalid ${name}`);
    }
  }
  if (!Array.isArray(data.topHoldings) || data.topHoldings.some(
    holding => !holding.symbol?.trim() || !Number.isFinite(holding.amount) || holding.amount < 0
  )) {
    throw new Error('Google Wallet pass rejected invalid holdings');
  }
}

export async function generateSovereignWalletPassJWT(data: WalletPassData): Promise<string> {
  validatePassData(data);
  const config = getSigningConfig();
  const now = Math.floor(Date.now() / 1000);
  const classId = `${config.issuerId}.sovereign_paydirect_loyalty`;
  const objectId = `${config.issuerId}.sovereign_${crypto.randomUUID().replace(/-/g, '')}`;

  const holdingsText = data.topHoldings
    .slice(0, 3)
    .map(h => `${h.symbol}: ${Number(h.amount).toLocaleString('en-CA', { maximumFractionDigits: 4 })}`)
    .join(' | ');

  const loyaltyClass = {
    id: classId,
    issuerName: 'Sovereign PayDirect',
    programName: 'Sovereign PayDirect',
    hexBackgroundColor: '#0a0a1a',
    countryCode: 'CA',
    reviewStatus: 'UNDER_REVIEW',
    loyaltyPointsLabel: 'USD Balance',
    multipleDevicesAndHoldersAllowedStatus: 'ONE_USER_ALL_DEVICES'
  };

  const loyaltyObject = {
    id: objectId,
    classId,
    state: 'ACTIVE',
    accountName: data.userName,
    loyaltyPoints: {
      balance: {
        money: {
          micros: Math.round(data.usdBalance * 1_000_000),
          currencyCode: 'USD'
        }
      },
      label: 'USD Balance'
    },
    textModulesData: [
      {
        id: 'portfolio_value',
        header: 'Portfolio value (informational)',
        body: `$${data.totalPortfolioUsd.toLocaleString('en-CA', { maximumFractionDigits: 2 })} USD`
      },
      {
        id: 'top_holdings',
        header: 'Top holdings (informational)',
        body: holdingsText || 'No holdings supplied'
      }
    ],
    cardTitle: { defaultValue: { language: 'en-CA', value: 'Sovereign PayDirect' } },
    subheader: { defaultValue: { language: 'en-CA', value: 'Loyalty pass' } },
    header: { defaultValue: { language: 'en-CA', value: data.userName } },
    hexBackgroundColor: '#0a0a1a',
    validTimeInterval: {
      start: { date: new Date().toISOString() },
      end: { date: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString() }
    }
  };

  const payload = {
    iss: config.serviceAccountEmail,
    aud: 'google',
    typ: 'savetowallet',
    iat: now,
    payload: {
      loyaltyClasses: [loyaltyClass],
      loyaltyObjects: [loyaltyObject]
    }
  };

  // RS256 only. Never fall back to a fabricated key or symmetric signing.
  return jwt.sign(payload, config.privateKey, {
    algorithm: 'RS256',
    expiresIn: '10m'
  });
}

export function getAddToWalletUrl(jwtToken: string): string {
  if (!jwtToken || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(jwtToken)) {
    throw new Error('Invalid Google Wallet save JWT');
  }
  return `https://pay.google.com/gp/v/save/${jwtToken}`;
}

/**
 * QR code is an Add-to-Google-Wallet link only. It is not a payment QR code.
 */
export async function generatePassQRCode(data: WalletPassData): Promise<string> {
  const QRCode = await import('qrcode');
  const token = await generateSovereignWalletPassJWT(data);
  return QRCode.default.toDataURL(getAddToWalletUrl(token), {
    width: 300,
    margin: 2,
    errorCorrectionLevel: 'M'
  });
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char] as string);
}

/**
 * Minimal informational pass preview. The QR adds the pass to Google Wallet;
 * it is not a merchant payment credential and does not authorize a transaction.
 */
export function buildPassPageHTML(data: WalletPassData, qrDataUrl: string): string {
  validatePassData(data);
  const rows = data.topHoldings.slice(0, 6).map(h =>
    `<tr><td>${escapeHtml(h.symbol)}</td><td>${h.amount.toLocaleString('en-CA', { maximumFractionDigits: 4 })}</td></tr>`
  ).join('');

  return `<!doctype html>
<html lang="en-CA">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sovereign PayDirect — Wallet pass</title></head>
<body>
<main>
<h1>Sovereign PayDirect</h1>
<p>${escapeHtml(data.userName)} · Loyalty pass</p>
<p>USD balance shown for information only: $${data.usdBalance.toLocaleString('en-CA', { maximumFractionDigits: 2 })}</p>
<p>Portfolio value shown for information only: $${data.totalPortfolioUsd.toLocaleString('en-CA', { maximumFractionDigits: 2 })}</p>
<table><tbody>${rows}</tbody></table>
<img src="${escapeHtml(qrDataUrl)}" alt="QR code to add this loyalty pass to Google Wallet">
<p>This pass is not a payment card and does not authorize payments or transfers.</p>
</main>
</body></html>`;
}
