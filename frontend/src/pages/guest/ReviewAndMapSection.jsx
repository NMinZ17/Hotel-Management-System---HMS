import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { reviewApi } from '../../lib/api';

const SAMPLE_REVIEWS = [
  {
    id: 1,
    guest_id: null,
    stay_id: null,
    author: 'Nguyễn Minh Anh',
    date: '18/12/2026',
    rating: 5,
    comment: 'Phòng sạch sẽ, vị trí trung tâm rất tiện di chuyển. Nhân viên lễ tân hỗ trợ nhiệt tình.',
  },
  {
    id: 2,
    guest_id: null,
    stay_id: null,
    author: 'Trần Quốc Bảo',
    date: '12/12/2026',
    rating: 5,
    comment: 'Check-in nhanh gọn, không gian yên tĩnh, giường êm và đầy đủ tiện nghi cơ bản.',
  },
  {
    id: 3,
    guest_id: null,
    stay_id: null,
    author: 'Lê Thu Hà',
    date: '05/12/2026',
    rating: 4,
    comment: 'Phòng đẹp đúng như ảnh, giá hợp lý so với chất lượng. Sẽ quay lại vào lần công tác tới.',
  },
];

const formatReviewDate = (isoDate) => {
  if (!isoDate) return '';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return String(isoDate).slice(0, 10);
  return dt.toLocaleDateString('vi-VN');
};

