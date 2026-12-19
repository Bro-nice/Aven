import React, { useEffect, useState } from 'react';
import { AlertTriangle, Bot, ExternalLink, Send, UserCheck, X } from 'lucide-react';
import type { CrisisHelpline } from '../lib/types';
import { isSafeExternalUrl } from '../lib/sanitize';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  helpline?: CrisisHelpline | null;
}

interface AiAssistantDrawerProps {
  open: boolean;
  getAuthToken: () => Promise<string>;
  onClose: () => void;
  onConnectHuman: () => void;
  onOpenCrisis: () => void;
}

const STARTER_PROMPTS = [
  'What is the difference between a psychologist and a psychiatrist?',
  'Help me prepare 3 questions for my first therapy session.',
  'Give me a 2-minute grounding exercise for exam panic.',
];

export const AiAssistantDrawer: React.FC<AiAssistantDrawerProps> = ({
  open,
  getAuthToken,
  onClose,
  onConnectHuman,
  onOpenCrisis,
}) => {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text: "Hi! I'm Aven's AI Wellbeing Companion. I'm an AI guide—not a human clinician or therapist—and I can help you understand mental health terms, prepare for appointments, or find the right specialist.",
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const sendPrompt = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || loading) return;

    const nextHistory = [...messages, { role: 'user' as const, text: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);

    try {
      const doPost = async () => {
        const token = await getAuthToken();
        return fetch('/api/ai/assistant', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ message: trimmed, history: nextHistory.slice(-6) }),
        });
      };

      let resp = await doPost();
      if (resp.status === 401) {
        resp = await doPost();
      }
      const data = await resp.json().catch(() => ({}));

      if (!resp.ok && data.error === 'GEMINI_API_KEY_NOT_CONFIGURED') {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: 'The AI companion requires a configured GEMINI_API_KEY in Settings > Secrets. Meanwhile, you can connect directly with a verified human professional anytime.',
            helpline: data.helpline || null,
          },
        ]);
      } else if (!resp.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.message || 'I ran into a temporary connection issue. You can still browse verified professionals right away.',
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            text: data.reply,
            helpline: data.helpline || null,
          },
        ]);
        if (data.crisis?.severity === 'urgent') {
          onOpenCrisis();
        }
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: 'Unable to reach server. Please try again.' },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/40 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-drawer-title"
    >
      <div className="w-full max-w-md bg-white dark:bg-slate-900 h-full border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
        {/* Header with explicit AI Identity & Human Handoff */}
        <div className="p-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-[#2B6BF3] flex items-center justify-center">
                <Bot className="w-5 h-5" />
              </div>
              <div>
                <h2 id="ai-drawer-title" className="text-sm font-bold text-slate-900 dark:text-white">
                  Aven AI Companion
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Automated educational guide · Not a doctor or therapist
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI Companion"
              className="p-2 rounded-full text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onConnectHuman();
            }}
            className="w-full py-2 px-3 rounded-xl bg-[#2B6BF3] hover:bg-blue-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
          >
            <UserCheck className="w-3.5 h-3.5" />
            Talk to a Verified Human Professional
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.map((m, idx) => (
            <div key={idx} className="space-y-2">
              <div
                className={`p-3.5 rounded-2xl text-xs leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#2B6BF3] text-white ml-8'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 mr-6'
                }`}
              >
                {m.text}
              </div>
              {m.helpline && (
                <div className="rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 p-3.5 text-xs space-y-1.5">
                  <p className="font-bold text-rose-800 dark:text-rose-200 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    Immediate Support ({m.helpline.country})
                  </p>
                  <p className="text-rose-900 dark:text-rose-100">
                    {m.helpline.crisisLineName}: <strong className="font-mono-tabular">{m.helpline.crisisNumber}</strong>
                  </p>
                  <p className="text-rose-700 dark:text-rose-300">
                    Emergency: {m.helpline.emergencyNumber} · {m.helpline.textOrChat}
                  </p>
                  {isSafeExternalUrl(m.helpline.verifiedUrl) && (
                    <a
                      href={m.helpline.verifiedUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-rose-700 dark:text-rose-300 hover:underline pt-0.5"
                    >
                      Open Verified Directory <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              )}
            </div>
          ))}
          {loading && (
            <p className="text-xs text-slate-400">Thinking thoughtfully...</p>
          )}
        </div>

        {/* Quick Prompts & Input */}
        <div className="p-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {STARTER_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => sendPrompt(p)}
                className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-700 dark:text-slate-300 hover:bg-blue-50 dark:hover:bg-slate-700 text-left"
              >
                {p}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              aria-label="Ask Aven AI Companion"
              placeholder="Ask a question or prepare for a session..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message to AI companion"
              className="p-2.5 rounded-xl bg-[#2B6BF3] text-white disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
