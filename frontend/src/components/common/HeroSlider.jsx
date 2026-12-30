import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';

const SLIDES = [
  {
    image: '/images/view_bancong.jpg',
    position: 'center 55%',
    tag: 'TRẢI NGHIỆM NGHỈ NGƠI SANG TRỌNG',
    title: 'HMS Demo Hotel',
    subtitle: 'Không gian tinh tế giữa lòng Hà Nội với dịch vụ tận tâm.',
  },
  {
    image: '/images/room_slider.png',
    position: 'center 75%',
    tag: 'PHÒNG NGHỈ & SUITES',
    title: 'Thiết kế đẳng cấp, tiện nghi trọn vẹn',
    subtitle: 'Tận hưởng tầm nhìn thoáng đãng và nội thất sang trọng.',
  },
  {
    image: '/images/food.jpg',
    position: 'center 65%',
    tag: 'ẨM THỰC & DỊCH VỤ',
    title: 'Hương vị tinh tế, trải nghiệm trọn vẹn',
    subtitle: 'Thưởng thức các món ăn đặc sắc cùng dịch vụ tận tâm 24/7 tại khách sạn.',
  },
];

export default function HeroSlider() {
  const [current, setCurrent] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const timer = setInterval(() => {
      setCurrent((prev) => (prev + 1) % SLIDES.length);
    }, 5000); // 5 giây tự chuyển, hết ảnh cuối tự vòng về 0
    return () => clearInterval(timer);
  }, [paused]);

  const goPrev = () => setCurrent((prev) => (prev - 1 + SLIDES.length) % SLIDES.length);
  const goNext = () => setCurrent((prev) => (prev + 1) % SLIDES.length);

  return (
    <section className="hero-slider">
      <div className="hero-slide-bg">
        {SLIDES.map((s, idx) => (
          <img
            key={s.image}
            src={s.image}
            alt={s.title}
            loading="eager"
            fetchPriority={idx === 0 ? 'high' : 'auto'}
            className={`hero-slide-img ${idx === current ? 'active' : ''}`}
            style={{ objectPosition: s.position }}
          />
        ))}
        <div className="hero-overlay">
          <div className="hero-content">
            <span className="hero-tag">{SLIDES[current].tag}</span>
            <h1 className="hero-title">{SLIDES[current].title}</h1>
            <p className="hero-subtitle">{SLIDES[current].subtitle}</p>
            <Link to="/booking" className="btn-primary-gold hero-cta">
              Đặt phòng ngay →
            </Link>
          </div>

          <div className="hero-controls">
            <div className="hero-progress">
              <span
                className="hero-progress-bar"
                style={{ width: `${((current + 1) / SLIDES.length) * 100}%` }}
              />
            </div>
            <span className="hero-counter">
              {current + 1}/{SLIDES.length}
            </span>
            <button type="button" onClick={goPrev} aria-label="Ảnh trước">
              ‹
            </button>
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? 'Tiếp tục' : 'Tạm dừng'}
            >
              {paused ? '▶' : '❚❚'}
            </button>
            <button type="button" onClick={goNext} aria-label="Ảnh sau">
              ›
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}