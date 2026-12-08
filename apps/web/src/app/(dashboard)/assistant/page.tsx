'use client';

import { useEffect, useRef, useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Bot, Send, RefreshCw } from 'lucide-react';
import { apiClient } from '@/lib/api';
import { useBusiness, PageHead, EmptyState } from '@/components/dash/primitives';

type Msg = { role: 'user' | 'assistant'; content: string; model?: string; ok?: boolean };

const QUICK = [
  'What should I improve first?',
  'Explain my business health score',
  'Find my biggest local growth opportunities',
  'Create a 30-day growth plan',
];

export default function AssistantPage() {
  const { business, loading: bizLoading } = useBusiness();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, busy]);

  async function send(text?: string) {
    const q = (text ?? input).trim();
    if (!q || busy) return;
    setInput('');
    const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    const next: Msg[] = [...messages, { role: 'user', content: q }];
    setMessages(next);
    setBusy(true);
    try {
      const r: any = await apiClient.post('/llm/chat', {
        message: q,
        history,
        businessId: business?.id,
      });
      const d = r?.data ?? r;
      if (d?.ok && d.text) {
        setMessages((m) => [...m, { role: 'assistant', content: d.text, model: d.model, ok: true }]);
      } else {
        setMessages((m) => [
          ...m,
          {
            role: 'assistant',
            content: d?.error || 'I could not complete that right now.',
            ok: false,
          },
        ]);
      }
    } catch (e: any) {
      setMessages((m) => [
        ...m,
        {
          role: 'assistant',
          content: e?.response?.data?.message || 'Something went wrong reaching the assistant. Please try again.',
          ok: false,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  if (bizLoading) {
    return <div className="flex h-64 items-center justify-center text-muted-foreground"><RefreshCw className="h-4 w-4 animate-spin" /></div>;
  }

  return (
    <div className="space-y-4">
      <PageHead
        title="AI Growth Assistant"
        sub="Talk naturally. WalkIn AI works from your real workspace data and tells you exactly what to do next."
      />

      {messages.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardContent className="p-5">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Bot size={18} />
                </div>
                <div>
                  <p className="font-semibold">WALKIN AI</p>
                  <p className="text-xs text-muted-foreground">Chief Growth Officer · reads your live data</p>
                </div>
              </div>
              <p className="mt-4 text-sm text-muted-foreground">
                I can help you understand your profile, reviews, competitors, local visibility and growth
                opportunities — grounded in what your business actually has, not generic advice.
                {business ? ` I'm working with "${business.name}".` : ''}
              </p>
              {!business && (
                <div className="mt-4">
                  <EmptyState
                    title="No business in this workspace yet"
                    body="Complete onboarding and connect your Google Business Profile so I have real data to work from."
                  />
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-5">
              <p className="text-sm font-semibold">Quick starts</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {QUICK.map((q) => (
                  <button
                    key={q}
                    onClick={() => send(q)}
                    className="rounded-full border border-input px-3 py-1.5 text-xs font-medium hover:bg-accent/40"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        <Card>
          <CardContent className="p-5">
            <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-2">
              {messages.map((m, i) => (
                <div key={i} className={m.role === 'user' ? 'flex justify-end' : 'flex justify-start'}>
                  <div
                    className={
                      m.role === 'user'
                        ? 'max-w-[75%] rounded-2xl rounded-br-sm bg-primary px-4 py-2.5 text-sm text-primary-foreground'
                        : m.ok
                          ? 'max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-sm bg-muted px-4 py-2.5 text-sm'
                          : 'max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-sm border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-900'
                    }
                  >
                    {m.role === 'assistant' && !m.ok && <p className="mb-1 text-xs font-semibold text-amber-700">Note</p>}
                    {m.content}
                    {m.model && m.ok && <p className="mt-2 text-[11px] text-muted-foreground">via {m.model}</p>}
                  </div>
                </div>
              ))}
              {busy && (
                <div className="flex items-center gap-2 text-sm text-muted-foreground">
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" /> Thinking…
                </div>
              )}
              <div ref={endRef} />
            </div>
            <div className="mt-4 flex gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && send()}
                placeholder="Ask about your business…"
                className="flex-1 rounded-md border border-input px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40"
              />
              <button
                onClick={() => send()}
                disabled={busy || !input.trim()}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                <Send size={15} />
              </button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
