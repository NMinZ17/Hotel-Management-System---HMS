import { useCallback, useEffect, useMemo, useState } from 'react';
import { receptionApi, reservationApi } from '../../../lib/api.js';
import { PageHead, Stat, StatusTag } from '../common/ui.jsx';
import { fmtDate, money } from '../common/utils.js';

const BOOKING_STATUS = {
  PENDING: { label: 'Chờ xác nhận', tone: 'warning' },
  CONFIRMED: { label: 'Đã xác nhận', tone: 'success' },
  CHECKED_IN: { label: 'Đang lưu trú', tone: 'info' },
  CHECKED_OUT: { label: 'Đã trả phòng', tone: 'neutral' },
  CANCELLED: { label: 'Đã hủy', tone: 'danger' },
};

const TABS = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'PENDING', label: 'Chờ xác nhận' },
  { id: 'CONFIRMED', label: 'Đã xác nhận' },
  { id: 'CHECKED_IN', label: 'Đang lưu trú' },
  { id: 'CHECKED_OUT', label: 'Đã trả phòng' },
  { id: 'CANCELLED', label: 'Đã hủy' },
];

export default function BookingsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState('ALL');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState({ type: '', text: '' });
  const [busyId, setBusyId] = useState(null);
  const [detail, setDetail] = useState(null);

  const loadBookings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await receptionApi.searchReservations();
      const list = Array.isArray(res?.data) ? res.data : [];
      setRows(list);
      setBanner({ type: '', text: '' });
    } catch (err) {
      setRows([]);
      const rawMsg = err?.message || '';
      const friendlyMsg =
        err?.status === 503 || rawMsg.includes('PostgreSQL')
          ? 'Không thể tải danh sách đặt phòng từ máy chủ. Vui lòng kiểm tra kết nối cơ sở dữ liệu.'
          : rawMsg || 'Không thể tải danh sách đặt phòng từ máy chủ.';
      setBanner({
        type: 'warn',
        text: friendlyMsg,
      });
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
        String(r.note || '').toLowerCase().includes(q) ||
        String(r.discount_code || '').toLowerCase().includes(q)
      );
    });
  }, [rows, tab, search]);

  const countByStatus = (st) =>
    rows.filter((r) => String(r.status || '').toUpperCase() === st).length;

  const handleViewDetail = async (id) => {
    try {
      const res = await reservationApi.getById(id);
      setDetail(res?.data || null);
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Không thể tải chi tiết đơn.' });
    }
  };

  const handleCheckIn = async (id) => {
    setBusyId(id);
    try {
      await reservationApi.checkIn(id);
      setBanner({ type: 'info', text: `Đã check-in đơn #${id} thành công.` });
      await loadBookings();
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Không thể check-in đơn này.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (id) => {
    setBusyId(id);
    try {
      await reservationApi.cancel(id);
      setBanner({ type: 'info', text: `Đã hủy đơn #${id}.` });
      await loadBookings();
    } catch (err) {
      setBanner({ type: 'error', text: err?.message || 'Không thể hủy đơn này.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="crud-page">
      <PageHead
        title="Đặt phòng"
        subtitle="Theo dõi, xem chi tiết, nhận phòng (check-in) và hủy đơn đặt phòng."
      >
        <button type="button" className="btn-secondary" onClick={loadBookings} disabled={loading}>
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
      </PageHead>

      {banner.text && (
        <div
          className={`report-banner ${
            banner.type === 'error'
              ? 'report-banner--error'
              : banner.type === 'warn'
              ? 'report-banner--warn'
              : ''
          }`}
          style={{ marginBottom: 14 }}
        >
          {banner.text}
        </div>
      )}

      <div className="crud-stats">
        <Stat label="Tổng đặt phòng" value={rows.length} note="Từ máy chủ" />
        <Stat label="Chờ / Đã xác nhận" value={countByStatus('PENDING') + countByStatus('CONFIRMED')} note="Sẵn sàng nhận phòng" />
        <Stat label="Đang lưu trú" value={countByStatus('CHECKED_IN')} note="Đã check-in" />
        <Stat label="Đã hủy" value={countByStatus('CANCELLED')} note="Đơn đã hủy" />
      </div>

      <div className="crud-toolbar">
        <div className="crud-tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`crud-tab ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          className="crud-search"
          placeholder="Tìm theo mã đơn, số phòng, ghi chú..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="dashboard-panel">
        <div className="table-scroll">
          <table className="activity-table">
            <thead>
              <tr>
                <th scope="col">Mã đơn</th>
                <th scope="col">Phòng</th>
                <th scope="col">Nhận phòng</th>
                <th scope="col">Trả phòng</th>
                <th scope="col">Tổng tiền</th>
                <th scope="col">Trạng thái</th>
                <th scope="col">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="cell-muted">
                    {loading ? 'Đang tải danh sách đặt phòng...' : 'Không có đơn đặt phòng phù hợp.'}
                  </td>
                </tr>
              ) : (
                filtered.map((r) => {
                  const firstRoom = r.rooms?.[0];
                  const roomText = (r.rooms || []).map((rm) => rm.room_number).join(', ') || '--';
                  const st = String(r.status || '').toUpperCase();
                  const canOperate = st === 'PENDING' || st === 'CONFIRMED';
                  return (
                    <tr key={r.reservation_id}>
                      <td><strong>#{r.reservation_id}</strong></td>
                      <td>{roomText}</td>
                      <td>{fmtDate(firstRoom?.check_in_date)}</td>
                      <td>{fmtDate(firstRoom?.check_out_date)}</td>
                      <td>{money(Number(r.total_price ?? 0))}</td>
                      <td><StatusTag map={BOOKING_STATUS} value={st} /></td>
                      <td>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => handleViewDetail(r.reservation_id)}
                          >
                            Chi tiết
                          </button>
                          {canOperate && (
                            <>
                              <button
                                type="button"
                                className="btn-primary"
                                disabled={busyId === r.reservation_id}
                                onClick={() => handleCheckIn(r.reservation_id)}
                              >
                                Check-in
                              </button>
                              <button
                                type="button"
                                className="btn-secondary"
                                disabled={busyId === r.reservation_id}
                                onClick={() => handleCancel(r.reservation_id)}
                              >
                                Hủy
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {detail && (
        <div className="crud-modal-backdrop" role="dialog" aria-modal="true">
          <div className="crud-modal" style={{ maxWidth: 520 }}>
            <header className="panel-header" style={{ marginBottom: 12 }}>
              <h2 className="panel-title">Chi tiết đặt phòng #{detail.reservation_id}</h2>
              <button type="button" className="btn-secondary" onClick={() => setDetail(null)}>
                Đóng
              </button>
            </header>
            <div style={{ display: 'grid', gap: 8, fontSize: 13.5 }}>
              <div><strong>Trạng thái:</strong> {BOOKING_STATUS[detail.status]?.label || detail.status}</div>
              <div><strong>Mã lưu trú / Folio:</strong> {detail.stay_id ? `#${detail.stay_id}` : '--'} / {detail.folio_id ? `#${detail.folio_id}` : '--'}</div>
              <div><strong>Tạm tính / Giảm giá / Tổng:</strong> {money(Number(detail.subtotal ?? 0))} / {money(Number(detail.discount_amount ?? 0))} / <strong>{money(Number(detail.total_price ?? 0))}</strong></div>
              <div><strong>Mã giảm giá:</strong> {detail.discount_code || 'Không áp dụng'}</div>
              <div><strong>Ghi chú:</strong> {detail.note || 'Không có'}</div>
              <div>
                <strong>Danh sách phòng:</strong>
                <ul style={{ margin: '6px 0 0 18px' }}>
                  {(detail.rooms || []).map((rm) => (
                    <li key={rm.reservation_room_id || rm.room_id}>
                      Phòng {rm.room_number} ({fmtDate(rm.check_in_date)} → {fmtDate(rm.check_out_date)})
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
