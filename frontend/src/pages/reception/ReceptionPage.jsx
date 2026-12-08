import { useState, useCallback } from 'react';
import { receptionApi, stayApi, folioApi, invoiceApi } from '../../lib/api';
import './reception.css';

const formatCurrency = (val) => {
  if (val === undefined || val === null) return '—';
  return `${Number(val).toLocaleString('vi-VN')} VNĐ`;
};

export default function ReceptionPage() {
  const [reservationIdInput, setReservationIdInput] = useState('');
  const [stayIdInput, setStayIdInput] = useState('');

  const [detail, setDetail] = useState(null); // ReservationOut
  const [stay, setStay] = useState(null); // StayOut (có stay_id, folio_id)
  const [folio, setFolio] = useState(null); // FolioOut
  const [invoice, setInvoice] = useState(null); // InvoiceOut (có invoice_id)
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [paymentForm, setPaymentForm] = useState({
    amount: '',
    method: 'CASH',
    note: '',
  });

  const [submittingAction, setSubmittingAction] = useState(false);
  const [notice, setNotice] = useState({ type: '', text: '' });

  // Tải đồng bộ Reservation -> Stay (nếu có) -> Folio
  const loadWorkflowData = useCallback(async ({ reservationId, stayId, knownStay = null }) => {
    setLoadingDetail(true);
    try {
      let currentStay = knownStay;
      let resolvedReservationId = reservationId ? Number(reservationId) : null;

      // Nếu tra cứu bằng stay_id trước -> lấy reservation_id và folio_id từ StayOut
      if (!currentStay && stayId) {
        const stayRes = await stayApi.getById(Number(stayId));
        currentStay = stayRes.data;
        if (!resolvedReservationId && currentStay?.reservation_id) {
          resolvedReservationId = Number(currentStay.reservation_id);
        }
      }

      // Tải chi tiết đơn đặt phòng từ GET /api/reservations/{reservation_id}
      let currentDetail = null;
      if (resolvedReservationId) {
        const detailRes = await receptionApi.getReservationDetail(resolvedReservationId);
        currentDetail = detailRes.data;

        // Nếu chưa có currentStay nhưng ReservationOut trả về stay_id -> tải StayOut
        if (!currentStay && currentDetail?.stay_id) {
          try {
            const stayRes = await stayApi.getById(currentDetail.stay_id);
            currentStay = stayRes.data;
          } catch {
            // Bỏ qua nếu chưa tải được stay
          }
        }
      }

      setDetail(currentDetail);
      setStay(currentStay);

      // Tải Folio từ GET /api/folios/{folio_id}
      const targetFolioId = currentStay?.folio_id || currentDetail?.folio_id;
      if (targetFolioId) {
        const folioRes = await folioApi.getById(targetFolioId);
        setFolio(folioRes.data);
      } else {
        setFolio(null);
      }
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.message || 'Không tìm thấy thông tin đơn đặt phòng hoặc lượt lưu trú.',
      });
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  const handleLookup = async (e) => {
    e.preventDefault();
    const rId = reservationIdInput.trim();
    const sId = stayIdInput.trim();

    if (!rId && !sId) {
      setNotice({ type: 'error', text: 'Vui lòng nhập Mã đơn đặt phòng (Reservation ID) hoặc Mã lưu trú (Stay ID).' });
      return;
    }

    setNotice({ type: '', text: '' });
    setInvoice(null);
    setPaymentForm({ amount: '', method: 'CASH', note: '' });
    await loadWorkflowData({ reservationId: rId, stayId: sId });
  };

  // 1. Check-in: POST /api/reservations/{reservation_id}/check-in -> trả về StayOut (stay_id, folio_id)
  const handleCheckIn = async () => {
    const resId = detail?.reservation_id || detail?.id;
    if (submittingAction || !resId) return;

    setSubmittingAction(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await receptionApi.checkIn(resId);
      const createdStay = res.data;
      setStay(createdStay);
      if (createdStay?.stay_id) {
        setStayIdInput(String(createdStay.stay_id));
      }
      setNotice({
        type: 'success',
        text: `Check-in thành công! Mã lưu trú (Stay ID): #${createdStay?.stay_id}, Mã Folio: #${createdStay?.folio_id}.`,
      });
      await loadWorkflowData({ reservationId: resId, knownStay: createdStay });
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Check-in thất bại.' });
    } finally {
      setSubmittingAction(false);
    }
  };

  // 2. Xuất hóa đơn từ Folio: POST /api/folios/{folio_id}/invoices -> trả về InvoiceOut
  const handleIssueInvoice = async () => {
    const folioId = folio?.folio_id || stay?.folio_id;
    if (submittingAction || !folioId) return;

    setSubmittingAction(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await folioApi.issueInvoice(folioId);
      setInvoice(res.data);
      setPaymentForm((prev) => ({
        ...prev,
        amount: String(res.data?.balance_due ?? folio?.balance_due ?? ''),
      }));
      setNotice({
        type: 'success',
        text: `Đã xuất/cập nhật Hóa đơn #${res.data?.invoice_id} từ Folio #${folioId}.`,
      });
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Không thể xuất hóa đơn từ Folio.' });
    } finally {
      setSubmittingAction(false);
    }
  };

  // 3. Ghi nhận thanh toán vào Hóa đơn: POST /api/invoices/{invoice_id}/payments
  const handleRecordPayment = async (e) => {
    e.preventDefault();
    const invoiceId = invoice?.invoice_id;
    if (submittingAction || !invoiceId) return;

    const numericAmount = Number(paymentForm.amount);
    if (!numericAmount || numericAmount <= 0) {
      setNotice({ type: 'error', text: 'Vui lòng nhập số tiền thanh toán hợp lệ (> 0).' });
      return;
    }

    setSubmittingAction(true);
    setNotice({ type: '', text: '' });
    try {
      const payRes = await invoiceApi.recordPayment(invoiceId, {
        amount: numericAmount,
        method: paymentForm.method,
        ...(paymentForm.note.trim() ? { note: paymentForm.note.trim() } : {}),
      });

      // Cập nhật lại trạng thái hóa đơn mới nhất
      const invRes = await invoiceApi.getById(invoiceId);
      setInvoice(invRes.data);

      setNotice({
        type: 'success',
        text: `Đã thu ${formatCurrency(numericAmount)} (${paymentForm.method}). Công nợ còn lại: ${formatCurrency(
          payRes.data?.balance_due ?? invRes.data?.balance_due
        )}.`,
      });
      setPaymentForm({ amount: '', method: 'CASH', note: '' });

      // Tải lại Folio & Reservation để đồng bộ số dư
      const resId = detail?.reservation_id || detail?.id;
      await loadWorkflowData({ reservationId: resId, stayId: stay?.stay_id, knownStay: stay });
    } catch (err) {
      setNotice({ type: 'error', text: err.message || 'Không thể ghi nhận thanh toán.' });
    } finally {
      setSubmittingAction(false);
    }
  };

  // 4. Check-out: POST /api/stays/{stay_id}/check-out
  const handleCheckOut = async () => {
    const targetStayId = stay?.stay_id || Number(stayIdInput);
    if (submittingAction || !targetStayId) {
      setNotice({ type: 'error', text: 'Thiếu Mã lưu trú (Stay ID) để thực hiện Check-out.' });
      return;
    }

    setSubmittingAction(true);
    setNotice({ type: '', text: '' });
    try {
      const res = await stayApi.checkOut(targetStayId);
      setStay(res.data);
      setNotice({
        type: 'success',
        text: `Check-out hoàn tất cho lượt lưu trú #${targetStayId}! Phòng đã chuyển sang trạng thái cần dọn (DIRTY).`,
      });
      const resId = detail?.reservation_id || detail?.id || res.data?.reservation_id;
      await loadWorkflowData({ reservationId: resId, stayId: targetStayId, knownStay: res.data });
    } catch (err) {
      setNotice({
        type: 'error',
        text: err.message || 'Check-out thất bại. Vui lòng kiểm tra công nợ hoặc các dịch vụ chưa hoàn tất.',
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  const statusNormalized = String(stay?.status || detail?.status || '').toUpperCase();
  const canCheckIn = ['CONFIRMED', 'PENDING', 'BOOKED'].includes(statusNormalized);
  const canCheckOut = ['CHECKED_IN', 'ACTIVE', 'IN_HOUSE'].includes(statusNormalized) && Boolean(stay?.stay_id || stayIdInput);
  const balanceDue = Number(folio?.balance_due ?? 0);
  const reservationIdDisplay = detail?.reservation_id || detail?.id;

  return (
    <div className="main-container">
      <h1 style={{ marginBottom: 16 }}>Lễ tân — Check-in / Thanh toán / Check-out</h1>

      {notice.text && (
        <div role={notice.type === 'error' ? 'alert' : 'status'} className={`rc-alert rc-alert-${notice.type}`}>
          <strong>{notice.type === 'error' ? 'Lỗi: ' : 'Thành công: '}</strong>
          {notice.text}
        </div>
      )}

      {/* 1. Tra cứu đơn đặt phòng hoặc lượt lưu trú */}
      <div className="reception-panel">
        <h2 style={{ marginBottom: 10 }}>Tra cứu hồ sơ khách</h2>
        <form className="reception-search-bar" onSubmit={handleLookup}>
          <input
            type="number"
            min={1}
            className="reception-input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="Nhập Mã đơn (Reservation ID), ví dụ: 1"
            value={reservationIdInput}
            onChange={(e) => setReservationIdInput(e.target.value)}
          />
          <input
            type="number"
            min={1}
            className="reception-input"
            style={{ flex: 1, minWidth: 200 }}
            placeholder="Hoặc Mã lưu trú (Stay ID), ví dụ: 1"
            value={stayIdInput}
            onChange={(e) => setStayIdInput(e.target.value)}
          />
          <button type="submit" className="rc-btn rc-btn-primary" disabled={loadingDetail}>
            {loadingDetail ? 'Đang tải...' : 'Tải hồ sơ'}
          </button>
        </form>
      </div>

      {/* 2. Chi tiết hồ sơ, Check-in, Folio, Hóa đơn & Check-out */}
      {(detail || stay) && (
        <div className="reception-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2>
              {reservationIdDisplay ? `Đơn đặt phòng #${reservationIdDisplay}` : ''}
              {stay?.stay_id ? ` • Lưu trú #${stay.stay_id}` : ''}
            </h2>
            <span className="rc-badge">Trạng thái: {stay?.status || detail?.status || '—'}</span>
          </div>

          {detail && (
            <div className="reception-detail-grid">
              <div>
                <p><strong>Mã khách chính (Guest ID):</strong> {detail.guest_id ?? '—'}</p>
                <p><strong>Mã giảm giá:</strong> {detail.discount_code || 'Không có'}</p>
                {detail.note && <p><strong>Ghi chú:</strong> {detail.note}</p>}
              </div>
              <div>
                <p>
                  <strong>Danh sách phòng:</strong>{' '}
                  {Array.isArray(detail.rooms) && detail.rooms.length > 0
                    ? detail.rooms
                        .map((r) => `Phòng ${r.room_number || r.room_id} (${r.check_in} → ${r.check_out})`)
                        .join('; ')
                    : '—'}
                </p>
                {stay?.actual_check_in && <p><strong>Giờ nhận phòng thực tế:</strong> {stay.actual_check_in}</p>}
                {stay?.actual_check_out && <p><strong>Giờ trả phòng thực tế:</strong> {stay.actual_check_out}</p>}
              </div>
            </div>
          )}

          {/* Bước A: Check-in */}
          {canCheckIn && (
            <div className="reception-action-box">
              <h3 style={{ marginBottom: 8 }}>1. Nhận phòng (Check-in)</h3>
              <p style={{ fontSize: 14, marginBottom: 10, color: '#374151' }}>
                Hệ thống sẽ kiểm tra điều kiện phòng sạch (CLEAN) và không bảo trì trước khi tạo Stay & Folio.
              </p>
              <button
                type="button"
                className="rc-btn rc-btn-success"
                disabled={submittingAction}
                onClick={handleCheckIn}
              >
                {submittingAction ? 'Đang Check-in...' : 'Xác nhận Check-in'}
              </button>
            </div>
          )}

          {/* Bước B: Folio & Bảng tính tiền chi tiết */}
          {folio && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <h3 style={{ margin: 0 }}>2. Bảng tính tiền Folio #{folio.folio_id}</h3>
                <span className="rc-badge">Folio: {folio.status}</span>
              </div>

              <table className="reception-table" style={{ marginBottom: 14 }}>
                <tbody>
                  <tr>
                    <td><strong>Tiền phòng</strong></td>
                    <td>{formatCurrency(folio.room_subtotal)}</td>
                  </tr>
                  <tr>
                    <td><strong>Tiền dịch vụ</strong></td>
                    <td>{formatCurrency(folio.service_subtotal)}</td>
                  </tr>
                  <tr>
                    <td><strong>Giảm giá</strong></td>
                    <td>-{formatCurrency(folio.discount_amount ?? 0)}</td>
                  </tr>
                  <tr>
                    <td><strong>Tạm tính trước thuế (Net)</strong></td>
                    <td>{formatCurrency(folio.net_subtotal)}</td>
                  </tr>
                  <tr>
                    <td><strong>Thuế VAT (8%)</strong></td>
                    <td>{formatCurrency(folio.tax_amount)}</td>
                  </tr>
                  <tr>
                    <td><strong>Tổng sau thuế (Gross Total)</strong></td>
                    <td><strong>{formatCurrency(folio.gross_total)}</strong></td>
                  </tr>
                  <tr>
                    <td><strong>Đã thanh toán</strong></td>
                    <td>{formatCurrency(folio.paid_total)}</td>
                  </tr>
                  <tr>
                    <td><strong>Còn phải thu (Balance Due)</strong></td>
                    <td>
                      <strong style={{ color: balanceDue > 0 ? '#dc2626' : '#16a34a' }}>
                        {formatCurrency(folio.balance_due)}
                      </strong>
                    </td>
                  </tr>
                </tbody>
              </table>

              {/* Bước C: Xuất hóa đơn -> Thu tiền */}
              {canCheckOut && (
                <div className="reception-action-box">
                  <h3 style={{ marginBottom: 8 }}>3. Xuất hóa đơn & Ghi nhận thanh toán</h3>
                  <div style={{ marginBottom: 12 }}>
                    <button
                      type="button"
                      className="rc-btn rc-btn-primary"
                      disabled={submittingAction}
                      onClick={handleIssueInvoice}
                    >
                      {submittingAction
                        ? 'Đang xử lý...'
                        : invoice
                        ? `Cập nhật lại Hóa đơn #${invoice.invoice_id}`
                        : 'Xuất Hóa đơn từ Folio'}
                    </button>
                  </div>

                  {invoice && (
                    <form onSubmit={handleRecordPayment}>
                      <p style={{ fontSize: 14, marginBottom: 10 }}>
                        <strong>Hóa đơn #{invoice.invoice_id}</strong> • Trạng thái:{' '}
                        <span className="rc-badge">{invoice.status}</span> • Còn nợ:{' '}
                        <strong>{formatCurrency(invoice.balance_due)}</strong>
                      </p>

                      <div className="reception-payment-grid">
                        <div>
                          <label style={{ display: 'block', fontSize: 13, marginBottom: 4 }}>Số tiền thu (VNĐ)</label>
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
                            <option value="CASH">Tiền mặt (CASH)</option>
                            <option value="TRANSFER">Chuyển khoản (TRANSFER)</option>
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
                            placeholder="Mã tham chiếu..."
                          />
                        </div>
                        <button type="submit" className="rc-btn rc-btn-success" disabled={submittingAction}>
                          {submittingAction ? 'Đang lưu...' : 'Ghi nhận thanh toán'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Bước D: Check-out */}
          {canCheckOut && (
            <div className="reception-checkout-box">
              <h3 style={{ marginBottom: 8 }}>4. Trả phòng (Check-out)</h3>

              {balanceDue > 0 && (
                <div className="rc-alert rc-alert-warning">
                  <strong>Cảnh báo công nợ:</strong> Khách còn nợ <strong>{formatCurrency(balanceDue)}</strong>. Backend sẽ chặn Check-out nếu chưa thu đủ tiền.
                </div>
              )}

              <button
                type="button"
                className="rc-btn rc-btn-danger"
                disabled={submittingAction}
                onClick={handleCheckOut}
              >
                {submittingAction ? 'Đang Check-out...' : `Xác nhận Check-out (Stay #${stay?.stay_id || stayIdInput})`}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}