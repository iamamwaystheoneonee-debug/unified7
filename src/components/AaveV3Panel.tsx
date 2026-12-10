import React, { useCallback, useMemo, useState } from 'react';
import { ethers } from 'ethers';
import { AlertCircle, ExternalLink, Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import { executeAaveAction, formatAaveAccountValue, readAaveAccount, type AaveAction } from '../lib/aave-v3-account';
import { PRIMARY_WEB3_AUTHORITY_ADDRESS, verifyWalletSignerForExecution } from '../lib/vault-storage';

type AaveAccount = Awaited<ReturnType<typeof readAaveAccount>>;

export default function AaveV3Panel({ walletAddress }: { walletAddress?: string | null }) {
  const [account, setAccount] = useState<AaveAccount | null>(null);
  const [operation, setOperation] = useState<AaveAction>('supply');
  const [asset, setAsset] = useState('');
  const [amount, setAmount] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [txHash, setTxHash] = useState('');
  const [txStatus, setTxStatus] = useState<'SETTLED' | 'PENDING_FINALITY' | ''>('');

  const assets = useMemo(() => account?.marketAssets || [], [account]);
  const positions = useMemo(() => account?.positions || [], [account]);

  const refresh = useCallback(async (requestConnection = false) => {
    setError('');
    if (typeof window === 'undefined' || !(window as any).ethereum) {
      setError('Connect an Ethereum wallet to read its Aave V3 position.');
      return;
    }
    setBusy(true);
    try {
      const ethereum = (window as any).ethereum;
      if (requestConnection) await ethereum.request({ method: 'eth_requestAccounts' });
      const provider = new ethers.BrowserProvider(ethereum);
      const signer = await provider.getSigner();
      const signerAddress = ethers.getAddress(await signer.getAddress());
      if (walletAddress && signerAddress !== ethers.getAddress(walletAddress)) throw new Error('Connected wallet does not match the wallet selected in UNIFIED7.');
      if (signerAddress !== ethers.getAddress(PRIMARY_WEB3_AUTHORITY_ADDRESS)) throw new Error('Connected wallet does not match the configured primary Ethereum authority.');
      const observed = await readAaveAccount(provider, signerAddress);
      setAccount(observed);
      if (!asset && observed.marketAssets.length) setAsset(observed.marketAssets[0].asset);
    } catch (caught: any) {
      setError(caught?.shortMessage || caught?.message || 'Unable to read the connected Aave V3 account.');
    } finally {
      setBusy(false);
    }
  }, [asset, walletAddress]);

  const execute = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setTxHash('');
    setTxStatus('');
    if (!amount || !asset) {
      setError('Select an Aave market asset and enter an exact token amount.');
      return;
    }
    setBusy(true);
    try {
      const provider = new ethers.BrowserProvider((window as any).ethereum);
      const signer = await provider.getSigner();
      const signerAddress = await signer.getAddress();
      await verifyWalletSignerForExecution(signer, {
        expectedAuthority: PRIMARY_WEB3_AUTHORITY_ADDRESS,
        connectedWalletAddress: walletAddress || undefined,
        operationContext: `AAVE_V3:${operation}:${asset}:${amount}:ETHEREUM_MAINNET`
      });
      const result = await executeAaveAction({
        signer, operation, asset, amount,
        expectedAuthority: PRIMARY_WEB3_AUTHORITY_ADDRESS,
        connectedWalletAddress: walletAddress || signerAddress
      });
      setTxHash(result.txHash);
      setTxStatus(result.status);
      await refresh(false);
    } catch (caught: any) {
      setError(caught?.shortMessage || caught?.message || 'Aave action did not receive a verified on-chain receipt.');
    } finally {
      setBusy(false);
    }
  };

  const formatPosition = (value: string, decimals: number) => ethers.formatUnits(BigInt(value), decimals);
  const usd = (value: string) => Number(formatAaveAccountValue(value)).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const health = account && BigInt(account.debtBase) > 0n
    ? Number(ethers.formatUnits(BigInt(account.healthFactorWad), 18)).toFixed(4)
    : 'No debt';

  return (
    <section className="rounded-2xl border border-slate-700 bg-slate-950 p-5 text-slate-100 shadow-xl" aria-label="Aave V3 account">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold">Aave V3 · Ethereum</h2>
          <p className="mt-1 text-xs text-slate-400">Position data is read at one finalized account snapshot. An action is settled only after Ethereum finality and event reconciliation.</p>
        </div>
        <button type="button" onClick={() => void refresh(!account)} disabled={busy} className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs font-semibold hover:bg-slate-900 disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : account ? <RefreshCw className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
          {account ? 'Refresh position' : 'Connect & read position'}
        </button>
      </div>

      {account && (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              ['Collateral', `$${usd(account.collateralBase)}`], ['Debt', `$${usd(account.debtBase)}`],
              ['Available borrow', `$${usd(account.availableBorrowsBase)}`], ['Health factor', health]
            ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-800 bg-slate-900/70 p-3"><dt className="text-[11px] uppercase tracking-wide text-slate-400">{label}</dt><dd className="mt-1 font-mono text-sm font-bold">{value}</dd></div>)}
          </dl>
          <p className="mt-3 break-all text-[10px] text-slate-500">Wallet {account.address} · block {account.blockNumber} · {account.blockHash}</p>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {positions.map((position) => <div key={position.asset} className="rounded-lg bg-slate-900 px-3 py-2 text-xs"><span className="font-semibold">{position.symbol}</span><span className="ml-2 text-slate-400">supplied {formatPosition(position.supplied, position.decimals)}</span><span className="ml-2 text-amber-300">debt {formatPosition(position.variableDebt, position.decimals)}</span></div>)}
            {!positions.length && <p className="col-span-2 py-2 text-xs text-slate-400">No supplied or variable debt positions found for this wallet at the observed block.</p>}
          </div>
          <form onSubmit={execute} className="mt-5 grid gap-3 border-t border-slate-800 pt-4 md:grid-cols-[1fr_2fr_1fr_auto]">
            <label className="text-xs text-slate-300">Action<select value={operation} onChange={(event) => setOperation(event.target.value as AaveAction)} disabled={busy} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2"><option value="supply">Supply</option><option value="withdraw">Withdraw</option><option value="borrow">Borrow · variable rate</option><option value="repay">Repay · variable debt</option></select></label>
            <label className="text-xs text-slate-300">Aave market asset<select value={asset} onChange={(event) => setAsset(event.target.value)} disabled={busy} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2">{assets.map((item) => <option key={item.asset} value={item.asset}>{item.symbol} · {item.asset}</option>)}</select></label>
            <label className="text-xs text-slate-300">Exact amount<input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" autoComplete="off" disabled={busy} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono" placeholder="0.00" /></label>
            <button type="submit" disabled={busy || !assets.length} className="self-end rounded-lg bg-indigo-500 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-400 disabled:opacity-50">Review in wallet</button>
          </form>
          <p className="mt-2 text-[10px] text-slate-500">Supply and repay request exact token allowance only. Wallet approval and the protocol call each require your explicit wallet confirmation; the app checks simulation, gas, finality, and the matching Aave event.</p>
        </>
      )}
      {!account && <p className="mt-4 text-xs text-slate-400">Connect the configured primary wallet to load the live Aave account and market assets. No balances are inferred from local portfolio state.</p>}
      {error && <div role="alert" className="mt-4 flex gap-2 rounded-lg border border-red-900 bg-red-950/50 p-3 text-xs text-red-300"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}
      {txHash && <p role="status" className={`mt-4 text-xs ${txStatus === 'SETTLED' ? 'text-emerald-300' : 'text-amber-300'}`}>{txStatus === 'SETTLED' ? 'Aave action finalized and reconciled:' : 'Aave receipt is confirmed but finality is still pending:'} <a className="inline-flex items-center gap-1 underline" href={`https://etherscan.io/tx/${txHash}`} target="_blank" rel="noreferrer">{txHash}<ExternalLink className="h-3 w-3" /></a></p>}
    </section>
  );
}
