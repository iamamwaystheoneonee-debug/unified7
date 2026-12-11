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

// POST /api/v1/ai/market-intelligence - Live Gemini analysis
aiRouter.post('/market-intelligence', async (req, res) => {
  try {
    const ai = getAI();
    const prompt = `You are a neutral cryptocurrency and blockchain market-education analyst.
Analyze current cryptocurrency market conditions for Bitcoin, Ethereum, Solana, and the macro crypto economy.
Return a clean, valid JSON object matching exactly this interface (without markdown code fences or backticks):
{
  "marketTrend": "BULLISH" | "BEARISH" | "NEUTRAL",
  "fearGreedIndex": number (0-100),
  "confidenceScore": number (0-100),
  "macroSummary": string (2-3 sentences of clear institutional macro market summary),
  "keyDrivers": string[] (3-4 bullet points),
  "whaleActivity": string (1-2 sentences on on-chain whale/custodial wallet movements),
  "riskWarning": string (1 sentence risk assessment),
  "tokenAnalysis": [
    {
      "symbol": "BTC",
      "action": "ACCUMULATE" | "HOLD" | "REDUCE",
      "supportPrice": number,
      "resistancePrice": number,
      "sentimentScore": number (0-100),
      "reasoning": string (1 sentence)
    },
    {
      "symbol": "ETH",
      "action": "ACCUMULATE" | "HOLD" | "REDUCE",
      "supportPrice": number,
      "resistancePrice": number,
      "sentimentScore": number,
      "reasoning": string
    },
    {
      "symbol": "SOL",
      "action": "ACCUMULATE" | "HOLD" | "REDUCE",
      "supportPrice": number,
      "resistancePrice": number,
      "sentimentScore": number,
      "reasoning": string
    }
  ]
}`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
      config: {
        responseMimeType: 'application/json'
      }
    });

    const text = response.text || '';
    const parsed = JSON.parse(text);
    return res.json({
      success: true,
      data: parsed,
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

