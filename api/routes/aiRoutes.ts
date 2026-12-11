import { Router } from 'express';
import { GoogleGenAI } from '@google/genai';

export const aiRouter = Router();

let aiClient: GoogleGenAI | null = null;
let aiClientKey = '';

function getAI(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    aiClient = null;
    aiClientKey = '';
    throw new Error('GEMINI_API_KEY environment variable is required');
  }
  if (!aiClient || aiClientKey !== key) {
    aiClient = new GoogleGenAI({ apiKey: key });
    aiClientKey = key;
  }
  return aiClient;
}

// No verified live market feed is connected; never ask a language model to invent market measurements.
aiRouter.post('/market-intelligence', (_req, res) => {
  return res.status(503).json({
    success: false,
    error: 'MARKET_DATA_NOT_CONNECTED',
    message: 'Verified market and on-chain data sources are not connected. No market metrics or signals were generated.'
  });
});

// POST /api/v1/ai/chat - Interactive conversation with Gemini Crypto Strategist
aiRouter.post('/chat', async (req, res) => {
  const { message, history } = req.body || {};
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ success: false, error: 'Message is required' });
  }
  if (message.length > 4000) {
    return res.status(413).json({ success: false, error: 'MESSAGE_TOO_LONG' });
  }

  try {
    const ai = getAI();
    const systemPrompt = `You are UNIFIED7 Intelligence, an objective cryptocurrency and blockchain education assistant.
Help users understand blockchain technology, portfolio allocation strategies, market trends, staking yields, risk mitigation, and technical metrics.
Keep answers concise, direct, professional, and accessible. Avoid financial hype or giving direct guarantees; clarify that all crypto trading involves market risk.`;

    const contents: any[] = [];
    if (Array.isArray(history)) {
      for (const h of history.slice(-6)) {
        if (!h || typeof h.content !== 'string' || !h.content.trim()) continue;
        contents.push({
          role: h.role === 'user' ? 'user' : 'model',
          parts: [{ text: h.content.slice(0, 4000) }]
        });
      }
    }
    contents.push({
      role: 'user',
      parts: [{ text: `${systemPrompt}\n\nUser Question: ${message.trim()}` }]
    });

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents,
    });

    const reply = response.text?.trim();
    if (!reply) {
      return res.status(502).json({
        success: false,
        error: 'AI_EMPTY_RESPONSE',
        message: 'UNIFIED7 Intelligence could not provide a verified response.'
      });
    }

    return res.json({
      success: true,
      reply,
      source: 'gemini-2.5-flash'
    });
  } catch {
    const configured = Boolean(process.env.GEMINI_API_KEY?.trim());
    return res.status(configured ? 502 : 503).json({
      success: false,
      error: configured ? 'AI_PROVIDER_UNAVAILABLE' : 'AI_NOT_CONFIGURED',
      message: 'UNIFIED7 Intelligence could not provide a verified response.'
    });
  }
});

