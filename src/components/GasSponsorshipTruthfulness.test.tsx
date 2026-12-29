import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import LiveMarketTickerBar from './LiveMarketTickerBar';
import SendReceiveModal from './SendReceiveModal';
import { calculateAutomatedGas } from '../lib/token-network-gas';

const renderSend = () => renderToStaticMarkup(<SendReceiveModal coins={[]} holdings={[{symbol:'ETH', amount:100, avgBuyPrice:1}]} isOpen={true} onClose={() => {}} initialSymbol="USDC" onExecuteTransaction={() => false} />);

describe('gas fee truthfulness', () => {
  it('does not invent a native balance when none is supplied', () => {
    const result = calculateAutomatedGas('USDC');
    expect(result.userGasBalance).toBeNull();
    expect(result.hasSufficientGas).toBe(false);
  });
  it('treats an invalid supplied balance as unknown and a known zero as insufficient', () => {
    for (const value of [NaN, Infinity, -1]) {
      const result = calculateAutomatedGas('USDC', {ETH: value});
      expect(result.userGasBalance).toBeNull();
      expect(result.hasSufficientGas).toBe(false);
    }
    const result = calculateAutomatedGas('USDC', {ETH:0});
    expect(result.userGasBalance).toBe(0);
    expect(result.hasSufficientGas).toBe(false);
  });
  it('retains an estimate with sufficient supplied native balance, not spending authority', () => {
    const result = calculateAutomatedGas('USDC', {ETH: 1});
    expect(result.gasFeeCrypto).toBeGreaterThan(0);
    expect(result.hasSufficientGas).toBe(true);
  });
  it('labels the static modal fee an estimate and does not infer a gas payer from symbol holdings', () => {
    const html = renderSend();
    expect(html).toContain('Estimated network fee');
    expect(html).toContain('Gas sponsorship not verified');
    expect(html).toContain('Native gas balance unverified');
    expect(html).not.toContain('100% Sponsored');
    expect(html).not.toContain('(0 Fee)');
  });
  it('does not present an unverified sponsored zero-gas status in the application ticker', () => {
    const html = renderToStaticMarkup(<LiveMarketTickerBar />);
    expect(html).toContain('Gas sponsorship not verified');
    expect(html).not.toContain('$0 Gas');
    expect(html).not.toContain('0.00 Gwei');
  });
  it('does not present hardcoded prices or interbank status as live', () => {
    const html = renderToStaticMarkup(<LiveMarketTickerBar />);
    expect(html).toContain('Market quotes unavailable');
    expect(html).toContain('Interbank clearing status unverified');
    expect(html).not.toContain('Live Tickers');
    expect(html).not.toContain('$64,200.00');
    expect(html).not.toContain('Clearing Active');
  });
});
