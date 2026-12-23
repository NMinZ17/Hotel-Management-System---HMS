import { useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import './StaffLayout.css';

const menuItems = [
  { path: '/staff', label: 'Tổng quan', end: true, icon: '⌂' },
  { path: '/staff/reception', label: 'Lễ tân', icon: '🛎' },
  { path: '/staff/rooms', label: 'Danh sách phòng', icon: '▣' },
  { path: '/staff/guests', label: 'Khách hàng', icon: '♙' },
  { path: '/staff/bookings', label: 'Đặt phòng', icon: '▦' },
  { path: '/staff/housekeeping', label: 'Tình trạng phòng', icon: '✧' },
  { path: '/staff/services', label: 'Nhận dịch vụ', icon: '✦' },
];

export default function StaffLayout() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [expanded, setExpanded] = useState(true);
  const [hoverIndicator, setHoverIndicator] = useState({ top: 0, height: 45, opacity: 0 });
  const navRef = useRef(null);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const currentMenu =
    menuItems.find((item) =>
      item.end ? location.pathname === item.path : location.pathname.startsWith(item.path)
    ) || menuItems[0];

  const handleItemHover = (e) => {
    const navEl = navRef.current;
    if (!navEl) return;
    const itemRect = e.currentTarget.getBoundingClientRect();
    const navRect = navEl.getBoundingClientRect();
    setHoverIndicator({
      top: itemRect.top - navRect.top,
      height: itemRect.height,
      opacity: 1,
    });
  };

  const handleNavLeave = () => {
    setHoverIndicator((prev) => ({ ...prev, opacity: 0 }));
  };

  return (
    <div className={`staff-layout ${expanded ? 'sidebar-open' : ''}`}>
      <aside
        className={`staff-sidebar ${expanded ? 'expanded' : ''}`}
        aria-label="Thanh điều hướng nhân viên"
      >
        <div className="staff-brand">
          <strong>HMS</strong>
          <span>HOTEL MANAGEMENT</span>
        </div>

        <button
          type="button"
          className="staff-menu-toggle"
          onClick={() => setExpanded(!expanded)}
          aria-label={expanded ? 'Thu gọn menu' : 'Mở rộng menu'}
          aria-expanded={expanded}
          title={!expanded ? 'Mở rộng menu' : 'Thu gọn menu'}
        >
          <span className="staff-nav-icon">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
            </svg>
          </span>
          <span className="staff-nav-label">
            {expanded ? 'Thu gọn menu' : 'Mở rộng menu'}
          </span>
        </button>

        <div className="staff-menu-title">NHÂN VIÊN</div>

        <nav
          ref={navRef}
          className="staff-nav"
          onMouseLeave={handleNavLeave}
        >
          <span
            className="staff-nav-glide"
            aria-hidden="true"
            style={{
              transform: `translateY(${hoverIndicator.top}px)`,
              height: `${hoverIndicator.height}px`,
              opacity: hoverIndicator.opacity,
            }}
          />

          {menuItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              title={!expanded ? item.label : undefined}
              onMouseEnter={handleItemHover}
              className={({ isActive }) =>
                `staff-nav-link ${isActive ? 'active' : ''}`
              }
            >
              <span className="staff-nav-icon">{item.icon}</span>
              <span className="staff-nav-label">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="staff-sidebar-footer">
          {!expanded ? (
            <div className="staff-hotel-short">HMS</div>
          ) : (
            <div className="staff-hotel-card">
              <span>Staff Portal</span>
              <small>Hotel Management System</small>
            </div>
          )}
        </div>
      </aside>

      <div className="staff-main">
        <header className="staff-topbar">
          <div>
            <strong>{currentMenu?.label || 'Hệ thống nhân viên'}</strong>
            <span>Quản lý và tra cứu thông tin khách sạn</span>
          </div>

          <div className="staff-account">
            <div className="staff-avatar">NV</div>
            <div>
              <strong>
                {user?.full_name || user?.email || 'Nhân viên'}
              </strong>
              <small>Staff</small>
            </div>

            {isAuthenticated && (
              <button onClick={handleLogout} className="staff-logout">
                Đăng xuất
              </button>
            )}
          </div>
        </header>

        <main className="staff-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}