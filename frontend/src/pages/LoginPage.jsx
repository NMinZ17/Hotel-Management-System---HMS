import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authApi } from '../lib/api';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  {
    label: 'Admin (Quản trị)',
    user: { user_id: 1, employee_id: 1, full_name: 'Quản trị viên (Mẫu)', email: 'admin@hms.example', role: 'ADMIN', roles: ['ADMIN'] },
    redirect: '/admin',
  },
  {
    label: 'Lễ tân',
    user: { user_id: 2, employee_id: 2, full_name: 'Lễ tân (Mẫu)', email: 'letan@hms.example', role: 'RECEPTION', roles: ['RECEPTION'] },
    redirect: '/staff/reception',
  },
  {
    label: 'Buồng phòng',
    user: { user_id: 3, employee_id: 3, full_name: 'Buồng phòng (Mẫu)', email: 'buongphong@hms.example', role: 'HOUSEKEEPING', roles: ['HOUSEKEEPING'] },
    redirect: '/staff/housekeeping',
  },
  {
    label: 'Kỹ thuật',
    user: { user_id: 4, employee_id: 4, full_name: 'Kỹ thuật (Mẫu)', email: 'kythuat@hms.example', role: 'MAINTENANCE', roles: ['MAINTENANCE'] },
    redirect: '/staff/housekeeping',
  },
  {
    label: 'Khách hàng',
    user: { user_id: 5, full_name: 'Khách hàng (Mẫu)', email: 'khach1@hms.example', role: 'GUEST', roles: ['GUEST'] },
    redirect: '/rooms',
  },
];

