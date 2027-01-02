import { useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { housekeepingApi, maintenanceApi, receptionApi } from '../../lib/api';
import {
  buildOperationalNotifications,
  getNotifStorageKey,
  loadReadNotifIds,
  saveReadNotifIds,
} from '../Admin/common/notificationsHelper';
import './StaffLayout.css';

const menuItems = [
  { path: '/staff', label: 'Tổng quan', end: true, icon: '⌂', roles: ['ADMIN', 'RECEPTION', 'RECEPTIONIST', 'STAFF', 'HOUSEKEEPING', 'MAINTENANCE', 'ACCOUNTANT'] },
  { path: '/staff/reception', label: 'Lễ tân', icon: '🛎', roles: ['ADMIN', 'RECEPTION', 'RECEPTIONIST', 'STAFF'] },
  { path: '/staff/rooms', label: 'Danh sách phòng', icon: '▣', roles: ['ADMIN', 'RECEPTION', 'RECEPTIONIST', 'STAFF', 'HOUSEKEEPING', 'MAINTENANCE'] },
  { path: '/staff/guests', label: 'Khách hàng', icon: '♙', roles: ['ADMIN', 'RECEPTION', 'RECEPTIONIST', 'STAFF'] },
  { path: '/staff/bookings', label: 'Đặt phòng', icon: '▦', roles: ['ADMIN', 'RECEPTION', 'RECEPTIONIST', 'STAFF'] },
  { path: '/staff/housekeeping', label: 'Tình trạng phòng', icon: '✧', roles: ['ADMIN', 'RECEPTION', 'RECEPTIONIST', 'STAFF', 'HOUSEKEEPING', 'MAINTENANCE'] },
  { path: '/staff/services', label: 'Nhận dịch vụ', icon: '✦', roles: ['ADMIN', 'RECEPTION', 'RECEPTIONIST', 'STAFF', 'HOUSEKEEPING'] },
];

function getUserRoles(user) {
  if (!user) return [];
  const roles = [];
  if (user.role) roles.push(String(user.role).toUpperCase());
  if (Array.isArray(user.roles)) {
    user.roles.forEach((r) => {
      const name = typeof r === 'string' ? r : r?.name || r?.code || '';
      if (name) roles.push(String(name).toUpperCase());
    });
  }
  return roles;
}

function getStaffInitials(nameOrEmail) {
  const cleaned = String(nameOrEmail || '')
    .replace(/\(.*?\)/g, '')
    .trim();
  if (!cleaned) return 'NV';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0].charAt(0)}${words[words.length - 1].charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export default function StaffLayout() {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [expanded, setExpanded] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hoverIndicator, setHoverIndicator] = useState({ top: 0, height: 45, opacity: 0 });
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifSource, setNotifSource] = useState({
    reservations: [],
    hkTasks: [],
    maintenanceTickets: [],
  });
  const notifStorageKey = getNotifStorageKey(user, 'staff');
  const [readNotifState, setReadNotifState] = useState(() => ({
    key: notifStorageKey,
    ids: loadReadNotifIds(notifStorageKey),
  }));
  const readNotifIds =
    readNotifState.key === notifStorageKey
      ? readNotifState.ids
      : loadReadNotifIds(notifStorageKey);
  const navRef = useRef(null);
  const userMenuRef = useRef(null);
  const notifRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      receptionApi.searchReservations(),
      housekeepingApi.list(),
      maintenanceApi.list(),
    ]).then(([resvRes, hkRes, mtRes]) => {
      if (!active) return;
      setNotifSource({
        reservations: resvRes.status === 'fulfilled' && Array.isArray(resvRes.value?.data) ? resvRes.value.data : [],
        hkTasks: hkRes.status === 'fulfilled' && Array.isArray(hkRes.value?.data) ? hkRes.value.data : [],
        maintenanceTickets: mtRes.status === 'fulfilled' && Array.isArray(mtRes.value?.data) ? mtRes.value.data : [],
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const allNotifications = buildOperationalNotifications({
    reservations: notifSource.reservations,
    hkTasks: notifSource.hkTasks,
    maintenanceTickets: notifSource.maintenanceTickets,
    scope: 'staff',
  });
  const unreadNotifications = allNotifications.filter((n) => !readNotifIds.has(n.key));
  const unreadCount = unreadNotifications.length;

  const markNotifRead = (key) => {
    setReadNotifState((prev) => {
      const base = prev.key === notifStorageKey ? prev.ids : loadReadNotifIds(notifStorageKey);
      const next = new Set(base);
      next.add(key);
      saveReadNotifIds(notifStorageKey, next);
      return { key: notifStorageKey, ids: next };
    });
  };

  const markAllNotifsRead = () => {
    setReadNotifState((prev) => {
      const base = prev.key === notifStorageKey ? prev.ids : loadReadNotifIds(notifStorageKey);
      const next = new Set(base);
      allNotifications.forEach((n) => next.add(n.key));
      saveReadNotifIds(notifStorageKey, next);
      return { key: notifStorageKey, ids: next };
    });
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const userRoles = getUserRoles(user);
  const visibleMenuItems =
    userRoles.length === 0
      ? menuItems
      : menuItems.filter((item) => !item.roles || item.roles.some((r) => userRoles.includes(r)));

  const currentMenu =
    visibleMenuItems.find((item) =>
      item.end ? location.pathname === item.path : location.pathname.startsWith(item.path)
    ) || visibleMenuItems[0] || menuItems[0];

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
    <div className={`staff-layout ${expanded ? 'sidebar-open' : ''} ${mobileMenuOpen ? 'mobile-menu-open' : ''}`}>
      {mobileMenuOpen && (
        <div
          className="staff-mobile-backdrop"
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
      <aside
        className={`staff-sidebar ${expanded ? 'expanded' : ''} ${mobileMenuOpen ? 'mobile-open' : ''}`}
        aria-label="Thanh điều hướng nhân viên"
      >
        <div className="staff-brand">
          <div className="staff-brand-logo">
            <img src="/logo_hms.jpg" alt="HMS" className="staff-logo-img" />
          </div>
          <span>HOTEL MANAGEMENT</span>
        </div>

        <button
          type="button"
          className="staff-menu-toggle"
          onClick={() => setExpanded(!expanded)}
          aria-label={expanded ? 'Thu gọn menu' : 'Mở rộng menu'}
          aria-expanded={expanded}
          title={!expanded ? 'Mở rộng menu' : undefined}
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

          {visibleMenuItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              title={!expanded ? item.label : undefined}
              onMouseEnter={handleItemHover}
              onClick={() => setMobileMenuOpen(false)}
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
            <div className="staff-hotel-short">
              <img src="/logo_hms.jpg" alt="HMS" className="staff-logo-img staff-logo-sm" />
            </div>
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
          <div className="staff-topbar-left">
            <button
              type="button"
              className="staff-mobile-toggle"
              aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                {mobileMenuOpen ? (
                  <>
                    <path d="M18 6 6 18" />
                    <path d="m6 6 12 12" />
                  </>
                ) : (
                  <>
                    <path d="M4 6h16" />
                    <path d="M4 12h16" />
                    <path d="M4 18h16" />
                  </>
                )}
              </svg>
            </button>
            <div className="staff-topbar-title">
              <strong>{currentMenu?.label || 'Hệ thống nhân viên'}</strong>
              <span>Quản lý và tra cứu thông tin khách sạn</span>
            </div>
          </div>

          <div className="staff-topbar-right">
            <div className="staff-notif-wrap" ref={notifRef}>
              <button
                type="button"
                className="staff-icon-button"
                aria-label="Thông báo"
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((prev) => !prev)}
              >
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z" />
                  <path d="M10 20a2 2 0 0 0 4 0" />
                </svg>
                {unreadCount > 0 && (
                  <span className="staff-notify-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
                )}
              </button>

              {notifOpen && (
                <div className="staff-notif-dropdown" role="menu">
                  <div className="staff-notif-head">
                    <span>Thông báo{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        className="staff-notif-readall"
                        onClick={markAllNotifsRead}
                      >
                        Đánh dấu tất cả đã đọc
                      </button>
                    )}
                  </div>
                  {unreadNotifications.length === 0 ? (
                    <div className="staff-notif-empty">Không có thông báo mới</div>
                  ) : (
                    unreadNotifications.map((item) => (
                      <div key={item.key} className="staff-notif-row">
                        <button
                          type="button"
                          className="staff-notif-item"
                          onClick={() => {
                            markNotifRead(item.key);
                            navigate(item.target);
                            setNotifOpen(false);
                          }}
                        >
                          <strong>{item.title}</strong>
                          <span>{item.sub}</span>
                        </button>
                        <button
                          type="button"
                          className="staff-notif-mark"
                          onClick={(e) => {
                            e.stopPropagation();
                            markNotifRead(item.key);
                          }}
                        >
                          Đã đọc
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="staff-account-wrap" ref={userMenuRef}>
            <button
              type="button"
              className="staff-account-btn"
              aria-expanded={userMenuOpen}
              onClick={() => setUserMenuOpen((prev) => !prev)}
            >
              <div className="staff-avatar">
                {getStaffInitials(user?.full_name || user?.email)}
              </div>
              <div className="staff-account-text">
                <strong>
                  {user?.full_name || user?.email || 'Nhân viên'}
                </strong>
                <small>{user?.role || 'Staff'}</small>
              </div>
              <span className="staff-account-caret">▾</span>
            </button>

            {userMenuOpen && (
              <div className="staff-account-dropdown" role="menu">
                <div className="staff-account-dropdown-head">
                  <strong>{user?.full_name || 'Nhân viên'}</strong>
                  <span>{user?.email || ''}</span>
                </div>
                <button
                  type="button"
                  className="staff-account-action"
                  onClick={() => {
                    setUserMenuOpen(false);
                    navigate('/');
                  }}
                >
                  Trang chủ
                </button>
                {isAuthenticated && (
                  <>
                    <div className="staff-account-divider" />
                    <button
                      type="button"
                      className="staff-account-action danger"
                      onClick={() => {
                        setUserMenuOpen(false);
                        handleLogout();
                      }}
                    >
                      Đăng xuất
                    </button>
                  </>
                )}
              </div>
            )}
          </div>
          </div>
        </header>

        <main className="staff-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}