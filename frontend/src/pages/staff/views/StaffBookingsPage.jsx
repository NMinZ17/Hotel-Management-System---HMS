import { useCallback, useEffect, useMemo, useState } from 'react';
import { receptionApi, reservationApi } from '../../../lib/api';
import StaffPageHead from '../common/StaffPageHead';

const STATUS_LABELS = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  CHECKED_IN: 'Đang lưu trú',
  CHECKED_OUT: 'Đã trả phòng',
  CANCELLED: 'Đã hủy',
};

const TABS = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'PENDING', label: 'Chờ xác nhận' },
  { id: 'CONFIRMED', label: 'Đã xác nhận' },
  { id: 'CHECKED_IN', label: 'Đang lưu trú' },
  { id: 'CHECKED_OUT', label: 'Đã trả phòng' },
  { id: 'CANCELLED', label: 'Đã hủy' },
];

export default function StaffBookingsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('ALL');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await receptionApi.searchReservations();
      setRows(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      setRows([]);
      setError(err?.message || 'Không thể tải danh sách đặt phòng từ máy chủ.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      loadBookings();
    }, 0);
    return () => clearTimeout(id);
  }, [loadBookings]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const st = String(r.status || '').toUpperCase();
      if (tab !== 'ALL' && st !== tab) return false;
      if (!q) return true;
      const roomNums = (r.rooms || []).map((rm) => rm.room_number).join(' ').toLowerCase();
      return (
        String(r.reservation_id).includes(q) ||
        roomNums.includes(q) ||
        String(r.note || '').toLowerCase().includes(q)
      );
    });
  }, [rows, tab, search]);

  const handleCheckIn = async (id) => {
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      await reservationApi.checkIn(id);
      setNotice(`Đã check-in đơn #${id} thành công.`);
      await loadBookings();
    } catch (err) {
      setError(err?.message || 'Không thể check-in đơn này.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (id) => {
    setBusyId(id);
    setError('');
    setNotice('');
    try {
      await reservationApi.cancel(id);
      setNotice(`Đã hủy đơn #${id}.`);
      await loadBookings();
    } catch (err) {
      setError(err?.message || 'Không thể hủy đơn này.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="staff-page">
      <StaffPageHead
        title="Thông tin đặt phòng"
        description="Tra cứu, lọc trạng thái, nhận phòng (check-in) và hủy đơn đặt phòng."
        action={
          <button
            type="button"
            className="staff-action-btn"
            onClick={loadBookings}
            disabled={loading}
          >
            {loading ? 'Đang tải...' : 'Làm mới'}
          </button>
        }
      />

      {error && (
        <div className="staff-alert staff-alert--error" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="staff-alert-close"
            aria-label="Đóng thông báo"
            onClick={() => setError('')}
          >
            ×
          </button>
        </div>
      )}

      {notice && (
        <div className="staff-alert staff-alert--success" role="status">
          <span>{notice}</span>
          <button
            type="button"
            className="staff-alert-close"
            aria-label="Đóng thông báo"
            onClick={() => setNotice('')}
          >
            ×
          </button>
        </div>
      )}

      <div
        className="staff-toolbar"
        style={{ display: 'flex', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}
      >
        <div className="staff-tabs" style={{ marginBottom: 0 }}>
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`staff-tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          className="staff-search-input"
          style={{ maxWidth: 280 }}
          placeholder="Tìm theo mã đơn, số phòng..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="staff-table-wrapper">
        <table className="staff-data-table">
          <thead>
            <tr>
              <th>Mã đơn</th>
              <th>Phòng</th>
              <th>Nhận phòng</th>
              <th>Trả phòng</th>
              <th style={{ textAlign: 'right' }}>Tổng tiền</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className="staff-empty">
                  {loading ? 'Đang tải danh sách đặt phòng...' : 'Không có đơn đặt phòng phù hợp.'}
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const firstRoom = r.rooms?.[0];
                const roomText = (r.rooms || []).map((rm) => rm.room_number).join(', ') || '--';
                const st = String(r.status || '').toUpperCase();
                const canAct = st === 'PENDING' || st === 'CONFIRMED';
                return (
                  <tr key={r.reservation_id}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <strong>#{r.reservation_id}</strong>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>{roomText}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{firstRoom?.check_in_date || '--'}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{firstRoom?.check_out_date || '--'}</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap', fontWeight: 600 }}>
                      {Number(r.total_price ?? 0).toLocaleString('vi-VN')} ₫
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={`staff-status staff-status-${st.toLowerCase()}`}>
                        {STATUS_LABELS[st] || st}
                      </span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {canAct ? (
                        <div className="staff-action-group">
                          <button
                            type="button"
                            className="staff-action-btn staff-action-btn--primary"
                            disabled={busyId === r.reservation_id}
                            onClick={() => handleCheckIn(r.reservation_id)}
                          >
                            Check-in
                          </button>
                          <button
                            type="button"
                            className="staff-action-btn staff-action-btn--danger"
                            disabled={busyId === r.reservation_id}
                            onClick={() => handleCancel(r.reservation_id)}
                          >
                            Hủy
                          </button>
                        </div>
                      ) : (
                        <span>--</span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
