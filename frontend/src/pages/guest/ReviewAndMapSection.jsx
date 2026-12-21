import { useState } from 'react';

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

export default function ReviewAndMapSection() {
  const [reviewIdx, setReviewIdx] = useState(0);
  const current = SAMPLE_REVIEWS[reviewIdx];

  const handlePrev = () => {
    setReviewIdx((prev) => (prev - 1 + SAMPLE_REVIEWS.length) % SAMPLE_REVIEWS.length);
  };

  const handleNext = () => {
    setReviewIdx((prev) => (prev + 1) % SAMPLE_REVIEWS.length);
  };

  const avgRating = (
    SAMPLE_REVIEWS.reduce((sum, r) => sum + r.rating, 0) / SAMPLE_REVIEWS.length
  ).toFixed(2);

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

          <div className="review-controls">
            <button type="button" className="review-arrow-btn" onClick={handlePrev} aria-label="Đánh giá trước">
              ←
            </button>
            <span style={{ fontSize: 13.5, color: 'var(--hotel-muted)' }}>
              {reviewIdx + 1} / {SAMPLE_REVIEWS.length}
            </span>
            <button type="button" className="review-arrow-btn" onClick={handleNext} aria-label="Đánh giá sau">
              →
            </button>
          </div>

          <p style={{ fontSize: 12.5, color: 'var(--hotel-muted)', marginTop: 14 }}>
            ⓘ Dữ liệu minh họa — sau khi nối API <code>guest_review</code> sẽ hiển thị đánh giá thật từ PostgreSQL.
          </p>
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
            {SAMPLE_REVIEWS.length} lượt đánh giá
          </div>
        </div>
      </section>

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
            src="https://maps.google.com/maps?q=Thanh+Xuan,+Ha+Noi,+Vietnam&t=&z=15&ie=UTF8&iwloc=&output=embed"
            style={{ width: '100%', height: '100%', minHeight: 360, border: 0, display: 'block' }}
            loading="lazy"
          />
        </div>
      </section>
    </div>
  );
}