export type Unified7WorkspaceTab =
  | 'dashboard'
  | 'trade'
  | 'profile'
  | 'api'
  | 'trust-mesh'
  | 'recovery';

export interface Unified7NavigationIntent {
  matched: boolean;
  tab?: Unified7WorkspaceTab;
  appletView?: 'stage' | 'capabilities' | 'architecture' | 'readiness';
  summary: string;
}

export interface Unified7BoundaryPolicy {
  role: 'UNIFIED7 Executive Business Partner & AI Operator';
  signingAllowed: false;
  financialWriteAccess: false;
  secretExportAllowed: false;
  failClosedMarketMetrics: true;
  humanGatedIntentCompilation: true;
  fullAppControlEnabled: true;
  continuousLearningEnabled: true;
  allowedFunctions: readonly string[];
}

export const UNIFIED7_AVERY_POLICY: Unified7BoundaryPolicy = {
  role: 'UNIFIED7 Executive Business Partner & AI Operator',
  signingAllowed: false,
  financialWriteAccess: false,
  secretExportAllowed: false,
  failClosedMarketMetrics: true,
  humanGatedIntentCompilation: true,
  fullAppControlEnabled: true,
  continuousLearningEnabled: true,
  allowedFunctions: [
    'Full app control across studio stage, 3D/portrait modes, framing, hardware tiers, voice, media, and workspace tabs',
    'Live portfolio balance tiles & real-time spot price telemetry across connected watch-only EVM and Solana wallets',
    'Continuous adaptive learning of user workflows, shortcuts, preferences, and business mandates in encrypted memory',
    'Voice-recognized Trust System background auto-verification & non-custodial handoff within user-approved Trust Mandate limits (send, transfer, swap, trade, exchange, onramp, offramp, wire, invest)',
    'Engineering coordination across the 7 UNIFIED7 domain agents',
  ],
};

export type Unified7ExecutionAction =
  | 'swap'
  | 'trade'
  | 'exchange'
  | 'send'
  | 'transfer'
  | 'rebalance'
  | 'harvest'
  | 'onramp'
  | 'offramp'
  | 'wire'
  | 'invest';

export type Unified7ExecutionTarget =
  | 'TradeWidget'
  | 'SmartRebalanceWidget'
  | 'AaveV3Panel'
  | 'EarnRewards'
  | 'PlaidLinkModal'
  | 'CashTransferModal'
  | 'SendReceiveModal'
  | 'WiseCardDashboard'
  | 'YieldOptimizationView';

export interface ExecutionHandoffEnvelope {
  intentId: string;
  action: Unified7ExecutionAction;
  fromAsset: string;
  toAsset: string;
  amount: number;
  recipientAddress?: string;
  maxSlippageBps: number;
  network: string;
  targetModule: Unified7ExecutionTarget;
  verificationDigest: string;
  verifiedAt: string;
}

export function dispatchUnified7ExecutionHandoff(envelope: ExecutionHandoffEnvelope): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('avery-execute-intent', { detail: envelope }));
  }
}

export interface ClientParsedExecutionIntent {
  action: Unified7ExecutionAction;
  amount: number;
  fromAsset: string;
  toAsset: string;
  recipientAddress?: string;
  network: string;
  maxSlippageBps: number;
  targetModule: Unified7ExecutionTarget;
}

function defaultClientTargetModule(action: Unified7ExecutionAction): Unified7ExecutionTarget {
  if (action === 'rebalance') return 'SmartRebalanceWidget';
  if (action === 'harvest') return 'EarnRewards';
  if (action === 'onramp') return 'PlaidLinkModal';
  if (action === 'offramp') return 'CashTransferModal';
  if (action === 'wire' || action === 'send' || action === 'transfer') return 'SendReceiveModal';
  if (action === 'invest') return 'YieldOptimizationView';
  return 'TradeWidget';
}

