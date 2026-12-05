import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { reservationApi } from '../lib/api';

const summarizeRooms = (item) => {
  const rooms = Array.isArray(item?.rooms) ? item.rooms : [];
  const activeRooms = rooms.filter((r) => !r.is_cancelled);
  const displayRooms = activeRooms.length > 0 ? activeRooms : rooms;

  const roomLabels = displayRooms
    .map((r) => r.room_number || (r.room_id != null ? `#${r.room_id}` : ''))
    .filter(Boolean);

  const checkIns = displayRooms.map((r) => r.check_in_date).filter(Boolean).sort();
  const checkOuts = displayRooms.map((r) => r.check_out_date).filter(Boolean).sort();

  return {
    rooms,
    roomText: roomLabels.length > 0 ? roomLabels.join(', ') : '—',
    checkIn: checkIns[0] || '—',
    checkOut: checkOuts[checkOuts.length - 1] || '—',
  };
};

export default function MyReservationsPage() {
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [actionNotice, setActionNotice] = useState({ type: '', text: '' });

  // Chi tiết đơn đang xem
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState(null);

  // Hộp thoại xác nhận hủy đơn (ConfirmDialog theo Mục 8 UI Conventions)
  const [cancelingTarget, setCancelingTarget] = useState(null);
  const [submittingCancel, setSubmittingCancel] = useState(false);

  const isAuthenticated = Boolean(localStorage.getItem('token'));

  const fetchMyReservations = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setPageError('');
    try {
      const res = await reservationApi.getMyReservations();
      const list = Array.isArray(res.data) ? res.data : res.data?.items || [];
      setReservations(list);
    } catch (err) {
      setPageError(err.message || 'Không thể tải danh sách đơn đặt phòng.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    fetchMyReservations();
  }, [fetchMyReservations]);

  // Xem chi tiết đơn (xác minh quyền sở hữu dữ liệu từ backend)
  const handleViewDetail = async (reservationId) => {
    if (loadingDetailId) return;
    setActionNotice({ type: '', text: '' });
    setLoadingDetailId(reservationId);
    try {
      const res = await reservationApi.getById(reservationId);
      setSelectedDetail(res.data);
    } catch (err) {
      setSelectedDetail(null);
      setActionNotice({
        type: 'error',
        text: err.message || 'Không thể xem chi tiết đơn đặt phòng này.',
      });
    } finally {
      setLoadingDetailId(null);
    }
  };

  // Xác nhận hủy đặt phòng
  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (submittingCancel || !cancelingTarget) return;

    const targetId = cancelingTarget.reservation_id;
    setSubmittingCancel(true);
    setActionNotice({ type: '', text: '' });

    try {
      const res = await reservationApi.cancel(targetId);
      const updatedOrder = res.data;

      setReservations((prev) =>
        prev.map((item) =>
          item.reservation_id === targetId
            ? updatedOrder || { ...item, status: 'CANCELLED' }
            : item
        )
      );

      if (selectedDetail?.reservation_id === targetId) {
        setSelectedDetail(updatedOrder || { ...selectedDetail, status: 'CANCELLED' });
      }

      setActionNotice({
        type: 'success',
        text: `Đã hủy đơn đặt phòng #${targetId} thành công.`,
      });
      setCancelingTarget(null);
    } catch (err) {
      setActionNotice({
        type: 'error',
        text: err.message || 'Không thể hủy đơn đặt phòng này.',
      });
    } finally {
      setSubmittingCancel(false);
    }
  };

  const canCancelStatus = (status) => String(status || '').toUpperCase() === 'CONFIRMED';

  if (!isAuthenticated) {
    return (
      <div style={{ maxWidth: 640, margin: '32px auto', padding: 20, border: '1px solid #ddd', borderRadius: 8 }}>
        <h1>Đơn đặt phòng của tôi</h1>
        <p>Bạn cần đăng nhập để xem và quản lý các đơn đặt phòng cá nhân.</p>
        <Link to="/login" style={{ color: '#1976d2', fontWeight: 600 }}>
          Đi đến trang Đăng nhập →
        </Link>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 960, margin: '24px auto', padding: '0 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1 style={{ margin: 0 }}>Đơn đặt phòng của tôi</h1>
        <button
          type="button"
          onClick={fetchMyReservations}
          disabled={loading}
          style={{ padding: '8px 14px', cursor: loading ? 'not-allowed' : 'pointer' }}
        >
          {loading ? 'Đang tải...' : 'Làm mới danh sách'}
        </button>
      </div>

      {/* Thông báo kết quả thao tác */}
      {actionNotice.text && (
        <div
          role={actionNotice.type === 'error' ? 'alert' : 'status'}
          style={{
            padding: 12,
            marginBottom: 16,
            borderRadius: 6,
            backgroundColor: actionNotice.type === 'error' ? '#ffebee' : '#e8f5e9',
            color: actionNotice.type === 'error' ? '#c62828' : '#2e7d32',
          }}
        >
          <strong>{actionNotice.type === 'error' ? 'Lỗi: ' : 'Thành công: '}</strong>
          {actionNotice.text}
        </div>
      )}

      {/* Trạng thái Loading / Error / Empty */}
      {loading && <p>Đang tải danh sách đơn đặt phòng...</p>}

      {!loading && pageError && (
        <div role="alert" style={{ padding: 16, background: '#ffebee', color: '#c62828', borderRadius: 6 }}>
          <strong>Lỗi tải dữ liệu:</strong> {pageError}
        </div>
      )}

      {!loading && !pageError && reservations.length === 0 && (
        <div style={{ padding: 24, textAlign: 'center', border: '1px dashed #ccc', borderRadius: 8 }}>
          <p>Bạn chưa có đơn đặt phòng nào.</p>
          <Link to="/booking" style={{ color: '#1976d2', fontWeight: 600 }}>
            Đặt phòng ngay →
          </Link>
        </div>
      )}

      {/* Bảng danh sách đơn đặt phòng */}
      {!loading && !pageError && reservations.length > 0 && (
        <div style={{ overflowX: 'auto', marginBottom: 24 }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f3f5', borderBottom: '2px solid #dee2e6' }}>
                <th style={{ padding: 10 }}>Mã đơn</th>
                <th style={{ padding: 10 }}>Phòng</th>
                <th style={{ padding: 10 }}>Nhận phòng</th>
                <th style={{ padding: 10 }}>Trả phòng</th>
                <th style={{ padding: 10 }}>Tổng tiền</th>
                <th style={{ padding: 10 }}>Trạng thái</th>
                <th style={{ padding: 10 }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {reservations.map((item) => {
                const summary = summarizeRooms(item);
                const isCancelled = String(item.status).toUpperCase() === 'CANCELLED';
                return (
                  <tr key={item.reservation_id} style={{ borderBottom: '1px solid #dee2e6' }}>
                    <td style={{ padding: 10 }}><strong>#{item.reservation_id}</strong></td>
                    <td style={{ padding: 10 }}>{summary.roomText}</td>
                    <td style={{ padding: 10 }}>{summary.checkIn}</td>
                    <td style={{ padding: 10 }}>{summary.checkOut}</td>
                    <td style={{ padding: 10 }}>
                      {item.total_price != null
                        ? `${Number(item.total_price).toLocaleString('vi-VN')} VNĐ`
                        : '—'}
                    </td>
                    <td style={{ padding: 10 }}>
                      <span
                        style={{
                          padding: '4px 8px',
                          borderRadius: 4,
                          fontSize: 13,
                          fontWeight: 600,
                          backgroundColor: isCancelled ? '#ffebee' : '#e3f2fd',
                          color: isCancelled ? '#c62828' : '#1565c0',
                        }}
                      >
                        {item.status}
                      </span>
                    </td>
                    <td style={{ padding: 10, display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        disabled={loadingDetailId === item.reservation_id}
                        onClick={() => handleViewDetail(item.reservation_id)}
                        style={{ padding: '6px 10px', cursor: 'pointer' }}
                      >
                        {loadingDetailId === item.reservation_id ? 'Đang mở...' : 'Xem chi tiết'}
                      </button>

                      {canCancelStatus(item.status) && (
                        <button
                          type="button"
                          onClick={() => setCancelingTarget(item)}
                          style={{
                            padding: '6px 10px',
                            backgroundColor: '#d32f2f',
                            color: '#fff',
                            border: 'none',
                            borderRadius: 4,
                            cursor: 'pointer',
                          }}
                        >
                          Hủy đơn
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Khung xác nhận hủy đơn (ConfirmDialog) */}
      {cancelingTarget && (
        <div
          style={{
            padding: 16,
            marginBottom: 20,
            border: '1px solid #d32f2f',
            backgroundColor: '#fff8f8',
            borderRadius: 8,
          }}
        >
          <h3 style={{ marginTop: 0, color: '#c62828' }}>
            Xác nhận hủy đơn đặt phòng #{cancelingTarget.reservation_id}
          </h3>
          <p style={{ marginTop: 0 }}>
            Bạn có chắc chắn muốn hủy đơn đặt phòng này? Thao tác này không thể hoàn tác.
          </p>
          <form onSubmit={handleConfirmCancel}>
            <div style={{ display: 'flex', gap: 10 }}>
              <button
                type="submit"
                disabled={submittingCancel}
                style={{
                  padding: '8px 16px',
                  backgroundColor: submittingCancel ? '#ef9a9a' : '#d32f2f',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 4,
                  fontWeight: 600,
                  cursor: submittingCancel ? 'not-allowed' : 'pointer',
                }}
              >
                {submittingCancel ? 'Đang hủy...' : 'Xác nhận hủy'}
              </button>
              <button
                type="button"
                disabled={submittingCancel}
                onClick={() => setCancelingTarget(null)}
                style={{ padding: '8px 14px', cursor: 'pointer' }}
              >
                Đóng
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Khung hiển thị chi tiết đơn */}
      {selectedDetail && (
        <div style={{ padding: 20, border: '1px solid #ccc', borderRadius: 8, backgroundColor: '#fafafa' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <h2 style={{ marginTop: 0 }}>Chi tiết đơn đặt phòng #{selectedDetail.reservation_id}</h2>
            <button type="button" onClick={() => setSelectedDetail(null)} style={{ padding: '4px 10px' }}>
              Đóng
            </button>
          </div>
          <p><strong>Trạng thái hiện tại:</strong> {selectedDetail.status}</p>
          {Array.isArray(selectedDetail.rooms) && selectedDetail.rooms.length > 0 && (
            <div style={{ marginBottom: 12 }}>
              <strong>Danh sách phòng:</strong>
              <ul style={{ margin: '6px 0 0 18px' }}>
                {selectedDetail.rooms.map((r) => (
                  <li key={r.reservation_room_id}>
                    Phòng {r.room_number || `#${r.room_id}`} ({r.room_type?.name || '—'}) —{' '}
                    {r.check_in_date} → {r.check_out_date} ({r.nights} đêm, {r.adults} người lớn
                    {r.children > 0 ? `, ${r.children} trẻ em` : ''}) —{' '}
                    {Number(r.line_total).toLocaleString('vi-VN')} VNĐ
                    {r.is_cancelled ? ' [Đã hủy]' : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {selectedDetail.subtotal !== undefined && (
            <p><strong>Tạm tính:</strong> {Number(selectedDetail.subtotal).toLocaleString('vi-VN')} VNĐ</p>
          )}
          {selectedDetail.discount_code && (
            <p>
              <strong>Mã giảm giá ({selectedDetail.discount_code}):</strong> -
              {Number(selectedDetail.discount_amount || 0).toLocaleString('vi-VN')} VNĐ
            </p>
          )}
          {selectedDetail.total_price !== undefined && (
            <p><strong>Tổng thanh toán:</strong> {Number(selectedDetail.total_price).toLocaleString('vi-VN')} VNĐ</p>
          )}
          {selectedDetail.note && (
            <p><strong>Ghi chú:</strong> {selectedDetail.note}</p>
          )}
        </div>
      )}
    </div>
  );
}

// HMS-W3-THU: synced reservation list & idempotent cancel
