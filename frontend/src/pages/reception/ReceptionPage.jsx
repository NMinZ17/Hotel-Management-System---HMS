import { useState, useEffect, useCallback } from 'react';
import { receptionApi, folioApi } from '../../lib/api';
import './reception.css';

const formatCurrency = (val) => {
  if (val === undefined || val === null) return '—';
  return `${Number(val).toLocaleString('vi-VN')} VNĐ`;
};

export default function ReceptionPage() {
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [reservations, setReservations] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [folio, setFolio] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'cash',
    note: '',
  });

  const [submittingAction, setSubmittingAction] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  const fetchReservations = useCallback(async () => {
    setLoadingList(true);
    try {
      const params = {};
      if (keyword.trim()) params.q = keyword.trim();
      if (statusFilter) params.status = statusFilter;

      const res = await receptionApi.searchReservations(params);
      const list = Array.isArray(res.data) ? res.data : res.data?.items || [];
      setReservations(list);
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Không thể tải danh sách đơn đặt phòng.' });
    } finally {
      setLoadingList(false);
    }
  }, [keyword, statusFilter]);

  useEffect(() => {
    fetchReservations();
  }, [fetchReservations]);

  const loadReservationAndFolio = useCallback(async (id) => {
    if (!id) return;
    setLoadingDetail(true);
    try {
      const [detailRes, folioRes] = await Promise.allSettled([
        receptionApi.getReservationDetail(id),
        folioApi.getByReservation(id),
      ]);

      if (detailRes.status === 'fulfilled') {
        setDetail(detailRes.value.data);
      } else {
        setDetail(null);
        setNotice({ type: 'error', text: detailRes.reason?.message || 'Không tải được chi tiết đơn.' });
      }

      if (folioRes.status === 'fulfilled') {
        setFolio(folioRes.value.data);
      } else {
        setFolio(null);
      }
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const handleSelectReservation = (id) => {
    setSelectedId(id);
    setNotice({ type: '', text: '' });
    setPaymentForm({ amount: '', method: 'cash', note: '' });
    loadReservationAndFolio(id);
  };

  const getCheckInBlockReason = (resDetail) => {
    if (!resDetail) return '';
    if (resDetail.check_in_block_reason) return resDetail.check_in_block_reason;

    const room = resDetail.room || {};
    const hk = String(room.housekeeping_status || resDetail.housekeeping_status || '').toLowerCase();
    const mt = String(room.maintenance_status || resDetail.maintenance_status || '').toLowerCase();

    if (hk && !['clean', 'inspected', 'ready', 'sạch'].includes(hk)) {
      return `Phòng chưa sẵn sàng do trạng thái vệ sinh hiện tại là "${room.housekeeping_status || resDetail.housekeeping_status}" (phòng bẩn/chưa dọn).`;
    }
    if (mt && !['none', 'ok', 'normal', 'operational', 'bình thường'].includes(mt)) {
      return `Phòng đang tạm ngưng phục vụ do trạng thái bảo trì: "${room.maintenance_status || resDetail.maintenance_status}".`;
    }
    return '';
  };

  const handleCheckIn = async () => {
    if (submittingAction || !detail) return;
    setSubmittingAction(true);
    setNotice({ type: '', text: '' });

    try {
      await receptionApi.checkIn(detail.id);
      setNotice({ type: 'success', text: `Check-in thành công cho đơn #${detail.id}.` });
      await Promise.all([loadReservationAndFolio(detail.id), fetchReservations()]);
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Check-in thất bại.' });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleRecordPayment = async (e) => {
    e.preventDefault();
    if (submittingAction || !folio?.id) return;

    const numericAmount = Number(paymentForm.amount);
    if (!numericAmount || numericAmount <= 0) {
      setNotice({ type: 'error', text: 'Vui lòng nhập số tiền thanh toán hợp lệ (> 0).' });
      return;
    }

    setSubmittingAction(true);
    setNotice({ type: '', text: '' });
    try {
      await folioApi.recordPayment(folio.id, {
        amount: numericAmount,
        payment_method: paymentForm.method,
        note: paymentForm.note.trim() || undefined,
      });
      setNotice({ type: 'success', text: 'Đã ghi nhận thanh toán vào Folio.' });
      setPaymentForm({ amount: '', method: 'cash', note: '' });
      await loadReservationAndFolio(detail.id);
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Không thể ghi nhận thanh toán.' });
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleCheckOut = async () => {
    if (submittingAction || !detail) return;
    setSubmittingAction(true);
    setNotice({ type: '', text: '' });

    try {
      await receptionApi.checkOut(detail.id);
      setNotice({ type: 'success', text: `Check-out hoàn tất cho đơn #${detail.id}.` });
      await Promise.all([loadReservationAndFolio(detail.id), fetchReservations()]);
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Check-out thất bại. Kiểm tra lại công nợ hoặc dịch vụ chưa hoàn tất.' });
    } finally {
      setSubmittingAction(false);
    }
  };

  const checkInReason = getCheckInBlockReason(detail);
  const statusNormalized = String(detail?.status || '').toLowerCase();
  const canCheckIn = ['confirmed', 'pending', 'booked'].includes(statusNormalized) && !checkInReason;
  const canCheckOut = ['checked_in', 'in_house'].includes(statusNormalized);

  const pendingServices = folio?.pending_services || detail?.pending_services || [];
  const balanceDue = Number(folio?.balance_due ?? 0);

  return (
    <div className="main-container">
      <h1 style={{ marginBottom: 16 }}>Lễ tân — Check-in/Check-out</h1>

      {notice.text && (
        <div role={notice.type === 'error' ? 'alert' : 'status'} className={`rc-alert rc-alert-${notice.type}`}>
          <strong>{notice.type === 'error' ? 'Lỗi: ' : 'Thành công: '}</strong>
          {notice.text}
        </div>
      )}

      {/* 1. Tìm đơn */}
      <div className="reception-panel">
        <form
          className="reception-search-bar"
          onSubmit={(e) => {
            e.preventDefault();
            fetchReservations();
          }}
        >
          <input
            type="text"
            className="reception-input"
            style={{ flex: 2, minWidth: 220 }}
            placeholder="Tìm theo mã đơn, tên khách, SĐT, số phòng..."
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
          />
          <select
            className="reception-input"
            style={{ flex: 1, minWidth: 160 }}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">Tất cả trạng thái</option>
            <option value="confirmed">Đã xác nhận (Confirmed)</option>
            <option value="checked_in">Đang lưu trú (Checked-in)</option>
            <option value="checked_out">Đã trả phòng (Checked-out)</option>
            <option value="cancelled">Đã hủy (Cancelled)</option>
          </select>
          <button type="submit" className="rc-btn rc-btn-primary" disabled={loadingList}>
            {loadingList ? 'Đang tìm...' : 'Tìm đơn'}
          </button>
        </form>
      </div>

      {/* 2. Bảng danh sách đơn */}
      <div className="reception-panel" style={{ overflowX: 'auto' }}>
        <h2 style={{ marginBottom: 12 }}>Danh sách đơn đặt phòng ({reservations.length})</h2>
        {loadingList ? (
          <p>Đang tải danh sách đơn...</p>
        ) : reservations.length === 0 ? (
          <p>Không tìm thấy đơn đặt phòng nào.</p>
        ) : (
          <table className="reception-table">
            <thead>
              <tr>
                <th>Mã đơn</th>
                <th>Khách chính</th>
                <th>Phòng</th>
                <th>Nhận - Trả</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {reservations.map((item) => (
                <tr key={item.id} style={{ background: selectedId === item.id ? '#eff6ff' : 'transparent' }}>
                  <td><strong>#{item.id}</strong></td>
                  <td>{item.guest_name || item.user?.full_name || item.user?.email || '—'}</td>
                  <td>{item.room_number || item.room?.room_number || item.room_id}</td>
                  <td>{item.check_in} → {item.check_out}</td>
                  <td><span className="rc-badge">{item.status}</span></td>
                  <td>
                    <button
                      type="button"
                      className="rc-btn rc-btn-primary"
                      style={{ padding: '5px 10px' }}
                      onClick={() => handleSelectReservation(item.id)}
                    >
                      {selectedId === item.id ? 'Đang xem' : 'Chi tiết & Xử lý'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* 3. Chi tiết đơn, Check-in, Folio, Thanh toán & Check-out */}
      {selectedId && (
        <div className="reception-panel">
          {loadingDetail ? (
            <p>Đang tải chi tiết đơn và Folio...</p>
          ) : detail ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <h2>Chi tiết đơn #{detail.id}</h2>
                <span className="rc-badge">Trạng thái: {detail.status}</span>
              </div>

              <div className="reception-detail-grid">
                <div>
                  <p><strong>Khách đặt:</strong> {detail.guest_name || detail.user?.full_name || detail.user?.email || '—'}</p>
                  <p><strong>Số lượng khách:</strong> {detail.guests_count || 1}</p>
                  {Array.isArray(detail.guest_names) && detail.guest_names.length > 0 && (
                    <p><strong>Khách đi cùng:</strong> {detail.guest_names.join(', ')}</p>
                  )}
                  {detail.promo_code && (
                    <p><strong>Mã giảm giá:</strong> {detail.promo_code}</p>
                  )}
                </div>
                <div>
                  <p>
                    <strong>Phòng:</strong>{' '}
                    {Array.isArray(detail.rooms) && detail.rooms.length > 0
                      ? detail.rooms.map((r) => r.room_number).join(', ')
                      : detail.room_number || detail.room?.room_number || detail.room_id}
                  </p>
                  <p><strong>Thời gian:</strong> {detail.check_in} → {detail.check_out}</p>
                  <p><strong>Vệ sinh phòng:</strong> {detail.room?.housekeeping_status || detail.housekeeping_status || '—'}</p>
                  <p><strong>Bảo trì phòng:</strong> {detail.room?.maintenance_status || detail.maintenance_status || '—'}</p>
                </div>
              </div>

              {/* Check-in */}
              {['confirmed', 'pending', 'booked'].includes(statusNormalized) && (
                <div className="reception-action-box">
                  <h3 style={{ marginBottom: 8 }}>Thao tác nhận phòng (Check-in)</h3>
                  {checkInReason && (
                    <div className="rc-alert rc-alert-warning">
                      <strong>Không đủ điều kiện Check-in:</strong> {checkInReason}
                    </div>
                  )}
                  <button
                    type="button"
                    className="rc-btn rc-btn-success"
                    disabled={!canCheckIn || submittingAction}
                    onClick={handleCheckIn}
                  >
                    {submittingAction ? 'Đang xử lý...' : 'Xác nhận Check-in'}
                  </button>
                </div>
              )}

              {/* Folio từ API */}
              <div style={{ marginBottom: 20 }}>
                <h3 style={{ marginBottom: 10 }}>Thông tin Folio & Hóa đơn (từ API)</h3>
                {!folio ? (
                  <p style={{ color: '#4b5563' }}>Chưa có dữ liệu Folio cho đơn này.</p>
                ) : (
                  <>
                    <table className="reception-table" style={{ marginBottom: 14 }}>
                      <tbody>
                        <tr>
                          <td><strong>Trạng thái hóa đơn</strong></td>
                          <td><span className="rc-badge">{folio.invoice_status || folio.status || '—'}</span></td>
                        </tr>
                        <tr>
                          <td><strong>Tiền phòng</strong></td>
                          <td>{formatCurrency(folio.room_charge ?? folio.subtotal)}</td>
                        </tr>
                        <tr>
                          <td><strong>Dịch vụ phát sinh</strong></td>
                          <td>{formatCurrency(folio.service_charges ?? 0)}</td>
                        </tr>
                        <tr>
                          <td><strong>Giảm giá</strong></td>
                          <td>{formatCurrency(folio.discount_amount ?? 0)}</td>
                        </tr>
                        <tr>
                          <td><strong>Tổng phải trả</strong></td>
                          <td><strong>{formatCurrency(folio.total_amount)}</strong></td>
                        </tr>
                        <tr>
                          <td><strong>Đã thanh toán</strong></td>
                          <td>{formatCurrency(folio.paid_amount ?? 0)}</td>
                        </tr>
                        <tr>
                          <td><strong>Công nợ còn lại</strong></td>
                          <td>
                            <strong style={{ color: balanceDue > 0 ? '#dc2626' : '#16a34a' }}>
                              {formatCurrency(folio.balance_due)}
                            </strong>
                          </td>
                        </tr>
                      </tbody>
                    </table>

                    {/* Thu tiền mặt / chuyển khoản */}
                    {canCheckOut && (
                      <form onSubmit={handleRecordPayment} className="reception-action-box">
                        <h4 style={{ marginBottom: 10 }}>Ghi nhận thanh toán</h4>
                        <div className="reception-payment-grid">
                          <div>
                            <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Số tiền (VNĐ)</label>
                            <input
                              type="number"
                              min="1"
                              className="reception-input"
                              style={{ width: '100%' }}
                              value={paymentForm.amount}
                              onChange={(e) => setPaymentForm((p) => ({ ...p, amount: e.target.value }))}
                              disabled={submittingAction}
                              placeholder="Nhập số tiền..."
                            />
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Hình thức</label>
                            <select
                              className="reception-input"
                              style={{ width: '100%' }}
                              value={paymentForm.method}
                              onChange={(e) => setPaymentForm((p) => ({ ...p, method: e.target.value }))}
                              disabled={submittingAction}
                            >
                              <option value="cash">Tiền mặt (Cash)</option>
                              <option value="transfer">Chuyển khoản (Transfer)</option>
                            </select>
                          </div>
                          <div>
                            <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Ghi chú</label>
                            <input
                              type="text"
                              className="reception-input"
                              style={{ width: '100%' }}
                              value={paymentForm.note}
                              onChange={(e) => setPaymentForm((p) => ({ ...p, note: e.target.value }))}
                              disabled={submittingAction}
                              placeholder="Mã giao dịch / ghi chú..."
                            />
                          </div>
                          <button type="submit" className="rc-btn rc-btn-primary" disabled={submittingAction}>
                            {submittingAction ? 'Đang lưu...' : 'Ghi nhận thu tiền'}
                          </button>
                        </div>
                      </form>
                    )}
                  </>
                )}
              </div>

              {/* Check-out */}
              {canCheckOut && (
                <div className="reception-checkout-box">
                  <h3 style={{ marginBottom: 8 }}>Thao tác trả phòng (Check-out)</h3>

                  {balanceDue > 0 && (
                    <div className="rc-alert rc-alert-warning">
                      <strong>Cảnh báo công nợ:</strong> Khách còn nợ <strong>{formatCurrency(balanceDue)}</strong>. Vui lòng thu đủ trước khi hoàn tất check-out.
                    </div>
                  )}

                  {Array.isArray(pendingServices) && pendingServices.length > 0 && (
                    <div className="rc-alert rc-alert-warning">
                      <strong>Dịch vụ chưa hoàn tất ({pendingServices.length}):</strong>{' '}
                      {pendingServices.map((s) => s.name || s.service_name || `#${s.id}`).join(', ')}
                    </div>
                  )}

                  <button
                    type="button"
                    className="rc-btn rc-btn-danger"
                    disabled={submittingAction}
                    onClick={handleCheckOut}
                  >
                    {submittingAction ? 'Đang xử lý...' : 'Xác nhận Check-out'}
                  </button>
                </div>
              )}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}