export function parseClientExecutionRequest(rawText: string): ClientParsedExecutionIntent | null {
  const text = rawText.trim();
  if (!text || /\b\d{9,17}\b/.test(text)) return null;

  const pairMatch = text.match(
    /\b(swap|trade|exchange|convert|onramp|on-ramp|offramp|off-ramp|invest)\s+\$?(\d+(?:\.\d+)?)\s+([a-zA-Z0-9]{2,10})\s+(?:to|for|into)\s+([a-zA-Z0-9]{2,10})(?:\s+(?:on|via)\s+([a-zA-Z0-9-]+))?/i,
  );
  if (pairMatch) {
    const verb = pairMatch[1].toLowerCase().replace('-', '');
    const action: Unified7ExecutionAction =
      verb === 'trade'
        ? 'trade'
        : verb === 'exchange' || verb === 'convert'
          ? 'exchange'
          : verb === 'onramp'
            ? 'onramp'
            : verb === 'offramp'
              ? 'offramp'
              : verb === 'invest'
                ? 'invest'
                : 'swap';
    const amount = Number(pairMatch[2]);
    const fromAsset = pairMatch[3].toUpperCase();
    const toAsset = pairMatch[4].toUpperCase();
    const network = pairMatch[5]
      ? pairMatch[5].toLowerCase()
      : action === 'offramp'
        ? 'wise'
        : action === 'onramp'
          ? 'ach'
          : 'base';
    const pctSlip = text.match(/(\d+(?:\.\d+)?)\s*%\s*slippage/i);
    const bpsSlip = text.match(/(\d+)\s*bps\s*slippage/i);
    const maxSlippageBps = pctSlip
      ? Math.round(Number(pctSlip[1]) * 100)
      : bpsSlip
        ? Number(bpsSlip[1])
        : 50;
    if (Number.isFinite(amount) && amount > 0 && (fromAsset !== toAsset || action === 'invest')) {
      return {
        action,
        amount,
        fromAsset,
        toAsset,
        network,
        maxSlippageBps,
        targetModule: defaultClientTargetModule(action),
      };
    }
  }

  const singleMatch = text.match(
    /\b(wire(?:\s+transfer)?|onramp|on-ramp|offramp|off-ramp|invest|rebalance|harvest)\s+(?:of\s+)?\$?(\d+(?:\.\d+)?)\s+([a-zA-Z0-9]{2,10})(?:\s+(?:to|for|into|via|on)\s+([a-zA-Z0-9_-]{2,24}))?/i,
  );
  if (singleMatch) {
    const rawVerb = singleMatch[1].toLowerCase().replace('-', '');
    const action: Unified7ExecutionAction = rawVerb.startsWith('wire')
      ? 'wire'
      : (rawVerb as Unified7ExecutionAction);
    const amount = Number(singleMatch[2]);
    const fromAsset = singleMatch[3].toUpperCase();
    const maybeDest = (singleMatch[4] || '').toUpperCase();
    const validAssets = ['USDC', 'USDT', 'DAI', 'ETH', 'WETH', 'WBTC', 'BTC', 'SOL', 'ARB', 'OP', 'MATIC', 'AVAX', 'AAVE', 'LINK', 'USD', 'EUR', 'GBP', 'CAD'];
    const toAsset = validAssets.includes(maybeDest)
      ? maybeDest
      : action === 'offramp' || action === 'wire'
        ? 'USD'
        : action === 'onramp'
          ? 'USDC'
          : action === 'invest'
            ? 'AAVE'
            : 'USDC';
    const network =
      action === 'wire'
        ? /\bwise\b/i.test(text)
          ? 'wise'
          : /\bach\b/i.test(text)
            ? 'ach'
            : /\bsepa\b/i.test(text)
              ? 'sepa'
              : 'fedwire'
        : action === 'offramp'
          ? 'wise'
          : action === 'onramp'
            ? 'ach'
            : 'base';
    if (Number.isFinite(amount) && amount > 0) {
      return {
        action,
        amount,
        fromAsset,
        toAsset,
        network,
        maxSlippageBps: 50,
        targetModule: defaultClientTargetModule(action),
      };
    }
  }

  const sendAddrMatch = text.match(
    /\b(?:send(?:\s+and\s+transfer)?|transfer)(?:\s+of)?\s+\$?(\d+(?:\.\d+)?)(?:\s+(?!(?:to|for|into|on|via)\b)([a-zA-Z]{2,8}))?(?:\s+(?:to|into)\s+(0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44}|this\s+address))?(?:\s+(?:on|via)\s+([a-zA-Z0-9-]+))?/i,
  );
  if (sendAddrMatch) {
    const action: Unified7ExecutionAction =
      /\btransfer\b/i.test(sendAddrMatch[0]) && !/\bsend\b/i.test(sendAddrMatch[0])
        ? 'transfer'
        : 'send';
    const amount = Number(sendAddrMatch[1]);
    const validAssets = ['USDC', 'USDT', 'DAI', 'ETH', 'WETH', 'WBTC', 'BTC', 'SOL', 'ARB', 'OP', 'MATIC', 'AVAX', 'AAVE', 'LINK', 'USD', 'EUR', 'GBP', 'CAD'];
    const rawSym = sendAddrMatch[2] ? sendAddrMatch[2].toUpperCase() : 'USDC';
    const asset = validAssets.includes(rawSym) ? rawSym : 'USDC';
    const rawDest = sendAddrMatch[3] || '';
    const recipientAddress =
      /^0x[a-fA-F0-9]{40}$/.test(rawDest) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(rawDest)
        ? rawDest
        : text.match(/\b(0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})\b/)?.[1];
    const network = sendAddrMatch[4]
      ? sendAddrMatch[4].toLowerCase()
      : asset === 'SOL'
        ? 'solana'
        : 'base';
    if (Number.isFinite(amount) && amount > 0) {
      return {
        action,
        amount,
        fromAsset: asset,
        toAsset: asset,
        recipientAddress,
        network,
        maxSlippageBps: 50,
        targetModule: 'SendReceiveModal',
      };
    }
  }

  return null;
}

