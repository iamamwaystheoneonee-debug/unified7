import assert from 'node:assert/strict';
import { AbiCoder, FeeData, Interface, Network } from 'ethers';
import type { TransactionRequest } from 'ethers';
import { ETHEREUM_USDC, prepareEthereumTokenSend, prepareEthereumUsdcSend } from '../src/lib/ethereum-usdc-send';

const from = '0x0000000000000000000000000000000000000001';
const recipient = '0x0000000000000000000000000000000000000002';
const abi = AbiCoder.defaultAbiCoder();
const transfer = new Interface(['function transfer(address,uint256) returns (bool)']);

async function run() {
  let decimals = 6;
  let nativeBalance = 10_000_000n;
  let chainId = 1n;
  const provider = {
    getNetwork: async () => Network.from(chainId),
    getCode: async () => '0x01',
    call: async ({ to, data }: TransactionRequest) => {
      assert.equal(to, ETHEREUM_USDC);
      if (data === '0x313ce567') return abi.encode(['uint8'], [decimals]);
      if (data?.startsWith('0x70a08231')) return abi.encode(['uint256'], [2_000_000n]);
      assert.equal(data, transfer.encodeFunctionData('transfer', [recipient, 1_250_000n]));
      return abi.encode(['bool'], [true]);
    },
    estimateGas: async () => 50_000n,
    getFeeData: async () => new FeeData(null, 100n, 10n),
    getBalance: async () => nativeBalance
  };
  const request = await prepareEthereumUsdcSend(provider, from, recipient, '1.25');
  assert.equal(request.to, ETHEREUM_USDC);
  assert.equal(request.value, 0n);
  assert.equal(request.gasLimit, 50_000n);
  assert.equal(request.chainId, 1n);
  await assert.rejects(prepareEthereumUsdcSend(provider, from, recipient, '1.0000001'), /INVALID_AMOUNT/);
  await assert.rejects(prepareEthereumUsdcSend(provider, from, recipient, '3'), /INSUFFICIENT_USDC/);
  nativeBalance = 1n;
  await assert.rejects(prepareEthereumUsdcSend(provider, from, recipient, '1.25'), /INSUFFICIENT_ETH_FOR_TRANSFER_AND_GAS/);
  decimals = 18;
  await assert.rejects(prepareEthereumUsdcSend(provider, from, recipient, '1.25'), /USDC_DECIMALS_MISMATCH/);
  chainId = 11155111n;
  await assert.rejects(prepareEthereumUsdcSend(provider, from, recipient, '1.25'), /SEND_NETWORK_MISMATCH/);
  const tetherAddress = '0xdAC17F958D2ee523a2206206994597C13D831ec7';
  chainId = 1n;
  nativeBalance = 10_000_000n;
  const tetherProvider = {
    ...provider,
    call: async ({ to, data }: TransactionRequest) => {
      assert.equal(to, tetherAddress);
      if (data === '0x313ce567') return abi.encode(['uint8'], [6]);
      if (data?.startsWith('0x70a08231')) return abi.encode(['uint256'], [2_000_000n]);
      assert.equal(data, transfer.encodeFunctionData('transfer', [recipient, 1_250_000n]));
      return '0x';
    }
  };
  const tether = await prepareEthereumTokenSend(tetherProvider, from, recipient, '1.25', 'USDT');
  assert.equal(tether.to, tetherAddress);
  console.log('Ethereum USDC preflight tests passed.');
}

void run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
