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

const DEPOSIT_LABELS = {
  UNPAID: 'Chưa cọc',
  PENDING: 'Chờ duyệt cọc',
  PARTIAL: 'Cọc một phần',
  PAID: 'Đã cọc',
  APPLIED: 'Đã khấu trừ',
  REFUNDED: 'Đã hoàn cọc',
  FORFEITED: 'Mất cọc',
};

const DEPOSIT_METHOD_LABELS = {
  CASH: 'Tiền mặt',
  CARD: 'Thẻ',
  TRANSFER: 'Chuyển khoản',
  EWALLET: 'Ví điện tử',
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
  const [busyDepositId, setBusyDepositId] = useState(null);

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

  const handleConfirmDeposit = async (reservationId, deposit) => {
    const depId = deposit.deposit_id;
    const methodLabel = DEPOSIT_METHOD_LABELS[deposit.method] || deposit.method || '';
    const refText = deposit.transaction_ref ? `\nMã giao dịch: ${deposit.transaction_ref}` : '';
    const ok = window.confirm(
      `Xác nhận đã nhận tiền cọc cho đơn #${reservationId}?\nSố tiền: ${Number(deposit.amount ?? 0).toLocaleString('vi-VN')} ₫ (${methodLabel})${refText}`
    );
    if (!ok) return;

    setBusyDepositId(depId);
    setError('');
    setNotice('');
    try {
      await reservationApi.confirmDeposit(reservationId, depId);
      setNotice(
        `Đã xác nhận khoản đặt cọc #${depId} (${Number(deposit.amount ?? 0).toLocaleString('vi-VN')} ₫) cho đơn #${reservationId}.`
      );
      await loadBookings();
    } catch (err) {
      setError(err?.message || `Không thể xác nhận khoản cọc #${depId}.`);
    } finally {
      setBusyDepositId(null);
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
              <th>Đặt cọc</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="staff-empty">
                  {loading ? 'Đang tải danh sách đặt phòng...' : 'Không có đơn đặt phòng phù hợp.'}
                </td>
              </tr>
            ) : (
              filtered.map((r) => {
                const firstRoom = r.rooms?.[0];
                const roomText = (r.rooms || []).map((rm) => rm.room_number).join(', ') || '--';
                const st = String(r.status || '').toUpperCase();
                const canAct = st === 'PENDING' || st === 'CONFIRMED';
                const pendingDeposits = (r.deposits || []).filter(
                  (d) => String(d.status || '').toUpperCase() === 'PENDING'
                );
                const depStatus = pendingDeposits.length > 0
                  ? 'PENDING'
                  : String(r.deposit_status || 'UNPAID').toUpperCase();
                const depBadgeClass =
                  depStatus === 'PAID'
                    ? 'staff-status-confirmed'
                    : depStatus === 'PENDING'
                    ? 'staff-status-pending'
                    : depStatus === 'FORFEITED'
                    ? 'staff-status-cancelled'
                    : 'staff-status-checked_out';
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
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                        <span className={`staff-status ${depBadgeClass}`}>
                          {DEPOSIT_LABELS[depStatus] || depStatus}
                        </span>
                        {pendingDeposits.length > 0 && (
                          <small style={{ color: '#6b7280', fontSize: 11 }}>
                            {pendingDeposits
                              .reduce((s, d) => s + Number(d.amount ?? 0), 0)
                              .toLocaleString('vi-VN')} ₫
                          </small>
                        )}
                      </div>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span className={`staff-status staff-status-${st.toLowerCase()}`}>
                        {STATUS_LABELS[st] || st}
                      </span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {canAct || pendingDeposits.length > 0 ? (
                        <div className="staff-action-group">
                          {pendingDeposits.map((dep) => (
                            <button
                              key={dep.deposit_id}
                              type="button"
                              className="staff-action-btn staff-action-btn--primary"
                              disabled={busyDepositId === dep.deposit_id}
                              onClick={() => handleConfirmDeposit(r.reservation_id, dep)}
                            >
                              {busyDepositId === dep.deposit_id ? 'Đang duyệt...' : 'Duyệt cọc'}
                            </button>
                          ))}
                          {canAct && (
                            <>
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
                            </>
                          )}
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
