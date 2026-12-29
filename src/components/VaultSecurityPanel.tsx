import ConsolidationReview from './ConsolidationReview';
import React, { useState, useEffect, useCallback, useRef } from 'react';
import { scopeSelectedVaultMetadata, scopedVaultIsCurrent, type StartupVaultSelection } from '../lib/existing-vault-startup';
import { 
  Shield, 
  Key, 
  Eye, 
  EyeOff, 
  Lock, 
  Unlock, 
  ArrowRightLeft, 
  CheckCircle2, 
  AlertTriangle, 
  RefreshCw, 
  Wallet,
  ExternalLink,
  Loader2,
  Globe2,
  Zap,
  ArrowRight,
  Info,
  Download,
  FileCode,
  Binary,
  Cpu,
  Fingerprint
} from 'lucide-react';
import { ethers } from 'ethers';
import { quoteEvmTransfer, requireReviewedEvmQuote, type EvmTransferIntent, type EvmTransferQuote } from '../lib/evm-transfer-quote';
import { 
  generateAndVaultBip39Wallet, 
  exportEncryptedKeystore,
  loadAndDecryptVault,
  getVaultDeterministicSigner,
  listVaultMetadata, 
  VaultMetadata, 
  VaultSecrets,
  PRIMARY_WEB3_AUTHORITY_ADDRESS,
  STANDARD_HD_DERIVATION_PATH,
  deriveDeterministicHDWallet,
  deriveAndVaultDeterministicWallet,
  createDeterministicSigner,
  verifySignerAndAddressSync
} from '../lib/vault-storage';
import { 
  SUPPORTED_WORMHOLE_CHAINS, 
  calculateWormholeBridgeQuote, 
  BridgeQuote,
  formatWormholeRecipientAddress
} from '../lib/wormhole-bridge';
import { KeystoreBackupModal } from './KeystoreBackupModal';

const CANONICAL_VAULT_USDC = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
const VAULT_PROOF_SIGNER = '0x4d88CBF1dcBc0eC58799EE7C3eDB3F554B52cfB7';
const VAULT_PROOF_HASH = '0x4c31a83fab6fb2d96993477a551d92482658adf81d4b56eed3df17854cb58f4c';

