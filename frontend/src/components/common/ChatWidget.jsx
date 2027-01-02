import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { chatApi } from '../../lib/api';
import './ChatWidget.css';

const ROLE_LABELS = {
  PUBLIC: 'Khách vãng lai',
  GUEST: 'Khách hàng (GUEST)',
  STAFF: 'Nhân viên (STAFF)',
  RECEPTION: 'Lễ tân (RECEPTION)',
  BILLING: 'Kế toán (BILLING)',
  ADMIN: 'Quản trị viên (ADMIN)',
};

const MODE_LABELS = {
  gemini: 'Gemini AI · Dữ liệu HMS xác thực',
  grounded_fallback: 'Dữ liệu HMS trực tiếp',
  guard: 'Kiểm soát quyền & an toàn HMS',
};

const DEFAULT_WELCOME = {
  id: 'welcome',
  role: 'assistant',
  content:
    'Xin chào! Mình là Trợ lý HMS. Mình tra cứu trực tiếp dữ liệu phòng trống, giá phòng, dịch vụ, chính sách đặt cọc/hủy phòng, cũng như đơn đặt phòng/folio cá nhân và báo cáo quản trị theo đúng quyền tài khoản của bạn.',
  mode: 'grounded_fallback',
  sources: [{ type: 'policy', name: 'Hệ thống HMS', reference: 'Dữ liệu thực & RBAC' }],
};

export default function ChatWidget() {
  const { token, user } = useAuth();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([DEFAULT_WELCOME]);
  const [status, setStatus] = useState({
    gemini_configured: false,
    gemini_model: 'gemini-2.5-flash',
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
          gemini_configured: Boolean(res.data.gemini_configured),
          gemini_model: res.data.gemini_model || prev.gemini_model,
          role_scope: res.data.role_scope || 'PUBLIC',
          suggestions: Array.isArray(res.data.suggestions) && res.data.suggestions.length > 0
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
          suggestions: Array.isArray(data.suggestions) && data.suggestions.length > 0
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
        className="hms-chat-fab"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-label={open ? 'Đóng Trợ lý HMS' : 'Mở Trợ lý HMS'}
      >
        <span className="hms-chat-fab-dot" aria-hidden="true" />
        <span>{open ? 'Đóng trợ lý' : 'Trợ lý HMS'}</span>
      </button>

      {open && (
        <aside className="hms-chat-panel" role="dialog" aria-label="Trợ lý Chatbot HMS">
          <header className="hms-chat-header">
            <div className="hms-chat-title-wrap">
              <h2 className="hms-chat-title">Trợ lý AI · HMS Hotel</h2>
              <div className="hms-chat-badges">
                <span className="hms-chat-badge">Quyền: {roleLabel}</span>
                <span className="hms-chat-badge hms-chat-badge--engine">
                  {status.gemini_configured ? `Gemini (${status.gemini_model})` : 'Dữ liệu HMS trực tiếp'}
                </span>
              </div>
            </div>
            <div className="hms-chat-header-actions">
              <button
                type="button"
                className="hms-chat-icon-btn"
                onClick={handleReset}
                title="Làm mới cuộc trò chuyện"
              >
                Mới
              </button>
              <button
                type="button"
                className="hms-chat-icon-btn"
                onClick={() => setOpen(false)}
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>
          </header>

          <div className="hms-chat-messages" aria-live="polite">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`hms-chat-msg hms-chat-msg--${msg.role} ${
                  msg.mode === 'guard' ? 'hms-chat-msg--guard' : ''
                }`}
              >
                <div className="hms-chat-bubble">{msg.content}</div>
                {msg.role === 'assistant' && (
                  <div className="hms-chat-meta">
                    {msg.mode && (
                      <span className="hms-chat-mode-tag">
                        {MODE_LABELS[msg.mode] || msg.mode}
                      </span>
                    )}
                    {Array.isArray(msg.sources) && msg.sources.length > 0 && (
                      <div className="hms-chat-sources">
                        {msg.sources.map((src, idx) => (
                          <span key={`${msg.id}-src-${idx}`} className="hms-chat-source-chip">
                            Nguồn: {src.name} ({src.reference})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="hms-chat-msg hms-chat-msg--assistant">
                <div className="hms-chat-bubble">Đang tra cứu dữ liệu HMS...</div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {status.suggestions.length > 0 && (
            <div className="hms-chat-suggestions" aria-label="Câu hỏi gợi ý">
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
            >
              Gửi
            </button>
          </form>
        </aside>
      )}
    </>
  );
}
