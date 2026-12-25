import { useState } from 'react';
import { Link } from 'react-router-dom';

export default function SiteFooter() {
  const [email, setEmail] = useState('');
  const [subscribed, setSubscribed] = useState(false);

  const handleSubscribe = (e) => {
    e.preventDefault();
    if (!email.trim()) return;
    setSubscribed(true);
    setEmail('');
  };

  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="footer-top-grid">
          <div className="footer-col">
            <div className="footer-brand-title">HMS Demo Hotel</div>
            <ul>
              <li>1 Pho Demo, Thanh Xuan, Ha Noi</li>
              <li>Hotline: 0240000000</li>
              <li>Email: info@hmsdemohotel.vn</li>
              <li>Múi giờ: Asia/Ho_Chi_Minh</li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Khách sạn</h4>
            <ul>
              <li><Link to="/rooms">Phòng nghỉ &amp; Suites</Link></li>
              <li><Link to="/booking">Đặt phòng trực tuyến</Link></li>
              <li><Link to="/profile">Tài khoản của tôi</Link></li>
              <li><Link to="/my-folio">Hóa đơn &amp; Folio</Link></li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Dịch vụ</h4>
            <ul>
              <li>Ăn sáng tại nhà hàng</li>
              <li>Giặt ủi nhanh</li>
              <li>Minibar trong phòng</li>
              <li>Hỗ trợ lễ tân 24/7</li>
            </ul>
          </div>

          <div className="footer-col">
            <h4>Chính sách</h4>
            <ul>
              <li>Nhận phòng: từ 14:00</li>
              <li>Trả phòng: trước 12:00</li>
              <li>Chính sách hủy đặt phòng</li>
              <li>Bảo mật thông tin khách hàng</li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom-bar">
          <span>© 2026 HMS Demo Hotel. All rights reserved.</span>
          <span>Hệ thống quản lý &amp; đặt phòng khách sạn HMS</span>
        </div>
      </div>
    </footer>
  );
}