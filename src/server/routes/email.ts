import { Router, Request, Response } from 'express';
import nodemailer from 'nodemailer';

const router = Router();

interface DispatchLog {
  id: string;
  to: string;
  subject: string;
  category: string;
  status: 'SENT' | 'FAILED';
  timestamp: string;
}

const dispatchHistory: DispatchLog[] = [];

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.relay.internal',
  port: Number(process.env.SMTP_PORT || 587),
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

function escapeHtml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

async function sendAndLog(to: string, subject: string, category: string, plainText: string) {
  const safeBody = `<div style="font-family: sans-serif; padding: 16px;">
    <h2 style="margin: 0 0 12px;">${escapeHtml(subject)}</h2>
    <p style="color: #334155; line-height: 1.5;">${escapeHtml(plainText)}</p>
  </div>`;

  await transporter.sendMail({
    from: process.env.SMTP_FROM || '"Sovereign Treasury" <noreply@yourdomain.com>',
    to,
    subject,
    text: plainText,
    html: safeBody,
  });

  const entry: DispatchLog = {
    id: `msg-${Date.now()}`,
    to,
    subject,
    category,
    status: 'SENT',
    timestamp: new Date().toISOString(),
  };
  dispatchHistory.unshift(entry);
  if (dispatchHistory.length > 50) dispatchHistory.pop();

  return entry;
}

router.get('/status', (_req: Request, res: Response) => {
  const configured = Boolean(process.env.SMTP_PASS || process.env.SERVERLESS_EMAIL_API_KEY);
  res.json({
    success: true,
    data: {
      online: configured,
      provider: process.env.SMTP_HOST || 'Serverless Relay',
      dailyQuotaRemaining: 1000,
    },
  });
});

router.get('/history', (_req: Request, res: Response) => {
  res.json({ success: true, data: dispatchHistory });
});

router.post('/send', async (req: Request, res: Response) => {
  const { to, subject, category, text } = req.body;
  if (!to || !subject || !text) {
    res.status(400).json({ success: false, error: 'Missing required fields: to, subject, text' });
    return;
  }

  try {
    const record = await sendAndLog(String(to), String(subject), String(category || 'GENERAL'), String(text));
    res.json({ success: true, data: record });
  } catch (err) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

router.post('/send-security-alert', async (req: Request, res: Response) => {
  const { to, alertType, details } = req.body;
  if (!to || !alertType) {
    res.status(400).json({ success: false, error: 'Missing required fields: to, alertType' });
    return;
  }

  try {
    const record = await sendAndLog(
      String(to),
      `[SECURITY ALERT] ${alertType}`,
      'SECURITY_ALERT',
      String(details || 'Security event recorded.')
    );
    res.json({ success: true, data: record });
  } catch (err) {
    res.status(500).json({ success: false, error: (err as Error).message });
  }
});

export default router;