const getSavedUser = () => {
  try {
    const raw = localStorage.getItem('user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export default function ReviewAndMapSection() {
  const navigate = useNavigate();
  const [reviews, setReviews] = useState(SAMPLE_REVIEWS);
  const [isFallback, setIsFallback] = useState(true);
  const [reviewIdx, setReviewIdx] = useState(0);

  const [showModal, setShowModal] = useState(false);
  const [editingReview, setEditingReview] = useState(null);
  const [eligibleStays, setEligibleStays] = useState([]);
  const [selectedStayId, setSelectedStayId] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formMsg, setFormMsg] = useState({ type: '', text: '' });

  const currentUser = getSavedUser();
  const isGuest = Array.isArray(currentUser?.roles)
    ? currentUser.roles.map((r) => String(r).toUpperCase()).includes('GUEST')
    : String(currentUser?.role || '').toUpperCase() === 'GUEST';

  const fetchReviews = useCallback(async () => {
    try {
      const res = await reviewApi.list({ limit: 50 });
      const rawList = Array.isArray(res?.data) ? res.data : [];
      if (rawList.length > 0) {
        const mapped = rawList.map((r) => ({
          id: r.review_id,
          guest_id: r.guest_id,
          stay_id: r.stay_id,
          author: r.guest_name || `Khách #${r.guest_id ?? ''}`,
          date: formatReviewDate(r.created_at),
          rating: Number(r.rating) || 5,
          comment: r.comment || 'Khách hàng không để lại bình luận.',
        }));
        setReviews(mapped);
        setReviewIdx((prev) => (prev < mapped.length ? prev : 0));
        setIsFallback(false);
      } else {
        setReviews(SAMPLE_REVIEWS);
        setReviewIdx(0);
        setIsFallback(true);
      }
    } catch {
      setReviews(SAMPLE_REVIEWS);
      setIsFallback(true);
    }
  }, []);

  useEffect(() => {
    fetchReviews();
  }, [fetchReviews]);

  const current = reviews[reviewIdx] || reviews[0];
  const canManageCurrent =
    !isFallback &&
    Boolean(currentUser?.guest_id) &&
    current?.guest_id === currentUser.guest_id;

  const handlePrev = () => {
    setReviewIdx((prev) => (prev - 1 + reviews.length) % reviews.length);
  };

  const handleNext = () => {
    setReviewIdx((prev) => (prev + 1) % reviews.length);
  };

  const avgRating = (
    reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / Math.max(1, reviews.length)
  ).toFixed(2);

  const openWriteModal = async () => {
    setFormMsg({ type: '', text: '' });
    setEditingReview(null);
    const token = localStorage.getItem('token');
    if (!token) {
      navigate('/login');
      return;
    }
    setRating(5);
    setComment('');
    setSelectedStayId('');
    setShowModal(true);

    if (isGuest) {
      try {
        const res = await reviewApi.getEligibleStays();
        const list = Array.isArray(res?.data) ? res.data : [];
        setEligibleStays(list);
        const firstUnreviewed = list.find((s) => !s.already_reviewed);
        if (firstUnreviewed) {
          setSelectedStayId(String(firstUnreviewed.stay_id));
        }
      } catch {
        setEligibleStays([]);
      }
    }
  };

  const openEditModal = () => {
    if (!canManageCurrent) return;
    setFormMsg({ type: '', text: '' });
    setEditingReview(current);
    setRating(Number(current.rating) || 5);
    setComment(current.comment === 'Khách hàng không để lại bình luận.' ? '' : current.comment || '');
    setShowModal(true);
  };

  const handleDeleteCurrent = async () => {
    if (!canManageCurrent) return;
    if (!window.confirm('Bạn có chắc muốn xóa đánh giá này không?')) return;
    try {
      await reviewApi.remove(current.id);
      await fetchReviews();
    } catch (err) {
      window.alert(err?.message || 'Không thể xóa đánh giá.');
    }
  };

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    setFormMsg({ type: '', text: '' });
    if (!comment.trim()) {
      setFormMsg({ type: 'error', text: 'Vui lòng nhập nội dung đánh giá.' });
      return;
    }

    setSubmitting(true);
    try {
      if (editingReview) {
        await reviewApi.update(editingReview.id, {
          rating: Number(rating),
          comment: comment.trim(),
        });
        setFormMsg({ type: 'success', text: 'Đã cập nhật đánh giá của bạn.' });
      } else {
        const payload = {
          rating: Number(rating),
          comment: comment.trim(),
        };
        if (selectedStayId) {
          payload.stay_id = Number(selectedStayId);
        }
        await reviewApi.create(payload);
        setFormMsg({ type: 'success', text: 'Cảm ơn bạn! Đánh giá đã được ghi nhận vào hệ thống.' });
      }

      setComment('');
      setRating(5);
      await fetchReviews();
      setTimeout(() => setShowModal(false), 700);
    } catch (err) {
      setFormMsg({
        type: 'error',
        text: err?.message || 'Không thể gửi đánh giá. Vui lòng kiểm tra bạn đã check-out lượt lưu trú.',
      });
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
                {current.stay_id ? ` · Lưu trú #${current.stay_id}` : ''}
              </div>
            </div>
            <div style={{ fontSize: 16, fontWeight: 600, color: 'var(--hotel-text-heading)' }}>
              {current.rating}/5 ★
            </div>
          </div>

          <blockquote className="review-quote">“{current.comment}”</blockquote>

          <div className="review-controls" style={{ flexWrap: 'wrap', gap: 10 }}>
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
              className="btn-primary"
              style={{ marginLeft: 'auto', padding: '8px 14px', fontSize: 13 }}
              onClick={openWriteModal}
            >
              Viết đánh giá
            </button>

            {canManageCurrent && (
              <>
                <button
                  type="button"
                  className="review-arrow-btn"
                  style={{ width: 'auto', padding: '0 12px', fontSize: 13 }}
                  onClick={openEditModal}
                >
                  Sửa
                </button>
                <button
                  type="button"
                  className="review-arrow-btn"
                  style={{ width: 'auto', padding: '0 12px', fontSize: 13, color: '#b91c1c' }}
                  onClick={handleDeleteCurrent}
                >
                  Xóa
                </button>
              </>
            )}
          </div>

          {isFallback && (
            <p style={{ fontSize: 12.5, color: 'var(--hotel-muted)', marginTop: 14 }}>
              ⓘ Chưa có đánh giá thực tế nào — đang hiển thị đánh giá minh họa.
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

      {showModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.55)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: 16,
          }}
          onMouseDown={(e) => e.target === e.currentTarget && setShowModal(false)}
        >
          <form
            onSubmit={handleSubmitReview}
            style={{
              background: 'var(--hotel-card-bg, #fff)',
              color: 'var(--hotel-text, #1f2937)',
              borderRadius: 12,
              padding: 24,
              width: '100%',
              maxWidth: 480,
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <h3 style={{ fontFamily: 'var(--font-serif)', fontSize: 22, marginBottom: 14 }}>
              {editingReview ? 'Chỉnh sửa đánh giá của bạn' : 'Gửi đánh giá lưu trú'}
            </h3>

            {formMsg.text && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 6,
                  marginBottom: 14,
                  fontSize: 13.5,
                  background: formMsg.type === 'success' ? '#f0fdf4' : '#fef2f2',
                  color: formMsg.type === 'success' ? '#15803d' : '#b91c1c',
                  border: `1px solid ${formMsg.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
                }}
              >
                {formMsg.text}
              </div>
            )}

            {!editingReview && eligibleStays.length > 0 && (
              <div style={{ marginBottom: 14 }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                  Chọn lượt lưu trú đã check-out
                </label>
                <select
                  value={selectedStayId}
                  onChange={(e) => setSelectedStayId(e.target.value)}
                  style={{ width: '100%' }}
                >
                  {eligibleStays.map((s) => (
                    <option key={s.stay_id} value={s.stay_id} disabled={s.already_reviewed}>
                      Lưu trú #{s.stay_id} (Phòng {(s.room_numbers || []).join(', ') || '--'})
                      {s.already_reviewed ? ' — Đã đánh giá' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div style={{ marginBottom: 14 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                Số sao đánh giá
              </label>
              <select
                value={rating}
                onChange={(e) => setRating(Number(e.target.value))}
                style={{ width: '100%' }}
              >
                <option value={5}>5 ★ — Tuyệt vời</option>
                <option value={4}>4 ★ — Rất tốt</option>
                <option value={3}>3 ★ — Bình thường</option>
                <option value={2}>2 ★ — Chưa hài lòng</option>
                <option value={1}>1 ★ — Rất tệ</option>
              </select>
            </div>

            <div style={{ marginBottom: 16 }}>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 6 }}>
                Nhận xét của bạn
              </label>
              <textarea
                rows={4}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Chia sẻ trải nghiệm phòng ở, vệ sinh và thái độ phục vụ..."
                style={{ width: '100%', height: 'auto', padding: 10 }}
                required
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button
                type="button"
                className="review-arrow-btn"
                style={{ width: 'auto', padding: '0 14px' }}
                onClick={() => setShowModal(false)}
              >
                Đóng
              </button>
              <button type="submit" className="btn-primary" disabled={submitting}>
                {submitting ? 'Đang gửi...' : editingReview ? 'Lưu chỉnh sửa' : 'Gửi đánh giá'}
              </button>
            </div>
          </form>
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
            <p>+84 24 0000 0000</p>
            <p>booking@hms.example</p>
          </div>
          <div className="map-info-block">
            <span className="map-label">GIỜ NHẬN / TRẢ PHÒNG</span>
            <p>Nhận phòng: 14:00 · Trả phòng: 12:00</p>
          </div>
        </div>
        <div className="map-embed-col">
          <iframe
            title="HMS Demo Hotel Location"
            src="https://www.openstreetmap.org/export/embed.html?bbox=105.795%2C20.990%2C105.820%2C21.008&layer=mapnik"
            style={{ width: '100%', height: '100%', minHeight: 260, border: 0 }}
            loading="lazy"
            referrerPolicy="no-referrer"
            sandbox="allow-scripts allow-same-origin"
          />
        </div>
      </section>
    </div>
  );
}
