import { useCallback, useEffect, useMemo, useState } from 'react';
import CrudPage from '../common/CrudPage.jsx';
import { StatusTag } from '../common/ui.jsx';
import { count } from '../common/utils.js';
import { guestApi } from '../../../lib/api.js';
import { isValidVietnamPhone, VN_PHONE_ERROR_MESSAGE } from '../../../lib/validation.js';

const GUEST_STATUS = {
  in: { label: 'Đang lưu trú', tone: 'success' },
  out: { label: 'Không lưu trú', tone: 'neutral' },
};

const ACCOUNT_STATUS = {
  linked: { label: 'Có tài khoản', tone: 'info' },
  walkin: { label: 'Khách vãng lai', tone: 'gold' },
};

const mapGuest = (g) => ({
  id: g.guest_id,
  full_name: g.full_name ?? '',
  name: g.full_name ?? '',
  phone: g.phone ?? '',
  email: g.email ?? '',
  reservation_count: Number(g.reservation_count ?? 0),
  stay_count: Number(g.stay_count ?? 0),
  status: g.in_house ? 'in' : 'out',
  accountType: g.user_id ? 'linked' : 'walkin',
});

export default function GuestsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadGuests = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await guestApi.list({ limit: 200 });
      setRows(Array.isArray(res.data) ? res.data.map(mapGuest) : []);
    } catch (err) {
      setError(err?.message || 'Không thể tải danh sách khách hàng.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGuests();
  }, [loadGuests]);

  const handleSave = async (values, modal) => {
    const payload = {
      full_name: String(values.full_name || '').trim(),
      phone: String(values.phone || '').trim(),
      email: String(values.email || '').trim() || null,
    };
    if (!payload.full_name || !payload.phone) {
      throw new Error('Họ tên và số điện thoại là bắt buộc.');
    }
    if (!isValidVietnamPhone(payload.phone)) {
      throw new Error(VN_PHONE_ERROR_MESSAGE);
    }
    if (modal.mode === 'edit') {
      await guestApi.update(modal.row.id, payload);
    } else {
      await guestApi.create(payload);
    }
    await loadGuests();
  };

  const handleDelete = async (row) => {
    await guestApi.remove(row.id);
    await loadGuests();
  };

  const config = useMemo(
    () => ({
      title: 'Khách hàng',
      subtitle: 'Quản lý hồ sơ khách hàng, liên hệ và lịch sử lưu trú thực tế.',
      addLabel: 'Thêm khách',
      noun: 'khách hàng',
      label: (r) => r.name,
      exportName: 'khach-hang',
      searchKeys: ['name', 'phone', 'email'],
      searchPlaceholder: 'Tìm theo tên, số điện thoại hoặc email...',
      rows,
      stats: (list) => [
        { label: 'Tổng khách hàng', value: list.length, note: 'Trong hệ thống' },
        { label: 'Đang lưu trú', value: count(list, (r) => r.status === 'in'), note: 'IN_HOUSE' },
        { label: 'Có tài khoản web', value: count(list, (r) => r.accountType === 'linked'), note: 'Đã đăng ký' },
        {
          label: 'Tổng lượt lưu trú',
          value: list.reduce((sum, r) => sum + r.stay_count, 0),
          note: 'Lịch sử stay',
        },
      ],
      tabs: [
        { id: 'all', label: 'Tất cả khách', match: () => true },
        { id: 'in', label: 'Đang lưu trú', match: (r) => r.status === 'in' },
        { id: 'linked', label: 'Có tài khoản', match: (r) => r.accountType === 'linked' },
      ],
      filters: [],
      columns: [
        {
          key: 'name',
          label: 'Khách hàng',
          render: (r) => (
            <div className="cell-stack">
              <strong>{r.name}</strong>
              <small>{r.email || 'Chưa có email'}</small>
            </div>
          ),
          text: (r) => r.name,
        },
        { key: 'phone', label: 'Điện thoại' },
        { key: 'reservation_count', label: 'Số đơn đặt' },
        { key: 'stay_count', label: 'Số lượt lưu trú' },
        {
          key: 'accountType',
          label: 'Loại hồ sơ',
          render: (r) => <StatusTag map={ACCOUNT_STATUS} value={r.accountType} />,
          text: (r) => ACCOUNT_STATUS[r.accountType]?.label ?? '',
        },
        {
          key: 'status',
          label: 'Tình trạng',
          render: (r) => <StatusTag map={GUEST_STATUS} value={r.status} />,
          text: (r) => GUEST_STATUS[r.status]?.label ?? '',
        },
      ],
      fields: [
        { name: 'full_name', label: 'Họ và tên', required: true, placeholder: 'Nguyễn Văn A' },
        { name: 'phone', label: 'Số điện thoại', required: true, placeholder: '0901234567' },
        { name: 'email', label: 'Email (tùy chọn)', type: 'email', full: true, placeholder: 'khach@example.com' },
      ],
      onSave: handleSave,
      onDelete: handleDelete,
    }),
    [rows]
  );

  if (loading) return <div className="admin-dashboard"><p>Đang tải danh sách khách hàng...</p></div>;
  if (error) {
    return (
      <div className="admin-dashboard">
        <h2>Khách hàng</h2>
        <p role="alert">{error}</p>
        <button type="button" className="btn-secondary" onClick={loadGuests}>Thử lại</button>
      </div>
    );
  }

  return <CrudPage config={config} />;
}
