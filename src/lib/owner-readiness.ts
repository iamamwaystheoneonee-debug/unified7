/**
 * Read-only projection of existing configuration. This never reads from a
 * secret provider, exports credentials, authorizes an operation, or treats
 * account binding as possession of a blockchain key.
 */
export function reconcileOwnerReadiness(input: {
  mfa: boolean;
  binding: 'match' | 'mismatch' | 'unconfigured';
  catalog: readonly string[];
  isConfigured: (key: string) => boolean;
}): Record<string, string> {
  const status = {
    ownerBinding: 'MFA required',
    credentialConfiguration: 'MFA required',
    executionReadiness: 'MFA required'
  };
  if (!input.mfa) return status;
  status.executionReadiness = 'Operation-specific signer and provider authorization required';
  if (input.binding !== 'match') {
    status.ownerBinding = input.binding === 'unconfigured' ? 'Owner binding not configured' : 'Owner binding required';
    status.credentialConfiguration = 'Owner binding required';
    return status;
  }
  status.ownerBinding = 'Authenticated account matches configured principal; asset ownership not asserted';
  try {
    const keys = [...new Set(input.catalog)];
    let configured = 0;
    for (const key of keys) {
      const present = input.isConfigured(key);
      if (typeof present !== 'boolean') throw Error('Invalid configuration metadata');
      if (present) configured++;
    }
    status.credentialConfiguration = keys.length
      ? `${configured}/${keys.length} operational settings present; authorization unverified`
      : 'Credential catalog unavailable';
  } catch {
    status.credentialConfiguration = 'Credential configuration unavailable';
  }
  return status;
}
