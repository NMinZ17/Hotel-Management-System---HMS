import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { reservationApi, stayApi, folioApi, serviceApi } from '../lib/api';

const formatCurrency = (val) => {
  if (val === undefined || val === null) return '—';
  return `${Number(val).toLocaleString('vi-VN')} VNĐ`;
};

const cardStyle = {
  backgroundColor: '#ffffff',
  color: '#0f172a',
  border: '1px solid #d1d5db',
  borderRadius: 8,
  padding: 20,
  marginBottom: 20,
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  textAlign: 'left',
  marginBottom: 16,
};

const cellStyle = {
  padding: '10px 12px',
  borderBottom: '1px solid #e5e7eb',
  fontSize: 14,
  color: '#0f172a',
};

export default function MyFolioPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialResId = searchParams.get('reservationId') || '';

  const [reservations, setReservations] = useState([]);
  const [selectedResId, setSelectedResId] = useState(initialResId);
  const [stayIdInput, setStayIdInput] = useState(searchParams.get('stayId') || '');

  const [stay, setStay] = useState(null);
  const [folio, setFolio] = useState(null);
  const [services, setServices] = useState([]);
  const [serviceOrders, setServiceOrders] = useState([]);

  const [selectedServiceId, setSelectedServiceId] = useState('');
  const [serviceQty, setServiceQty] = useState(1);
  const [serviceNote, setServiceNote] = useState('');
  const [orderingService, setOrderingService] = useState(false);
  const [serviceFeedback, setServiceFeedback] = useState('');

  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const isAuthenticated = Boolean(localStorage.getItem('token'));

  const loadFolioByStayId = useCallback(async (targetStayId) => {
    if (!targetStayId) {
      setStay(null);
      setFolio(null);
      setServiceOrders([]);
      return;
    }

    const stayRes = await stayApi.getById(targetStayId);
    const stayData = stayRes.data;
    setStay(stayData);

    const folioId = stayData?.folio_id ?? stayData?.folio?.folio_id;
    if (folioId) {
      const folioRes = await folioApi.getById(folioId);
      setFolio(folioRes.data);
    } else {
      setFolio(null);
    }

    try {
      const ordersRes = await serviceApi.getOrders({ stay_id: targetStayId });
      const ordersList = Array.isArray(ordersRes.data) ? ordersRes.data : ordersRes.data?.items || [];
      setServiceOrders(ordersList);
    } catch {
      setServiceOrders([]);
    }
  }, []);

  const loadData = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const [resList, catalogRes] = await Promise.all([
        reservationApi.getMyReservations(),
        serviceApi.getCatalog().catch(() => ({ data: [] })),
      ]);

      const list = Array.isArray(resList.data) ? resList.data : resList.data?.items || [];
      setReservations(list);

      const catalogList = Array.isArray(catalogRes.data) ? catalogRes.data : catalogRes.data?.items || [];
      setServices(catalogList);
      if (catalogList.length > 0 && !selectedServiceId) {
        setSelectedServiceId(String(catalogList[0].service_id));
      }

      if (stayIdInput) {
        await loadFolioByStayId(stayIdInput);
      } else {
        const targetId = selectedResId || (list[0]?.reservation_id ? String(list[0].reservation_id) : '');
        if (targetId) {
          setSelectedResId(targetId);
          const detailRes = await reservationApi.getById(targetId).catch(() => null);
          const detail = detailRes?.data || list.find((item) => String(item.reservation_id) === String(targetId));

          const derivedStayId =
            detail?.stay_id ||
            detail?.stay?.stay_id ||
            (Array.isArray(detail?.stays) && detail.stays[0]?.stay_id) ||
            detail?.rooms?.find((r) => r.stay_id)?.stay_id ||
            '';

          if (derivedStayId) {
            setStayIdInput(String(derivedStayId));
            await loadFolioByStayId(derivedStayId);
          } else {
            setStay(null);
            setFolio(null);
            setServiceOrders([]);
          }
        }
      }
    } catch (err) {
      setStay(null);
      setFolio(null);
      setErrorMsg(err.message || 'Không thể tải thông tin Folio của bạn.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, selectedResId, stayIdInput, selectedServiceId, loadFolioByStayId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectChange = (e) => {
    const newId = e.target.value;
    setSelectedResId(newId);
    setStayIdInput('');
    setServiceFeedback('');
    setSearchParams(newId ? { reservationId: newId } : {});
  };

  const handleLookupStay = async (e) => {
    e.preventDefault();
    if (!stayIdInput.trim()) return;
    setLoading(true);
    setErrorMsg('');
    setServiceFeedback('');
    try {
      setSearchParams({ stayId: stayIdInput.trim() });
      await loadFolioByStayId(stayIdInput.trim());
    } catch (err) {
      setStay(null);
      setFolio(null);
      setErrorMsg(err.message || 'Không tìm thấy dữ liệu lưu trú / Folio.');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateServiceOrder = async (e) => {
    e.preventDefault();
    const activeStayId = stay?.stay_id || Number(stayIdInput);
    if (!activeStayId || !selectedServiceId || orderingService) return;

    setOrderingService(true);
    setErrorMsg('');
    setServiceFeedback('');
    try {
      await serviceApi.createOrder({
        stay_id: Number(activeStayId),
        service_id: Number(selectedServiceId),
        quantity: Number(serviceQty) || 1,
        ...(serviceNote.trim() ? { note: serviceNote.trim() } : {}),
      });
      setServiceNote('');
      setServiceQty(1);
      setServiceFeedback('Đã gửi yêu cầu dịch vụ và cập nhật chi phí vào Folio!');
      await loadFolioByStayId(activeStayId);
    } catch (err) {
      setErrorMsg(err.message || 'Không thể đặt dịch vụ lưu trú.');
    } finally {
      setOrderingService(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="main-container">
        <div style={cardStyle}>
          <h1 style={{ color: '#0f172a' }}>Folio & Hóa đơn của tôi</h1>
          <p style={{ margin: '12px 0', color: '#334155' }}>Vui lòng đăng nhập để xem chi tiết hóa đơn lưu trú.</p>
          <Link to="/login" style={{ color: '#2563eb', fontWeight: 600 }}>
            Đi đến trang Đăng nhập →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="main-container" style={{ maxWidth: 1000, margin: '24px auto', padding: '0 16px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1 style={{ color: '#0f172a', margin: 0 }}>Hóa đơn của tôi</h1>
        <button
          type="button"
          onClick={loadData}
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
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
      </div>

      {/* Bộ chọn đơn đặt phòng & tra cứu theo Stay ID */}
      <div style={cardStyle}>
        {reservations.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <label htmlFor="select_reservation" style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#0f172a' }}>
              Chọn đơn đặt phòng của bạn:
            </label>
            <select
              id="select_reservation"
              value={selectedResId}
              onChange={handleSelectChange}
              disabled={loading}
              style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', backgroundColor: '#fff', color: '#0f172a' }}
            >
              {reservations.map((r) => {
                const firstRoom = Array.isArray(r.rooms) && r.rooms.length > 0 ? r.rooms[0] : null;
                const roomLabel = Array.isArray(r.rooms) && r.rooms.length > 0
                  ? r.rooms.map((rm) => rm.room_number || `#${rm.room_id}`).join(', ')
                  : 'Chưa xếp phòng';
                const checkInStr = firstRoom?.check_in_date || r.check_in || '—';
                const checkOutStr = firstRoom?.check_out_date || r.check_out || '—';

                return (
                  <option key={r.reservation_id} value={r.reservation_id}>
                    Đơn #{r.reservation_id} — Phòng {roomLabel} ({checkInStr} → {checkOutStr}) [{r.status}]
                  </option>
                );
              })}
            </select>
          </div>
        )}

        <form onSubmit={handleLookupStay} style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap' }}>
          <div style={{ flex: '1 1 240px' }}>
            <label htmlFor="stay_id_input" style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#0f172a' }}>
              Hoặc nhập mã lượt lưu trú (Stay ID) sau khi đã Check-in:
            </label>
            <input
              id="stay_id_input"
              type="number"
              min={1}
              value={stayIdInput}
              onChange={(e) => setStayIdInput(e.target.value)}
              placeholder="Ví dụ: 1"
              style={{ width: '100%', padding: '9px 12px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
            />
          </div>
          <button
            type="submit"
            disabled={loading || !stayIdInput}
            style={{
              padding: '10px 18px',
              backgroundColor: '#0f172a',
              color: '#ffffff',
              border: 'none',
              borderRadius: 6,
              fontWeight: 600,
              cursor: loading || !stayIdInput ? 'not-allowed' : 'pointer',
            }}
          >
            Xem Folio theo Stay ID
          </button>
        </form>
      </div>

      {errorMsg && (
        <div role="alert" style={{ padding: 12, marginBottom: 16, background: '#fee2e2', color: '#b91c1c', borderRadius: 6 }}>
          <strong>Lỗi:</strong> {errorMsg}
        </div>
      )}

      {serviceFeedback && (
        <div role="status" style={{ padding: 12, marginBottom: 16, background: '#dcfce7', color: '#166534', borderRadius: 6 }}>
          {serviceFeedback}
        </div>
      )}

      {loading ? (
        <p style={{ color: '#334155' }}>Đang tải dữ liệu Folio...</p>
      ) : !folio ? (
        <div style={cardStyle}>
          <p style={{ margin: 0, color: '#475569' }}>
            Chưa có dữ liệu Folio cho đơn đặt phòng này (đơn cần được Lễ tân Check-in trước, hoặc bạn có thể nhập trực tiếp <strong>Stay ID</strong> ở ô phía trên).
          </p>
        </div>
      ) : (
        <>
          {/* Bảng chi tiết Folio (khớp FolioOut từ backend) */}
          <div style={cardStyle}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
              <h2 style={{ margin: 0, color: '#0f172a' }}>
                Chi tiết thanh toán — Folio #{folio.folio_id} {stay?.stay_id ? `(Stay #${stay.stay_id})` : ''}
              </h2>
              <span style={{ padding: '4px 12px', borderRadius: 999, background: '#dbeafe', color: '#1d4ed8', fontSize: 13, fontWeight: 600 }}>
                Trạng thái Folio: {folio.status || 'OPEN'}
              </span>
            </div>

            <table style={tableStyle}>
              <tbody>
                <tr>
                  <td style={cellStyle}><strong>Tiền phòng</strong></td>
                  <td style={cellStyle}>{formatCurrency(folio.room_subtotal)}</td>
                </tr>
                <tr>
                  <td style={cellStyle}><strong>Dịch vụ sử dụng thêm</strong></td>
                  <td style={cellStyle}>{formatCurrency(folio.service_subtotal ?? 0)}</td>
                </tr>
                <tr>
                  <td style={cellStyle}><strong>Giảm giá / Khuyến mãi</strong></td>
                  <td style={cellStyle}>-{formatCurrency(folio.discount_amount ?? 0)}</td>
                </tr>
                <tr>
                  <td style={cellStyle}><strong>Thuế VAT (8%)</strong></td>
                  <td style={cellStyle}>{formatCurrency(folio.tax_amount ?? 0)}</td>
                </tr>
                <tr>
                  <td style={cellStyle}><strong>Tổng cộng sau thuế</strong></td>
                  <td style={cellStyle}><strong>{formatCurrency(folio.gross_total)}</strong></td>
                </tr>
                <tr>
                  <td style={cellStyle}><strong>Đã thanh toán</strong></td>
                  <td style={cellStyle}>{formatCurrency(folio.paid_amount ?? 0)}</td>
                </tr>
                <tr>
                  <td style={cellStyle}><strong>Số tiền còn lại (Công nợ)</strong></td>
                  <td style={cellStyle}>
                    <strong style={{ color: Number(folio.balance_due) > 0 ? '#dc2626' : '#16a34a' }}>
                      {formatCurrency(folio.balance_due)}
                    </strong>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Gọi thêm dịch vụ lưu trú (Nhiệm vụ 1) */}
          {stay?.status === 'IN_HOUSE' && services.length > 0 && (
            <div style={cardStyle}>
              <h3 style={{ marginTop: 0, color: '#0f172a' }}>Gọi thêm dịch vụ lưu trú</h3>
              <form
                onSubmit={handleCreateServiceOrder}
                style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12, alignItems: 'end' }}
              >
                <div>
                  <label htmlFor="service_select" style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#0f172a' }}>
                    Chọn dịch vụ
                  </label>
                  <select
                    id="service_select"
                    value={selectedServiceId}
                    onChange={(e) => setSelectedServiceId(e.target.value)}
                    disabled={orderingService}
                    style={{ width: '100%', padding: '9px 10px', borderRadius: 6, border: '1px solid #cbd5e1' }}
                  >
                    {services.map((srv) => (
                      <option key={srv.service_id} value={srv.service_id}>
                        {srv.name} — {Number(srv.unit_price).toLocaleString('vi-VN')} VNĐ
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="service_qty" style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#0f172a' }}>
                    Số lượng
                  </label>
                  <input
                    id="service_qty"
                    type="number"
                    min={1}
                    max={50}
                    value={serviceQty}
                    onChange={(e) => setServiceQty(e.target.value)}
                    disabled={orderingService}
                    style={{ width: '100%', padding: '9px 10px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                  />
                </div>

                <div>
                  <label htmlFor="service_note" style={{ display: 'block', fontWeight: 600, marginBottom: 6, color: '#0f172a' }}>
                    Ghi chú (tùy chọn)
                  </label>
                  <input
                    id="service_note"
                    type="text"
                    value={serviceNote}
                    onChange={(e) => setServiceNote(e.target.value)}
                    disabled={orderingService}
                    placeholder="Ví dụ: Giao lúc 7h sáng"
                    style={{ width: '100%', padding: '9px 10px', borderRadius: 6, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                  />
                </div>

                <button
                  type="submit"
                  disabled={orderingService}
                  style={{
                    padding: '10px 18px',
                    backgroundColor: orderingService ? '#86efac' : '#15803d',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 6,
                    fontWeight: 600,
                    cursor: orderingService ? 'not-allowed' : 'pointer',
                  }}
                >
                  {orderingService ? 'Đang gửi...' : '+ Đặt dịch vụ'}
                </button>
              </form>
            </div>
          )}

          {/* Danh sách đơn dịch vụ đã đặt */}
          {serviceOrders.length > 0 && (
            <div style={cardStyle}>
              <h3 style={{ marginTop: 0, color: '#0f172a' }}>Danh sách dịch vụ đã yêu cầu ({serviceOrders.length})</h3>
              <table style={tableStyle}>
                <thead>
                  <tr style={{ background: '#f1f5f9' }}>
                    <th style={cellStyle}>Mã đơn</th>
                    <th style={cellStyle}>Dịch vụ</th>
                    <th style={cellStyle}>Số lượng</th>
                    <th style={cellStyle}>Thành tiền</th>
                    <th style={cellStyle}>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {serviceOrders.map((ord) => (
                    <tr key={ord.service_order_id}>
                      <td style={cellStyle}>#{ord.service_order_id}</td>
                      <td style={cellStyle}>{ord.service?.name || ord.service_name || `Dịch vụ #${ord.service_id}`}</td>
                      <td style={cellStyle}>{ord.quantity}</td>
                      <td style={cellStyle}>{formatCurrency(ord.total_price ?? ord.line_total)}</td>
                      <td style={cellStyle}>
                        <span style={{ padding: '3px 8px', borderRadius: 4, background: '#fef3c7', color: '#92400e', fontWeight: 600, fontSize: 12 }}>
                          {ord.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}