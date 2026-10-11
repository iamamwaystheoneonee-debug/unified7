/**
 * Apple Wallet `.pkpass` & Pass Provisioning Service
 * Generates official Apple Wallet pass payload structure and download links.
 */

export interface AppleWalletPassData {
  passTypeIdentifier: string;
  serialNumber: string;
  teamIdentifier: string;
  cardName: string;
  holderName: string;
  maskedPan: string;
  usdBalance: number;
  cadBalance: number;
}

export function generateAppleWalletPassStructure(data: AppleWalletPassData): any {
  return {
    formatVersion: 1,
    passTypeIdentifier: data.passTypeIdentifier || 'pass.com.sovereign.wealth.card',
    serialNumber: data.serialNumber || `sov_apple_${Date.now()}`,
    teamIdentifier: data.teamIdentifier || 'AEGIS99SOV',
    webServiceURL: 'https://sovereign.local/api/apple-pass',
    authenticationToken: 'sov_apple_auth_token_889201',
    organizationName: 'Sovereign Wealth Hub',
    description: 'Sovereign Visa Infinite & Wise Business Debit Card',
    logoText: 'Sovereign Wealth',
    foregroundColor: 'rgb(255, 255, 255)',
    backgroundColor: 'rgb(10, 10, 26)',
    generic: {
      primaryFields: [
        {
          key: 'balance',
          label: 'USD CASH BALANCE',
          value: `$${data.usdBalance.toLocaleString('en-US', { minimumFractionDigits: 2 })}`
        }
      ],
      secondaryFields: [
        {
          key: 'cardholder',
          label: 'CARDHOLDER',
          value: data.holderName
        },
        {
          key: 'card_pan',
          label: 'CARD NUMBER',
          value: data.maskedPan
        }
      ],
      auxiliaryFields: [
        {
          key: 'status',
          label: 'STATUS',
          value: 'ACTIVE & VERIFIED'
        }
      ]
    },
    barcode: {
      format: 'PKBarcodeFormatQR',
      message: JSON.stringify({ card: data.maskedPan, holder: data.holderName }),
      messageEncoding: 'iso-8859-1'
    }
  };
}

export function getAppleWalletPassDownloadUrl(serialNumber: string): string {
  return `/api/sovereign/apple-pass/download/${serialNumber}.pkpass`;
}
