// Read-only, account-scoped evidence. No unlock, signing or settlement occurs here.
const RAILS = {
  walletSend: 'Wallet send',
  bitcoinNativeSend: 'Bitcoin send',
  exchangeTradeAndSwap: 'Exchange trade/swap',
  eTransferAndBankSettlement: 'Bank settlement',
  atm: 'ATM',
  withdrawalDisbursement: 'Withdrawal'
} as const;
const STATES: Record<string, string> = {
  LOCAL_SIGNER_UNVERIFIED: 'local signer unverified',
  NOT_CONFIGURED: 'not configured',
  CONFIGURED_UNVERIFIED: 'configured, unverified',
  ACCOUNT_AUTHORIZATION_REQUIRED: 'account authorization required'
};
const address = (value: unknown): string | null =>
  typeof value === 'string' && /^0x[0-9a-f]{40}$/i.test(value) && !/^0x0{40}$/i.test(value)
    ? value.toLowerCase() : null;

export function projectOwnershipEvidence(discovery: { state: {status: string; vault?: {address: string}}; registeredAddresses: string[] } | null, snapshot: unknown) {
  const available = discovery !== null && discovery.state.status !== 'unavailable';
  const registered = new Set(available ? discovery.registeredAddresses.map(address).filter(Boolean) : []);
  const data = snapshot as { success?: unknown; refreshFailed?: unknown; observations?: unknown } | null;
  const tracked = new Set<string>();
  if (available && data?.success === true && !data.refreshFailed && Array.isArray(data.observations)) {
    for (const row of data.observations) {
      if (row?.source !== 'ONCHAIN_RPC' || row.addressEvidence !== 'USER_SUBMITTED_PUBLIC_ADDRESS_UNVERIFIED') continue;
      const ref = address(row.address);
      if (ref && !registered.has(ref)) tracked.add(ref);
    }
  }
  const matched = discovery?.state.status === 'matched' && address(discovery.state.vault?.address);
  return {
    registeredOwnership: available ? registered.size + ' registered EVM address references; registration is not custody proof' : 'Registered wallet records unavailable',
    trackedOwnership: available && data?.success === true && !data.refreshFailed && Array.isArray(data.observations)
      ? tracked.size + ' watch-only EVM address references; ownership not asserted' : 'Watch-only records unavailable',
    signerEvidence: available && matched && registered.has(matched) ? 'Existing encrypted local vault matches a registered address; this refresh does not unlock or sign'
      : available && discovery.state.status === 'ambiguous' ? 'Multiple local vault matches; explicit selection required'
      : available ? 'No unique local vault match returned by this refresh; existing signer stores are unchanged' : 'Local signer metadata unavailable for this refresh; signer existence not assessed'
  };
}

export function projectSpendabilityEvidence(payload: unknown, now = Date.now()) {
  const unavailable = {spendabilityEvidence:'Current hosted spendability report unavailable', railEvidence:'Rail verification unavailable'};
  const report = payload as {success?: unknown; timestamp?: unknown; rails?: Record<string, {status?: unknown; spendable?: unknown}>} | null;
  if (report?.success !== true || typeof report.timestamp !== 'string' || !report.rails) return unavailable;
  const time = Date.parse(report.timestamp);
  if (!Number.isFinite(time) || now-time > 300_000 || time-now > 30_000) return unavailable;
  const labels: string[] = [];
  let reported = 0;
  for (const [key, label] of Object.entries(RAILS)) {
    const rail = report.rails[key];
    // Never infer positive authorization from boolean flags or unknown status strings.
    if (rail?.spendable !== false || typeof rail.status !== 'string' || !Object.hasOwn(STATES, rail.status)) {
      labels.push(label + ': verification unavailable');
      continue;
    }
    reported++;
    labels.push(label + ': ' + STATES[rail.status]);
  }
  return {
    spendabilityEvidence: reported === Object.keys(RAILS).length
      ? 'Hosted report: 0/6 rails marked spendable; full spendability not attested'
      : 'Hosted rail verification incomplete; full spendability not attested',
    railEvidence: labels.join(' · ')
  };
}
