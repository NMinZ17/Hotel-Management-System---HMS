import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { authApi } from '../lib/api';
import { isValidVietnamPhone, VN_PHONE_ERROR_MESSAGE } from '../lib/validation';
import { useAuth } from '../context/AuthContext';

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
    otp_code: '',
  });

  const [submitting, setSubmitting] = useState(false);
  const [otpRequired, setOtpRequired] = useState(import.meta.env.DEV);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [otpCooldown, setOtpCooldown] = useState(0);
  const [otpNotice, setOtpNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    authApi
      .getRegisterOtpConfig()
      .then((res) => {
        if (typeof res.data?.otp_required === 'boolean') {
          setOtpRequired(res.data.otp_required || import.meta.env.DEV);
        }
      })
      .catch(() => { });
  }, []);

  useEffect(() => {
    if (otpCooldown <= 0) return undefined;
    const timer = setTimeout(() => setOtpCooldown((prev) => prev - 1), 1000);
    return () => clearTimeout(timer);
  }, [otpCooldown]);

  const handleChange = (e) => {
    const { name, value } = e.target;
    if (name === 'email') {
      setOtpNotice('');
      setOtpCooldown(0);
      setFormData((prev) => ({ ...prev, email: value, otp_code: '' }));
      return;
    }
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSendOtp = async () => {
    if (sendingOtp || otpCooldown > 0) return;
    setErrorMsg('');
    setSuccessMsg('');
    const email = formData.email.trim();
    if (!email || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      setErrorMsg('Vui lòng nhập email hợp lệ trước khi gửi mã OTP.');
      return;
    }
    setSendingOtp(true);
    try {
      const res =
        mode === 'forgot'
          ? await authApi.sendForgotPasswordOtp(email)
          : await authApi.sendRegisterOtp(email);
      const devOtp = res.data?.dev_otp;
      setOtpCooldown(60);
      setOtpNotice(
        devOtp
          ? `Mã OTP (môi trường dev chưa cấu hình SMTP): ${devOtp}`
          : res.data?.message ||
              (mode === 'forgot'
                ? `Nếu email tồn tại trong hệ thống, mã OTP đặt lại mật khẩu đã được gửi tới ${email}.`
                : `Nếu email hợp lệ và chưa đăng ký, mã OTP đã được gửi tới ${email}.`)
      );
    } catch (err) {
      setErrorMsg(err.message || 'Không thể gửi mã OTP.');
    } finally {
      setSendingOtp(false);
    }
  };

  const validateForm = () => {
    if (!formData.email.trim()) return 'Vui lòng nhập email.';
    if (!formData.password) return mode === 'forgot' ? 'Vui lòng nhập mật khẩu mới.' : 'Vui lòng nhập mật khẩu.';
    if (mode === 'register') {
      if (!formData.full_name.trim()) return 'Vui lòng nhập họ và tên.';
      if (!isValidVietnamPhone(formData.phone)) {
        return VN_PHONE_ERROR_MESSAGE;
      }
      if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(formData.password)) {
        return 'Mật khẩu cần ít nhất 8 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt.';
      }
      if (formData.password !== formData.confirm_password) {
        return 'Mật khẩu xác nhận không khớp.';
      }
      if (otpRequired && !/^\d{6}$/.test(formData.otp_code.trim())) {
        return 'Vui lòng nhập mã OTP gồm 6 chữ số đã gửi qua email.';
      }
    } else if (mode === 'forgot') {
      if (!/^\d{6}$/.test(formData.otp_code.trim())) {
        return 'Vui lòng nhập mã OTP gồm 6 chữ số đã gửi qua email.';
      }
      if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,}$/.test(formData.password)) {
        return 'Mật khẩu mới cần ít nhất 8 ký tự, có chữ hoa, chữ thường, số và ký tự đặc biệt.';
      }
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
        const userInfo = user || { email: formData.email.trim() };
        loginSuccess(userInfo, authToken);
        setCurrentUser(userInfo);
        setSuccessMsg('Đăng nhập thành công. Đang chuyển hướng...');
        setTimeout(() => navigate('/rooms'), 700);
      } else if (mode === 'forgot') {
        await authApi.resetPasswordComplete({
          email: formData.email.trim(),
          otp_code: formData.otp_code.trim(),
          new_password: formData.password,
        });
        setSuccessMsg('Đặt lại mật khẩu thành công. Vui lòng đăng nhập với mật khẩu mới.');
        setMode('login');
        setOtpNotice('');
        setOtpCooldown(0);
        setFormData((prev) => ({ ...prev, password: '', confirm_password: '', otp_code: '' }));
      } else if (otpRequired) {
        await authApi.registerWithOtp({
          full_name: formData.full_name.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim(),
          password: formData.password,
          otp_code: formData.otp_code.trim(),
        });
        setSuccessMsg('Xác minh OTP và đăng ký tài khoản thành công. Vui lòng đăng nhập.');
        setMode('login');
        setOtpNotice('');
        setOtpCooldown(0);
        setFormData((prev) => ({ ...prev, password: '', confirm_password: '', otp_code: '' }));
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
    authApi.logout().catch(() => { });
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
        background: 'linear-gradient(135deg, #f9f4e8 0%, #e9dcc3 100%)',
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
          boxShadow: '0 16px 40px rgba(92, 67, 44, 0.14)',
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
              {mode === 'login' ? 'Đăng nhập' : mode === 'forgot' ? 'Quên mật khẩu' : 'Đăng ký tài khoản'}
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
                  Số điện thoại <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <input id="phone" name="phone" type="tel" value={formData.phone} onChange={handleChange} disabled={submitting} placeholder="0912 345 678 hoặc +84 912 345 678" style={inputStyle} />
              </div>
            </>
          )}

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="email" style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 600 }}>
              Email <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <input
                id="email"
                name="email"
                type="email"
                value={formData.email}
                onChange={handleChange}
                disabled={submitting}
                placeholder="khachhang@example.com"
                style={{ ...inputStyle, flex: 1 }}
              />
              {((mode === 'register' && otpRequired) || mode === 'forgot') && (
                <button
                  type="button"
                  onClick={handleSendOtp}
                  disabled={sendingOtp || otpCooldown > 0 || submitting}
                  style={{
                    padding: '0 12px',
                    borderRadius: 4,
                    border: '1px solid var(--hotel-gold)',
                    background: otpCooldown > 0 ? 'transparent' : 'rgba(212, 175, 55, 0.14)',
                    color: 'var(--hotel-gold)',
                    fontWeight: 600,
                    fontSize: 12.5,
                    cursor: sendingOtp || otpCooldown > 0 ? 'not-allowed' : 'pointer',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {sendingOtp ? 'Đang gửi...' : otpCooldown > 0 ? `Gửi lại (${otpCooldown}s)` : 'Gửi mã OTP'}
                </button>
              )}
            </div>
            {((mode === 'register' && otpRequired) || mode === 'forgot') && otpNotice && (
              <p style={{ margin: '6px 0 0', fontSize: 12.5, color: '#16a34a' }}>{otpNotice}</p>
            )}
          </div>

          {((mode === 'register' && otpRequired) || mode === 'forgot') && (
            <div style={{ marginBottom: 14 }}>
              <label htmlFor="otp_code" style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 600 }}>
                {mode === 'forgot' ? 'Mã OTP đặt lại mật khẩu' : 'Mã OTP xác minh email'} <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                id="otp_code"
                name="otp_code"
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={formData.otp_code}
                onChange={handleChange}
                disabled={submitting}
                placeholder="Nhập 6 chữ số từ email"
                style={inputStyle}
              />
            </div>
          )}

          <div style={{ marginBottom: 14 }}>
            <label htmlFor="password" style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 600 }}>
              {mode === 'forgot' ? 'Mật khẩu mới' : 'Mật khẩu'} <span style={{ color: '#ef4444' }}>*</span>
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

          {(mode === 'register' || mode === 'forgot') && (
            <div style={{ marginBottom: 18 }}>
              <label htmlFor="confirm_password" style={{ display: 'block', marginBottom: 6, fontSize: 13, fontWeight: 600 }}>
                {mode === 'forgot' ? 'Xác nhận mật khẩu mới' : 'Xác nhận mật khẩu'} <span style={{ color: '#ef4444' }}>*</span>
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
            {submitting
              ? 'Đang xử lý...'
              : mode === 'login'
                ? 'Đăng nhập'
                : mode === 'forgot'
                  ? 'Đặt lại mật khẩu'
                  : 'Đăng ký ngay'}
          </button>
        </form>

        <div style={{ marginTop: 20, textAlign: 'center', fontSize: 13.5, color: 'var(--hotel-muted)' }}>
          {mode === 'login' ? (
            <>
              <div style={{ marginBottom: 10 }}>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setMode('forgot');
                    setErrorMsg('');
                    setSuccessMsg('');
                    setOtpNotice('');
                    setOtpCooldown(0);
                    setFormData((prev) => ({ ...prev, password: '', confirm_password: '', otp_code: '' }));
                  }}
                  style={{ background: 'none', border: 'none', color: 'var(--hotel-gold)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline', fontSize: 13 }}
                >
                  Quên mật khẩu?
                </button>
              </div>
              Chưa có tài khoản?{' '}
              <button
                type="button"
                disabled={submitting}
                onClick={() => { setMode('register'); setErrorMsg(''); setSuccessMsg(''); setOtpNotice(''); }}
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
                onClick={() => { setMode('login'); setErrorMsg(''); setSuccessMsg(''); setOtpNotice(''); }}
                style={{ background: 'none', border: 'none', color: 'var(--hotel-gold)', fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}
              >
                Quay lại đăng nhập
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}