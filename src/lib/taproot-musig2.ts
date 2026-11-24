/**
 * Bitcoin MuSig2 custody adapter.
 *
 * The former implementation contained abbreviated placeholder xpubs, an
 * invalid Taproot address, and fabricated signature/txid strings. No signer
 * integration or descriptor-backed wallet is configured in this repository.
 * Fail closed until real public descriptors and a verified signing adapter
 * are provisioned by the vault operators.
 */
export interface Musig2KeySet {
  key1LocalDeviceKey: null;
  key2KmsEnclaveKey: null;
  key3HardwareColdKey: null;
  aggregatedTaprootAddress: null;
  thresholdScheme: 'UNCONFIGURED';
  status: 'UNVERIFIED';
}

export function getSovereignTaprootMusig2KeySet(): Musig2KeySet {
  return {
    key1LocalDeviceKey: null,
    key2KmsEnclaveKey: null,
    key3HardwareColdKey: null,
    aggregatedTaprootAddress: null,
    thresholdScheme: 'UNCONFIGURED',
    status: 'UNVERIFIED'
  };
}

export function signTaprootMusig2Transaction(_amountSats: number, _recipientBtcAddress: string): never {
  throw new Error('BITCOIN_MUSIG2_SIGNER_NOT_CONFIGURED: no verified signer quorum, descriptor, or transaction-signing adapter is available. No signature or transaction was created.');
}
