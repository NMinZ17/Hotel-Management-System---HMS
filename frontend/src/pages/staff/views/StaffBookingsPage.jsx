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
            className="staff-btn"
            onClick={loadBookings}
            disabled={loading}
          >
            {loading ? 'Đang tải...' : 'Làm mới'}
          </button>
        }
      />

      {error && (
        <div className="staff-notice" style={{ borderLeftColor: '#b91c1c', marginBottom: 16 }}>
          <p>{error}</p>
        </div>
      )}
      {notice && (
        <div className="staff-notice" style={{ marginBottom: 16 }}>
          <p>{notice}</p>
        </div>
      )}

      <div className="staff-filter-bar" style={{ marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'space-between' }}>
        <div className="staff-tabs">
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
          className="staff-input"
          style={{ maxWidth: 280 }}
          placeholder="Tìm theo mã đơn, số phòng..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="staff-card">
        <div className="staff-table-wrap">
          <table className="staff-table">
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Phòng</th>
                <th>Nhận phòng</th>
                <th>Trả phòng</th>
                <th>Tổng tiền</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 20 }}>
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
                      <td><strong>#{r.reservation_id}</strong></td>
                      <td>{roomText}</td>
                      <td>{firstRoom?.check_in_date || '--'}</td>
                      <td>{firstRoom?.check_out_date || '--'}</td>
                      <td>{Number(r.total_price ?? 0).toLocaleString('vi-VN')} ₫</td>
                      <td>{STATUS_LABELS[st] || st}</td>
                      <td>
                        {canAct ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button
                              type="button"
                              className="staff-btn staff-btn-primary"
                              disabled={busyId === r.reservation_id}
                              onClick={() => handleCheckIn(r.reservation_id)}
                            >
                              Check-in
                            </button>
                            <button
                              type="button"
                              className="staff-btn"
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
    </div>
  );
}
