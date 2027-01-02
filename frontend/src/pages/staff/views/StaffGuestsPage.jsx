import { useCallback, useEffect, useMemo, useState } from 'react';
import { guestApi } from '../../../lib/api.js';
import { isValidVietnamPhone, VN_PHONE_ERROR_MESSAGE } from '../../../lib/validation.js';
import StaffPageHead from '../common/StaffPageHead';

export default function StaffGuestsPage() {
  const [guests, setGuests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingGuest, setEditingGuest] = useState(null);
  const [form, setForm] = useState({ full_name: '', phone: '', email: '' });
  const [saving, setSaving] = useState(false);

  const loadGuests = useCallback(async (qValue = '') => {
    setLoading(true);
    setError('');
    try {
      const res = await guestApi.list({ q: qValue || undefined, limit: 200 });
      setGuests(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      setError(err?.message || 'Không thể tải danh sách khách hàng.');
      setGuests([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGuests();
  }, [loadGuests]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return guests;
    return guests.filter(
      (g) =>
        String(g.full_name || '').toLowerCase().includes(q) ||
        String(g.phone || '').toLowerCase().includes(q) ||
        String(g.email || '').toLowerCase().includes(q)
    );
  }, [guests, search]);

  const openAdd = () => {
    setEditingGuest(null);
    setForm({ full_name: '', phone: '', email: '' });
    setNotice('');
    setError('');
    setFormOpen(true);
  };

  const openEdit = (guest) => {
    setEditingGuest(guest);
    setForm({
      full_name: guest.full_name || '',
      phone: guest.phone || '',
      email: guest.email || '',
    });
    setNotice('');
    setError('');
    setFormOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        full_name: form.full_name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
      };
      if (!isValidVietnamPhone(payload.phone)) {
        setError(VN_PHONE_ERROR_MESSAGE);
        return;
      }
      if (editingGuest) {
        await guestApi.update(editingGuest.guest_id, payload);
        setNotice(`Đã cập nhật hồ sơ khách #${editingGuest.guest_id}.`);
      } else {
        await guestApi.create(payload);
        setNotice('Đã tạo hồ sơ khách hàng mới.');
      }
      setFormOpen(false);
      await loadGuests();
    } catch (err) {
      setError(err?.message || 'Không thể lưu hồ sơ khách hàng.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="staff-page">
      <StaffPageHead
        title="Thông tin khách hàng"
        description="Tra cứu, tạo mới và cập nhật hồ sơ khách hàng lưu trú."
      />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 16 }}>
        <input
          type="search"
          placeholder="Tìm theo tên, số điện thoại, email..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          style={{ minWidth: 260, flex: '1 1 260px' }}
        />
        <button type="button" className="btn-secondary" onClick={() => loadGuests(search)} disabled={loading}>
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
        <button type="button" className="btn-primary" onClick={openAdd}>
          + Thêm khách
        </button>
      </div>

      {error && (
        <div className="staff-notice" role="alert" style={{ borderColor: '#fecaca', color: '#b91c1c', marginBottom: 14 }}>
          {error}
        </div>
      )}
      {notice && (
        <div className="staff-notice" style={{ borderColor: '#bbf7d0', color: '#15803d', marginBottom: 14 }}>
          {notice}
        </div>
      )}

      {formOpen && (
        <form onSubmit={handleSave} className="staff-notice" style={{ marginBottom: 16 }}>
          <h3 style={{ marginBottom: 12 }}>
            {editingGuest ? `Cập nhật khách #${editingGuest.guest_id}` : 'Thêm hồ sơ khách hàng mới'}
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            <label>
              <div>Họ và tên *</div>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
                style={{ width: '100%' }}
              />
            </label>
            <label>
              <div>Số điện thoại *</div>
              <input
                type="text"
                required
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                style={{ width: '100%' }}
              />
            </label>
            <label>
              <div>Email (tùy chọn)</div>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                style={{ width: '100%' }}
              />
            </label>
          </div>
          <div style={{ display: 'flex', gap: 10, marginTop: 12 }}>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving ? 'Đang lưu...' : 'Lưu thông tin'}
            </button>
            <button type="button" className="btn-secondary" onClick={() => setFormOpen(false)}>
              Hủy
            </button>
          </div>
        </form>
      )}

      <div className="staff-table-wrap">
        <table className="staff-table">
          <thead>
            <tr>
              <th>Mã</th>
              <th>Họ tên</th>
              <th>Điện thoại</th>
              <th>Email</th>
              <th>Đơn đặt</th>
              <th>Lưu trú</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} style={{ textAlign: 'center', padding: 20 }}>
                  {loading ? 'Đang tải danh sách khách hàng...' : 'Không có khách hàng nào phù hợp.'}
                </td>
              </tr>
            ) : (
              filtered.map((g) => (
                <tr key={g.guest_id}>
                  <td><strong>#{g.guest_id}</strong></td>
                  <td>{g.full_name}</td>
                  <td>{g.phone}</td>
                  <td>{g.email || '—'}</td>
                  <td>{g.reservation_count}</td>
                  <td>{g.stay_count}</td>
                  <td>{g.in_house ? 'Đang lưu trú' : 'Không lưu trú'}</td>
                  <td>
                    <button type="button" className="btn-secondary" onClick={() => openEdit(g)}>
                      Sửa
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
