import { useEffect, useState } from 'react';
import { BrowserProvider, formatUnits, MaxUint256 } from 'ethers';
import { readAaveAccount } from '../lib/aave-v3-account';
import type { AaveAction } from '../lib/aave-v3-transactions';
import { getAaveWallet, readAaveWallet, submitAaveAction } from '../lib/aave-v3-wallet';

const actions = {
  supply: 'Supply',
  withdraw: 'Withdraw',
  borrow: 'Borrow at variable rate',
  repay: 'Repay variable debt',
};
const inputClass = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-sm text-slate-900';

type Snapshot = Awaited<ReturnType<typeof readAaveAccount>>;
let aaveRequestPending = false;

function message(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error) {
    switch (error.code) {
      case 4001:
      case 'ACTION_REJECTED':
        return 'Wallet approval was declined.';
      case 'CALL_EXCEPTION':
        return 'Aave simulation or execution reverted. Check the amount and reserve conditions.';
      case 'NUMERIC_FAULT':
        return 'Check the token amount and supported decimal precision.';
      case 'TIMEOUT':
        return 'Receipt verification timed out. Check the transaction on Etherscan before retrying.';
    }
  }
  return error instanceof Error && !('code' in error)
    ? error.message : 'The wallet or Ethereum RPC could not complete the request.';
}

