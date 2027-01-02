import { useState, useEffect } from 'react';
import { authApi } from '../../lib/api';
import { isValidVietnamPhone, VN_PHONE_ERROR_MESSAGE } from '../../lib/validation';
import MyReservationsPage from './MyReservationsPage';
import { useAuth } from '../../context/AuthContext';
import { useSearchParams } from 'react-router-dom';
import MyFolioPage from './MyFolioPage';

export default function ProfilePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') || 'info';
  const setActiveTab = (tab) => setSearchParams({ tab });
  const { loginSuccess } = useAuth();
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    phone: '',
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState({ type: '', text: '' });

  useEffect(() => {
    const loadProfile = async () => {
      try {
        const res = await authApi.getMe();
        const u = res.data || {};
        setForm({
          full_name: u.full_name || '',
          email: u.email || '',
          phone: u.phone || '',
        });
        localStorage.setItem('user', JSON.stringify(u));
      } catch {
        // Fallback từ localStorage nếu chưa có mạng
        const saved = localStorage.getItem('user');
        if (saved) {
          const u = JSON.parse(saved);
          setForm({
            full_name: u.full_name || '',
            email: u.email || '',
            phone: u.phone || '',
          });
        }
      } finally {
        setLoading(false);
      }
    };
    loadProfile();
  }, []);

  const handleSave = async (e) => {
    e.preventDefault();
    setMessage({ type: '', text: '' });

    const fullName = form.full_name.trim();
    const phone = form.phone.trim();
    if (!fullName) {
      setMessage({ type: 'error', text: 'Vui lòng nhập họ và tên.' });
      return;
    }
    if (phone && !isValidVietnamPhone(phone)) {
      setMessage({ type: 'error', text: VN_PHONE_ERROR_MESSAGE });
      return;
    }

    setSaving(true);
    try {
      const res = await authApi.updateMe({ full_name: fullName, phone });
      loginSuccess(res.data, localStorage.getItem('token'));
      setMessage({ type: 'success', text: 'Đã cập nhật thông tin cá nhân.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message || 'Cập nhật thất bại.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="main-container">
      <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: 32, marginBottom: 24 }}>
        Tài khoản của tôi
      </h1>

      <div className="profile-layout">
        <aside className="profile-card" style={{ height: 'fit-content' }}>
          <div style={{ textAlign: 'center', paddingBottom: 18, marginBottom: 16, borderBottom: '1px solid var(--hotel-border)' }}>
            <div className="avatar-circle avatar-lg">
              {(form.full_name || form.email || 'K').trim().split(/\s+/).pop().charAt(0).toUpperCase()}
            </div>
            <div style={{ fontFamily: 'var(--font-serif)', fontSize: 18, fontWeight: 600, color: 'var(--hotel-text-heading)' }}>
              {form.full_name || 'Khách hàng'}
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--hotel-muted)', marginTop: 2 }}>
              {form.email}
            </div>
            {form.phone && (
              <div style={{ fontSize: 12.5, color: 'var(--hotel-muted)', marginTop: 2 }}>
                {form.phone}
              </div>
            )}
          </div>
          <button
            type="button"
            className={`profile-tab-btn ${activeTab === 'info' ? 'active' : ''}`}
            onClick={() => setActiveTab('info')}
          >
            Thông tin cá nhân
          </button>
          <button
            type="button"
            className={`profile-tab-btn ${activeTab === 'reservations' ? 'active' : ''}`}
            onClick={() => setActiveTab('reservations')}
          >
            Lịch sử đặt phòng
          </button>
          <button
            type="button"
            className={`profile-tab-btn ${activeTab === 'folio' ? 'active' : ''}`}
            onClick={() => setActiveTab('folio')}
          >
            Folio của tôi
          </button>
        </aside>

        <section className="profile-card">
          {activeTab === 'info' ? (
            loading ? (
              <p>Đang tải thông tin...</p>
            ) : (
              <form onSubmit={handleSave} style={{ maxWidth: 480 }}>
                <h2 style={{ fontFamily: 'var(--font-serif)', marginBottom: 16 }}>
                  Thông tin đã đăng ký
                </h2>

                {message.text && (
                  <div
                    style={{
                      padding: '10px 14px',
                      borderRadius: 4,
                      marginBottom: 16,
                      fontSize: 13.5,
                      background: message.type === 'success' ? '#f0fdf4' : '#fef2f2',
                      color: message.type === 'success' ? '#15803d' : '#b91c1c',
                      border: `1px solid ${message.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
                    }}
                  >
                    {message.text}
                  </div>
                )}

                <div className="profile-form-group">
                  <label>Họ và tên</label>
                  <input
                    type="text"
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    required
                  />
                </div>

                <div className="profile-form-group">
                  <label>Email (không thể thay đổi)</label>
                  <input type="email" value={form.email} disabled style={{ opacity: 0.6, cursor: 'not-allowed' }} />
                </div>

                <div className="profile-form-group">
                  <label>Số điện thoại</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="Nhập số điện thoại..."
                  />
                </div>

                <button type="submit" className="btn-room-detail" disabled={saving}>
                  {saving ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </form>
            )
          ) : (
            activeTab === 'folio' ? <MyFolioPage /> : <MyReservationsPage />
          )}
        </section>
      </div>
    </div>
  );
}