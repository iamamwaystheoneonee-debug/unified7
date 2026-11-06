/**
 * Discord & Telegram Real-Time Notification Bot
 * Dispatches instant push alerts to Discord channels and Telegram chats
 * upon wire transfer settlement, yield sweep, or security event.
 */
import { secretsManager } from './secrets-manager.js';

export interface NotificationPayload {
  title: string;
  message: string;
  severity: 'INFO' | 'SUCCESS' | 'WARNING' | 'CRITICAL';
  metadata?: Record<string, any>;
}

class DiscordTelegramNotifier {
  public async sendAlert(payload: NotificationPayload): Promise<{ discordSent: boolean; telegramSent: boolean }> {
    const discordWebhookUrl = await secretsManager.getSecret('DISCORD_WEBHOOK_URL');
    const telegramBotToken = await secretsManager.getSecret('TELEGRAM_BOT_TOKEN');
    const telegramChatId = await secretsManager.getSecret('TELEGRAM_CHAT_ID');

    let discordSent = false;
    let telegramSent = false;

    // 1. Dispatch Discord Webhook
    if (discordWebhookUrl) {
      try {
        const res = await fetch(discordWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: `**[${payload.severity}] ${payload.title}**\n${payload.message}\n\`\`\`json\n${JSON.stringify(payload.metadata || {}, null, 2)}\n\`\`\``
          })
        });
        discordSent = res.ok;
      } catch (err) {
        console.warn('[Notifier] Discord webhook dispatch failed:', err);
      }
    }

    // 2. Dispatch Telegram Bot Message
    if (telegramBotToken && telegramChatId) {
      try {
        const url = `https://api.telegram.org/bot${telegramBotToken}/sendMessage`;
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: telegramChatId,
            text: `🔔 *[${payload.severity}] ${payload.title}*\n\n${payload.message}`,
            parse_mode: 'Markdown'
          })
        });
        telegramSent = res.ok;
      } catch (err) {
        console.warn('[Notifier] Telegram bot dispatch failed:', err);
      }
    }

    return { discordSent, telegramSent };
  }
}

export const notifier = new DiscordTelegramNotifier();
