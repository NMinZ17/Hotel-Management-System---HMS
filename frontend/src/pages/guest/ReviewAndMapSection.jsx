import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE = import.meta.env.VITE_API_URL || '';

const SAMPLE_REVIEWS = [
  {
    id: 1,
    author: 'Nguyễn Minh Anh',
    date: '18/12/2026',
    rating: 5,
    comment: 'Phòng sạch sẽ, vị trí trung tâm rất tiện di chuyển. Nhân viên lễ tân hỗ trợ nhiệt tình.',
  },
  {
    id: 2,
    author: 'Trần Quốc Bảo',
    date: '12/12/2026',
    rating: 5,
    comment: 'Check-in nhanh gọn, không gian yên tĩnh, giường êm và đầy đủ tiện nghi cơ bản.',
  },
  {
    id: 3,
    author: 'Lê Thu Hà',
    date: '05/12/2026',
    rating: 4,
    comment: 'Phòng đẹp đúng như ảnh, giá hợp lý so với chất lượng. Sẽ quay lại vào lần công tác tới.',
  },
  {
    id: 4,
    author: 'Phạm Đức Mạnh',
    date: '29/11/2026',
    rating: 5,
    comment: 'Rất hài lòng với trải nghiệm đặt phòng trực tuyến, thông tin rõ ràng và minh bạch.',
  },
];

const formatReviewDate = (isoDate) => {
  if (!isoDate) return '';
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
};

