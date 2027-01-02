import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { reservationApi } from '../../lib/api';
import { roomImage } from '../../lib/roomImages';
import './guest-ui.css';
import { depositOf, isLateCancel, qrUrl } from '../../lib/deposit';

const PAGE_SIZE = 10;

// Backend trả ReservationOut: reservation_id, rooms[{check_in_date, check_out_date, ...}], total_price, discount_code, note.
// Chuyển về dạng phẳng mà bảng/chi tiết bên dưới đang dùng.
function normalizeReservation(raw) {
  if (!raw) return raw;
  const rooms = Array.isArray(raw.rooms) ? raw.rooms.filter((r) => !r.is_cancelled) : [];
  const allRooms = Array.isArray(raw.rooms) ? raw.rooms : [];
  const lines = rooms.length > 0 ? rooms : allRooms;
  const checkIns = lines.map((r) => r.check_in_date).filter(Boolean).sort();
  const checkOuts = lines.map((r) => r.check_out_date).filter(Boolean).sort();
  return {
    ...raw,
    id: raw.reservation_id ?? raw.id,
    room_number: lines.map((r) => r.room_number || r.room_id).join(', ') || raw.room_number,
    check_in: checkIns[0] ?? raw.check_in,
    check_out: checkOuts[checkOuts.length - 1] ?? raw.check_out,
    guests_count: lines.reduce((sum, r) => sum + (r.adults || 0) + (r.children || 0), 0) || raw.guests_count,
    promo_code: raw.discount_code ?? raw.promo_code,
    total_amount: raw.total_price ?? raw.total_amount,
    special_requests: raw.note ?? raw.special_requests,
  };
}

