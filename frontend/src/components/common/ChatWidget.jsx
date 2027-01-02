import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { chatApi } from '../../lib/api';
import './ChatWidget.css';

const ROLE_LABELS = {
  PUBLIC: 'Khách vãng lai',
  GUEST: 'Khách hàng',
  STAFF: 'Nhân viên',
  RECEPTION: 'Lễ tân',
  BILLING: 'Kế toán',
  ADMIN: 'Quản trị viên',
};

const DEFAULT_WELCOME = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Xin chào! Mình là **Trợ lý HMS Hotel**.\nMình hỗ trợ tra cứu phòng trống, bảng giá, dịch vụ, chính sách đặt cọc/hủy phòng, cũng như đơn đặt phòng, folio cá nhân và thống kê khách sạn theo đúng quyền tài khoản của bạn.',
  mode: 'grounded_fallback',
  sources: [{ type: 'policy', name: 'Hệ thống HMS', reference: 'Dữ liệu thực & phân quyền' }],
};

/** Render simple **bold** spans & bullet lines safely via React elements (zero innerHTML). */
function renderInlineBold(text, keyPrefix) {
  const parts = String(text || '').split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={`${keyPrefix}-b-${idx}`}>{part.slice(2, -2)}</strong>;
    }
    return <span key={`${keyPrefix}-t-${idx}`}>{part}</span>;
  });
}

function FormattedMessage({ content }) {
  const lines = String(content || '')
    .split('\n')
    .map((line) => line.trimEnd());

  return (
    <>
      {lines.map((line, idx) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={`sp-${idx}`} style={{ height: 6 }} />;
        }
        const bulletMatch = trimmed.match(/^(?:•|-|\*)\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={`li-${idx}`} className="hms-chat-bubble-bullet">
              <span className="hms-chat-bubble-bullet-dot" aria-hidden="true">•</span>
              <span>{renderInlineBold(bulletMatch[1], `li-${idx}`)}</span>
            </div>
          );
        }
        return (
          <p key={`p-${idx}`} className="hms-chat-bubble-line">
            {renderInlineBold(trimmed, `p-${idx}`)}
          </p>
        );
      })}
    </>
  );
}

function SparkleIcon({ size = 16 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2zm7 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1 1-3z" />
    </svg>
  );
}

function SendIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M22 2L11 13" />
      <path d="M22 2L15 22L11 13L2 9L22 2Z" />
    </svg>
  );
}

function RefreshIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
      <path d="M3 3v5h5" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

function SourceIcon({ isGuard }) {
  if (isGuard) {
    return (
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    );
  }
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse cx="12" cy="5" rx="8" ry="3" />
      <path d="M4 5v6c0 1.66 3.58 3 8 3s8-1.34 8-3V5" />
      <path d="M4 11v6c0 1.66 3.58 3 8 3s8-1.34 8-3v-6" />
    </svg>
  );
}

