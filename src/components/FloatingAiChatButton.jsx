import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUp,
  Check,
  CircleStop,
  Copy,
  ExternalLink,
  Maximize2,
  Mic,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { streamAi } from '../portal/lib/api';
import {
  LANGUAGE_OPTIONS,
  buildPortalAiUrl,
  getDrawerContext,
  resolveDrawerLink,
  saveDrawerHandoff,
} from '../lib/aiDrawer';

const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function renderInlineSegments(text, onNavigateInternal) {
  const tokens = String(text || '').split(/(\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/g);
  return tokens.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <strong key={idx} className="font-bold text-[#0B3B82]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    const linkMatch = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (linkMatch) {
      const label = linkMatch[1];
      const resolved = resolveDrawerLink(linkMatch[2]);
      if (resolved?.type === 'internal') {
        return (
          <Link
            key={idx}
            to={resolved.href}
            onClick={onNavigateInternal}
            className="font-bold text-[#0B3B82] underline decoration-[#16A34A]/60 underline-offset-2 hover:text-[#15803D]"
          >
            {label}
          </Link>
        );
      }
      if (resolved?.type === 'external') {
        return (
          <a
            key={idx}
            href={resolved.href}
            target="_blank"
            rel="noreferrer"
            className="font-bold text-[#0B3B82] underline decoration-[#16A34A]/60 underline-offset-2 hover:text-[#15803D]"
          >
            {label}
          </a>
        );
      }
      return <span key={idx}>{label}</span>;
    }
    return <span key={idx}>{part}</span>;
  });
}

