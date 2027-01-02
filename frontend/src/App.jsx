import { useState, useRef, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link, NavLink, useNavigate, useSearchParams, Outlet } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { authApi } from './lib/api';
import RoomsPage from './pages/guest/RoomsPage';
import BookingPage from './pages/guest/BookingPage';
import MyReservationsPage from './pages/guest/MyReservationsPage';
import MyFolioPage from './pages/guest/MyFolioPage';
import ProfilePage from './pages/guest/ProfilePage';
import LoginPage from './pages/LoginPage';
import AdminApp from './pages/Admin/AdminPages';
import StaffPages from './pages/staff/StaffPages';
import './App.css';
import SiteFooter from './pages/guest/SiteFooter';
import AOS from 'aos';
import 'aos/dist/aos.css';
import ClickEffect from './components/common/ClickEffect';
import ChatWidget from './components/common/ChatWidget';

const getCurrentUser = () => {
  try {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  } catch {
    localStorage.removeItem('user');
    return null;
  }
};

const getUserRoles = (user) => {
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
};

const isStaffUser = (user) =>
  getUserRoles(user).some((r) =>
    ['ADMIN', 'RECEPTION', 'RECEPTIONIST', 'STAFF', 'HOUSEKEEPING', 'MAINTENANCE', 'ACCOUNTANT'].includes(r)
  );

const isAdminUser = (user) => getUserRoles(user).includes('ADMIN');

const StaffRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  const user = getCurrentUser();
  if (!token || !isStaffUser(user)) {
    return <Navigate to="/rooms" replace />;
  }
  return children;
};

const AdminRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  const user = getCurrentUser();
  if (!token || !isAdminUser(user)) {
    return <Navigate to="/rooms" replace />;
  }
  return children;
};

const getInitials = (nameOrEmail) => {
  if (!nameOrEmail) return 'K';
  const parts = String(nameOrEmail).trim().split(/\s+/);
  return parts[parts.length - 1].charAt(0).toUpperCase();
};

const Layout = () => {
  const navigate = useNavigate();
  const currentUser = getCurrentUser();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const [searchParams] = useSearchParams();
  const [searchText, setSearchText] = useState(searchParams.get('q') || '');

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = () => {
    authApi.logout().catch(() => {});
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    setMenuOpen(false);
    navigate('/login');
  };

  const handleHeaderSearch = (e) => {
    e.preventDefault();
    const query = searchText.trim();
    navigate(query ? `/rooms?q=${encodeURIComponent(query)}` : '/rooms');
  };

  const isStaffOrAdmin = isStaffUser(currentUser);
  const isAdmin = isAdminUser(currentUser);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      <header className="top-navbar">
        <div className="nav-left">
          <Link to="/rooms" className="nav-brand">
            <img
              src="/logo_hms.jpg"
              alt="HMS Hotel Logo"
              className="nav-logo-img"
            />
            <span>HMS Demo Hotel</span>
          </Link>

          <nav className="nav-links">
            <NavLink to="/rooms">Phòng</NavLink>
            <NavLink to="/booking">Đặt phòng</NavLink>
          </nav>
        </div>

        <div className="nav-right">
          <form onSubmit={handleHeaderSearch}>
            <input
              type="text"
              className="nav-search-input"
              placeholder="Tìm số phòng, loại phòng..."
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
            />
          </form>

          {currentUser ? (
            <div className="nav-user-menu" ref={menuRef}>
              <button
                type="button"
                className="nav-user-trigger"
                onClick={() => setMenuOpen((prev) => !prev)}
              >
                <span className="avatar-circle avatar-sm">
                  {getInitials(currentUser.full_name || currentUser.email)}
                </span>
                <span>{currentUser.full_name || currentUser.email}</span>
                <span>▾</span>
              </button>

              {menuOpen && (
                <div className="nav-dropdown">
                  <div className="nav-dropdown-header">
                    <strong>{currentUser.full_name || 'Khách hàng'}</strong>
                    <span>{currentUser.email}</span>
                  </div>
                  <Link to="/profile?tab=info" className="nav-dropdown-item" onClick={() => setMenuOpen(false)}>
                    Thông tin cá nhân
                  </Link>
                  <Link to="/profile?tab=reservations" className="nav-dropdown-item" onClick={() => setMenuOpen(false)}>
                    Lịch sử đặt phòng
                  </Link>
                  <Link to="/profile?tab=folio" className="nav-dropdown-item" onClick={() => setMenuOpen(false)}>
                    Folio của tôi
                  </Link>
                  {isStaffOrAdmin && (
                    <Link
                      to="/staff/reception"
                      className="nav-dropdown-item"
                      onClick={() => setMenuOpen(false)}
                    >
                      Trang Lễ tân / Staff
                    </Link>
                  )}
                  {isAdmin && (
                    <Link
                      to="/admin"
                      className="nav-dropdown-item"
                      onClick={() => setMenuOpen(false)}
                    >
                      Trang Quản trị (Admin)
                    </Link>
                  )}
                  <button
                    type="button"
                    className="nav-dropdown-item danger"
                    onClick={handleLogout}
                  >
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          ) : (
            <NavLink to="/login" className="nav-login-link">
              Đăng nhập
            </NavLink>
          )}
        </div>
      </header>

      <main style={{ flex: 1 }}>
        <Outlet />
      </main>
      <SiteFooter/>
    </div>
  );
};

function App() {
  useEffect(() => {
    AOS.init({
      duration: 800, // tốc độ chạy hiệu ứng (0.8s)
      once: true,    // chỉ chạy 1 lần khi cuộn tới
      offset: 80,    // cách đáy màn hình 80px thì bắt đầu hiện
    });
  }, []);
  return (
    <AuthProvider>
      <ClickEffect />
      <Router>
        <Routes>
          <Route element={<Layout />}>
            <Route path="/rooms" element={<RoomsPage />} />
            <Route path="/booking" element={<BookingPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/my-reservations" element={<MyReservationsPage />} />
            <Route path="/my-folio" element={<MyFolioPage />} />
          </Route>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/admin/*"
            element={
              <AdminRoute>
                <AdminApp />
              </AdminRoute>
            }
          />
          <Route
            path="/staff/*"
            element={
              <StaffRoute>
                <StaffPages />
              </StaffRoute>
            }
          />
          <Route path="/" element={<Navigate to="/rooms" replace />} />
          <Route path="*" element={<Navigate to="/rooms" replace />} />
        </Routes>
        <ChatWidget />
      </Router>
    </AuthProvider>
  );
}

export default App;