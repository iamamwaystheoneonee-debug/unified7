import type { Request, Response } from 'express';

/**
 * Payment-return processing stays disabled until provider verification and
 * reconciliation requirements are established and implemented.
 */
export function failClosedPaymentReturnHandler(_req: Request, res: Response) {
  return res.status(503).json({
    error: 'PAYMENT_RETURN_VERIFICATION_NOT_CONFIGURED',
    message: 'Payment-return processing is disabled until provider verification is configured.'
  });
}