export default function ChatWidget() {
  const { token, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([DEFAULT_WELCOME]);
  const [status, setStatus] = useState({
    role_scope: 'PUBLIC',
    suggestions: [
      'Bảng giá các loại phòng hiện có?',
      'Ngày mai còn phòng trống cho 2 người không?',
      'Chính sách đặt cọc 30% và hủy phòng thế nào?',
      'Khách sạn có những dịch vụ gì?',
    ],
  });

  const endRef = useRef(null);
  const sessionKey = `${token || 'anon'}:${user?.user_id || ''}`;

  useEffect(() => {
    let active = true;
    chatApi
      .getStatus()
      .then((res) => {
        if (!active || !res?.data) return;
        setStatus((prev) => ({
          ...prev,
          role_scope: res.data.role_scope || 'PUBLIC',
          suggestions:
            Array.isArray(res.data.suggestions) && res.data.suggestions.length > 0
              ? res.data.suggestions
              : prev.suggestions,
        }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [sessionKey]);

  useEffect(() => {
    if (open && endRef.current) {
      endRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, open, loading]);

  const sendQuestion = async (rawText) => {
    const text = String(rawText || '').trim();
    if (!text || loading) return;

    const userMsg = { id: `u-${Date.now()}`, role: 'user', content: text };
    const historyPayload = messages
      .filter((m) => m.id !== 'welcome' && (m.role === 'user' || m.role === 'assistant'))
      .slice(-6)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 600) }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await chatApi.sendMessage({
        message: text,
        history: historyPayload,
      });
      const data = res.data || {};
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: data.answer || 'Hệ thống không có thông tin phù hợp.',
          mode: data.mode || 'grounded_fallback',
          intent: data.intent || '',
          sources: Array.isArray(data.sources) ? data.sources : [],
        },
      ]);
      if (data.role_scope || Array.isArray(data.suggestions)) {
        setStatus((prev) => ({
          ...prev,
          role_scope: data.role_scope || prev.role_scope,
          suggestions:
            Array.isArray(data.suggestions) && data.suggestions.length > 0
              ? data.suggestions
              : prev.suggestions,
        }));
      }
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: err?.message || 'Không thể kết nối tới Trợ lý HMS lúc này. Vui lòng thử lại.',
          mode: 'guard',
          sources: [{ type: 'policy', name: 'Trạng thái kết nối', reference: 'HMS Chat API' }],
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendQuestion(input);
  };

  const handleReset = () => {
    setMessages([DEFAULT_WELCOME]);
  };

  const roleLabel = ROLE_LABELS[status.role_scope] || status.role_scope;

  return (
    <>
      <button
        type="button"
        className={`hms-chat-fab ${open ? 'hms-chat-fab--open' : ''}`}
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Đóng Trợ lý HMS' : 'Mở Trợ lý HMS'}
      >
        {open ? (
          <CloseIcon />
        ) : (
          <>
            <span className="hms-chat-fab-icon" aria-hidden="true">
              <SparkleIcon size={15} />
            </span>
            <span>Trợ lý HMS</span>
          </>
        )}
      </button>

      {open && (
        <aside className="hms-chat-panel" role="dialog" aria-label="Trợ lý Chatbot HMS">
          <header className="hms-chat-header">
            <div className="hms-chat-brand">
              <div className="hms-chat-avatar" aria-hidden="true">
                <SparkleIcon size={19} />
              </div>
              <div className="hms-chat-title-wrap">
                <h2 className="hms-chat-title">Trợ lý HMS Concierge</h2>
                <span className="hms-chat-subtitle">
                  <span className="hms-chat-status-dot" aria-hidden="true" />
                  Trực tuyến · {roleLabel}
                </span>
              </div>
            </div>
            <div className="hms-chat-header-actions">
              <button
                type="button"
                className="hms-chat-icon-btn"
                onClick={handleReset}
                title="Bắt đầu hội thoại mới"
                aria-label="Bắt đầu hội thoại mới"
              >
                <RefreshIcon />
              </button>
              <button
                type="button"
                className="hms-chat-icon-btn"
                onClick={() => setOpen(false)}
                title="Đóng"
                aria-label="Đóng"
              >
                <CloseIcon />
              </button>
            </div>
          </header>

          <div className="hms-chat-messages" aria-live="polite">
            {messages.map((msg) => {
              const isGuard = msg.mode === 'guard';
              return (
                <div
                  key={msg.id}
                  className={`hms-chat-msg hms-chat-msg--${msg.role} ${
                    isGuard ? 'hms-chat-msg--guard' : ''
                  }`}
                >
                  <div className="hms-chat-bubble">
                    <FormattedMessage content={msg.content} />
                  </div>
                  {msg.role === 'assistant' && Array.isArray(msg.sources) && msg.sources.length > 0 && (
                    <div className="hms-chat-sources">
                      {msg.sources.map((src, idx) => (
                        <span key={`${msg.id}-src-${idx}`} className="hms-chat-source-chip">
                          <SourceIcon isGuard={isGuard} />
                          <span>
                            {src.name} · {src.reference}
                          </span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            {loading && (
              <div className="hms-chat-msg hms-chat-msg--assistant">
                <div className="hms-chat-bubble hms-chat-typing" aria-label="Đang trả lời">
                  <span />
                  <span />
                  <span />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {status.suggestions.length > 0 && (
            <div className="hms-chat-suggestions-wrap" aria-label="Câu hỏi gợi ý">
              <div className="hms-chat-suggestions-label">Gợi ý nhanh</div>
              <div className="hms-chat-suggestions">
                {status.suggestions.map((q) => (
                  <button
                    key={q}
                    type="button"
                    className="hms-chat-suggestion-btn"
                    disabled={loading}
                    onClick={() => sendQuestion(q)}
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form className="hms-chat-form" onSubmit={handleSubmit}>
            <input
              type="text"
              className="hms-chat-input"
              maxLength={600}
              placeholder="Hỏi về phòng trống, giá, cọc, đơn của bạn..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              disabled={loading}
              aria-label="Nhập câu hỏi cho Trợ lý HMS"
            />
            <button
              type="submit"
              className="hms-chat-send"
              disabled={loading || !input.trim()}
              aria-label="Gửi câu hỏi"
              title="Gửi"
            >
              <SendIcon />
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