export default function ReviewAndMapSection() {
  const navigate = useNavigate();
  const [reviews, setReviews] = useState(SAMPLE_REVIEWS);
  const [isFallback, setIsFallback] = useState(true);
  const [reviewIdx, setReviewIdx] = useState(0);

  // State cho modal viết đánh giá
  const [showWriteModal, setShowWriteModal] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState({ type: '', text: '' });

  const fetchReviews = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/reviews`);
      if (!res.ok) throw new Error('API lỗi');
      const json = await res.json();
      const rawList = Array.isArray(json) ? json : json?.data || [];

      if (rawList.length > 0) {
        const mapped = rawList.map((r) => ({
          id: r.review_id ?? r.id,
          author: r.author || r.guest_name || r.full_name || 'Khách hàng',
          date: r.date || formatReviewDate(r.created_at),
          rating: Number(r.rating) || 5,
          comment: r.comment || '',
        }));
        setReviews(mapped);
        setReviewIdx(0);
        setIsFallback(false);
      }
    } catch {
      // Chưa nối được backend thì giữ SAMPLE_REVIEWS để UI không bị lỗi
      setIsFallback(true);
    }
  };

  useEffect(() => {
    fetchReviews();
  }, []);

  const current = reviews[reviewIdx] || reviews[0];

  const handlePrev = () => {
    setReviewIdx((prev) => (prev - 1 + reviews.length) % reviews.length);
  };

  const handleNext = () => {
    setReviewIdx((prev) => (prev + 1) % reviews.length);
  };

  const avgRating = (
    reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / Math.max(1, reviews.length)
  ).toFixed(2);

  const openWriteModal = () => {
    setFormMsg({ type: '', text: '' });
    const token = localStorage.getItem('token');
    if (!token) {
      navigate('/login');
      return;
    }
    setShowWriteModal(true);
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    setFormMsg({ type: '', text: '' });

    if (!comment.trim()) {
      setFormMsg({ type: 'error', text: 'Vui lòng nhập nội dung đánh giá.' });
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
      setFormMsg({ type: 'error', text: 'Vui lòng đăng nhập để gửi đánh giá.' });
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/api/reviews`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          rating: Number(rating),
          comment: comment.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Không thể gửi đánh giá.');
      }

      setFormMsg({ type: 'success', text: 'Cảm ơn bạn! Đánh giá đã được ghi nhận.' });
      setComment('');
      setRating(5);
      await fetchReviews();
      setTimeout(() => setShowWriteModal(false), 800);
    } catch (err) {
      setFormMsg({ type: 'error', text: err.message || 'Có lỗi xảy ra khi gửi đánh giá.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ marginTop: 64 }}>
      {/* ========== PHẦN 1: ĐÁNH GIÁ TỪ KHÁCH HÀNG ========== */}
      <section className="review-section">
        <div className="review-left">
          <div className="review-meta">
            <div>
              <strong style={{ fontSize: 15, color: 'var(--hotel-text-heading)' }}>
                {current.author}
              </strong>
              <div style={{ fontSize: 12.5, color: 'var(--hotel-muted)' }}>
                {current.date}
              </div>
            </div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--hotel-text-heading)' }}>
              {current.rating}/5
            </div>
          </div>

          <blockquote className="review-quote">“{current.comment}”</blockquote>

          <div className="review-controls" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="review-arrow-btn" onClick={handlePrev} aria-label="Đánh giá trước">
              ←
            </button>
            <span style={{ fontSize: 13.5, color: 'var(--hotel-muted)' }}>
              {reviewIdx + 1} / {reviews.length}
            </span>
            <button type="button" className="review-arrow-btn" onClick={handleNext} aria-label="Đánh giá sau">
              →
            </button>

            <button
              type="button"
              className="btn-primary-gold"
              style={{ marginLeft: 'auto', height: 36 }}
              onClick={openWriteModal}
            >
              Viết đánh giá
            </button>
          </div>

          {isFallback && (
            <p style={{ fontSize: 12.5, color: 'var(--hotel-muted)', marginTop: 14 }}>
              ⓘ Đang hiển thị dữ liệu minh họa (chưa kết nối được API <code>/api/reviews</code>).
            </p>
          )}
        </div>

        <div className="review-right">
          <div style={{ fontSize: 13, color: 'var(--hotel-muted)', marginBottom: 8 }}>
            Đánh giá trung bình
          </div>
          <div style={{ fontFamily: 'var(--font-serif)', fontSize: 36, fontWeight: 600, color: 'var(--hotel-text-heading)' }}>
            {avgRating}/5
          </div>
          <div style={{ display: 'flex', justifyContent: 'center', gap: 6, margin: '10px 0' }}>
            {[1, 2, 3, 4, 5].map((star) => (
              <span
                key={star}
                style={{
                  width: 14,
                  height: 14,
                  borderRadius: '50%',
                  display: 'inline-block',
                  backgroundColor: star <= Math.round(Number(avgRating)) ? 'var(--hotel-gold)' : 'var(--hotel-border)',
                }}
              />
            ))}
          </div>
          <div style={{ fontSize: 13, color: 'var(--hotel-muted)' }}>
            {reviews.length} lượt đánh giá
          </div>
        </div>
      </section>

      {/* ========== MODAL VIẾT ĐÁNH GIÁ ========== */}
      {showWriteModal && (
        <div className="modal-overlay" onClick={() => setShowWriteModal(false)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <button
              type="button"
              className="modal-close-btn"
              onClick={() => setShowWriteModal(false)}
              aria-label="Đóng"
            >
              ✕
            </button>
            <h3 style={{ fontFamily: 'var(--font-serif)', color: 'var(--hotel-gold)', fontSize: 24, marginBottom: 14 }}>
              Viết đánh giá của bạn
            </h3>

            {formMsg.text && (
              <div
                style={{
                  padding: 10,
                  marginBottom: 14,
                  borderRadius: 6,
                  fontSize: 13.5,
                  background: formMsg.type === 'error' ? 'var(--status-danger-bg)' : 'var(--status-success-bg)',
                  color: formMsg.type === 'error' ? 'var(--status-danger-text)' : 'var(--status-success-text)',
                }}
              >
                {formMsg.text}
              </div>
            )}

            <form onSubmit={handleSubmitReview}>
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Chấm điểm (1 - 5)
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRating(star)}
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: 8,
                        border: '1px solid var(--hotel-border)',
                        background: star <= rating ? 'var(--hotel-gold)' : 'var(--hotel-surface-alt)',
                        color: star <= rating ? '#0f1115' : 'var(--hotel-text)',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {star}★
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ marginBottom: 16 }}>
                <label htmlFor="review-comment" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Nội dung đánh giá
                </label>
                <textarea
                  id="review-comment"
                  rows={4}
                  maxLength={1000}
                  placeholder="Chia sẻ trải nghiệm lưu trú của bạn tại HMS Demo Hotel..."
                  value={comment}
                  onChange={(e) => setComment(e.target.value)}
                  disabled={submitting}
                  style={{ width: '100%', height: 'auto', padding: 12, resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  type="button"
                  className="btn-secondary-outline"
                  onClick={() => setShowWriteModal(false)}
                  disabled={submitting}
                >
                  Hủy
                </button>
                <button type="submit" className="btn-primary-gold" disabled={submitting}>
                  {submitting ? 'Đang gửi...' : 'Gửi đánh giá'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ========== PHẦN 2: ĐỊA CHỈ & BẢN ĐỒ ========== */}
      <section className="map-section">
        <div className="map-info-col">
          <div className="map-info-block">
            <span className="map-label">ĐỊA CHỈ</span>
            <p>1 Pho Demo, Thanh Xuan, Ha Noi, Viet Nam</p>
          </div>

          <div className="map-info-block">
            <span className="map-label">LIÊN HỆ</span>
            <p>0240000000</p>
            <p style={{ textDecoration: 'underline' }}>test@hmsdemohotel.vn</p>
          </div>

          <div className="map-info-block">
            <span className="map-label">GIỜ NHẬN / TRẢ PHÒNG</span>
            <p>Nhận phòng (Check-in): 14:00</p>
            <p>Trả phòng (Check-out): 12:00</p>
          </div>

          <div className="map-info-block">
            <span className="map-label">THÔNG TIN KHÁCH SẠN</span>
            <p>Tên: HMS Demo Hotel</p>
            <p>Múi giờ: Asia/Ho_Chi_Minh</p>
          </div>
        </div>

        <div className="map-frame-col">
          <iframe
            title="Bản đồ vị trí HMS Demo Hotel"
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3724.9096810072124!2d105.80458487471381!3d20.99625728889523!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x3135ac9647b0d4a9%3A0x6304f54117d371c0!2zMzM0IE5ndXnhu4VuIFRyw6NpLCBUaGFuaCBYdcOibiwgSMOgIE7hu5lpLCBWaeG7h3QgTmFt!5e0!3m2!1svi!2s!4v1798705708865!5m2!1svi!2s"
            style={{ width: '100%', height: '100%', minHeight: 360, border: 0, display: 'block' }}
            loading="lazy"
          />
        </div>
      </section>
    </div>
  );
}