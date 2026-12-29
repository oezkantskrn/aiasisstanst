import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../api';
import type { ChatMessage, ConversationItem, RagCitation } from '../types';
import { IconMic, IconPlus, IconSend, IconSparkles, IconTrash, IconVolume } from '../components/Icons';
import { SafeMarkdown } from '../components/SafeMarkdown';

interface Props {
  onSendToComposer: (text: string) => void;
  providerLabel: string;
  onToast: (type: 'info' | 'success' | 'error', text: string) => void;
}

const QUICK_PROMPTS = [
  'Bu hafta tüm sosyal kanallarımız için 7 günlük içerik takvimi çıkar',
  'Instagram ve TikTok için 5 güçlü video kancası (hook) öner',
  'Marka hafızamızdaki ürün fiyatlarını ve marka tonunu özetle',
  'Yeni kampanya lansmanı için çoklu platform duyuru metni yaz',
];

export function ChatPage({ onSendToComposer, providerLabel, onToast }: Props) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamBuffer, setStreamBuffer] = useState('');
  const [listening, setListening] = useState(false);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<unknown>(null);

  const loadConversations = useCallback(async () => {
    try {
      const res = await apiRequest<{ conversations: ConversationItem[] }>('/api/chat/conversations');
      setConversations(res.conversations);
      if (res.conversations.length > 0) {
        setActiveId((prev) => prev || res.conversations[0].id);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Sohbet geçmişi alınamadı.');
    }
  }, [onToast]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    apiRequest<{ messages: ChatMessage[] }>(`/api/chat/conversations/${activeId}/messages`)
      .then((res) => setMessages(res.messages))
      .catch(() => {});
  }, [activeId]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamBuffer]);

  const createConversation = async (): Promise<string | null> => {
    try {
      const res = await apiRequest<{ conversation: ConversationItem }>('/api/chat/conversations', {
        method: 'POST',
        body: JSON.stringify({ title: 'Yeni Strateji Sohbeti' }),
      });
      setConversations((prev) => [res.conversation, ...prev]);
      setActiveId(res.conversation.id);
      setMessages([]);
      return res.conversation.id;
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Sohbet başlatılamadı.');
      return null;
    }
  };

  const deleteConversation = async (id: string) => {
    try {
      await apiRequest(`/api/chat/conversations/${id}`, { method: 'DELETE' });
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeId === id) {
        const next = conversations.find((c) => c.id !== id);
        setActiveId(next?.id || null);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Sohbet silinemedi.');
    }
  };

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || streaming) return;
    setInput('');

    let convId = activeId;
    if (!convId) {
      convId = await createConversation();
      if (!convId) return;
    }

    setStreaming(true);
    setStreamBuffer('');

    try {
      const res = await fetch(`/api/chat/conversations/${convId}/stream`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ content }),
      });

      if (!res.ok || !res.body) {
        const errText = await res.text();
        throw new Error(errText || 'Yanıt akışı başlatılamadı.');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line) continue;
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const payloadStr = line.slice(5).trim();
            try {
              const payload = JSON.parse(payloadStr) as Record<string, unknown>;
              if (currentEvent === 'user_saved') {
                setMessages((prev) => [
                  ...prev,
                  {
                    id: String(payload.id),
                    role: 'user',
                    content: String(payload.content),
                    provider: 'user',
                    model: '',
                    citations: [],
                    createdAt: String(payload.createdAt),
                  },
                ]);
              } else if (currentEvent === 'token') {
                setStreamBuffer((prev) => prev + String(payload.token || ''));
              } else if (currentEvent === 'done') {
                const msg = payload.message as ChatMessage;
                setMessages((prev) => [...prev, msg]);
                setStreamBuffer('');
                loadConversations();
              } else if (currentEvent === 'error') {
                onToast('error', String(payload.message || 'AI akış hatası.'));
              }
            } catch {
              // ignore malformed chunk
            }
          }
        }
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Mesaj gönderilemedi.');
    } finally {
      setStreaming(false);
      setStreamBuffer('');
    }
  };

  // Web Speech API STT (Turkish voice dictation)
  const toggleListening = () => {
    const w = window as unknown as Record<string, new () => {
      lang: string;
      interimResults: boolean;
      continuous: boolean;
      onresult: (e: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    }>;
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      onToast('error', 'Bu tarayıcı sesli dikteyi (SpeechRecognition) desteklemiyor.');
      return;
    }

    if (listening && recognitionRef.current) {
      (recognitionRef.current as { stop: () => void }).stop();
      setListening(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'tr-TR';
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (e) => {
      const last = e.results[e.results.length - 1]?.[0]?.transcript || '';
      if (last) setInput((prev) => (prev ? `${prev} ${last}` : last));
    };
    rec.onerror = () => {
      setListening(false);
      onToast('error', 'Mikrofon erişimi alınamadı veya ses algılanamadı.');
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  // Web Speech API TTS
  const speakMessage = (msg: ChatMessage) => {
    if (!('speechSynthesis' in window)) {
      onToast('error', 'Tarayıcınız sesli okumayı (TTS) desteklemiyor.');
      return;
    }
    window.speechSynthesis.cancel();
    if (speakingId === msg.id) {
      setSpeakingId(null);
      return;
    }
    const cleanText = msg.content.replace(/[*#>`_]/g, '');
    const utter = new SpeechSynthesisUtterance(cleanText);
    utter.lang = 'tr-TR';
    utter.rate = 1.02;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(msg.id);
    window.speechSynthesis.speak(utter);
  };

  return (
    <div className="page-container fade-in">
      <div className="page-header">
        <div>
          <h1>AI Stratejist & İçerik Asistanı</h1>
          <p className="page-subtitle">
            Çok turlu sohbet, marka belgelerinden kaynaklı yanıtlar (RAG), sesli dikte (STT) ve sesli okuma (TTS). Aktif motor: <strong>{providerLabel}</strong>
          </p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => createConversation()}>
          <IconPlus size={15} /> Yeni Sohbet
        </button>
      </div>

      <div className="chat-layout">
        <div className="chat-sidebar">
          <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Sohbet Geçmişi
          </div>
          {conversations.length === 0 ? (
            <p className="text-xs text-muted">Henüz sohbet yok. İlk sorunuzu sorarak başlayın.</p>
          ) : (
            <div className="list-stack" style={{ gap: 4 }}>
              {conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`conv-item ${activeId === conv.id ? 'active' : ''}`}
                  onClick={() => setActiveId(conv.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === 'Enter' && setActiveId(conv.id)}
                >
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
                    {conv.title}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: 4 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteConversation(conv.id);
                    }}
                    title="Sohbeti Sil"
                  >
                    <IconTrash size={13} />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="chat-main">
          <div className="chat-messages">
            {messages.length === 0 && !streamBuffer && (
              <div className="empty-state" style={{ margin: 'auto' }}>
                <IconSparkles size={26} />
                <h3>Bugün hangi içeriği planlayalım?</h3>
                <p className="text-sm text-muted" style={{ maxWidth: '46ch' }}>
                  Kampanya takvimi, hook fikirleri, platform uyarlaması veya yüklediğiniz marka belgeleriyle ilgili soru sorabilirsiniz.
                </p>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 10 }}>
                  {QUICK_PROMPTS.map((q) => (
                    <button key={q} type="button" className="btn btn-sm" onClick={() => sendMessage(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className={`msg-bubble ${msg.role === 'user' ? 'msg-user' : 'msg-assistant'}`} style={msg.role === 'assistant' ? { whiteSpace: 'normal' } : undefined}>
                {msg.role === 'assistant' ? (
                  <SafeMarkdown content={msg.content} />
                ) : (
                  <div>{msg.content}</div>
                )}
                {msg.role === 'assistant' && msg.citations && msg.citations.length > 0 && (
                  <div className="citation-box">
                    {(msg.citations as RagCitation[]).map((c) => (
                      <span key={c.chunkId} className="badge badge-brand" title={c.snippet}>
                        Kaynak: {c.docTitle}
                      </span>
                    ))}
                  </div>
                )}
                {msg.role === 'assistant' && (
                  <div className="msg-actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '4px 8px', fontSize: 11.5 }}
                      onClick={() => speakMessage(msg)}
                    >
                      <IconVolume size={13} /> {speakingId === msg.id ? 'Durdur' : 'Sesli Oku'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ padding: '4px 8px', fontSize: 11.5 }}
                      onClick={() => onSendToComposer(msg.content)}
                    >
                      <IconSend size={13} /> Taslağa Gönder
                    </button>
                  </div>
                )}
              </div>
            ))}

            {streamBuffer && (
              <div className="msg-bubble msg-assistant" style={{ whiteSpace: 'normal' }}>
                <SafeMarkdown content={streamBuffer} />
                <span className="text-xs text-muted">yazıyor…</span>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          <div className="chat-input-bar">
            <div className="chat-input-row">
              <textarea
                id="chat-input"
                className="textarea"
                rows={2}
                style={{ minHeight: 54, resize: 'none' }}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Bir içerik fikri, strateji sorusu veya marka belgesi sorgusu yazın… (Enter gönderir)"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
              />
              <button
                type="button"
                className={`btn ${listening ? 'btn-accent' : ''}`}
                style={{ height: 54 }}
                onClick={toggleListening}
                title="Sesli Dikte (STT)"
              >
                <IconMic size={16} />
              </button>
              <button
                type="button"
                id="btn-chat-send"
                className="btn btn-primary"
                style={{ height: 54, padding: '0 18px' }}
                disabled={streaming || !input.trim()}
                onClick={() => sendMessage()}
              >
                {streaming ? <span className="spinner" /> : <IconSend size={16} />}
                Gönder
              </button>
            </div>
            <div className="text-xs text-muted">
              Shift+Enter yeni satır · Sesli dikte Türkçe (tr-TR) Web Speech API kullanır.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
