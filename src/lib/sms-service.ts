import crypto from 'crypto';
let twilio: any = null;
try {
  twilio = require('twilio');
} catch {}

const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const fromPhone = process.env.TWILIO_PHONE_NUMBER;
const isSmsEnabled = process.env.SMS_ENABLED === 'true';

let client: any = null;
if (accountSid && authToken && twilio) {
  client = twilio(accountSid, authToken);
}

export interface OtpVerificationResult {
  success: boolean;
  message: string;
}

/**
 * Sends a 6-digit OTP code to a verified phone number.
 */
export async function sendSmsOtp(phoneNumber: string, code: string): Promise<boolean> {
  if (!isSmsEnabled || !client) {
    console.warn('[SMS-SERVICE] SMS is disabled or Twilio not configured. Code:', code);
    return false;
  }

  try {
    await client.messages.create({
      body: `Your Unified Finance Hub verification code is: ${code}. This code expires in 10 minutes.`,
      from: fromPhone,
      to: phoneNumber
    });
    return true;
  } catch (error) {
    console.error('[SMS-SERVICE] Failed to send SMS OTP:', error);
    return false;
  }
}

/**
 * Verifies if a phone number is valid and in E.164 format.
 */
export function isValidPhoneNumber(phoneNumber: string): boolean {
  return /^\+[1-9]\d{1,14}$/.test(phoneNumber);
}

/**
 * Generates a cryptographically secure 6-digit numeric OTP.
 */
export function generateOtpCode(): string {
  return crypto.randomInt(100000, 1000000).toString();
}
