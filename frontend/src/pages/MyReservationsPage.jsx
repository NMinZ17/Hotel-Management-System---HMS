import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { reservationApi } from '../lib/api';

const STATUS_LABELS = {
  PENDING: { text: 'Chờ xác nhận', bg: '#fef3c7', color: '#92400e' },
  CONFIRMED: { text: 'Đã xác nhận', bg: '#dcfce7', color: '#166534' },
  CHECKED_IN: { text: 'Đang lưu trú', bg: '#dbeafe', color: '#1d4ed8' },
  CHECKED_OUT: { text: 'Đã trả phòng', bg: '#f1f5f9', color: '#475569' },
  CANCELLED: { text: 'Đã hủy', bg: '#fee2e2', color: '#b91c1c' },
};

const cardStyle = {
  backgroundColor: '#ffffff',
  color: '#0f172a',
  border: '1px solid #d1d5db',
  borderRadius: 8,
  padding: 20,
  marginBottom: 20,
};

const cellStyle = {
  padding: '12px 14px',
  borderBottom: '1px solid #e5e7eb',
  fontSize: 14,
  color: '#0f172a',
};

export default function MyReservationsPage() {
  const [reservations, setReservations] = useState([]);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const isAuthenticated = Boolean(localStorage.getItem('token'));

  const loadReservations = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const res = await reservationApi.getMyReservations();
      const list = Array.isArray(res.data) ? res.data : res.data?.items || [];
      setReservations(list);
    } catch (err) {
      setErrorMsg(err.message || 'Không thể tải danh sách đơn đặt phòng.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    loadReservations();
  }, [loadReservations]);

  const handleViewDetail = async (reservationId) => {
    if (!reservationId) return;
    setErrorMsg('');
    try {
      const res = await reservationApi.getById(reservationId);
      setSelectedDetail(res.data);
    } catch (err) {
      setErrorMsg(err.message || 'Không thể tải chi tiết đơn đặt phòng.');
    }
  };

  const handleCancel = async (reservationId) => {
    if (!reservationId) return;
    if (!window.confirm(`Bạn có chắc chắn muốn hủy đơn đặt phòng #${reservationId}?`)) {
      return;
    }

    setActionLoadingId(reservationId);
    setErrorMsg('');
    setSuccessMsg('');
    try {
      await reservationApi.cancel(reservationId);
      setSuccessMsg(`Đã hủy thành công đơn đặt phòng #${reservationId}.`);
      if (selectedDetail?.reservation_id === reservationId) {
        setSelectedDetail(null);
      }
      await loadReservations();
    } catch (err) {
      setErrorMsg(err.message || 'Không thể hủy đơn đặt phòng này.');
    } finally {
      setActionLoadingId(null);
    }
  };

  if (!isAuthenticated) {
    return (
      <div style={{ maxWidth: 1000, margin: '24px auto', padding: '0 16px' }}>
        <div style={cardStyle}>
          <h1 style={{ color: '#0f172a' }}>Đơn đặt phòng của tôi</h1>
          <p style={{ margin: '12px 0', color: '#334155' }}>
            Vui lòng đăng nhập để xem lịch sử và quản lý đơn đặt phòng của bạn.
          </p>
          <Link to="/login" style={{ color: '#2563eb', fontWeight: 600 }}>
            Đi đến trang Đăng nhập →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1080, margin: '24px auto', padding: '0 16px', color: '#0f172a' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h1 style={{ color: '#0f172a', margin: 0 }}>Đơn đặt phòng của tôi</h1>
        <button
          type="button"
          onClick={loadReservations}
          disabled={loading}
          style={{
            padding: '8px 16px',
            backgroundColor: '#2563eb',
            color: '#ffffff',
            border: 'none',
            borderRadius: 6,
            fontWeight: 600,
            cursor: loading ? 'not-allowed' : 'pointer',
          }}
        >
          {loading ? 'Đang tải...' : 'Làm mới danh sách'}
        </button>
      </div>

      {errorMsg && (
        <div role="alert" style={{ padding: 12, marginBottom: 16, background: '#fee2e2', color: '#b91c1c', borderRadius: 6 }}>
          <strong>Lỗi:</strong> {errorMsg}
        </div>
      )}

      {successMsg && (
        <div role="status" style={{ padding: 12, marginBottom: 16, background: '#dcfce7', color: '#166534', borderRadius: 6 }}>
          {successMsg}
        </div>
      )}

      {loading ? (
        <p style={{ color: '#334155' }}>Đang tải danh sách đơn đặt phòng...</p>
      ) : reservations.length === 0 ? (
        <div style={cardStyle}>
          <p style={{ margin: '0 0 12px 0', color: '#475569' }}>Bạn chưa có đơn đặt phòng nào.</p>
          <Link to="/booking" style={{ color: '#2563eb', fontWeight: 600 }}>
            + Đặt phòng ngay →
          </Link>
        </div>
      ) : (
        <div style={{ ...cardStyle, padding: 0, overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                <th style={cellStyle}>Mã đơn</th>
                <th style={cellStyle}>Phòng</th>
                <th style={cellStyle}>Nhận phòng</th>
                <th style={cellStyle}>Trả phòng</th>
                <th style={cellStyle}>Trạng thái</th>
                <th style={cellStyle}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {reservations.map((r) => {
                const resId = r.reservation_id ?? r.id;
                const firstRoom = Array.isArray(r.rooms) && r.rooms.length > 0 ? r.rooms[0] : null;
                const roomLabel =
                  Array.isArray(r.rooms) && r.rooms.length > 0
                    ? r.rooms.map((rm) => rm.room_number || `#${rm.room_id}`).join(', ')
                    : r.room_number || '—';
                const checkIn = firstRoom?.check_in_date || r.check_in || '—';
                const checkOut = firstRoom?.check_out_date || r.check_out || '—';
                const st = STATUS_LABELS[r.status] || { text: r.status, bg: '#f1f5f9', color: '#334155' };
                const canCancel = r.status === 'PENDING' || r.status === 'CONFIRMED';

                return (
                  <tr key={resId}>
                    <td style={cellStyle}>
                      <strong>#{resId}</strong>
                    </td>
                    <td style={cellStyle}>{roomLabel}</td>
                    <td style={cellStyle}>{checkIn}</td>
                    <td style={cellStyle}>{checkOut}</td>
                    <td style={cellStyle}>
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: 999,
                          backgroundColor: st.bg,
                          color: st.color,
                          fontSize: 12,
                          fontWeight: 600,
                        }}
                      >
                        {st.text}
                      </span>
                    </td>
                    <td style={cellStyle}>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          onClick={() => handleViewDetail(resId)}
                          style={{
                            padding: '6px 12px',
                            backgroundColor: '#475569',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: 5,
                            fontSize: 13,
                            fontWeight: 500,
                            cursor: 'pointer',
                          }}
                        >
                          Xem chi tiết
                        </button>

                        {r.status === 'CHECKED_IN' && (
                          <Link
                            to={`/my-folio?reservationId=${resId}`}
                            style={{
                              padding: '6px 12px',
                              backgroundColor: '#2563eb',
                              color: '#ffffff',
                              borderRadius: 5,
                              fontSize: 13,
                              fontWeight: 500,
                              textDecoration: 'none',
                            }}
                          >
                            Xem Folio
                          </Link>
                        )}

                        {canCancel && (
                          <button
                            type="button"
                            disabled={actionLoadingId === resId}
                            onClick={() => handleCancel(resId)}
                            style={{
                              padding: '6px 12px',
                              backgroundColor: '#dc2626',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: 5,
                              fontSize: 13,
                              fontWeight: 500,
                              cursor: actionLoadingId === resId ? 'not-allowed' : 'pointer',
                            }}
                          >
                            {actionLoadingId === resId ? 'Đang hủy...' : 'Hủy đơn'}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Khung chi tiết đơn đặt phòng khi bấm Xem chi tiết */}
      {selectedDetail && (
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <h2 style={{ margin: 0, color: '#0f172a' }}>
              Chi tiết đơn đặt phòng #{selectedDetail.reservation_id}
            </h2>
            <button
              type="button"
              onClick={() => setSelectedDetail(null)}
              style={{
                padding: '6px 12px',
                backgroundColor: '#e2e8f0',
                color: '#0f172a',
                border: 'none',
                borderRadius: 5,
                cursor: 'pointer',
                fontWeight: 600,
              }}
            >
              Đóng
            </button>
          </div>

          <p style={{ margin: '6px 0' }}>
            <strong>Trạng thái:</strong> {selectedDetail.status} •{' '}
            <strong>Tổng tiền phòng dự kiến (Chưa bao gồm VAT):</strong>{' '}
            {selectedDetail.total_price != null
              ? `${Number(selectedDetail.total_price).toLocaleString('vi-VN')} VNĐ`
              : '—'}
          </p>
          {selectedDetail.note && (
            <p style={{ margin: '6px 0' }}>
              <strong>Ghi chú:</strong> {selectedDetail.note}
            </p>
          )}

          {Array.isArray(selectedDetail.rooms) && selectedDetail.rooms.length > 0 && (
            <ul style={{ margin: '10px 0 0 18px' }}>
              {selectedDetail.rooms.map((rm) => (
                <li key={rm.reservation_room_id} style={{ marginBottom: 4 }}>
                  Phòng <strong>{rm.room_number || `#${rm.room_id}`}</strong> ({rm.room_type?.name || '—'}) —{' '}
                  {rm.check_in_date} → {rm.check_out_date} ({rm.nights} đêm, {rm.adults} người lớn
                  {rm.children > 0 ? `, ${rm.children} trẻ em` : ''})
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}