export default function LoginPage() {
  const navigate = useNavigate();
  const { loginSuccess, logout } = useAuth();
  const [mode, setMode] = useState('login');
  const [currentUser, setCurrentUser] = useState(() => {
    const savedUser = localStorage.getItem('user');
    if (!savedUser) return null;
    try {
      return JSON.parse(savedUser);
    } catch {
      localStorage.removeItem('user');
      return null;
    }
  });
  const [showPassword, setShowPassword] = useState(false);

  const [formData, setFormData] = useState({
    full_name: '',
    email: '',
    phone: '',
    password: '',
    confirm_password: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const handleDemoLogin = (account) => {
    const demoToken = `demo-token-${account.user.role.toLowerCase()}`;
    loginSuccess(account.user, demoToken);
    setCurrentUser(account.user);
    setErrorMsg('');
    setSuccessMsg(`Đã đăng nhập mẫu với vai trò ${account.label}. Đang chuyển hướng...`);
    setTimeout(() => navigate(account.redirect), 350);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const validateForm = () => {
    if (!formData.email.trim()) return 'Vui lòng nhập email.';
    if (!formData.password) return 'Vui lòng nhập mật khẩu.';
    if (mode === 'register') {
      if (!formData.full_name.trim()) return 'Vui lòng nhập họ và tên.';
      if (formData.password.length < 8) return 'Mật khẩu cần tối thiểu 8 ký tự.';
      if (formData.password !== formData.confirm_password) {
        return 'Mật khẩu xác nhận không khớp.';
      }
    }
    return '';
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setErrorMsg('');
    setSuccessMsg('');

    const validationError = validateForm();
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await authApi.login({
          email: formData.email.trim(),
          password: formData.password,
        });
        const { access_token, token, user } = res.data;
        const authToken = access_token || token;
        if (authToken) localStorage.setItem('token', authToken);
        const userInfo = user || { email: formData.email.trim() };
        localStorage.setItem('user', JSON.stringify(userInfo));
        setCurrentUser(userInfo);
        setSuccessMsg('Đăng nhập thành công. Đang chuyển hướng...');
        setTimeout(() => navigate('/rooms'), 700);
      } else {
        await authApi.register({
          full_name: formData.full_name.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          password: formData.password,
        });
        setSuccessMsg('Đăng ký tài khoản thành công. Vui lòng đăng nhập.');
        setMode('login');
        setFormData((prev) => ({ ...prev, password: '', confirm_password: '' }));
      }
    } catch (err) {
      setErrorMsg(err.message || 'Không thể xác thực tài khoản.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogout = () => {
    authApi.logout().catch(() => {});
    logout();
    setCurrentUser(null);
    setSuccessMsg('Đã đăng xuất khỏi hệ thống.');
    setErrorMsg('');
  };

  const inputStyle = {
    width: '100%',
    padding: '10px 12px',
    border: '1px solid var(--hotel-input-border)',
    borderRadius: 4,
    fontSize: 14,
    backgroundColor: 'var(--hotel-input-bg)',
    color: 'var(--hotel-input-text)',
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #0f1115 0%, #1c2029 100%)',
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          backgroundColor: 'var(--hotel-surface)',
          color: 'var(--hotel-text)',
          border: '1px solid var(--hotel-border)',
          borderRadius: 8,
          padding: '36px 32px',
          boxShadow: '0 20px 50px rgba(0,0,0,0.4)',
          borderTop: '4px solid var(--hotel-gold)',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: 24 }}>
          <Link to="/rooms" style={{ textDecoration: 'none' }}>
            <div
              style={{
                display: 'inline-block',
                border: '1.5px solid var(--hotel-gold)',
                color: 'var(--hotel-gold)',
                padding: '4px 10px',
                fontSize: 12,
                fontWeight: 700,
                letterSpacing: 1.5,
                marginBottom: 8,
              }}
            >
              HMS
            </div>
            <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 26, margin: 0, color: 'var(--hotel-text-heading)' }}>
              {mode === 'login' ? 'Đăng nhập' : 'Đăng ký tài khoản'}
            </h1>
          </Link>
        </div>

        {currentUser && (
          <div
            style={{
              padding: 12,
              marginBottom: 16,
              backgroundColor: 'rgba(22, 163, 74, 0.12)',
              border: '1px solid rgba(22, 163, 74, 0.35)',
              borderRadius: 4,
              fontSize: 13,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <span>Đang đăng nhập: <strong>{currentUser.full_name || currentUser.email}</strong></span>
            <button
              type="button"
              onClick={handleLogout}
              style={{ background: 'none', border: 'none', color: '#ef4444', fontWeight: 600, cursor: 'pointer' }}
            >
              Thoát
            </button>
          </div>
        )}

        {errorMsg && (
          <div role="alert" style={{ padding: 12, marginBottom: 16, background: 'rgba(220,38,38,0.12)', border: '1px solid rgba(220,38,38,0.35)', color: '#ef4444', borderRadius: 4, fontSize: 13.5 }}>
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div role="status" style={{ padding: 12, marginBottom: 16, background: 'rgba(22,163,74,0.12)', border: '1px solid rgba(22,163,74,0.35)', color: '#16a34a', borderRadius: 4, fontSize: 13.5 }}>
            {successMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate>
          {mode === 'register' && (
            <>
              <div style={{ marginBottom: 14 }}>
                <label htmlFor="full_name" style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 600 }}>
                  Họ và tên <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input id="full_name" name="full_name" type="text" value={formData.full_name} onChange={handleChange} disabled={submitting} placeholder="Nguyễn Văn A" style={inputStyle} />
              </div>

              <div style={{ marginBottom: 14 }}>
                <label htmlFor="phone" style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 600 }}>
                  Số điện thoại
                </label>
                <input id="phone" name="phone" type="tel" value={formData.phone} onChange={handleChange} disabled={submitting} placeholder="0912345678" style={inputStyle} />
              </div>
            </>
          )}

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="email" style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 600 }}>
              Email <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <input id="email" name="email" type="email" value={formData.email} onChange={handleChange} disabled={submitting} placeholder="khachhang@example.com" style={inputStyle} />
          </div>

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="password" style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 600 }}>
              Mật khẩu <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                value={formData.password}
                onChange={handleChange}
                disabled={submitting}
                style={{ ...inputStyle, paddingRight: 42 }}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  color: 'var(--hotel-muted)',
                  cursor: 'pointer',
                  fontSize: 14,
                }}
              >
                {showPassword ? '🙈' : '👁'}
              </button>
            </div>
          </div>

          {mode === 'register' && (
            <div style={{ marginBottom: 18 }}>
              <label htmlFor="confirm_password" style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 600 }}>
                Xác nhận mật khẩu <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                id="confirm_password"
                name="confirm_password"
                type={showPassword ? 'text' : 'password'}
                value={formData.confirm_password}
                onChange={handleChange}
                disabled={submitting}
                style={inputStyle}
              />
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            style={{
              width: '100%',
              padding: '12px',
              backgroundColor: submitting ? '#6b7280' : 'var(--hotel-gold)',
              color: '#0f1115',
              border: 'none',
              borderRadius: 4,
              fontWeight: 700,
              fontSize: 13.5,
              letterSpacing: 0.8,
              textTransform: 'uppercase',
              cursor: submitting ? 'not-allowed' : 'pointer',
              marginTop: 6,
            }}
          >
            {submitting ? 'Đang xử lý...' : mode === 'login' ? 'Đăng nhập' : 'Đăng ký ngay'}
          </button>
        </form>

        <div style={{ marginTop: 20, textAlign: 'center', fontSize: 13.5, color: 'var(--hotel-muted)' }}>
          {mode === 'login' ? (
            <>
              Chưa có tài khoản?{' '}
              <button
                type="button"
                disabled={submitting}
                onClick={() => { setMode('register'); setErrorMsg(''); setSuccessMsg(''); }}
                style={{ background: 'none', border: 'none', color: 'var(--hotel-gold)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
              >
                Đăng ký ngay
              </button>
            </>
          ) : (
            <>
              Đã có tài khoản?{' '}
              <button
                type="button"
                disabled={submitting}
                onClick={() => { setMode('login'); setErrorMsg(''); setSuccessMsg(''); }}
                style={{ background: 'none', border: 'none', color: 'var(--hotel-gold)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
              >
                Quay lại đăng nhập
              </button>
            </>
          )}
        </div>
        {import.meta.env.DEV && (
          <div
            style={{
              marginTop: 20,
              paddingTop: 16,
              borderTop: '1px solid var(--hotel-input-border)',
            }}
          >
            <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--hotel-gold)', marginBottom: 8 }}>
              Đăng nhập nhanh tài khoản mẫu (chỉ hiển thị trong môi trường DEV):
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.user.email}
                  type="button"
                  onClick={() => handleDemoLogin(acc)}
                  style={{
                    padding: '6px 10px',
                    fontSize: 12,
                    fontWeight: 600,
                    borderRadius: 4,
                    border: '1px solid var(--hotel-gold)',
                    backgroundColor: 'transparent',
                    color: 'var(--hotel-gold)',
                    cursor: 'pointer',
                  }}
                >
                  {acc.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}