import { Router } from 'express';

export const developerRouter = Router();

developerRouter.get('/status', (_req, res) => {
  return res.json({
    process: 'RUNNING',
    environment: process.env.NODE_ENV || 'unknown',
    uptimeSeconds: Math.floor(process.uptime()),
    serviceHealthVerified: false,
    providerConnectivityVerified: false,
    message: 'Process uptime is local runtime telemetry, not proof of exchange, banking, custody, or settlement connectivity.'
  });
});

developerRouter.post('/webhook-test', (_req, res) => {
  return res.status(501).json({
    success: false,
    delivered: false,
    error: 'REAL_WEBHOOK_ENDPOINT_REQUIRED',
    message: 'A webhook test must be sent to the registered customer endpoint with the configured signing secret. No delivery was attempted or asserted.'
  });
});
