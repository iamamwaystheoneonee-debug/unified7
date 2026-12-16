import React, { useRef, useState } from 'react';
import {
  exportEncryptedKeystore,
  generateAndVaultBip39Wallet,
  getVaultDeterministicSigner,
  verifySignerAndAddressSync
} from '../lib/vault-storage';

type Receiver = { id: string; address: string; encrypted: string };

export default function ConsolidationReceiver({ onVerified }: { onVerified: (address: string) => void }) {
  const [wallet, setWallet] = useState<Receiver | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const creating = useRef(false);
  const pass = useRef<HTMLInputElement>(null);
  const confirm = useRef<HTMLInputElement>(null);
  const unlock = useRef<HTMLInputElement>(null);
  const backup = useRef<HTMLInputElement>(null);

  async function create() {
    if (creating.current || wallet || busy || !pass.current || !confirm.current) return;
    const password = pass.current.value;
    const matches = password === confirm.current.value;
    pass.current.value = confirm.current.value = '';
    if (!matches || password.trim().length < 16) {
      setError('Enter the same new passphrase twice, using at least 16 characters.');
      return;
    }
    creating.current = true;
    setBusy(true);
    setError('');
    try {
      const { vaultRecord, address } = await generateAndVaultBip39Wallet(
        'Ethereum consolidation receiver', password, { coinSymbol: 'ETH', network: 'Ethereum' }
      );
      setWallet({ id: vaultRecord.id, address, encrypted: JSON.stringify(vaultRecord, null, 2) });
    } catch {
      creating.current = false;
      setError('Creation could not be confirmed. Check your local vault before trying again.');
    } finally {
      setBusy(false);
    }
  }

  function download() {
    if (!wallet || busy) return;
    try {
      const url = URL.createObjectURL(new Blob([wallet.encrypted], { type: 'application/json' }));
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = wallet.id + '.json';
        link.click();
        setDownloaded(true);
        setError('');
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 60000);
      }
    } catch {
      setError('Download failed. Allow local downloads and try again.');
    }
  }

  async function verify() {
    if (!wallet || busy || !downloaded || !unlock.current) return;
    const file = backup.current?.files?.[0];
    const password = unlock.current.value;
    unlock.current.value = '';
    if (!file || !password) {
      setError('Choose the downloaded backup and enter the vault passphrase again.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const expected = new TextEncoder().encode(wallet.encrypted);
      if (file.size !== expected.length) throw new Error('BACKUP_SIZE');
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (bytes.length !== expected.length || !expected.every((byte, i) => bytes[i] === byte)) {
        throw new Error('BACKUP_MISMATCH');
      }
      if (await exportEncryptedKeystore(wallet.id) !== wallet.encrypted) throw new Error('VAULT_CHANGED');
      const { signer, metadata } = await getVaultDeterministicSigner(wallet.id, password);
      if (metadata.id !== wallet.id || metadata.address !== wallet.address) throw new Error('ADDRESS_MISMATCH');
      const proof = await verifySignerAndAddressSync(
        signer, wallet.address, 'UNIFIED7_RECEIVER_BACKUP_CHECK_ONLY_' + crypto.randomUUID()
      );
      if (!proof.isValid || proof.recoveredSigner !== wallet.address ||
          await exportEncryptedKeystore(wallet.id) !== wallet.encrypted) {
        throw new Error('RECEIVER_NOT_VERIFIED');
      }
      setVerified(true);
    } catch {
      setError('Could not verify the backup, local vault and signer together. Check the file and passphrase.');
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = 'block w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900';
  const buttonStyle = 'rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-50';
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 p-4 text-sm" aria-busy={busy}>
      <h3 className="font-bold">New Ethereum receiving wallet</h3>
      <p>For ETH and USDC on Ethereum mainnet. This creates a separate local vault. Account registration is pending. No transfer is authorized here.</p>
      {!wallet ? (
        <>
          <p>Use a unique passphrase and keep it separate from the encrypted backup. Losing either can prevent recovery.</p>
          <label className="block">New vault passphrase
            <input className={inputStyle} ref={pass} disabled={busy} type="password" autoComplete="new-password" minLength={16} />
          </label>
          <label className="block">Confirm passphrase
            <input className={inputStyle} ref={confirm} disabled={busy} type="password" autoComplete="new-password" minLength={16} />
          </label>
          <button type="button" className={buttonStyle} disabled={busy} onClick={create}>Create encrypted wallet</button>
        </>
      ) : (
        <>
          <p>Review the full receiving address</p>
          <code dir="ltr" className="block select-all break-all">{wallet.address}</code>
          <button type="button" className={buttonStyle} disabled={busy} onClick={download}>Download encrypted backup</button>
          {downloaded && !verified && (
            <>
              <label className="block">Select the downloaded file for an exact local comparison
                <input className={inputStyle} ref={backup} disabled={busy} type="file" accept=".json,application/json" />
              </label>
              <label className="block">Re-enter vault passphrase
                <input className={inputStyle} ref={unlock} disabled={busy} type="password" autoComplete="off" />
              </label>
              <p>This signs a local verification challenge only. The file stays on your device.</p>
              <button type="button" className={buttonStyle} disabled={busy} onClick={verify}>Verify backup and signer</button>
            </>
          )}
          {verified && (
            <>
              <p role="status">Backup matched and signing control verified. Check every character before selecting this address.</p>
              <button type="button" className={buttonStyle} disabled={busy} onClick={() => onVerified(wallet.address)}>Use this receiving address</button>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
