import { useState } from 'react';
import ServiceModal from '../../components/common/ServiceModal';
import './guest-ui.css';

const HOTEL_SERVICES = [
  {
    service_id: 1,
    name: 'Giặt ủi',
    category: 'LAUNDRY',
    unit_price: 50000,
    image: '/images/giat_ui.jpg',
    description:
      'Dịch vụ giặt sấy, ủi phẳng và gấp gọn quần áo chuyên nghiệp trong ngày. Giao nhận tận phòng nhanh chóng, giúp trang phục luôn sạch thơm và sẵn sàng cho lịch trình của bạn.',
  },
  {
    service_id: 2,
    name: 'Ăn sáng',
    category: 'FOOD',
    unit_price: 120000,
    image: '/images/food.jpg',
    description:
      'Khởi đầu ngày mới trọn vị với thực đơn bữa sáng đa dạng từ món Việt truyền thống đến ẩm thực Âu nhẹ nhàng, chế biến từ nguyên liệu tươi ngon mỗi sáng.',
  },
  {
    service_id: 3,
    name: 'Minibar',
    category: 'BEVERAGE',
    unit_price: 80000,
    image: '/images/minibar.jpg',
    description:
      'Tiện nghi đồ uống giải khát, nước trái cây, cà phê và đồ ăn nhẹ được chuẩn bị sẵn ngay tại phòng, đáp ứng nhu cầu thư giãn bất cứ lúc nào.',
  },
];

export default function ServicesSection() {
  const [picked, setPicked] = useState(null);

  return (
    <section className="g-section services-home-section">
      <div data-aos="fade-up" style={{ textAlign: 'center', marginBottom: 28 }}>
        <h2 className="luxury-section-title">DỊCH VỤ &amp; TIỆN ÍCH</h2>
        <p style={{ color: 'var(--hotel-muted)', fontSize: 14 }}>
          Các dịch vụ hiện có tại HMS Demo Hotel
        </p>
      </div>

      <div className="services-home-grid">
        {HOTEL_SERVICES.map((service, idx) => (
          <article key={service.service_id} className="g-card service-home-card" data-aos="fade-up" data-aos-delay={(idx % 3) * 100}>
            <div className="service-home-img-wrap">
              <img src={service.image} alt={service.name} className="g-photo" />
              <span className="service-home-badge">{service.category}</span>
            </div>
            <div className="g-body">
              <h3>{service.name}</h3>
              <p className="g-muted" style={{ flex: 1 }}>{service.description}</p>
              <div className="g-line service-home-footer">
                <span className="g-price">
                  {Number(service.unit_price).toLocaleString('vi-VN')} VNĐ
                </span>
                <button type="button" className="g-btn g-btn-main" onClick={() => setPicked(service)}>
                  Xem chi tiết
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {picked && (
        <ServiceModal title={picked.name} category={picked.category} onClose={() => setPicked(null)} />
      )}
    </section>
  );
}