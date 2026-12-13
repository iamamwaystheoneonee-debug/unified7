import React, { useState, useEffect, useRef } from 'react';
import { Bot, Send, X, Sparkles, User, Volume2, VolumeX, Mic, MicOff } from 'lucide-react';
import { ChatMessage } from '../types';
import { buildApiUrl } from '../lib/api-client';
import { speakWithAvery, stopAverySpeech } from '../lib/avery-voice-engine';

interface AiChatAssistantProps {
  isOpen: boolean;
  onClose: () => void;
  showToast: (msg: string, type: 'success' | 'info' | 'error') => void;
}

interface VoiceRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

const SUGGESTED_PROMPTS = [
  'Explain the difference between a market order and a limit order',
  'How does Dollar-Cost Averaging (DCA) reduce risk?',
  'What questions should I ask before using a staking service?',
  'Explain how Layer 2 networks relate to Ethereum',
  'What are common risks of holding stablecoins?'
];

export default function AiChatAssistant({
  isOpen,
  onClose,
  showToast
}: AiChatAssistantProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'msg-init',
      role: 'assistant',
      content:
        'Welcome to UNIFIED7 Intelligence. I am Avery, your AI copilot. I can help explain blockchain concepts, market terminology, and portfolio risk. Responses are informational, not financial advice.',
      timestamp: Date.now()
    }
  ]);

  const [inputValue, setInputValue] = useState('');
  const [loading, setLoading] = useState(false);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<VoiceRecognition | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    if (isOpen) {
      scrollToBottom();
    } else {
      stopAverySpeech();
      recognitionRef.current?.abort();
      setIsSpeaking(false);
      setIsListening(false);
    }
    return () => {
      stopAverySpeech();
      recognitionRef.current?.abort();
    };
  }, [messages, isOpen]);

  const toggleVoiceMode = () => {
    if (isVoiceEnabled) {
      stopAverySpeech();
      setIsSpeaking(false);
      setIsVoiceEnabled(false);
      showToast('Avery female voice speech disabled.', 'info');
    } else {
      setIsVoiceEnabled(true);
      showToast('Avery realistic female voice speech enabled.', 'success');
      speakWithAvery('Hello, I am Avery. Voice responses enabled.', {
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false)
      });
    }
  };

  const startVoiceInput = () => {
    const speechWindow = window as Window & {
      SpeechRecognition?: new () => VoiceRecognition;
      webkitSpeechRecognition?: new () => VoiceRecognition;
    };
    const RecognitionApi = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!RecognitionApi) {
      showToast('Browser microphone speech input is unavailable.', 'error');
      return;
    }

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    stopAverySpeech();
    const recognition = new RecognitionApi();
    recognitionRef.current = recognition;
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
      showToast('Listening... Speak your message to Avery.', 'info');
    };

    recognition.onresult = (event) => {
      const heard = event.results[0]?.[0]?.transcript?.trim() ?? '';
      setIsListening(false);
      if (heard) {
        setInputValue(heard);
        handleSendMessage(heard);
      }
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      showToast('Voice input error: ' + (event.error || 'speech failed'), 'error');
    };

    recognition.onend = () => setIsListening(false);

    try {
      recognition.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || inputValue).trim();
    if (!query || loading) return;

    stopAverySpeech();
    setIsSpeaking(false);

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: query,
      timestamp: Date.now()
    };

    const newHistory = [...messages, userMsg];
    setMessages(newHistory);
    setInputValue('');
    setLoading(true);

    try {
      const res = await fetch(buildApiUrl('/api/v1/ai/chat'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          message: query,
          history: newHistory.map((m) => ({ role: m.role, content: m.content }))
        })
      });

      const data = await res.json();
      if (!res.ok || data?.success !== true || typeof data?.reply !== 'string' || !data.reply.trim()) {
        throw new Error('UNIFIED7 Intelligence is not available right now.');
      }

      const replyText = data.reply;
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-ai-${Date.now()}`,
          role: 'assistant',
          content: replyText,
          timestamp: Date.now()
        }
      ]);

      if (isVoiceEnabled) {
        speakWithAvery(replyText, {
          onStart: () => setIsSpeaking(true),
          onEnd: () => setIsSpeaking(false)
        });
      }
    } catch {
      showToast('UNIFIED7 Intelligence is unavailable. No AI response was generated.', 'error');
      const errText = 'UNIFIED7 Intelligence could not answer this message. Please try again later.';
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-err-${Date.now()}`,
          role: 'assistant',
          content: errText,
          timestamp: Date.now()
        }
      ]);
      if (isVoiceEnabled) {
        speakWithAvery(errText, {
          onStart: () => setIsSpeaking(true),
          onEnd: () => setIsSpeaking(false)
        });
      }
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-2xs transition-opacity">
      <div className="bg-white w-full max-w-lg h-full shadow-2xl flex flex-col border-l border-gray-200">
        {/* Header */}
        <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-white">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-blue-50 flex items-center justify-center text-[#0052FF]">
              <Sparkles className={`w-5 h-5 ${isSpeaking ? 'animate-pulse text-indigo-600' : ''}`} />
            </div>
            <div>
              <h3 className="font-bold text-gray-900 text-sm flex items-center gap-1.5">
                Avery Intelligence
                <span className="text-2xs font-semibold px-1.5 py-0.5 rounded-full bg-blue-100 text-[#0052FF]">
                  Female AI Voice
                </span>
              </h3>
              <p className="text-xs text-gray-400">Human-realistic voice & interactive assistance</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleVoiceMode}
              title={isVoiceEnabled ? 'Mute Avery female voice' : 'Enable Avery female voice'}
              className={`p-2 rounded-lg cursor-pointer transition-colors ${
                isVoiceEnabled
                  ? 'bg-blue-50 text-[#0052FF] hover:bg-blue-100'
                  : 'bg-gray-100 text-gray-400 hover:text-gray-700'
              }`}
            >
              {isVoiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Messages scroll area */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-gray-50/40">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {m.role === 'assistant' && (
                <div className="w-8 h-8 rounded-full bg-[#0052FF] text-white flex items-center justify-center text-xs shrink-0 mt-0.5 shadow-2xs">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`p-3.5 rounded-2xl max-w-[85%] text-xs sm:text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#0052FF] text-white rounded-br-xs shadow-2xs'
                    : 'bg-white border border-gray-200/80 text-gray-800 rounded-bl-xs shadow-2xs'
                }`}
              >
                {m.content}
              </div>

              {m.role === 'user' && (
                <div className="w-8 h-8 rounded-full bg-gray-200 text-gray-600 flex items-center justify-center text-xs shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="flex gap-3 justify-start items-center text-xs text-gray-400">
              <div className="w-8 h-8 rounded-full bg-[#0052FF] text-white flex items-center justify-center text-xs shrink-0">
                <Bot className="w-4 h-4" />
              </div>
              <div className="bg-white border border-gray-200 p-3 rounded-2xl rounded-bl-xs shadow-2xs flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-blue-500 animate-bounce" />
                <span className="w-2 h-2 rounded-full bg-blue-500 animate-bounce delay-150" />
                <span className="w-2 h-2 rounded-full bg-blue-500 animate-bounce delay-300" />
                <span className="text-gray-500 text-xs ml-1">Avery is processing response...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Suggested Prompts */}
        <div className="p-3 border-t border-gray-100 bg-white">
          <div className="text-2xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
            Suggested Prompts
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-1 no-scrollbar">
            {SUGGESTED_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                onClick={() => handleSendMessage(prompt)}
                disabled={loading}
                className="whitespace-nowrap px-2.5 py-1 rounded-full bg-gray-100 hover:bg-blue-50 hover:text-[#0052FF] text-gray-600 text-xs font-medium transition-colors cursor-pointer shrink-0 disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Input box */}
        <div className="p-4 border-t border-gray-100 bg-white">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2"
          >
            <button
              type="button"
              onClick={startVoiceInput}
              title={isListening ? 'Listening... click to stop' : 'Talk to Avery with voice'}
              className={`p-2.5 rounded-xl border transition-colors cursor-pointer ${
                isListening
                  ? 'bg-rose-50 text-rose-600 border-rose-200 animate-pulse'
                  : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100'
              }`}
            >
              {isListening ? <Mic className="w-4 h-4 animate-bounce text-rose-600" /> : <MicOff className="w-4 h-4 text-gray-500" />}
            </button>

            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={isListening ? 'Listening for your voice...' : 'Ask Avery about markets, DCA, staking, or app features...'}
              className="flex-1 border border-gray-200 rounded-xl px-3.5 py-2.5 text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-[#0052FF] focus:border-transparent"
            />
            <button
              type="submit"
              disabled={!inputValue.trim() || loading}
              className={`p-2.5 rounded-xl bg-[#0052FF] text-white transition-colors cursor-pointer shrink-0 ${
                !inputValue.trim() || loading ? 'opacity-50 cursor-not-allowed' : 'hover:bg-blue-600'
              }`}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
          <div className="text-2xs text-gray-400 text-center mt-2 flex items-center justify-center gap-1">
            <span>Avery Voice AI</span>
            <span>•</span>
            <span>Natural human female voice engine</span>
          </div>
        </div>
      </div>
    </div>
  );
}
