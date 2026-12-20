/** Local navigation only. A voice transcript never grants signing authority. */
export type AveryDestination = 'profile' | 'dashboard' | 'wallet' | 'send';
export interface AveryCommandResult {
  handled: boolean;
  reply: string;
  category?: 'portfolio' | 'crypto' | 'business' | 'security' | 'navigation';
  actionTab?: AveryDestination;
}

export function processAveryCommand(query: string): AveryCommandResult {
  const q = query.toLowerCase().trim();
  if (/\b(ownership|owner|legal|charters?|deeds?|patents?|manifesto|copyright|intellectual property|principal authority)\b/.test(q)) {
    return {handled:true, category:'navigation', actionTab:'profile',
      reply:'Open Ownership and legal records in your profile to review the source documents. A declaration alone cannot authorize a transaction.'};
  }
  if (/\b(send|withdraw|transfer|pay|sign|approve|broadcast|execute|swap|purchase|sell|buy)\b/.test(q)) {
    return {handled:true, category:'navigation', actionTab:'send',
      reply:'I have not signed or sent anything. Open the transfer form to enter and review the network, recipient, asset, amount and fees.'};
  }
  if (/\b(bitcoin|btc|sats|satoshis|ethereum|eth|usdc|wallet|vault|ledger|staking|defi|aave|yield|transaction|receipts?|confirmations?)\b/.test(q)) {
    return {handled:true, category:'crypto', actionTab:'wallet',
      reply:'Review wallet records and available provider evidence in your wallet. I have no live confirmation for this request.'};
  }
  if (/\b(portfolio|net worth|balances?|assets?|all my money|how much do i have|business|revenue|operations|partner)\b/.test(q)) {
    return {handled:true, category:'portfolio', actionTab:'dashboard',
      reply:'Open the dashboard to review the recorded amounts, sources and update times. I cannot confirm a current valuation from this conversation.'};
  }
  if (/\b(security|mfa|authenticator|encryption|permissions|delegation)\b/.test(q)) {
    return {handled:true, category:'security', actionTab:'profile', reply:'Open your profile to review account settings. No permissions have changed.'};
  }
  return {handled:false,reply:''};
}
