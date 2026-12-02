import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('Google Pay client payment safety boundary', () => {
  const source = readFileSync(resolve(process.cwd(), 'src/components/GooglePayButton.tsx'), 'utf8');

  it('does not fabricate payment tokens or submit a fallback payment', () => {
    expect(source).not.toContain('test_gpay_sovereign_token');
    expect(source).not.toContain('gpay_sovereign_direct_token_');
    expect(source).not.toContain('Fallback: If Google Pay UI is blocked');
  });

  it('requires a real Google Pay token before submitting', () => {
    expect(source).toContain('paymentData?.paymentMethodData?.tokenizationData?.token');
    expect(source).toContain('Google Pay did not return a payment token');
  });

  it('reports success only after explicit provider confirmation from the server', () => {
    expect(source).toContain('result.success === true && result.providerConfirmed === true');
    expect(source).not.toContain('if (result.success) {');
  });

  it('does not call the success callback twice for one authorization', () => {
    const callbackCalls = source.match(/onSuccess\?\./g) || [];
    expect(callbackCalls).toHaveLength(1);
  });
});