export default function MyReservationsPage() {
  const [reservations, setReservations] = useState([]);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState('');
  const [actionNotice, setActionNotice] = useState({ type: '', text: '' });

  // Chi tiết đơn đang xem
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loadingDetailId, setLoadingDetailId] = useState(null);

  // Hộp thoại xác nhận hủy đơn (ConfirmDialog theo Mục 8 UI Conventions)
  const [cancelingTarget, setCancelingTarget] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);

  const [payingDepositId, setPayingDepositId] = useState(null);
  const [depositMethod, setDepositMethod] = useState('TRANSFER');
  const [depositTxRef, setDepositTxRef] = useState('');
  const [submittingDeposit, setSubmittingDeposit] = useState(false);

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
      setReservations(list.map(normalizeReservation));
      setPage(1);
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
      setSelectedDetail(normalizeReservation(res.data));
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

    setSubmittingCancel(true);
    setActionNotice({ type: '', text: '' });

    try {
      const res = await reservationApi.cancel(cancelingTarget.id, cancelReason.trim());
      const updatedOrder = normalizeReservation(res.data);

      setReservations((prev) =>
        prev.map((item) =>
          item.id === cancelingTarget.id
            ? { ...item, status: updatedOrder?.status || 'cancelled' }
            : item
        )
      );

      if (selectedDetail?.id === cancelingTarget.id) {
        setSelectedDetail((prev) => ({
          ...prev,
          status: updatedOrder?.status || 'cancelled',
        }));
      }

      setActionNotice({
        type: 'success',
        text: `Đã hủy đơn đặt phòng #${cancelingTarget.id} thành công.`,
      });
      setCancelingTarget(null);
      setCancelReason('');
    } catch (err) {
      setActionNotice({
        type: 'error',
        text: err.message || 'Không thể hủy đơn đặt phòng này.',
      });
    } finally {
      setSubmittingCancel(false);
    }
  };

  const canCancelStatus = (status) => {
    if (!status) return true;
    const normalized = String(status).toLowerCase();
    return !['cancelled', 'checked_out', 'completed'].includes(normalized);
  };

  const handlePayDeposit = async (reservationId) => {
    if (submittingDeposit) return;
    setSubmittingDeposit(true);
    setActionNotice({ type: '', text: '' });
    try {
      const txRef =
        depositTxRef.trim() ||
        `DEP-${reservationId}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`;
      const res = await reservationApi.payDeposit(reservationId, {
        method: depositMethod,
        transaction_ref: txRef,
      });
      const updated = normalizeReservation(res.data);
      setReservations((prev) =>
        prev.map((item) => (item.id === reservationId ? { ...item, ...updated } : item))
      );
      if (selectedDetail?.id === reservationId) {
        setSelectedDetail((prev) => ({ ...prev, ...updated }));
      }
      setPayingDepositId(null);
      setDepositTxRef('');
      setActionNotice({
        type: 'success',
        text: `Đã thanh toán tiền cọc cho đơn #${reservationId} thành công.`,
      });
    } catch (err) {
      setActionNotice({
        type: 'error',
        text: err.message || 'Không thể thanh toán tiền cọc.',
      });
    } finally {
      setSubmittingDeposit(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(reservations.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedReservations = reservations.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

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
          className="g-btn"
        >
          {loading ? 'Đang tải...' : '↻ Làm mới'}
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
        <div className="g-list">
          {pagedReservations.map((item) => {
            const key = String(item.status).toUpperCase();
            const labels = { CONFIRMED: 'Đã xác nhận', CHECKED_IN: 'Đang lưu trú', CHECKED_OUT: 'Đã trả phòng', CANCELLED: 'Đã hủy', PENDING: 'Chờ xác nhận' };
            const d = selectedDetail?.id === item.id ? selectedDetail : null;
            return (
              <article key={item.id} className="g-card g-row">
                <img className="g-thumb" src={roomImage(item.rooms?.[0]?.room_type || item.room_type)} alt="" />
                <div className="g-body">
                  <div className="g-line">
                    <h3>Phòng {item.room_number || item.room?.room_number || item.room_id}</h3>
                    <span className={`g-status g-${key.toLowerCase()}`}>{labels[key] || item.status}</span>
                  </div>
                  <p className="g-muted">Đơn #{item.id} · {item.check_in} → {item.check_out}</p>
                  <div className="g-actions">
                    <button type="button" className="g-btn" disabled={loadingDetailId === item.id}
                      onClick={() => (d ? setSelectedDetail(null) : handleViewDetail(item.id))}>
                      {d ? 'Thu gọn' : 'Xem chi tiết'}
                    </button>
                    {String(item.status).toUpperCase() === 'CONFIRMED' &&
                      ['UNPAID', 'PARTIAL'].includes(String(item.deposit_status || 'UNPAID').toUpperCase()) && (
                      <button
                        type="button"
                        className="g-btn g-btn-main"
                        onClick={() => setPayingDepositId(payingDepositId === item.id ? null : item.id)}
                      >
                        Thanh toán cọc
                      </button>
                    )}
                    {canCancelStatus(item.status) && (
                      <button type="button" className="g-btn g-danger" onClick={() => { setCancelingTarget(item); setCancelReason(''); }}>Hủy đơn</button>
                    )}
                  </div>
                  {payingDepositId === item.id && (
                    <div style={{ marginTop: 10, padding: 10, border: '1px solid var(--hotel-border)', borderRadius: 6, display: 'grid', gap: 8 }}>
                      <strong>Nộp tiền cọc 30% ({Number(item.deposit_required || 0).toLocaleString('vi-VN')} VNĐ)</strong>
                      <select value={depositMethod} onChange={(e) => setDepositMethod(e.target.value)}>
                        <option value="TRANSFER">Chuyển khoản (TRANSFER)</option>
                        <option value="CARD">Thẻ (CARD)</option>
                        <option value="EWALLET">Ví điện tử (EWALLET)</option>
                      </select>
                      <input
                        placeholder="Mã giao dịch tham chiếu (tự sinh nếu để trống)"
                        value={depositTxRef}
                        onChange={(e) => setDepositTxRef(e.target.value)}
                      />
                      <div className="g-actions">
                        <button type="button" className="g-btn g-btn-main" disabled={submittingDeposit} onClick={() => handlePayDeposit(item.id)}>
                          {submittingDeposit ? 'Đang xử lý...' : 'Xác nhận nộp cọc'}
                        </button>
                        <button type="button" className="g-btn" onClick={() => setPayingDepositId(null)}>Đóng</button>
                      </div>
                    </div>
                  )}
                  {d && (
                    <dl className="g-detail">
                      <dt>Số khách</dt><dd>{d.guests_count || 1}</dd>
                      {d.guest_names?.length > 0 && <><dt>Khách</dt><dd>{d.guest_names.join(', ')}</dd></>}
                      {d.promo_code && <><dt>Mã giảm giá</dt><dd>{d.promo_code}</dd></>}
                      {d.deposit_status && (
                        <>
                          <dt>Tiền cọc</dt>
                          <dd>
                            {Number(d.deposit_paid || 0).toLocaleString('vi-VN')} / {Number(d.deposit_required || 0).toLocaleString('vi-VN')} VNĐ ({d.deposit_status})
                          </dd>
                        </>
                      )}
                      {d.total_amount !== undefined && (
                        <>
                          <dt>Giá phòng</dt>
                          <dd>
                            {Number(d.total_amount).toLocaleString('vi-VN')} VNĐ
                            <small className="g-muted" style={{ display: 'block' }}>Chưa cộng VAT và các chi phí dịch vụ phát sinh</small>
                          </dd>
                        </>
                      )}
                      {d.special_requests && <><dt>Ghi chú</dt><dd>{d.special_requests}</dd></>}
                    </dl>
                  )}
                  {d &&
                    key === 'CONFIRMED' &&
                    d.total_amount > 0 &&
                    ['UNPAID', 'PARTIAL', 'PENDING'].includes(
                      String(d.deposit_status || 'UNPAID').toUpperCase()
                    ) && (
                    <div>
                      <p>
                        Tiền cọc: <strong>{depositOf(d.total_amount).toLocaleString('vi-VN')} VNĐ</strong>.
                        {String(d.deposit_status || '').toUpperCase() === 'PENDING'
                          ? ' Khoản cọc đang chờ lễ tân xác nhận.'
                          : ' Nếu đã chuyển, vui lòng chờ lễ tân xác nhận.'}
                      </p>
                      <img src={qrUrl(d.total_amount, item.id)} alt="Mã QR chuyển khoản tiền cọc" width="220" />
                    </div>
                  )}
                </div>
              </article>
            );
          })}
          {totalPages > 1 && (
            <div className="g-actions">
              <span>Trang {currentPage}/{totalPages} • {reservations.length} đơn</span>
              <button type="button" className="g-btn" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Trước</button>
              <button type="button" className="g-btn" disabled={currentPage >= totalPages} onClick={() => setPage(currentPage + 1)}>Sau</button>
            </div>
          )}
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
            Xác nhận hủy đơn đặt phòng #{cancelingTarget.id}
          </h3>
          <form onSubmit={handleConfirmCancel}>
            {isLateCancel(cancelingTarget.check_in) && (
              <p role="alert" style={{ color: '#c62828', fontWeight: 600 }}>
                Đơn đã sát ngày nhận phòng. Nếu bạn đã đặt cọc, tiền cọc sẽ không được hoàn.
              </p>
            )}
            <div style={{ marginBottom: 12 }}>
              <label htmlFor="cancel_reason" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                Lý do hủy phòng (tùy chọn)
              </label>
              <input
                id="cancel_reason"
                autoFocus
                type="text"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                disabled={submittingCancel}
                placeholder="Nhập lý do hủy đặt phòng..."
                style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
              />
            </div>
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

    </div>
  );
}