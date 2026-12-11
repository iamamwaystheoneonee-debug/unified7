function parseDetails(details: unknown): Record<string, any> {
  if (typeof details === 'string') {
    try {
      const parsed = JSON.parse(details);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return details && typeof details === 'object' && !Array.isArray(details)
    ? details as Record<string, any>
    : {};
}

export function matchesStripePayoutCorrelation(details: unknown, payoutId: string): boolean {
  const expectedId = String(payoutId || '').trim();
  if (!expectedId) return false;

  const parsed = parseDetails(details);
  const settlement = parsed.settlement && typeof parsed.settlement === 'object'
    ? parsed.settlement
    : {};
  return [
    parsed.payoutId,
    parsed.stripePayoutId,
    settlement.stripePayoutId
  ].some((value) => String(value || '').trim() === expectedId);
}