export interface Unified7CompoundingPlay {
  id: string;
  module: string;
  label: string;
  focus: string;
  prompt: string;
}

export const UNIFIED7_COMPOUNDING_PLAYS: readonly Unified7CompoundingPlay[] = [
  {
    id: 'aave-v3',
    module: 'AaveV3Panel',
    label: 'Utilization & Health Buffer',
    focus: 'Read-only APY spread & liquidation safety',
    prompt:
      'Analyze our AaveV3Panel strategy in strict read-only mode (zero signing): how should we evaluate supply-to-borrow utilization, APY spread, and health-factor buffers before compounding collateral?',
  },
  {
    id: 'yield-opt',
    module: 'YieldOptimizationView',
    label: 'Compounding Cadence',
    focus: 'Net APY after gas & slippage thresholds',
    prompt:
      'Review YieldOptimizationView conceptually (read-only): what formula balances gas costs against compounding frequency to maximize net APY without over-churning positions?',
  },
  {
    id: 'smart-rebalance',
    module: 'SmartRebalanceWidget',
    label: 'Drift & Allocation Bands',
    focus: 'Threshold-based non-custodial rebalancing',
    prompt:
      'Walk through SmartRebalanceWidget read-only heuristics: how should we set target weight drift thresholds so volatility harvesting compounds value without excessive turnover?',
  },
  {
    id: 'earn-rewards',
    module: 'EarnRewards',
    label: 'Reward Harvest Routing',
    focus: 'Accrued reward reinvestment checklist',
    prompt:
      'Inspect our EarnRewards compounding workflow in read-only advisory mode: what safeguards confirm reward accruals and verify fee impact before any user-signed harvest?',
  },
];

/**
 * Resolves navigation and workspace guidance intents matching Avery's authorized
 * role inside iamamwaystheoneonee-debug/unified7 (read-only guide, zero transaction mutation).
 */
export function routeUnified7NavigationIntent(query: string): Unified7NavigationIntent {
  const q = query.toLowerCase();

  if (/\b(trust\s*mesh|permissions?|security\s*posture|capabilities|agents?)\b/.test(q)) {
    dispatchUnified7Navigate('trust-mesh');
    return {
      matched: true,
      tab: 'trust-mesh',
      appletView: 'capabilities',
      summary: 'Navigated to UNIFIED7 agent capabilities and Trust Mesh boundaries.',
    };
  }

  if (/\b(architecture|sbom|docker|exports?|artifacts?|deploy(ment)?)\b/.test(q)) {
    dispatchUnified7Navigate('api');
    return {
      matched: true,
      tab: 'api',
      appletView: 'architecture',
      summary: 'Navigated to UNIFIED7 architecture, SBOM licenses, and Docker deployment specs.',
    };
  }

  if (/\b(readiness|hardware|gpu|health|recovery|backup)\b/.test(q)) {
    dispatchUnified7Navigate('recovery');
    return {
      matched: true,
      tab: 'recovery',
      appletView: 'readiness',
      summary: 'Navigated to hardware readiness, health diagnostics, and recovery checks.',
    };
  }

  if (/\b(stage|portrait|3d\s*rig|full\s*screen|avatar)\b/.test(q)) {
    dispatchUnified7Navigate('dashboard');
    return {
      matched: true,
      tab: 'dashboard',
      appletView: 'stage',
      summary: 'Focused Avery conversational stage.',
    };
  }

  return {
    matched: false,
    summary: '',
  };
}

export function dispatchUnified7Navigate(tab: Unified7WorkspaceTab): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('avery-navigate-tab', { detail: { tab } }));
  }
}