function RichReply({ text, onNavigateInternal }) {
  return (
    <div className="space-y-2 text-[13px] leading-relaxed text-slate-800">
      {String(text || '').split('\n').map((line, i) => {
        if (!line.trim()) return <div key={i} className="h-1" />;
        const headingMatch = line.match(/^#{1,3}\s+(.+)$/);
        if (headingMatch) {
          return (
            <p key={i} className="pt-1 text-xs font-extrabold uppercase tracking-wide text-[#0B3B82]">
              {renderInlineSegments(headingMatch[1], onNavigateInternal)}
            </p>
          );
        }
        const isBullet = /^[-•*]\s/.test(line);
        const cleanLine = isBullet ? line.replace(/^[-•*]\s/, '') : line;
        return (
          <p key={i} className={isBullet ? 'flex items-start gap-2 pl-1' : undefined}>
            {isBullet && <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#16A34A]" />}
            <span>{renderInlineSegments(cleanLine, onNavigateInternal)}</span>
          </p>
        );
      })}
    </div>
  );
}

function ThinkingDots() {
  return (
    <span className="inline-flex items-center gap-1 py-1" aria-label="Naya is thinking">
      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#16A34A] [animation-delay:0ms]" />
      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#16A34A] [animation-delay:150ms]" />
      <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-[#16A34A] [animation-delay:300ms]" />
    </span>
  );
}

export default function FloatingAiChatButton() {
  const location = useLocation();
  const navigate = useNavigate();

  const [isOpen, setIsOpen] = useState(false);
  const [language, setLanguage] = useState('en');
  const [messages, setMessages] = useState([]);
  const [conversationId, setConversationId] = useState(null);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedId, setCopiedId] = useState(null);
  const [mobileViewport, setMobileViewport] = useState(null);

  const scrollRef = useRef(null);
  const panelRef = useRef(null);
  const launcherRef = useRef(null);
  const inputRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    // Focus the panel for keyboard navigation without opening a phone keyboard.
    panelRef.current?.focus({ preventScroll: true });
    const viewport = window.visualViewport;
    const updateViewport = () => {
      if (!window.matchMedia('(max-width: 767px), (pointer: coarse)').matches) {
        setMobileViewport(null);
        return;
      }
      const visibleHeight = viewport?.height ?? window.innerHeight;
      const height = Math.min(600, visibleHeight - 24);
      setMobileViewport({ height, top: (viewport?.offsetTop ?? 0) + visibleHeight - height - 12, bottom: 'auto' });
    };
    updateViewport();
    viewport?.addEventListener('resize', updateViewport);
    viewport?.addEventListener('scroll', updateViewport);
    window.addEventListener('resize', updateViewport);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      viewport?.removeEventListener('resize', updateViewport);
      viewport?.removeEventListener('scroll', updateViewport);
      window.removeEventListener('resize', updateViewport);
      launcherRef.current?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !scrollRef.current) return;
    scrollRef.current.scrollTo({
      top: messages.length ? scrollRef.current.scrollHeight : 0,
      behavior: 'smooth',
    });
  }, [isOpen, messages, sending]);

  useEffect(() => () => abortRef.current?.abort(), []);

  useEffect(() => {
    const field = inputRef.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = `${Math.min(field.scrollHeight, 120)}px`;
  }, [input, isOpen, language]);

  if (location.pathname.startsWith('/ai')) {
    return null;
  }

  const context = getDrawerContext(location.pathname, language);
  const focusMode =
    location.pathname.startsWith('/consult-sexologist') || location.pathname.startsWith('/video-consult')
      ? 'specialist'
      : 'chat';

  const openFullPortal = ({ voice = false } = {}) => {
    abortRef.current?.abort();
    saveDrawerHandoff({ messages, conversationId, language });
    setIsOpen(false);
    navigate(buildPortalAiUrl({ voice, language, conversationId }));
  };

  const resetChat = () => {
    abortRef.current?.abort();
    setSending(false);
    setMessages([]);
    setConversationId(null);
    setInput('');
    panelRef.current?.focus({ preventScroll: true });
  };

  const copyReply = (id, text) => {
    void Promise.resolve(navigator.clipboard?.writeText?.(text)).catch(() => undefined);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const handleSend = async (overrideText) => {
    const query = String(overrideText ?? input).trim();
    if (!query || sending) return;
    if (query.length > 2000) return;

    const userMsg = {
      id: uid(),
      role: 'user',
      content: query,
      createdAt: new Date().toISOString(),
    };
    const assistantId = uid();

    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: 'assistant', content: '', createdAt: new Date().toISOString() },
    ]);
    if (overrideText === undefined) setInput('');
    setSending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const nextId = await streamAi(
        {
          message: query,
          conversationId,
          language,
          mode: 'Naya Care',
          focus: focusMode,
          consent: true,
        },
        (token) => {
          setMessages((prev) =>
            prev.map((item) =>
              item.id === assistantId ? { ...item, content: item.content + token } : item,
            ),
          );
        },
        controller.signal,
        (sources) => {
          setMessages((prev) =>
            prev.map((item) => (item.id === assistantId ? { ...item, sources } : item)),
          );
        },
      );
      if (nextId) setConversationId(nextId);
    } catch {
      if (controller.signal.aborted) {
        setMessages((prev) => prev.filter((item) => !(item.id === assistantId && !item.content)));
        return;
      }
      setMessages((prev) =>
        prev.map((item) =>
          item.id === assistantId
            ? {
                ...item,
                content:
                  'I could not reach Naya right now. Please try again in a moment, or open Full Screen mode.',
              }
            : item,
        ),
      );
    } finally {
      setSending(false);
      abortRef.current = null;
    }
  };

  if (!isOpen) {
    return (
      <aside
        aria-label="Naya AI Chat Assistant"
        className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 z-[60] md:bottom-6 md:right-6 print:hidden"
      >
        <button
          ref={launcherRef}
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open Naya AI quick chat"
          aria-expanded={false}
          title="Ask Naya AI"
          className="group flex items-center gap-2.5 rounded-full border-2 border-emerald-300 bg-gradient-to-br from-emerald-500 to-teal-700 py-2 pl-2 pr-3.5 text-white shadow-[0_10px_28px_rgba(16,185,129,0.38)] transition-all duration-200 hover:scale-105 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0B3B82] active:scale-95 md:pr-4"
        >
          <span className="relative grid h-10 w-10 place-items-center rounded-full bg-white/15">
            <img src="/naya-ai-icon.png" alt="" aria-hidden="true" className="h-8 w-8 object-contain brightness-0 invert" />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-teal-700 bg-emerald-300" />
          </span>
          <span className="hidden text-xs font-extrabold tracking-wide sm:inline">
            Ask Naya AI
          </span>
        </button>
      </aside>
    );
  }

  return (
    <aside
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-label="Naya AI Quick Chat"
      aria-modal="false"
      style={mobileViewport ?? undefined}
      className="fixed inset-x-3 bottom-4 z-[60] flex h-[min(78dvh,600px)] flex-col overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/25 md:inset-x-auto md:bottom-6 md:right-6 md:h-[min(620px,calc(100dvh-5.5rem))] md:w-[410px] print:hidden"
    >
      {/* Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 bg-gradient-to-r from-[#0B3B82] to-[#0E4CA8] px-4 py-3 text-white">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl border border-emerald-300/40 bg-emerald-500/20 text-emerald-300">
            <img src="/naya-ai-icon.png" alt="" aria-hidden="true" className="h-7 w-7 object-contain brightness-0 invert" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h2 className="whitespace-nowrap text-sm font-extrabold tracking-tight">Naya AI</h2>
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300" />
            </div>
            <p className="truncate text-[11px] font-semibold text-emerald-200">
              {context.badge}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => openFullPortal({ voice: true })}
            title="Open Naya Voice Mode"
            className="inline-flex items-center gap-1 rounded-xl border border-emerald-300/40 bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-bold text-emerald-100 transition hover:bg-emerald-500/35"
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Voice</span>
          </button>
          <button
            type="button"
            onClick={() => openFullPortal({ voice: false })}
            title="Open Full Screen"
            aria-label="Open Naya AI in full screen"
            className="rounded-xl p-1.5 text-blue-100 transition hover:bg-white/15 hover:text-white"
          >
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setIsOpen(false)}
            title="Minimize chat"
            aria-label="Close Naya AI quick chat"
            className="rounded-xl p-1.5 text-blue-100 transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Language + Specialists Strip */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-3.5 py-2">
        <div className="inline-flex rounded-xl bg-slate-200/70 p-0.5" role="group" aria-label="Chat language">
          {LANGUAGE_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setLanguage(opt.id)}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
                language === opt.id
                  ? 'bg-white text-[#0B3B82] shadow-2xs'
                  : 'text-slate-600 hover:text-[#0B3B82]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5">
          {messages.length > 0 && (
            <button
              type="button"
              onClick={resetChat}
              title="New conversation"
              aria-label="Start new conversation"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-600 transition hover:bg-slate-200/70 hover:text-[#0B3B82]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>New</span>
            </button>
          )}
          <Link
            to="/consult-sexologist"
            onClick={() => setIsOpen(false)}
            className="text-[11px] font-bold text-[#15803D] hover:underline"
          >
            Find Specialists →
          </Link>
        </div>
      </div>

      {/* Messages Area */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-slate-50/70 px-3.5 py-3.5">
        {messages.length === 0 ? (
          <div className="space-y-3">
            <div className="rounded-2xl border border-emerald-200/80 bg-white p-3.5 shadow-2xs">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#0B3B82]">
                <ShieldCheck className="h-4 w-4 text-[#16A34A]" aria-hidden="true" />
                <span>Quick Private Guidance</span>
              </div>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                Ask any sexual health or specialist doubt right here without leaving this page.
              </p>
            </div>

            <div className="space-y-2">
              <p className="px-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
                Suggested for this page
              </p>
              {context.prompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => void handleSend(prompt)}
                  className="block w-full rounded-2xl border border-slate-200 bg-white px-3.5 py-2.5 text-left text-xs font-semibold text-[#0B3B82] transition hover:border-[#16A34A]/60 hover:bg-emerald-50/40"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                  msg.role === 'user'
                    ? 'rounded-br-sm bg-[#0B3B82] text-[13px] font-medium text-white shadow-xs'
                    : 'rounded-bl-sm border border-slate-200/90 bg-white shadow-2xs'
                }`}
              >
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                ) : msg.content ? (
                  <RichReply text={msg.content} onNavigateInternal={() => setIsOpen(false)} />
                ) : (
                  <ThinkingDots />
                )}

                {msg.role === 'assistant' && Array.isArray(msg.sources) && msg.sources.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-slate-100 pt-2">
                    {msg.sources.map((src, idx) => (
                      <a
                        key={`${src.url}-${idx}`}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50/70 px-2 py-0.5 text-[10px] font-bold text-[#15803D] hover:bg-emerald-100"
                      >
                        <span className="max-w-[180px] truncate">{src.title}</span>
                        <ExternalLink className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                      </a>
                    ))}
                  </div>
                )}
              </div>

              {msg.role === 'assistant' && msg.content && !sending && (
                <div className="mt-1 flex items-center gap-2 px-1 text-[10px] font-semibold text-slate-400">
                  <button
                    type="button"
                    onClick={() => copyReply(msg.id, msg.content)}
                    className="inline-flex items-center gap-1 hover:text-[#0B3B82]"
                  >
                    {copiedId === msg.id ? (
                      <>
                        <Check className="h-3 w-3 text-[#16A34A]" aria-hidden="true" />
                        <span className="text-[#16A34A]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Composer Footer */}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void handleSend();
        }}
        className="shrink-0 border-t border-slate-200 bg-white p-3"
      >
        <div className="flex items-end gap-2 rounded-2xl border border-slate-200 bg-white px-3 py-2 focus-within:border-[#16A34A] focus-within:ring-2 focus-within:ring-[#16A34A]/15">
          <textarea
            ref={inputRef}
            rows={language === 'ta' ? 2 : 1}
            maxLength={2000}
            aria-label="Your message to Naya"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void handleSend();
              }
            }}
            placeholder={
              language === 'ta'
                ? 'நயாவிடம் கேளுங்கள்...'
                : language === 'tanglish'
                  ? 'Unga doubt-a type pannunga...'
                  : 'Ask Naya privately...'
            }
            className="min-h-11 max-h-[120px] min-w-0 flex-1 resize-none border-0 bg-transparent py-2 font-sans text-base leading-6 text-slate-800 placeholder:text-slate-500 focus-visible:outline-none"
          />
          {sending ? (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              aria-label="Stop generating"
              title="Stop generating"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-rose-500 text-white transition hover:bg-rose-600"
            >
              <CircleStop className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Send message"
              title="Send"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#16A34A] text-white transition hover:bg-[#15803D] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-[11px] leading-5 text-slate-500">
          <span>Not medical advice • Emergency: 112</span>
          <button
            type="button"
            onClick={() => openFullPortal({ voice: false })}
            className="font-bold text-[#0B3B82] hover:underline"
          >
            Full Screen ↗
          </button>
        </div>
      </form>
    </aside>
  );
}
