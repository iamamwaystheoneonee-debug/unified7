import React, { useState, useEffect, useRef } from 'react';
import { Bot, Send, X, User, Volume2, VolumeX, Mic, MicOff, Trash2, Settings } from 'lucide-react';
import { ChatMessage } from '../types';
import { buildApiUrl } from '../lib/api-client';
import { speakWithAvery, stopAverySpeech, saveAveryMemory, loadAveryMemory } from '../lib/avery-voice-engine';
import { averyAudioEffects } from '../lib/avery-audio-effects';
import { processAveryCommand, type AveryDestination } from '../lib/avery-command-processor';
import AveryHumanAvatar, { AvatarState } from './AveryHumanAvatar';
import AveryVoiceSettingsModal from './AveryVoiceSettingsModal';

interface AiChatAssistantProps {
  account: string;
  onReview: (destination: AveryDestination) => void;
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
  'Review ownership and legal records',
  'What is my total portfolio net worth?',
  'Show me my Bitcoin cold storage proof',
  'Explain my Ethereum master vault balance',
  'What is the status of business operations and revenue?',
  'Explain how DCA reduces market risk'
];

export default function AiChatAssistant({
  isOpen,
  account,
  onReview,
  onClose,
  showToast
}: AiChatAssistantProps) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const saved = loadAveryMemory(account);
    if (saved && saved.length > 0) {
      return saved.map((m, idx) => ({
        id: m.id || `msg-mem-${idx}`,
        role: m.role as 'user' | 'assistant',
        content: m.content,
        timestamp: Date.now()
      }));
    }
    return [
      {
        id: 'msg-init',
        role: 'assistant',
        content:
          'Welcome to UNIFIED7. I am Avery. I can help you find wallet records, review account settings and open a transfer form. Voice input alone cannot authorize a payment.',
        timestamp: Date.now()
      }
    ];
  });

  const [inputValue, setInputValue] = useState('');
  const [review, setReview] = useState<AveryDestination>();
  const [loading, setLoading] = useState(false);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(() => typeof window !== 'undefined' && typeof window.speechSynthesis?.speak === 'function' && typeof SpeechSynthesisUtterance !== 'undefined');
  const [avatarState, setAvatarState] = useState<AvatarState>('idle');
  const [isListening, setIsListening] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<VoiceRecognition | null>(null);

  const activeChat = useRef<AbortController | null>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    saveAveryMemory(messages.map(m => ({ id: m.id, role: m.role, content: m.content })), account);
    if (isOpen) {
      scrollToBottom();
    }
  }, [messages, isOpen, account]);

  useEffect(() => {
    if (!isOpen) {
      setLoading(false);
      setAvatarState('idle');
      setIsListening(false);
    }
    return () => {
      activeChat.current?.abort();
      activeChat.current = null;
      stopAverySpeech();
      recognitionRef.current?.abort();
    };
  }, [isOpen]);

  const clearMemory = () => {
    const initMsg: ChatMessage = {
      id: 'msg-init',
      role: 'assistant',
      content: 'Conversation history reset. How can Avery help you with your portfolio or business today?',
      timestamp: Date.now()
    };
    setReview(undefined);
    setMessages([initMsg]);
    saveAveryMemory([{ id: initMsg.id, role: initMsg.role, content: initMsg.content }], account);
    showToast('Avery chat history reset.', 'info');
  };

  const toggleVoiceMode = () => {
    if (isVoiceEnabled) {
      stopAverySpeech();
      setAvatarState('idle');
      setIsVoiceEnabled(false);
      showToast('Avery female voice speech disabled.', 'info');
    } else {
      if (typeof window.speechSynthesis?.speak !== 'function' || typeof SpeechSynthesisUtterance === 'undefined') {
        setAvatarState('idle');
        showToast('Voice playback is unavailable in this browser. Text chat is still available.', 'info');
        return;
      }
      setIsVoiceEnabled(true);
      showToast('Avery realistic female voice speech enabled.', 'success');
      setAvatarState('talking');
      averyAudioEffects.playResponseChime();
      speakWithAvery('Hello, I am Avery. Voice replies are on.', {
        onStart: () => setAvatarState('talking'),
        onEnd: () => setAvatarState('idle'),
        onError: () => setAvatarState('idle')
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
      setAvatarState('idle');
      return;
    }

    stopAverySpeech();
    averyAudioEffects.playListeningChime();
    const recognition = new RecognitionApi();
    recognitionRef.current = recognition;
    recognition.lang = 'en-US';
    recognition.continuous = false;
    recognition.interimResults = false;

    recognition.onstart = () => {
      setIsListening(true);
      setAvatarState('listening');
      showToast('Listening... Speak your message to Avery.', 'info');
    };

    recognition.onresult = (event) => {
      const heard = event.results[0]?.[0]?.transcript?.trim() ?? '';
      setIsListening(false);
      setAvatarState('thinking');
      if (heard) {
        setInputValue(heard);
        handleSendMessage(heard);
      } else {
        setAvatarState('idle');
      }
    };

    recognition.onerror = (event) => {
      setIsListening(false);
      setAvatarState('idle');
      showToast('Voice input error: ' + (event.error || 'speech failed'), 'error');
    };

    recognition.onend = () => {
      setIsListening(false);
      setAvatarState(state => state === 'listening' ? 'idle' : state);
    };

    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setAvatarState('idle');
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || inputValue).trim();
    if (!query || loading) return;

    stopAverySpeech();
    setAvatarState('thinking');

    const localCommand = processAveryCommand(query);
    setReview(localCommand.actionTab);
    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      role: 'user',
      content: localCommand.actionTab === 'send' ? 'Transfer review requested' : query,
      timestamp: Date.now()
    };

    const newHistory = [...messages, userMsg];
    setMessages(newHistory);
    setInputValue('');


    if (localCommand.handled) {
      const replyText = localCommand.reply;
      setMessages((prev) => [
        ...prev,
        {
          id: `msg-ai-${Date.now()}`,
          role: 'assistant',
          content: replyText,
          timestamp: Date.now()
        }
      ]);

      averyAudioEffects.playResponseChime();

      if (isVoiceEnabled) {
        setAvatarState('talking');
        speakWithAvery(replyText, {
          onStart: () => setAvatarState('talking'),
          onEnd: () => setAvatarState('idle'),
          onError: () => setAvatarState('idle')
        });
      } else {
        setAvatarState('idle');
      }
      return;
    }

    setLoading(true);
    const request = new AbortController();
    activeChat.current = request;
    const timeout = window.setTimeout(() => request.abort(), 45000);
    let failure = 'Avery could not answer. Check your connection and try again.';
    try {
      const url = new URL(buildApiUrl('/api/v1/ai/chat'), window.location.href);
      const headers = new Headers({ 'Content-Type': 'application/json', Accept: 'application/json' });
      // Never send the session bearer to a custom API origin.
      if (url.origin === window.location.origin && url.origin !== 'null') {
        try {
          const token = sessionStorage.getItem('cb_auth_jwt_token');
          if (token) headers.set('Authorization', 'Bearer ' + token);
        } catch { /* Cookie authentication remains available. */ }
      }
      const res = await fetch(url.href, {
        method: 'POST',
        headers,
        signal: request.signal,
        redirect: 'error',
        credentials: 'include',
        body: JSON.stringify({
          message: query,
          history: []
        })
      });

      if (res.status === 401) failure = 'Sign in again to chat with Avery.';
      if (res.status === 403) failure = 'Your current session does not have access to Avery chat.';
      const data = await res.json();
      if (activeChat.current !== request) return;
      if (request.signal.aborted) throw new Error('CHAT_TIMEOUT');
      if (data?.error === 'MFA_REQUIRED') failure = 'Complete multifactor verification to chat with Avery.';
      if (data?.error === 'AI_NOT_CONFIGURED') failure = 'Avery chat is not configured on this server.';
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

      averyAudioEffects.playResponseChime();

      if (isVoiceEnabled) {
        setAvatarState('talking');
        speakWithAvery(replyText, {
          onStart: () => setAvatarState('talking'),
          onEnd: () => setAvatarState('idle'),
          onError: () => setAvatarState('idle')
        });
      } else {
        setAvatarState('idle');
      }
    } catch {
      if (activeChat.current !== request) return;
      setInputValue(current => current || query);
      setAvatarState('idle');
      showToast(request.signal.aborted ? 'Avery timed out. Your message is ready to retry.' : failure, 'error');
    } finally {
      window.clearTimeout(timeout);
      if (activeChat.current === request) {
        activeChat.current = null;
        setLoading(false);
      }
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-2xs transition-opacity">
      <div className="bg-white w-full max-w-lg h-full shadow-2xl flex flex-col border-l border-gray-200">
        {/* Header with Interactive Human Avatar Face */}
        <div className="p-4 border-b border-gray-100 flex items-center justify-between bg-slate-900 text-white">
          <div className="flex items-center gap-3">
            <AveryHumanAvatar state={avatarState} size="sm" />
            <div>
              <h3 className="font-bold text-white text-sm flex items-center gap-1.5">
                Avery AI
                <span className="text-2xs font-semibold px-2 py-0.5 rounded-full bg-indigo-500/30 text-indigo-300 border border-indigo-500/40">
                  Central AI Controller
                </span>
              </h3>
              <p className="text-xs text-slate-400">Finances, Crypto, Investments & Business Intelligence</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsSettingsOpen(true)}
              title="Avery Voice Settings"
              className="p-2 text-slate-400 hover:text-indigo-300 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={clearMemory}
              title="Reset conversation history"
              className="p-2 text-slate-400 hover:text-rose-400 hover:bg-slate-800 rounded-lg cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={toggleVoiceMode}
              title={isVoiceEnabled ? 'Mute Avery female voice' : 'Enable Avery female voice'}
              className={`p-2 rounded-lg cursor-pointer transition-colors ${
                isVoiceEnabled
                  ? 'bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 hover:bg-indigo-600/50'
                  : 'bg-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              {isVoiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg cursor-pointer"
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
                <span className="text-gray-500 text-xs ml-1">Avery is processing intelligence...</span>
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
          {review && (
            <button type="button" className="mb-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm text-white"
              onClick={() => { stopAverySpeech(); setReview(undefined); onClose(); onReview(review); }}>
              {{profile:'Open profile and legal records',wallet:'Review wallet',dashboard:'Review dashboard',send:'Open transfer form'}[review]}
            </button>
          )}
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
              placeholder={isListening ? 'Listening for your voice...' : 'Ask Avery about portfolio, BTC proofs, ETH vaults, or business...'}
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
            <span>Avery Central Controller</span>
            <span>•</span>
            <span>Finances, Crypto & Business Awareness</span>
          </div>
        </div>
      </div>

      {/* Voice Settings Modal */}
      <AveryVoiceSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        showToast={showToast}
      />
    </div>
  );
}