export default function AavePanel() {
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const [readStatus, setReadStatus] = useState('Checking the authorized wallet…');
  const [refresh, setRefresh] = useState(0);
  const [action, setAction] = useState<AaveAction>('supply');
  const [asset, setAsset] = useState('');
  const [amount, setAmount] = useState('');
  const [review, setReview] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState('');
  const [hash, setHash] = useState('');

  useEffect(() => {
    const wallet = getAaveWallet();
    if (!wallet) {
      setReadStatus('Open this screen in your authorized Ethereum wallet browser.');
      return;
    }
    let generation = 0;
    async function load() {
      if (!wallet) return;
      const request = ++generation;
      setReview(false);
      setSnapshot(undefined);
      setReadStatus('Reading Aave positions on Ethereum Mainnet…');
      try {
        const session = await readAaveWallet(wallet);
        if (!session.account) throw new Error('Connect your Ethereum wallet from the Wallet screen.');
        if (!session.mainnet) throw new Error('Switch your wallet to Ethereum Mainnet.');
        const data = await readAaveAccount(new BrowserProvider(wallet), session.account);
        const current = await readAaveWallet(wallet);
        if (!current.mainnet || current.account !== session.account || getAaveWallet() !== wallet) {
          throw new Error('Wallet changed during the read. Refresh positions.');
        }
        if (request === generation) {
          setSnapshot(data);
          setAsset(previous => data.reserves.some(reserve => reserve.asset === previous) ? previous : '');
          setReadStatus('');
        }
      } catch (error) {
        if (request === generation) setReadStatus(message(error));
      }
    }
    void load();
    wallet.on?.('accountsChanged', load);
    wallet.on?.('chainChanged', load);
    wallet.on?.('disconnect', load);
    return () => {
      generation++;
      wallet.removeListener?.('accountsChanged', load);
      wallet.removeListener?.('chainChanged', load);
      wallet.removeListener?.('disconnect', load);
    };
  }, [refresh]);

  const reserve = snapshot?.reserves.find(item => item.asset === asset);
  const reserves = snapshot?.reserves.filter(item => {
    if (action === 'supply' || action === 'borrow') return true;
    const position = snapshot.positions.find(entry => entry.asset === item.asset);
    return position && (action === 'withdraw' ? position.supplied > 0n : position.debt > 0n);
  }) ?? [];

  async function confirm() {
    const wallet = getAaveWallet();
    if (!wallet || !snapshot || !reserve || !review || aaveRequestPending) {
      setResult('Wait for any open Aave request to finish and check your wallet connection.');
      return;
    }
    aaveRequestPending = true;
    setPending(true);
    setReview(false);
    setHash('');
    setResult('Check your wallet for approval requests.');
    try {
      const confirmedHash = await submitAaveAction(wallet, snapshot.address, action, reserve.asset, amount.trim(), sentHash => {
        setHash(sentHash);
        setResult('Transaction broadcast. Waiting for two confirmations…');
      });
      setHash(confirmedHash);
      setResult('Aave transaction confirmed on Ethereum.');
      setAmount('');
    } catch (error) {
      setResult(message(error) + (action === 'supply' || action === 'repay'
        ? ' If a token approval succeeded, check the remaining pool allowance in your wallet.' : ''));
    } finally {
      aaveRequestPending = false;
      setPending(false);
      setRefresh(value => value + 1);
    }
  }

  return (
    <section aria-label="Aave V3" className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-sm space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold">Aave V3</h2>
          <p className="text-sm text-slate-600">Ethereum Mainnet · Core market</p>
        </div>
        <button type="button" disabled={pending} className="rounded-lg border px-3 py-2 text-sm" onClick={() => setRefresh(value => value + 1)}>
          Refresh positions
        </button>
      </div>
      {readStatus && <p role="status" className="text-sm text-slate-600">{readStatus}</p>}
      {snapshot && (
        <>
          <p className="break-all text-xs text-slate-600">{snapshot.address} · Block {snapshot.blockNumber}</p>
          <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
            {[
              ['Collateral', '$' + formatUnits(snapshot.collateralBase, 8)],
              ['Debt', '$' + formatUnits(snapshot.debtBase, 8)],
              ['Available to borrow', '$' + formatUnits(snapshot.availableBorrowsBase, 8)],
              ['Health factor', BigInt(snapshot.healthFactorWad) === MaxUint256 ? 'No debt' : formatUnits(snapshot.healthFactorWad, 18)],
            ].map(([label, value]) => (
              <div key={label}><dt className="text-slate-600">{label}</dt><dd className="break-all font-semibold">{value}</dd></div>
            ))}
          </dl>
          {snapshot.positions.length === 0 ? <p className="text-sm">No open positions.</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead><tr><th>Reserve</th><th>Supplied</th><th>Debt</th><th>Collateral</th></tr></thead>
                <tbody>{snapshot.positions.map(position => (
                  <tr className="border-t" key={position.asset}>
                    <th scope="row">{position.symbol}</th>
                    <td>{formatUnits(position.supplied, position.decimals)}</td>
                    <td>{formatUnits(position.debt, position.decimals)}</td>
                    <td>{position.collateral ? 'Enabled' : 'Off'}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          <form className="space-y-3" onSubmit={event => { event.preventDefault(); setReview(true); }}>
            <fieldset disabled={pending || review} className="grid gap-3 sm:grid-cols-3">
              <label className="text-sm">Action
                <select className={inputClass} value={action} onChange={event => {
                  setAction(event.target.value as AaveAction);
                  setAsset('');
                }}>
                  {Object.entries(actions).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="text-sm">Reserve
                <select required className={inputClass} value={asset} onChange={event => setAsset(event.target.value)}>
                  <option value="">Select a reserve</option>
                  {reserves.map(item => <option key={item.asset} value={item.asset}>{item.symbol} ({item.asset.slice(0, 8)}…)</option>)}
                </select>
              </label>
              <label className="text-sm">Amount
                <input required className={inputClass} inputMode="decimal" value={amount} onChange={event => setAmount(event.target.value)} />
              </label>
            </fieldset>
            {!review && <button type="submit" disabled={pending} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Review transaction</button>}
          </form>
          {review && reserve && (
            <div className="space-y-2 rounded-lg border border-slate-300 p-3 text-sm">
              <p>{actions[action]} {amount} {reserve.symbol} on Ethereum Mainnet.</p>
              <p className="break-all text-xs">Reserve token {reserve.asset}</p>
              {(action === 'supply' || action === 'repay') && <p>Your wallet may ask you to reset an existing allowance and approve this exact amount before the Aave action.</p>}
              {(action === 'borrow' || action === 'withdraw') && <p>This can lower your health factor and increase liquidation risk.</p>}
              <button type="button" className="mr-3 rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white" onClick={() => void confirm()}>Continue to wallet</button>
              <button type="button" className="rounded-lg border px-4 py-2" onClick={() => setReview(false)}>Cancel</button>
            </div>
          )}
        </>
      )}
      {result && <p role="status" className="text-sm">{result}</p>}
      {hash && <a className="text-sm underline" href={`https://etherscan.io/tx/${hash}`} target="_blank" rel="noreferrer">View transaction on Etherscan</a>}
    </section>
  );
}
