import { useRef } from 'react';
import { Link } from 'react-router-dom';
import './guest-ui.css';

function Policy({ title, children }) {
  const ref = useRef(null);
  return (
    <>
      <button type="button" className="f-policy" onClick={() => ref.current.showModal()}>
        {title}
      </button>
      <dialog ref={ref} className="f-dialog"
        onClick={(e) => e.target === ref.current && ref.current.close()}>
        <div className="f-dialog-body">
          <h3>{title}</h3>
          {children}
          <button type="button" className="f-close" onClick={() => ref.current.close()}>Đóng</button>
        </div>
      </dialog>
    </>
  );
}

export default function SiteFooter() {

  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="footer-top-grid">
          <div className="footer-col">
            <div className="footer-brand-title">HMS Demo Hotel</div>
            <ul>
              <li><a href="https://www.google.com/maps/search/?api=1&query=334+Nguyen+Trai+Thanh+Xuan+Ha+Noi" target="_blank" rel="noopener noreferrer">334 Nguyễn Trãi, Thanh Xuân, Hà Nội</a></li>
              <li>Hotline: <a href="tel:0240000000">024 0000 000</a></li>
              <li>Email: <a href="mailto:hmshotel.info@gmail.com">hmshotel.info@gmail.com</a></li>
              <li>Múi giờ: Asia/Ho_Chi_Minh</li>
            </ul>
            <div className="footer-socials">
              <a href="https://www.facebook.com/hmshotelday" target="_blank" rel="noopener noreferrer" aria-label="Facebook" className="footer-social-link">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z" />
                </svg>
              </a>
              <a href="https://www.instagram.com/hmshotel.info/" target="_blank" rel="noopener noreferrer" aria-label="Instagram" className="footer-social-link">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" y1="6.5" x2="17.51" y2="6.5" />
                </svg>
              </a>
            </div>
          </div>

          <div className="footer-col">
            <h4>Khách sạn</h4>
            <ul>
              <li><Link to="/rooms">Phòng nghỉ &amp; Suites</Link></li>
              <li><Link to="/booking">Đặt phòng trực tuyến</Link></li>
              <li><Link to="/profile?tab=info">Tài khoản của tôi</Link></li>
              <li><Link to="/profile?tab=folio">Folio</Link></li>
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
              <li>
                <Policy title="Chính sách hủy đặt phòng">
                  <ul>
                    <li>Hủy đơn trong mục Lịch sử đặt phòng.</li>
                    <li>Hoàn 100% tiền cọc nếu hủy trước ngày nhận phòng từ 3 ngày trở lên; hủy trong vòng dưới 3 ngày trước ngày nhận phòng sẽ không được hoàn cọc.</li>
                  </ul>
                </Policy>
              </li>
              <li>
                <Policy title="Bảo mật thông tin">
                  <p>Khách sạn thu thập các thông tin sau:</p>
                  <ul>
                    <li>Email đăng nhập và số điện thoại.</li>
                    <li>Họ tên và thông tin các đơn đặt phòng của bạn.</li>
                  </ul>
                  <p>Thông tin chỉ được dùng để quản lý tài khoản, xử lý đặt phòng và liên hệ với bạn khi cần.</p>
                  <p>Chúng tôi không bán thông tin của bạn cho bên khác.</p>
                  <p>Muốn chỉnh sửa hoặc yêu cầu xóa thông tin, vui lòng liên hệ hmshotel.info@gmail.com.</p>
                </Policy>
              </li>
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