import { useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link, NavLink, useNavigate, useSearchParams, Outlet} from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import RoomsPage from './pages/RoomsPage';
import LoginPage from './pages/LoginPage';
import BookingPage from './pages/BookingPage';
import MyReservationsPage from './pages/MyReservationsPage';
import MyFolioPage from './pages/MyFolioPage';
import ReceptionPage from './pages/reception/ReceptionPage';
import AdminApp from './pages/Admin/AdminPages';
import StaffPages from './pages/staff/StaffPages';
import './App.css';

// Hàm đọc thông tin user hiện tại từ localStorage
const getCurrentUser = () => {
  try {
    const saved = localStorage.getItem('user');
    return saved ? JSON.parse(saved) : null;
  } catch {
    localStorage.removeItem('user');
    return null;
  }
};
const isStaffUser = (user) => {
  const roles = Array.isArray(user?.roles)
    ? user.roles.map((r) => String(r).toUpperCase())
    : user?.role
      ? [String(user.role).toUpperCase()]
      : [];
  return roles.some((r) => ['ADMIN', 'RECEPTION', 'STAFF'].includes(r));
};

// Bảo vệ route /reception: chỉ cho phép role là staff hoặc admin
const StaffRoute = ({ children }) => {
  const token = localStorage.getItem('token');
  const user = getCurrentUser();

  if (!token || !isStaffUser(user)) {
    return <Navigate to="/rooms" replace />;
  }
  return children;
};

// Layout cơ bản có thanh điều hướng
const Layout = ({ children }) => {
    const navigate = useNavigate();
    let currentUser = null;
    
    try {
        const raw = localStorage.getItem('user');
        if (raw) currentUser = JSON.parse(raw);
    } catch {
        localStorage.removeItem('user');
    }

    const handleLogout = () => {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/login');
    };

    const [searchParams] = useSearchParams();
    const [searchText, setSearchText] = useState(searchParams.get('q') || '');

    const handleHeaderSearch = (e) => {
        e.preventDefault();
        const query = searchText.trim();
        navigate(query ? `/rooms?q=${encodeURIComponent(query)}` : '/rooms');
    };
    const isStaffOrAdmin = isStaffUser(currentUser);

    return (
        <div>
            <header className="top-navbar">
                <div className="nav-left">
                    <Link to="/rooms" className="nav-brand">
                        <span className="nav-logo-badge">HMS</span>
                        <span>HMS Demo Hotel</span>
                    </Link>

                    <nav className="nav-links">
                        <NavLink to="/rooms">Phòng</NavLink>
                        <NavLink to="/booking">Đặt phòng</NavLink>
                        <NavLink to="/my-reservations">Lịch sử đặt phòng</NavLink>
                        <NavLink to="/my-folio">Folio của tôi</NavLink>
                    </nav>
                </div>
                
                <div className="nav-right">
                    <form onSubmit={handleHeaderSearch} className="nav-search-form">
                        <input
                        type="text"
                        className="nav-search-input"
                        placeholder="Tìm kiếm số phòng, loại phòng..."
                        value={searchText}
                        onChange={(e) => setSearchText(e.target.value)}
                        />
                    </form>
                    
                    <div className="nav-user-box">
                        {currentUser ? (
                            <>
                                <span>
                                    Xin chào, <strong>{currentUser.full_name || currentUser.email}</strong>
                                </span>
                                {isStaffOrAdmin && (
                                    <Link to="/staff/reception" className="nav-login-link">
                                        Staff
                                    </Link>
                                )}
                                <button type="button" onClick={handleLogout} className="nav-logout-btn">
                                    Đăng xuất
                                </button>
                            </>
                        ) : (
                        <NavLink to="/login" className="nav-login-link">
                            Đăng nhập
                        </NavLink>
                        )}
                    </div>
                </div>
            </header>

            <main><Outlet /></main>
        </div>
    );
};

function App() {
  return (
    <AuthProvider>
        <Router>
            <Routes>
                <Route element={<Layout />}>
                    <Route path="/rooms" element={<RoomsPage />} />
                    <Route path="/booking" element={<BookingPage />} />
                    <Route path="/my-reservations" element={<MyReservationsPage />} />
                    <Route path="/my-folio" element={<MyFolioPage />} />
                </Route>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/admin/*" element={<AdminApp />} />
                <Route path="/staff/*" element={<StaffRoute><StaffPages /></StaffRoute>} />
                <Route path="/" element={<Navigate to="/rooms" replace />} />
                <Route path="*" element={<Navigate to="/rooms" replace />} />
            </Routes>
        </Router>
    </AuthProvider>
  );
}

export default App;