export const VaultSecurityPanel: React.FC<{ startupSelection?: StartupVaultSelection; startupSessionCurrent?: () => boolean }> = ({ startupSelection, startupSessionCurrent }) => {
  const [vaults, setVaults] = useState<VaultMetadata[]>([]);
  const [selectedVaultId, setSelectedVaultId] = useState<string>('');
  const [passphrase, setPassphrase] = useState<string>('');
  const [decryptedSecrets, setDecryptedSecretsState] = useState<VaultSecrets | null>(null);
  // A non-secret generation invalidates every pending review when the vault
  // is locked, unlock is attempted again, or decrypted material is replaced.
  const vaultUnlockGeneration = useRef(0);
  const setDecryptedSecrets = useCallback((next:VaultSecrets | null) => {
    vaultUnlockGeneration.current += 1;
    setDecryptedSecretsState(next);
  },[]);
  const [showPhrase, setShowPhrase] = useState<boolean>(false);
  const [revealedPrivateKey, setRevealedPrivateKey] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [showBackupModal, setShowBackupModal] = useState<boolean>(false);

  // Deterministic Derivation & Signer Sync State
  const [showDeterministicModal, setShowDeterministicModal] = useState<boolean>(false);
  const [deterministicSeedInput, setDeterministicSeedInput] = useState<string>('');
  const [deterministicPathInput, setDeterministicPathInput] = useState<string>(STANDARD_HD_DERIVATION_PATH);
  const [deterministicVaultLabel, setDeterministicVaultLabel] = useState<string>('Deterministic Authority Signer');
  const [syncProof, setSyncProof] = useState<{
    isValid: boolean;
    signerAddress: string;
    expectedAddress: string;
    isChecksumMatch: boolean;
    recoveredSigner: string;
    signature: string;
  } | null>(null);
  const [isVerifyingSync, setIsVerifyingSync] = useState<boolean>(false);
  const [isSigningVaultProof, setIsSigningVaultProof] = useState(false);
  const [vaultProofSignature, setVaultProofSignature] = useState<string | null>(null);

  // Web3 Provider & Live Balance State
  const [connectedAccount, setConnectedAccount] = useState<string | null>(null);
  const [connectedBalance, setConnectedBalance] = useState<string>('0.0000');
  const [vaultBalance, setVaultBalance] = useState<string>('0.0000');
  const [transferAmount, setTransferAmount] = useState<string>('');
  const [isTransferring, setIsTransferring] = useState<boolean>(false);
  const [txHash, setTxHash] = useState<string | null>(null);
  const [vaultSendRecipient, setVaultSendRecipient] = useState<string>('');
  const [vaultSendAmount, setVaultSendAmount] = useState<string>('');
  const [vaultSendAsset, setVaultSendAsset] = useState<'ETH' | 'USDC'>('ETH');
  const [vaultSendReview, setVaultSendReview] = useState<{ recipient: string; amount: string; asset: 'ETH' | 'USDC'; draftKey: string; unlockGeneration: number; quote: EvmTransferQuote } | null>(null);
  const [isVaultQuotePending, setIsVaultQuotePending] = useState(false);
  const [isVaultSendPending, setIsVaultSendPending] = useState<boolean>(false);
  const vaultSendInFlight = useRef(false);
  const [isRegisteringWatchAddress, setIsRegisteringWatchAddress] = useState<boolean>(false);

  // Wormhole Cross-Chain Bridging State
  const [sourceChain, setSourceChain] = useState<string>('ethereum');
  const [targetChain, setTargetChain] = useState<string>('base');
  const [bridgeAmount, setBridgeAmount] = useState<string>('0.01');
  const [bridgeToken, setBridgeToken] = useState<string>('ETH');
  const [isBridging, setIsBridging] = useState<boolean>(false);
  const [bridgeQuote, setBridgeQuote] = useState<BridgeQuote | null>(null);
  const [bridgeTxHash, setBridgeTxHash] = useState<string | null>(null);

  const selectedVault = vaults.find((v) => v.id === selectedVaultId);
  const selectedVaultRef = useRef(selectedVault);
  selectedVaultRef.current = selectedVault;
  const vaultSendDraftKey = JSON.stringify([selectedVaultId, selectedVault?.address, vaultSendAsset, vaultSendAmount, vaultSendRecipient]);
  const vaultSendDraftRef = useRef(vaultSendDraftKey);
  vaultSendDraftRef.current = vaultSendDraftKey;
  const makeVaultIntent = (asset: 'ETH' | 'USDC', from: string, recipient: string, amount: string): EvmTransferIntent =>
    ({chainId: 1, from, recipient, amount, token:asset === 'USDC' ? {address:CANONICAL_VAULT_USDC, decimals:6}:null});
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const currentScopedSelection = () => scopedVaultIsCurrent(startupSelection, selectedVaultRef.current,
    () => mounted.current && startupSessionCurrent?.() === true);
  const requireCurrentScope = () => {
    if (!currentScopedSelection()) throw Error('Existing vault session or selection changed. Return to the wallet to check again.');
  };


  useEffect(() => {
    // Never carry decrypted signing material or a prepared transaction across
    // a vault selection change.
    setRevealedPrivateKey(null);
    setDecryptedSecrets(null);
    setShowPhrase(false);
    setVaultSendReview(null);
  }, [selectedVaultId]);

  // Refresh stored vaults from local encrypted IndexedDB. A scoped startup
  // route never falls through to the first arbitrary browser vault.
  const refreshSequence = useRef(0);
  const refreshVaults = useCallback(async () => {
    const generation = ++refreshSequence.current;
    const current = () => refreshSequence.current === generation && (!startupSelection || startupSessionCurrent?.() === true);
    if (!current()) return;
    try {
      const list = await listVaultMetadata(startupSelection ? { requireRecordIdentity: true } : undefined);
      if (!current()) return;
      if (startupSelection) {
        const scoped = scopeSelectedVaultMetadata(startupSelection, list);
        setVaults(scoped);
        setSelectedVaultId(scoped[0]?.id || '');
        if (!scoped.length) {
          setDecryptedSecrets(null);
          setRevealedPrivateKey(null);
          setVaultSendReview(null);
          setError('The selected existing local vault is no longer available in this session. Return to the wallet to check again.');
        }
      } else {
        setVaults(list);
        if (list && list.length > 0 && !selectedVaultId) setSelectedVaultId(list[0]?.id || '');
      }
    } catch (err: any) {
      if (!current()) return;
      if (startupSelection) {
        setVaults([]); setSelectedVaultId(''); setDecryptedSecrets(null); setRevealedPrivateKey(null); setVaultSendReview(null);
        setError('Existing vault metadata is unavailable in this browser.');
      } else setError(err.message || 'Failed to list local vaults.');
    }
  }, [selectedVaultId, startupSelection, startupSessionCurrent]);

  useEffect(() => {
    void refreshVaults();
    return () => { refreshSequence.current++; };
  }, [refreshVaults]);

  // Recalculate Wormhole bridge quote whenever parameters change
  useEffect(() => {
    const quote = calculateWormholeBridgeQuote(
      sourceChain,
      targetChain,
      bridgeAmount,
      bridgeToken,
      selectedVault?.address || connectedAccount || undefined
    );
    setBridgeQuote(quote);
  }, [sourceChain, targetChain, bridgeAmount, bridgeToken, selectedVault, connectedAccount]);

  // Connect to injected browser wallet extension (EIP-1193)
  const connectWallet = async () => {
    if (typeof window === 'undefined' || !(window as any).ethereum) {
      setError('No Web3 wallet extension found. Please install MetaMask, Coinbase Wallet, or another EIP-1193 provider.');
      return;
    }

    try {
      setError(null);
      const provider = new ethers.BrowserProvider((window as any).ethereum);
      const accounts = await provider.send('eth_requestAccounts', []);
      if (accounts && accounts.length > 0) {
        setConnectedAccount(accounts[0]);
        await fetchLiveBalances(accounts[0], selectedVault?.address);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to connect external wallet.');
    }
  };

  // Fetch live network balances via ethers Provider
  const fetchLiveBalances = async (accountAddress?: string | null, targetVaultAddress?: string) => {
    try {
      const provider = new ethers.JsonRpcProvider('https://ethereum-rpc.publicnode.com');

      const targetAccount = accountAddress || connectedAccount;
      if (targetAccount && ethers.isAddress(targetAccount)) {
        const bal = await provider.getBalance(targetAccount);
        setConnectedBalance(parseFloat(ethers.formatEther(bal)).toFixed(4));
      }

      const targetVault = targetVaultAddress || selectedVault?.address || PRIMARY_WEB3_AUTHORITY_ADDRESS;
      if (targetVault && ethers.isAddress(targetVault)) {
        const vBal = await provider.getBalance(targetVault);
        setVaultBalance(parseFloat(ethers.formatEther(vBal)).toFixed(4));
      }
    } catch (err: any) {
      console.error('Failed to fetch live on-chain balances:', err);
    }
  };

  useEffect(() => {
    if (connectedAccount || selectedVault?.address) {
      fetchLiveBalances(connectedAccount, selectedVault?.address);
    }
  }, [connectedAccount, selectedVaultId]);

  // Generate a new BIP-39 Vault and persist encrypted in IndexedDB
  const handleCreateNewVault = async () => {
    if (!passphrase || passphrase.length < 6) {
      setError('Please enter a passphrase of at least 6 characters to encrypt the vault.');
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const result = await generateAndVaultBip39Wallet(
        `Independent Vault (${new Date().toLocaleDateString()})`,
        passphrase,
        { coinSymbol: 'ETH', network: 'Ethereum' }
      );
      setSuccessMessage(`New BIP-39 Vault generated and encrypted at rest: ${result.address.slice(0, 6)}...${result.address.slice(-4)}`);
      await refreshVaults();
      setSelectedVaultId(result.vaultRecord.id);
      setDecryptedSecrets({
        mnemonic: result.mnemonicPhrase
      });
      setShowPhrase(false);
    } catch (err: any) {
      setError(err.message || 'Failed to generate vault.');
    } finally {
      setIsLoading(false);
    }
  };

  // Derive Deterministic HD Vault from Master Secret Seed or BIP-39 Phrase
  const handleDeriveAndVault = async () => {
    if (!deterministicSeedInput.trim()) {
      setError('Please enter a master secret seed, BIP-39 phrase, or private key.');
      return;
    }
    if (!passphrase || passphrase.length < 6) {
      setError('Please enter a passphrase of at least 6 characters to encrypt the deterministic vault.');
      return;
    }

    setIsLoading(true);
    setError(null);
    try {
      const result = await deriveAndVaultDeterministicWallet(
        deterministicVaultLabel || 'Deterministic HD Signer Authority',
        passphrase,
        deterministicSeedInput.trim(),
        {
          derivationPath: deterministicPathInput.trim() || STANDARD_HD_DERIVATION_PATH,
          targetAddress: PRIMARY_WEB3_AUTHORITY_ADDRESS,
          coinSymbol: 'ETH',
          network: 'Ethereum'
        }
      );

      setSuccessMessage(`Deterministic HD Signer derived & encrypted: ${result.derivation.address} (Path: ${result.derivation.derivationPath})`);
      await refreshVaults();
      setSelectedVaultId(result.vaultRecord.id);
      setDecryptedSecrets({
        mnemonic: result.derivation.mnemonicPhrase,
        privateKey: result.derivation.privateKey
      });
      setShowPhrase(false);
      setShowDeterministicModal(false);
      setDeterministicSeedInput('');
    } catch (err: any) {
      setError(err.message || 'Failed to derive deterministic vault.');
    } finally {
      setIsLoading(false);
    }
  };

  // Run Cryptographic Signer & Address Sync Verification Suite
  const handleVerifySignerSync = async () => {
    setIsVerifyingSync(true);
    setError(null);
    try {
      let activeSigner: ethers.Wallet | ethers.HDNodeWallet | ethers.Signer | null = null;

      if (decryptedSecrets?.mnemonic) {
        activeSigner = createDeterministicSigner(decryptedSecrets.mnemonic, selectedVault?.derivationPath || STANDARD_HD_DERIVATION_PATH);
      } else if (decryptedSecrets?.privateKey) {
        activeSigner = createDeterministicSigner(decryptedSecrets.privateKey);
      } else if (typeof window !== 'undefined' && (window as any).ethereum) {
        try {
          const browserProvider = new ethers.BrowserProvider((window as any).ethereum);
          activeSigner = await browserProvider.getSigner();
        } catch {
          activeSigner = null;
        }
      }

      if (!activeSigner) {
        setError(`No active unlocked vault or Web3 wallet connected. Please unlock your stored vault or derive from your secret seed below to verify your key signature against ${PRIMARY_WEB3_AUTHORITY_ADDRESS || 'your configured authority address'}.`);
        setSyncProof(null);
        return;
      }

      const proof = await verifySignerAndAddressSync(activeSigner, selectedVault?.address || PRIMARY_WEB3_AUTHORITY_ADDRESS);
      setSyncProof(proof);
      if (proof.isValid) {
        setSuccessMessage(`Signer Verified: Signature recovered ${proof.signerAddress} for this challenge.`);
      } else {
        setError(`Signer Mismatch: Active signer is ${proof.signerAddress}, but target authority is ${proof.expectedAddress}.`);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to complete cryptographic verification check.');
    } finally {
      setIsVerifyingSync(false);
    }
  };

  const handleSignVaultProof = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file || !selectedVaultId || !passphrase || isSigningVaultProof) return;

    setIsSigningVaultProof(true);
    setVaultProofSignature(null);
    setError(null);
    setSuccessMessage(null);
    try {
      if (file.size !== 256) {
        setError('Choose the original 256-byte UNIFIED7 vault proof challenge.');
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (ethers.hashMessage(bytes) !== VAULT_PROOF_HASH) {
        setError('Choose the original 256-byte UNIFIED7 vault proof challenge.');
        return;
      }

      const { signer, metadata } = await getVaultDeterministicSigner(selectedVaultId, passphrase);
      if (ethers.getAddress(await signer.getAddress()) !== VAULT_PROOF_SIGNER ||
          !metadata.address || ethers.getAddress(metadata.address) !== VAULT_PROOF_SIGNER) {
        setError('Select the stored vault for ' + VAULT_PROOF_SIGNER + '.');
        return;
      }

      const signature = await signer.signMessage(bytes);
      if (ethers.verifyMessage(bytes, signature) !== VAULT_PROOF_SIGNER) {
        setError('The proof signature did not recover the designated vault address.');
        return;
      }
      setVaultProofSignature(signature);
    } catch {
      setError('The proof could not be signed. Check the selected vault and passphrase.');
    } finally {
      setIsSigningVaultProof(false);
    }
  };

  // Unlock and decrypt existing vault from local IndexedDB
  const handleUnlockVault = async () => {
    if (!selectedVaultId) {
      setError('Please select a vault to unlock.');
      return;
    }
    if (!passphrase) {
      setError('Please enter your vault passphrase.');
      return;
    }

    // Invalidate prior unlocked authority before any asynchronous unlock.
    setDecryptedSecrets(null);
    setVaultSendReview(null);
    const attemptGeneration = vaultUnlockGeneration.current;
    setRevealedPrivateKey(null);
    setIsLoading(true);
    setError(null);
    try {
      if (startupSelection) {
        if (!currentScopedSelection() || selectedVaultId !== startupSelection.id || !selectedVault ||
            !scopeSelectedVaultMetadata(startupSelection, [selectedVault]).length) throw new Error('Existing vault selection changed');
        // Explicit passphrase unlock only. Reuse the existing address-matching
        // deterministic signer loader; no challenge, proof, or signature is produced.
        const unlockGeneration = refreshSequence.current;
        const { secrets, metadata } = await getVaultDeterministicSigner(selectedVaultId, passphrase);
        if (vaultUnlockGeneration.current !== attemptGeneration || refreshSequence.current !== unlockGeneration || !currentScopedSelection() || !scopeSelectedVaultMetadata(startupSelection, [metadata]).length)
          throw new Error('Existing vault selection changed');
        setDecryptedSecrets(secrets);
      } else {
        const { secrets } = await loadAndDecryptVault(selectedVaultId, passphrase);
        if (!mounted.current || vaultUnlockGeneration.current !== attemptGeneration || selectedVaultRef.current?.id !== selectedVaultId) return;
        setDecryptedSecrets(secrets);
      }
      setShowPhrase(false);
      setSuccessMessage('Vault successfully unlocked and decrypted in memory.');
    } catch (err: any) {
      if (!mounted.current || vaultUnlockGeneration.current !== attemptGeneration) return;
      setRevealedPrivateKey(null);
      setError('Incorrect passphrase or corrupted vault record.');
      setDecryptedSecrets(null);
    } finally {
      setIsLoading(false);
    }
  };

  // Reveal only the key belonging to the selected, already-decrypted vault.
  // This stays in browser memory and is never sent to an API or persisted.
  const handleRevealPrivateKey = () => {
    if (startupSelection) return;
    try {
      if (!decryptedSecrets || !selectedVault?.address) {
        throw new Error('Unlock a vault with a verified address before revealing its key.');
      }

      let privateKey: string;
      let derivedAddress: string;
      if (decryptedSecrets.mnemonic?.trim()) {
        const path = selectedVault.derivationPath || STANDARD_HD_DERIVATION_PATH;
        const signer = ethers.HDNodeWallet.fromPhrase(decryptedSecrets.mnemonic.trim(), '', path);
        privateKey = signer.privateKey;
        derivedAddress = signer.address;
      } else if (decryptedSecrets.privateKey && /^0x[0-9a-fA-F]{64}$/.test(decryptedSecrets.privateKey.trim())) {
        const signer = new ethers.Wallet(decryptedSecrets.privateKey.trim());
        privateKey = signer.privateKey;
        derivedAddress = signer.address;
      } else {
        throw new Error('The unlocked vault does not contain a supported private key or recovery phrase.');
      }

      if (derivedAddress.toLowerCase() !== selectedVault.address.toLowerCase()) {
        throw new Error('Key verification failed: the decrypted key does not match the selected vault address.');
      }

      setRevealedPrivateKey(privateKey);
      setError(null);
      setSuccessMessage('Private key verified against the selected vault address and revealed locally.');
    } catch (err: any) {
      setRevealedPrivateKey(null);
      setError(err.message || 'Unable to safely reveal this vault key.');
    }
  };

  const handleHidePrivateKey = () => setRevealedPrivateKey(null);

  // Execute standard transfer to the Vault address via connected Web3 Signer
  const handleInitiateTransfer = async () => {
    if (startupSelection) return;
    if (!connectedAccount) {
      setError('Please connect your external Web3 wallet first.');
      return;
    }
    if (!selectedVault?.address || !ethers.isAddress(selectedVault.address)) {
      setError('Please select a valid destination vault address.');
      return;
    }
    if (!transferAmount || parseFloat(transferAmount) <= 0) {
      setError('Please specify a valid transfer amount.');
      return;
    }

    setIsTransferring(true);
    setError(null);
    setSuccessMessage(null);
    setTxHash(null);

    try {
      const provider = new ethers.BrowserProvider((window as any).ethereum);
      const signer = await provider.getSigner();

      // Request user confirmation in wallet
      const tx = await signer.sendTransaction({
        to: selectedVault.address,
        value: ethers.parseEther(transferAmount)
      });

      setTxHash(tx.hash);
      setSuccessMessage(`Transaction broadcasted (${tx.hash.slice(0, 10)}...). Awaiting on-chain confirmation...`);

      // Wait for 1 block confirmation
      const receipt = await tx.wait(1);
      if (receipt && receipt.status === 1) {
        setSuccessMessage(`Transfer confirmed in block ${receipt.blockNumber}! Balances updated.`);
        await fetchLiveBalances(connectedAccount, selectedVault.address);
        setTransferAmount('');
      } else {
        setError('Transaction execution reverted on-chain.');
      }
    } catch (err: any) {
      setError(err.message || 'Transaction was rejected or failed.');
    } finally {
      setIsTransferring(false);
    }
  };


  // Sign directly from the already-unlocked IndexedDB vault. The private key
  // remains in this browser tab and is never posted to the application server.
  const handleReviewVaultSend = async () => {
    const draftKey = vaultSendDraftKey;
    const unlockGeneration = vaultUnlockGeneration.current;
    setIsVaultQuotePending(true);
    setVaultSendReview(null);
    setError(null);
    setSuccessMessage(null);
    const current = () => mounted.current && currentScopedSelection() && vaultSendDraftRef.current === draftKey && vaultUnlockGeneration.current === unlockGeneration;
    try {
      requireCurrentScope();
      if (!decryptedSecrets || !selectedVault?.address) {
        throw new Error('Unlock the selected vault before preparing a transfer.');
      }
      const recipient = ethers.getAddress(vaultSendRecipient.trim());
      const amount = vaultSendAmount.trim();
      const rpc = new ethers.JsonRpcProvider('https://ethereum-rpc.publicnode.com');
      const quote = await quoteEvmTransfer(rpc,makeVaultIntent(vaultSendAsset,selectedVault.address,recipient,amount));
      if (!current()) return;
      setVaultSendReview({ recipient, amount, asset: vaultSendAsset, draftKey, unlockGeneration, quote });
      if (!quote.sufficient) setError('Vault ETH balance is insufficient for the amount and maximum network fee.');
      else setSuccessMessage('Review the recipient, amount, and maximum network fee below. Nothing has been signed or sent yet.');
    } catch (err: any) {
      if (current()) setError(err?.shortMessage || err?.message || 'Unable to prepare vault transfer.');
    } finally {
      if (mounted.current) setIsVaultQuotePending(false);
    }
  };

  const handleConfirmVaultSend = async () => {
    if (vaultSendInFlight.current || !vaultSendReview || !decryptedSecrets || !selectedVault?.address) return;
    if (!currentScopedSelection() || vaultSendDraftRef.current !== vaultSendReview.draftKey || vaultUnlockGeneration.current !== vaultSendReview.unlockGeneration) { setVaultSendReview(null); return; }
    vaultSendInFlight.current = true;
    setIsVaultSendPending(true);
    setError(null);
    setSuccessMessage(null);
    setTxHash(null);
    let submittedHash: string | null = null;
    let transferVerified = false;
    try {
      const rpc = new ethers.JsonRpcProvider('https://ethereum-rpc.publicnode.com');
      const network = await rpc.getNetwork();
      requireCurrentScope();
      if (network.chainId !== 1n) throw new Error('Configured RPC is not Ethereum mainnet.');
      const secretMaterial = decryptedSecrets.mnemonic?.trim() || decryptedSecrets.privateKey?.trim();
      if (!secretMaterial) throw new Error('The unlocked vault contains no supported signing material.');
      const derivationPath = selectedVault.derivationPath || STANDARD_HD_DERIVATION_PATH;
      const signer = createDeterministicSigner(secretMaterial, derivationPath, rpc);
      const signerAddress = ethers.getAddress(await signer.getAddress());
      if (signerAddress.toLowerCase() !== selectedVault.address.toLowerCase()) {
        throw new Error('The unlocked signer does not match the selected vault address. No transaction was sent.');
      }

      const recipient = ethers.getAddress(vaultSendReview.recipient);
      const expectedSigner = ethers.getAddress(signerAddress);
      const intent = makeVaultIntent(vaultSendReview.asset, signerAddress, recipient, vaultSendReview.amount);
      const fresh = await quoteEvmTransfer(rpc, intent);
      requireCurrentScope();
      if (!mounted.current || vaultSendDraftRef.current !== vaultSendReview.draftKey || vaultUnlockGeneration.current !== vaultSendReview.unlockGeneration) throw new Error('Transfer or unlocked vault changed. Review it again before signing.');
      // Never sign a more expensive or expired quote; leave the fresh review
      // visible so the user can make the same confirmation on the new terms.
      if (fresh.maxFeeWei > vaultSendReview.quote.maxFeeWei || vaultSendReview.quote.expiresAt <= Date.now()) {
        setVaultSendReview({ ...vaultSendReview, quote:fresh });
        throw new Error('Network fee review updated. Confirm the new maximum fee before signing.');
      }
      const overrides = requireReviewedEvmQuote(vaultSendReview.quote,fresh,intent);
      requireCurrentScope();
      if (!mounted.current || vaultSendDraftRef.current !== vaultSendReview.draftKey || vaultUnlockGeneration.current !== vaultSendReview.unlockGeneration) throw new Error('Transfer or unlocked vault changed. Review it again before signing.');
      let expectedTarget = recipient;
      let nativeAmount: bigint | undefined;
      let tx: ethers.TransactionResponse;
      if (vaultSendReview.asset === 'ETH') {
        nativeAmount = fresh.amountRaw;
        tx = await signer.sendTransaction({ to: recipient, value: nativeAmount, ...overrides });
      } else {
        const tokenAddress = ethers.getAddress(CANONICAL_VAULT_USDC);
        const token = new ethers.Contract(tokenAddress,
          ['function transfer(address,uint256) returns (bool)'],signer);
        expectedTarget = tokenAddress;
        tx = await token.transfer(recipient,fresh.amountRaw,overrides);
      }

      submittedHash = tx.hash;
      if (!currentScopedSelection()) return;
      setTxHash(tx.hash);
      setSuccessMessage(`Signed locally and broadcast ${vaultSendReview.amount} ${vaultSendReview.asset}. Waiting for one Ethereum confirmation…`);
      const receipt = await tx.wait(1);
      if (!currentScopedSelection()) return;
      if (!receipt || receipt.status !== 1 || !/^0x[0-9a-f]{64}$/i.test(tx.hash) || receipt.hash.toLowerCase() !== tx.hash.toLowerCase() ||
        !Number.isSafeInteger(receipt.blockNumber) || receipt.blockNumber < 0 || !/^0x[0-9a-f]{64}$/i.test(receipt.blockHash) ||
        !receipt.from || ethers.getAddress(receipt.from) !== expectedSigner ||
        !receipt.to || ethers.getAddress(receipt.to) !== expectedTarget) {
        throw new Error('A successful mined receipt matching this vault transfer was not verified.');
      }
      if (vaultSendReview.asset === 'USDC') {
        const transferInterface = new ethers.Interface(['event Transfer(address indexed from, address indexed to, uint256 value)']);
        const transferEvent = receipt.logs
          .filter((log) => log.address.toLowerCase() === '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
          .map((log) => { try { return transferInterface.parseLog(log); } catch { return null; } })
          .find((event) => event
            && String(event.args.from).toLowerCase() === signerAddress.toLowerCase()
            && String(event.args.to).toLowerCase() === vaultSendReview.recipient.toLowerCase()
            && event.args.value === ethers.parseUnits(vaultSendReview.amount, 6));
        if (!transferEvent) {
          throw new Error('The exact canonical USDC Transfer event was not verified.');
        }
      } else {
        // A native receipt omits value and calldata. Check the actual mined
        // transaction by its verified hash, just as the generic wallet does.
        const mined = await rpc.getTransaction(receipt.hash);
        if (!currentScopedSelection()) return;
        if (!mined || mined.hash.toLowerCase() !== tx.hash.toLowerCase() || mined.chainId !== 1n ||
          mined.blockNumber !== receipt.blockNumber || !mined.blockHash || mined.blockHash.toLowerCase() !== receipt.blockHash.toLowerCase() ||
          !mined.from || ethers.getAddress(mined.from) !== expectedSigner || !mined.to || ethers.getAddress(mined.to) !== recipient ||
          mined.value !== nativeAmount || mined.data !== '0x') {
          throw new Error('The exact native vault transfer value and transaction were not verified on-chain.');
        }
      }
      transferVerified = true;
      setSuccessMessage(`Confirmed on Ethereum in block ${receipt.blockNumber}. Transaction: ${tx.hash}`);
      setVaultSendReview(null);
      setVaultSendAmount('');
      await fetchLiveBalances(null, selectedVault.address);
    } catch (err: any) {
      if (currentScopedSelection()) {
        const detail = err?.shortMessage || err?.message || 'Vault transfer failed.';
        if (submittedHash && !transferVerified) {
          setSuccessMessage(null);
          setError(`Transaction ${submittedHash} was submitted but could not be verified. Check the chain before retrying. ${detail}`);
        } else {
          setError(detail);
        }
      }
    } finally {
      vaultSendInFlight.current = false;
      if (currentScopedSelection()) setIsVaultSendPending(false);
    }
  };

  // Register only the public address, after an explicit user action.
  // No private key, mnemonic, passphrase, or signing material is transmitted.
  const handleRegisterWatchAddress = async () => {
    if (startupSelection) return;
    if (!selectedVault?.address || !/^0x[a-fA-F0-9]{40}$/.test(selectedVault.address)) {
      setError('The selected vault does not contain a valid Ethereum public address.');
      return;
    }
    setIsRegisteringWatchAddress(true);
    setError(null);
    try {
      const response = await fetch('/api/assets/wallet-addresses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ addresses: [{ chain: 'ethereum', address: ethers.getAddress(selectedVault.address) }] })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success !== true) {
        throw new Error(data.message || data.error || 'Public address registration failed.');
      }
      setSuccessMessage(data.added > 0
        ? 'Public Ethereum address registered for read-only on-chain balance scanning. No funds or private keys were transmitted.'
        : 'This public Ethereum address is already registered for read-only scanning. No funds or private keys were transmitted.');
    } catch (err: any) {
      setError(err?.message || 'Unable to register public address.');
    } finally {
      setIsRegisteringWatchAddress(false);
    }
  };

  // Initiate Cross-Chain Bridge via Wormhole Portal
  const handleInitiateWormholeBridge = async () => {
    if (startupSelection) return;
    if (!connectedAccount) {
      setError('Please connect your Web3 wallet to prepare the cross-chain bridge transaction.');
      return;
    }

    const targetAddress = selectedVault?.address || connectedAccount;
    if (!targetAddress || !ethers.isAddress(targetAddress)) {
      setError('Invalid destination recipient address.');
      return;
    }

    setIsBridging(true);
    setError(null);
    setSuccessMessage(null);

    try {
      // Validate recipient address format for 32-byte Wormhole payload
      const encodedRecipient = formatWormholeRecipientAddress(targetAddress);
      
      const provider = new ethers.BrowserProvider((window as any).ethereum);
      const signer = await provider.getSigner();

      const srcChainObj = SUPPORTED_WORMHOLE_CHAINS.find((c) => c.id === sourceChain);
      const targetChainObj = SUPPORTED_WORMHOLE_CHAINS.find((c) => c.id === targetChain);

      if (!srcChainObj || !targetChainObj) {
        throw new Error('Invalid bridge chain selection.');
      }

      setSuccessMessage(
        `Wormhole route validated for ${bridgeAmount} ${bridgeToken} -> ${targetChainObj.name}. Launching Wormhole Portal Bridge with prefilled recipient ${encodedRecipient.slice(0, 10)}...`
      );

      // Open Wormhole Portal in a secure external tab
      if (bridgeQuote?.portalUrl) {
        window.open(bridgeQuote.portalUrl, '_blank', 'noopener,noreferrer');
      }
    } catch (err: any) {
      setError(err.message || 'Failed to prepare Wormhole cross-chain bridge.');
    } finally {
      setIsBridging(false);
    }
  };

  const words = decryptedSecrets?.mnemonic ? decryptedSecrets.mnemonic.trim().split(/\s+/) : [];

  if (startupSelection && (!selectedVault || startupSessionCurrent?.() !== true)) {
    return <section id="vault-security-panel" className="p-6 rounded-xl border border-slate-700 text-slate-200">
      <p>{error || 'Checking the selected existing encrypted vault…'}</p>
      <button type="button" className="mt-2 rounded-lg border border-slate-600 px-3 py-1.5" onClick={refreshVaults}>Refresh existing vault metadata</button>
    </section>;
  }


  return (
    <div id="vault-security-panel" className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-slate-100 max-w-4xl mx-auto shadow-2xl space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-slate-800 pb-4">
        <div className="flex items-center space-x-3">
          <div className="p-2 bg-indigo-500/10 border border-indigo-500/20 rounded-lg text-indigo-400">
            <Shield className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-semibold text-white">Vault Security & Key Management</h2>
            <p className="text-sm text-slate-400">PBKDF2/AES-GCM client-side encryption & Wormhole cross-chain bridge</p>
          </div>
        </div>
        <button 
          onClick={refreshVaults}
          className="p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
          title="Refresh Vaults"
        >
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      {/* Read-only local vault inventory. This reads metadata only; it never decrypts or exports secrets. */}
      <section className="p-4 bg-slate-950/70 border border-slate-700 rounded-xl space-y-3" aria-label="Read-only vault inventory">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold text-white">Local Vault Inventory</h3>
            <p className="text-xs text-slate-400">Read-only metadata from this browser's encrypted IndexedDB vault. No keys or recovery phrases are accessed.</p>
          </div>
          <span className="text-xs font-mono text-slate-300">{vaults.length} record{vaults.length === 1 ? '' : 's'}</span>
        </div>
        {vaults.length === 0 ? (
          <p className="text-xs text-slate-500">No vault metadata records were returned from this browser.</p>
        ) : (
          <div className="space-y-2">
            {vaults.map((vault) => {
              const addressValid = Boolean(vault.address && ethers.isAddress(vault.address));
              const pathPresent = Boolean(vault.derivationPath && vault.derivationPath.trim());
              return (
                <div key={vault.id} className="rounded-lg border border-slate-800 bg-slate-900/80 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-slate-100">{vault.label || 'Unnamed vault'}</span>
                    <span className={addressValid ? 'text-[10px] text-emerald-300 border border-emerald-700/60 rounded px-2 py-1' : 'text-[10px] text-amber-300 border border-amber-700/60 rounded px-2 py-1'}>
                      {addressValid ? 'ADDRESS FORMAT VALID' : 'ADDRESS MISSING / INVALID'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[11px]">
                    <div className="text-slate-400">Address: <span className="font-mono text-slate-200 break-all">{vault.address || 'Not recorded'}</span></div>
                    <div className="text-slate-400">Network / asset: <span className="text-slate-200">{vault.network || 'Unspecified'} / {vault.coinSymbol || 'Unspecified'}</span></div>
                    <div className="text-slate-400">Derivation path: <span className="font-mono text-slate-200">{vault.derivationPath || 'Not recorded'}</span></div>
                    <div className="text-slate-400">Encrypted material flags: <span className="text-slate-200">{vault.hasMnemonic ? 'Mnemonic present' : 'No mnemonic flag'}; {vault.hasPrivateKey ? 'Private-key present' : 'No private-key flag'}</span></div>
                    <div className="text-slate-400">Record ID: <span className="font-mono text-slate-300 break-all">{vault.id}</span></div>
                    <div className="text-slate-400">Metadata sync: <span className="text-slate-200">{vault.syncStatus || 'Unspecified'} · {vault.isDeterministic ? 'Deterministic flag set' : 'Not marked deterministic'}</span></div>
                  </div>
                  {!pathPresent && <p className="text-[11px] text-amber-300">No derivation path is stored; signer reconstruction may fall back to the standard path.</p>}
                </div>
              );
            })}
          </div>
        )}
        <p className="text-[11px] text-slate-500">These fields describe stored metadata only. They do not prove a passphrase works, that a signer matches an address, or that assets are owned or spendable. Use the explicit signer check separately after selecting and unlocking a vault.</p>
      </section>

      {!startupSelection && <>
      {/* Target Authority Address & Deterministic Sync Banner */}
      <div className="p-4 bg-slate-950/80 border border-indigo-500/30 rounded-xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center space-x-2">
            <Fingerprint className="w-4 h-4 text-indigo-400" />
            <span className="text-xs font-bold text-indigo-300">Target Signer Authority (EIP-55 Validated)</span>
            <span className="px-2 py-0.5 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-[10px] font-mono rounded-full font-bold">
              DETERMINISTIC SYNC
            </span>
          </div>
          <p className="font-mono text-xs text-slate-300 select-all">
            {PRIMARY_WEB3_AUTHORITY_ADDRESS}
          </p>
        </div>

        <div className="flex items-center space-x-2 shrink-0">
          <button
            onClick={handleVerifySignerSync}
            disabled={isVerifyingSync}
            className="px-3 py-1.5 bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/40 text-indigo-300 hover:text-white rounded-lg text-xs font-semibold transition flex items-center space-x-1.5 cursor-pointer"
          >
            {isVerifyingSync ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Cpu className="w-3.5 h-3.5" />}
            <span>Verify Signer Sync</span>
          </button>
        </div>
      </div>

      {/* Cryptographic Sync Proof Result */}
      {syncProof && (
        <div className={`p-4 bg-slate-950 border ${syncProof.isValid ? 'border-emerald-500/40' : 'border-amber-500/40'} rounded-xl space-y-2 text-xs`}>
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <div className={`flex items-center space-x-2 ${syncProof.isValid ? 'text-emerald-400' : 'text-amber-400'} font-bold`}>
              {syncProof.isValid ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
              <span>{syncProof.isValid ? 'Signer address and recovered signature match' : 'Signer does not match expected address'}</span>
            </div>
            <span className="text-[10px] text-slate-500 font-mono">secp256k1 verified</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-slate-300 font-mono text-[11px]">
            <div><span className="text-slate-500">Signer Address:</span> {syncProof.signerAddress}</div>
            <div><span className="text-slate-500">Expected Address:</span> {syncProof.expectedAddress}</div>
            <div>
              <span className="text-slate-500">Address Match: </span>
              <span className={syncProof.isValid ? 'text-emerald-400 font-bold' : 'text-amber-400 font-bold'}>
                {syncProof.isValid ? 'MATCH' : 'MISMATCH'}
              </span>
            </div>
            <div>
              <span className="text-slate-500">Signature Proof: </span>
              <span className="text-emerald-400 font-bold">
                {syncProof.recoveredSigner === syncProof.signerAddress ? 'VERIFIED (Valid secp256k1 key)' : 'FAILED'}
              </span>
            </div>
          </div>
        </div>
      )}

      </>}

      {/* Alert Banners */}
      {error && (
        <div className="p-4 bg-red-950/40 border border-red-800/60 rounded-lg flex items-center space-x-3 text-red-200 text-sm">
          <AlertTriangle className="w-5 h-5 flex-shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {successMessage && (
        <div className="p-4 bg-emerald-950/40 border border-emerald-800/60 rounded-lg flex items-center space-x-3 text-emerald-200 text-sm">
          <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-400" />
          <span className="break-all">{successMessage}</span>
        </div>
      )}

      {/* Vault Selection & Passphrase */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1">Select Stored Vault</label>
          <select 
            value={selectedVaultId}
            onChange={(e) => {
              setSelectedVaultId(e.target.value);
              setDecryptedSecrets(null);
              setShowPhrase(false);
            }}
            className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
          >
            {vaults.length === 0 && <option value="">No stored vaults found (Generate one below)</option>}
            {vaults.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label} - {v.address ? `${v.address.slice(0, 6)}...${v.address.slice(-4)}` : v.id}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-400 mb-1">Master Vault Passphrase</label>
          <div className="relative">
            <input 
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder="Enter passphrase to encrypt/decrypt..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
            />
            <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          </div>
        </div>
      </div>

      {!startupSelection && <>
      <div className="space-y-2 rounded-xl border border-slate-800 bg-slate-950/60 p-4">
        <label className="block text-xs font-semibold text-slate-300">
          <span>{isSigningVaultProof ? 'Signing vault proof…' : 'Sign vault proof file'}</span>
          <input type="file" accept=".txt,text/plain" onChange={handleSignVaultProof}
            disabled={isSigningVaultProof || !selectedVaultId || !passphrase}
            className="mt-2 block max-w-full text-xs text-slate-300 disabled:opacity-50" />
        </label>
        {vaultProofSignature && (
          <textarea aria-label="Verified public vault signature" readOnly rows={3} value={vaultProofSignature}
            className="w-full rounded border border-slate-800 bg-slate-950 p-2 font-mono text-xs text-slate-200" />
        )}
      </div>

      </>}

      {/* Action Controls */}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={handleUnlockVault}
          disabled={isLoading || !selectedVaultId}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition flex items-center space-x-2 cursor-pointer shadow-md shadow-indigo-600/20"
        >
          <Unlock className="w-4 h-4" />
          <span>{startupSelection ? 'Unlock existing encrypted vault' : 'Unlock & View Recovery Phrase'}</span>
        </button>

        {!startupSelection && <>
        <button
          onClick={() => setShowDeterministicModal(true)}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-indigo-300 text-sm font-medium rounded-lg transition flex items-center space-x-2 border border-indigo-500/30 cursor-pointer"
        >
          <Binary className="w-4 h-4 text-indigo-400" />
          <span>Derive from Master Secret Seed</span>
        </button>

        <button
          onClick={handleCreateNewVault}
          disabled={isLoading}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg transition flex items-center space-x-2 border border-slate-700 cursor-pointer"
        >
          <Key className="w-4 h-4" />
          <span>Generate New BIP-39 Vault</span>
        </button>

        <button
          onClick={() => setShowBackupModal(true)}
          className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-medium rounded-lg transition flex items-center space-x-2 border border-slate-700 cursor-pointer"
        >
          <FileCode className="w-4 h-4 text-indigo-400" />
          <span>Keystore Backup & Recovery</span>
        </button>
        </>}
      </div>

      {/* Deterministic Derivation Modal / Dialog */}
      {showDeterministicModal && (
        <div className="p-5 bg-slate-950 border border-indigo-500/40 rounded-xl space-y-4 animate-in fade-in duration-150">
          <div className="flex items-center justify-between border-b border-slate-800 pb-3">
            <div className="flex items-center space-x-2">
              <Binary className="w-4 h-4 text-indigo-400" />
              <h4 className="text-sm font-bold text-white">Deterministic HD Wallet Derivation</h4>
            </div>
            <button
              onClick={() => setShowDeterministicModal(false)}
              className="text-xs text-slate-400 hover:text-white px-2 py-1 bg-slate-800 rounded"
            >
              ✕
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">Master Secret Seed / BIP-39 Words / Key</label>
              <input
                type="password"
                value={deterministicSeedInput}
                onChange={(e) => setDeterministicSeedInput(e.target.value)}
                placeholder="Enter master secret seed or 12/24-word phrase..."
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">HD Derivation Path (BIP-44 Standard)</label>
              <input
                type="text"
                value={deterministicPathInput}
                onChange={(e) => setDeterministicPathInput(e.target.value)}
                placeholder="m/44'/60'/0'/0/0"
                className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">Vault Label</label>
            <input
              type="text"
              value={deterministicVaultLabel}
              onChange={(e) => setDeterministicVaultLabel(e.target.value)}
              placeholder="e.g. Master Sovereign Authority"
              className="w-full bg-slate-900 border border-slate-800 rounded-lg px-3 py-2 text-xs text-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex justify-end space-x-2 pt-2">
            <button
              onClick={() => setShowDeterministicModal(false)}
              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 rounded-lg transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={handleDeriveAndVault}
              disabled={isLoading || !deterministicSeedInput.trim()}
              className="px-4 py-1.5 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-xs font-bold text-white rounded-lg transition flex items-center space-x-1.5 cursor-pointer"
            >
              {isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Shield className="w-3.5 h-3.5" />}
              <span>Derive & Vault Deterministic Key</span>
            </button>
          </div>
        </div>
      )}

      {/* Decrypted Recovery Words Display */}
      {!startupSelection && decryptedSecrets?.mnemonic && (
        <div className="border border-slate-800 bg-slate-950 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-2">
              <Key className="w-4 h-4 text-amber-400" />
              <span className="text-sm font-medium text-slate-200">{words.length}-Word Seed Phrase (Recovery Words)</span>
            </div>
            <button 
              onClick={() => setShowPhrase(!showPhrase)}
              className="text-xs text-slate-400 hover:text-white flex items-center space-x-1"
            >
              {showPhrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showPhrase ? 'Hide Seed Phrase' : 'Show Seed Phrase'}</span>
            </button>
          </div>

          {showPhrase ? (
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
              {words.map((word, idx) => (
                <div 
                  key={idx} 
                  className="bg-slate-900 border border-slate-800/80 rounded-lg p-2.5 flex items-center space-x-2 select-all"
                >
                  <span className="text-xs text-slate-500 font-mono w-4">{idx + 1}.</span>
                  <span className="text-sm font-mono text-amber-200">{word}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="p-4 bg-slate-900/50 rounded-lg text-center text-xs text-slate-500 italic">
              Recovery words are hidden for screen privacy. Click "Show Seed Phrase" above to reveal.
            </div>
          )}
        </div>
      )}

      {/* Private key reveal: explicit user action after vault unlock and address verification */}
      {!startupSelection && decryptedSecrets && selectedVault?.address && (
        <div className="border border-amber-500/30 bg-slate-950 rounded-xl p-5 space-y-3">
          <button type="button" className="text-sm text-indigo-300" onClick={async () => {
            try {
              const record = JSON.parse(await exportEncryptedKeystore(selectedVault.id));
              const addresses = JSON.parse(localStorage.getItem('cb_addresses') || '[]');
              const recipients = addresses.filter((a: any) => a?.id !== 'addr-yield-hub' &&
                ['ETH', 'USDC'].includes(a?.coinSymbol) && ethers.isAddress(a.address))
                .map((a: any) => ({ coinSymbol: a.coinSymbol, address: a.address, label: String(a.label) }));
              const url = URL.createObjectURL(new Blob([JSON.stringify({ record, recipients })],
                { type: 'application/json' }));
              const link = document.createElement('a');
              link.href = url;
              link.download = 'u7-vault.json';
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 30000);
            } catch {
              setError('Could not export the encrypted vault and public recipient list.');
            }
          }}>Export encrypted vault and public recipients for Termux</button>
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-white">Vault Private Key</div>
              <p className="text-xs text-slate-400 break-all">Derivation path: {selectedVault.derivationPath || STANDARD_HD_DERIVATION_PATH}</p>
              <p className="text-xs text-slate-400 mt-1">Decrypted locally only after unlock. Verify the address before revealing.</p>
            </div>
            {revealedPrivateKey ? (
              <button onClick={handleHidePrivateKey} className="px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 rounded-lg border border-slate-700">
                <EyeOff className="w-3.5 h-3.5 inline mr-1.5" />Hide key
              </button>
            ) : (
              <button onClick={handleRevealPrivateKey} className="px-3 py-2 text-xs font-medium text-amber-100 bg-amber-700/80 hover:bg-amber-600 rounded-lg">
                <Eye className="w-3.5 h-3.5 inline mr-1.5" />Reveal private key
              </button>
            )}
          </div>
          <div className="text-xs text-slate-500 font-mono">Vault address: {selectedVault.address}</div>
          {revealedPrivateKey ? (
            <div className="p-3 rounded-lg border border-amber-500/30 bg-black/40 break-all select-all font-mono text-sm text-amber-200" aria-live="polite">
              {revealedPrivateKey}
            </div>
          ) : (
            <div className="p-3 rounded-lg border border-slate-800 bg-slate-900/60 text-xs text-slate-500">
              Private key hidden. Unlock the selected vault, then choose Reveal private key.
            </div>
          )}
          <p className="text-[11px] text-amber-200/70">Never share this key or capture it in screenshots. Anyone who obtains it can control the wallet.</p>
        </div>
      )}

      {!startupSelection && <>
      {/* Web3 Live Balances & Transfer Section */}
      <div className="pt-6 border-t border-slate-800 space-y-4 bg-slate-950/40 p-5 rounded-xl border border-slate-800/60">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Wallet className="w-5 h-5 text-indigo-400" />
            <h3 className="text-sm font-semibold text-white">Live On-Chain Transfer Bridge</h3>
          </div>
          {!connectedAccount ? (
            <button
              onClick={connectWallet}
              className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium rounded-lg transition flex items-center space-x-1.5"
            >
              <Wallet className="w-3.5 h-3.5" />
              <span>Connect Wallet Extension</span>
            </button>
          ) : (
            <div className="flex items-center space-x-2">
              <span className="text-xs font-mono text-slate-400 bg-slate-900 px-2.5 py-1 rounded-md border border-slate-800">
                {connectedAccount.slice(0, 6)}...{connectedAccount.slice(-4)}
              </span>
              <button
                onClick={() => fetchLiveBalances(connectedAccount, selectedVault?.address)}
                className="p-1 text-slate-400 hover:text-white"
                title="Refresh Balances"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Balance Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-3.5 bg-slate-900 rounded-lg border border-slate-800">
            <div className="text-xs text-slate-400">Connected Wallet Balance</div>
            <div className="text-lg font-semibold text-slate-200 font-mono">{connectedBalance} ETH</div>
          </div>
          <div className="p-3.5 bg-slate-900 rounded-lg border border-slate-800">
            <div className="text-xs text-slate-400">Selected Vault Balance</div>
            <div className="text-lg font-semibold text-emerald-400 font-mono">{vaultBalance} ETH</div>
          </div>
        </div>

        {/* Transfer Input & Action */}
        {connectedAccount && selectedVault?.address && (
          <div className="space-y-3 pt-2">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="number"
                step="0.0001"
                min="0"
                value={transferAmount}
                onChange={(e) => setTransferAmount(e.target.value)}
                placeholder="Amount to send (ETH)"
                className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 sm:w-1/2"
              />
              <button
                onClick={handleInitiateTransfer}
                disabled={isTransferring || !transferAmount || parseFloat(transferAmount) <= 0}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-medium rounded-lg transition flex items-center justify-center space-x-2 sm:w-1/2"
              >
                {isTransferring ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Confirming on Network...</span>
                  </>
                ) : (
                  <>
                    <ArrowRightLeft className="w-4 h-4" />
                    <span>Send to Vault Address</span>
                  </>
                )}
              </button>
            </div>

            {txHash && (
              <div className="text-xs text-slate-400 flex items-center space-x-1">
                <span>Transaction Hash:</span>
                <span className="font-mono text-indigo-400">{txHash}</span>
              </div>
            )}
          </div>
        )}
      </div>


      </>}

      {/* Local encrypted-vault signing: no private key or mnemonic leaves this device. */}
      <div className="pt-6 border-t border-slate-800 space-y-4 bg-slate-950/50 p-5 rounded-xl border border-emerald-900/30">
        <div>
          <h3 className="text-sm font-semibold text-white">Send from Unlocked Vault</h3>
          <p className="text-xs text-slate-400 mt-1">Ethereum mainnet only. Signing happens locally from the unlocked encrypted vault; the server never receives your key or recovery phrase.</p>
        </div>
        {!decryptedSecrets || !selectedVault?.address ? (
          <p className="text-xs text-amber-200/80">Unlock a saved vault above to enable local signing.</p>
        ) : (
          <>
            <p className="text-xs text-slate-400 font-mono">Source: {selectedVault.address}</p>
            {!startupSelection && (
            <button
              onClick={handleRegisterWatchAddress}
              disabled={isRegisteringWatchAddress || !/^0x[a-fA-F0-9]{40}$/.test(selectedVault.address)}
              className="px-3 py-2 border border-sky-700/60 bg-sky-950/30 hover:bg-sky-900/40 disabled:opacity-40 text-sky-100 text-xs rounded-lg"
            >
              {isRegisteringWatchAddress ? 'Registering public address…' : 'Register public address for read-only asset scanning'}
            </button>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={vaultSendAsset}
                onChange={(e) => { setVaultSendAsset(e.target.value as 'ETH' | 'USDC'); setVaultSendReview(null); }}
                className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
              >
                <option value="ETH">ETH</option>
                <option value="USDC">USDC (Ethereum)</option>
              </select>
              <input
                type="number"
                min="0"
                step="any"
                value={vaultSendAmount}
                onChange={(e) => { setVaultSendAmount(e.target.value); setVaultSendReview(null); }}
                placeholder="Amount"
                className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                value={vaultSendRecipient}
                onChange={(e) => { setVaultSendRecipient(e.target.value); setVaultSendReview(null); }}
                placeholder="0x recipient address"
                className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-sm text-white"
              />
            </div>
            {!vaultSendReview ? (
              <button
                onClick={handleReviewVaultSend}
                disabled={isVaultSendPending || isVaultQuotePending || !vaultSendAmount || !vaultSendRecipient}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-medium rounded-lg"
              >
                {isVaultQuotePending ? 'Checking live fee…' : 'Review transfer'}
              </button>
            ) : (
              <div className="rounded-lg border border-amber-700/50 bg-amber-950/20 p-3 space-y-3">
                <p className="text-xs text-amber-100">Confirm on Ethereum mainnet: send <strong>{vaultSendReview.amount} {vaultSendReview.asset}</strong> from <span className="font-mono">{selectedVault.address}</span> to <span className="font-mono break-all">{vaultSendReview.recipient}</span>. Maximum network fee: <strong>{ethers.formatEther(vaultSendReview.quote.maxFeeWei)} ETH</strong>. {vaultSendReview.asset === 'ETH' ? `Maximum total: ${ethers.formatEther(vaultSendReview.quote.nativeTotalWei)} ETH.` : `Total: ${vaultSendReview.amount} USDC + up to ${ethers.formatEther(vaultSendReview.quote.maxFeeWei)} ETH.`} Actual mined fee can be lower; no fee sponsorship is assumed.</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={handleConfirmVaultSend}
                    disabled={isVaultSendPending || !vaultSendReview.quote.sufficient}
                    className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg"
                  >
                    {isVaultSendPending ? 'Signing / confirming…' : 'Confirm and sign transfer'}
                  </button>
                  <button
                    onClick={() => setVaultSendReview(null)}
                    disabled={isVaultSendPending}
                    className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs rounded-lg"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {txHash && <p className="text-xs text-slate-400 break-all">Last transaction: {txHash}</p>}
          </>
        )}
      </div>

      {!startupSelection && <>
      {/* Cross-Chain Bridge (Wormhole Protocol) Section */}
      <div className="pt-6 border-t border-slate-800 space-y-5 bg-gradient-to-br from-slate-950/80 to-indigo-950/20 p-5 rounded-xl border border-indigo-900/30">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2.5">
            <div className="p-1.5 bg-indigo-500/20 rounded-lg text-indigo-400 border border-indigo-500/30">
              <Globe2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <span>Wormhole Cross-Chain Bridge</span>
                <span className="text-[10px] bg-indigo-500/20 text-indigo-300 font-mono px-2 py-0.5 rounded-full border border-indigo-500/30">
                  L2 Interoperability
                </span>
              </h3>
              <p className="text-xs text-slate-400">Route assets between Ethereum L1 and low-fee Layer 2 networks</p>
            </div>
          </div>
        </div>

        {/* Source & Destination Chain Selectors */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Source Network</label>
            <select
              value={sourceChain}
              onChange={(e) => setSourceChain(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
            >
              {SUPPORTED_WORMHOLE_CHAINS.map((c) => (
                <option key={c.id} value={c.id} disabled={c.id === targetChain}>
                  {c.icon} {c.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Target Destination Network</label>
            <select
              value={targetChain}
              onChange={(e) => setTargetChain(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
            >
              {SUPPORTED_WORMHOLE_CHAINS.map((c) => (
                <option key={c.id} value={c.id} disabled={c.id === sourceChain}>
                  {c.icon} {c.name} (Low Fee)
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Bridge Amount & Asset Input */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-medium text-slate-400 mb-1">Bridge Amount</label>
            <div className="relative">
              <input
                type="number"
                step="0.001"
                min="0"
                value={bridgeAmount}
                onChange={(e) => setBridgeAmount(e.target.value)}
                placeholder="Amount to bridge..."
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500 font-mono"
              />
              <span className="absolute right-3 top-2 text-xs text-slate-500 font-mono">{bridgeToken}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-400 mb-1">Token</label>
            <select
              value={bridgeToken}
              onChange={(e) => setBridgeToken(e.target.value)}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-indigo-500"
            >
              <option value="ETH">ETH (Native)</option>
              <option value="USDC">USDC (Stable)</option>
              <option value="WBTC">WBTC</option>
            </select>
          </div>
        </div>

        {/* Wormhole Route & Fee Breakdown Card */}
        {bridgeQuote && (
          <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs text-slate-300">
            <div className="flex justify-between items-center pb-2 border-b border-slate-800/80">
              <span className="text-slate-400 font-medium">Route Path</span>
              <span className="font-semibold text-white flex items-center gap-1.5">
                <span>{bridgeQuote.sourceChain.name}</span>
                <ArrowRight className="w-3.5 h-3.5 text-indigo-400" />
                <span>{bridgeQuote.targetChain.name}</span>
              </span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-slate-400">Estimated L2 Finality Time</span>
              <span className="font-mono text-emerald-400">{bridgeQuote.estimatedArrival}</span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-slate-400">Estimated Relayer Gas</span>
              <span className="font-mono text-slate-200">~${bridgeQuote.relayerFeeUsd.toFixed(2)} USD</span>
            </div>

            <div className="flex justify-between items-center">
              <span className="text-slate-400">Destination Recipient</span>
              <span className="font-mono text-slate-300 truncate max-w-[200px]">
                {selectedVault?.address || connectedAccount || 'Select or connect account'}
              </span>
            </div>
          </div>
        )}

        {/* Bridge Action Button */}
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <button
            onClick={handleInitiateWormholeBridge}
            disabled={isBridging || !bridgeAmount || parseFloat(bridgeAmount) <= 0}
            className="flex-1 px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-500 hover:to-blue-500 disabled:opacity-40 text-white text-xs font-semibold rounded-lg transition flex items-center justify-center space-x-2 shadow-lg shadow-indigo-600/20"
          >
            {isBridging ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Validating Wormhole Route...</span>
              </>
            ) : (
              <>
                <Zap className="w-4 h-4 text-amber-300" />
                <span>Bridge via Wormhole Portal</span>
                <ExternalLink className="w-3.5 h-3.5 opacity-80" />
              </>
            )}
          </button>

          {bridgeQuote?.portalUrl && (
            <a
              href={bridgeQuote.portalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition flex items-center justify-center space-x-2 border border-slate-700"
            >
              <span>Open Portal UI</span>
              <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
            </a>
          )}
        </div>

        <div className="text-[11px] text-slate-500 flex items-start gap-1.5 pt-1">
          <Info className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
          <span>
            Wormhole uses decentralized guardians to attest cross-chain VAAs (Verified Action Approvals). Once emitted on {SUPPORTED_WORMHOLE_CHAINS.find(c => c.id === sourceChain)?.name || 'the source chain'}, your funds are minted or unlocked on {SUPPORTED_WORMHOLE_CHAINS.find(c => c.id === targetChain)?.name || 'the target chain'}.
          </span>
        </div>
      </div>

      </>}

      {!startupSelection && <>
      {/* Keystore Backup & Recovery Modal */}
      <ConsolidationReview refresh={refreshVaults} verified={[
        ...(syncProof?.isValid && syncProof.recoveredSigner === syncProof.expectedAddress ? [syncProof.recoveredSigner] : []),
        ...(vaultProofSignature ? [VAULT_PROOF_SIGNER] : [])
      ]} />
      <KeystoreBackupModal
        isOpen={showBackupModal}
        onClose={() => setShowBackupModal(false)}
        vaults={vaults}
        selectedVaultId={selectedVaultId}
        onVaultImported={async () => {
          await refreshVaults();
          setSuccessMessage('Keystore imported successfully! Vault list updated.');
        }}
      />
      </>}
    </div>
  );
};
