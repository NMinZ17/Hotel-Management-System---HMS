import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { reservationApi, folioApi } from '../lib/api';

const formatCurrency = (val) => {
  if (val === undefined || val === null) return '—';
  return `${Number(val).toLocaleString('vi-VN')} VNĐ`;
};

const cardStyle = {
  backgroundColor: '#ffffff',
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
};

export default function MyFolioPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialResId = searchParams.get('reservationId') || '';

  const [reservations, setReservations] = useState([]);
  const [selectedResId, setSelectedResId] = useState(initialResId);
  const [folio, setFolio] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const isAuthenticated = Boolean(localStorage.getItem('token'));

  const loadData = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const resList = await reservationApi.getMyReservations();
      const list = Array.isArray(resList.data) ? resList.data : resList.data?.items || [];
      setReservations(list);

      const targetId = selectedResId || (list[0]?.id ? String(list[0].id) : '');
      if (targetId) {
        setSelectedResId(targetId);
        const folioRes = await folioApi.getMyFolio(targetId);
        setFolio(folioRes.data);
      } else {
        setFolio(null);
      }
    } catch (err) {
      setFolio(null);
      setErrorMsg(err.message || 'Không thể tải thông tin Folio của bạn.');
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated, selectedResId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSelectChange = (e) => {
    const newId = e.target.value;
    setSelectedResId(newId);
    setSearchParams(newId ? { reservationId: newId } : {});
  };

  if (!isAuthenticated) {
    return (
      <div className="main-container">
        <div style={cardStyle}>
          <h1>Folio & Hóa đơn của tôi</h1>
          <p style={{ margin: '12px 0' }}>Vui lòng đăng nhập để xem chi tiết hóa đơn lưu trú.</p>
          <Link to="/login" style={{ color: '#2563eb', fontWeight: 600 }}>
            Đi đến trang Đăng nhập →
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="main-container">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <h1>Folio & Hóa đơn lưu trú</h1>
        <button type="button" className="btn-search" onClick={loadData} disabled={loading}>
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
      </div>

      {reservations.length > 0 && (
        <div style={cardStyle}>
          <label htmlFor="select_reservation" style={{ display: 'block', fontWeight: 600, marginBottom: 8 }}>
            Chọn đơn đặt phòng cần xem Folio:
          </label>
          <select
            id="select_reservation"
            value={selectedResId}
            onChange={handleSelectChange}
            disabled={loading}
            style={{ width: '100%', padding: '8px 10px', borderRadius: 5, border: '1px solid #cbd5e1' }}
          >
            {reservations.map((r) => (
              <option key={r.id} value={r.id}>
                Đơn #{r.id} — Phòng {r.room_number || r.room?.room_number || r.room_id} ({r.check_in} → {r.check_out}) [{r.status}]
              </option>
            ))}
          </select>
        </div>
      )}

      {errorMsg && (
        <div role="alert" style={{ padding: 12, marginBottom: 16, background: '#fee2e2', color: '#b91c1c', borderRadius: 6 }}>
          <strong>Lỗi:</strong> {errorMsg}
        </div>
      )}

      {loading ? (
        <p>Đang tải dữ liệu Folio...</p>
      ) : !folio ? (
        <div style={cardStyle}>
          <p>Chưa có dữ liệu Folio cho đơn đặt phòng này.</p>
        </div>
      ) : (
        <div style={cardStyle}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
            <h2>Chi tiết thanh toán — Folio #{folio.id}</h2>
            <span style={{ padding: '4px 10px', borderRadius: 4, background: '#dbeafe', color: '#1d4ed8', fontSize: 13, fontWeight: 600 }}>
              Trạng thái hóa đơn: {folio.invoice_status || folio.status || '—'}
            </span>
          </div>

          <table style={tableStyle}>
            <tbody>
              <tr>
                <td style={cellStyle}><strong>Tiền phòng</strong></td>
                <td style={cellStyle}>{formatCurrency(folio.room_charge ?? folio.subtotal)}</td>
              </tr>
              <tr>
                <td style={cellStyle}><strong>Dịch vụ sử dụng thêm</strong></td>
                <td style={cellStyle}>{formatCurrency(folio.service_charges ?? 0)}</td>
              </tr>
              <tr>
                <td style={cellStyle}><strong>Giảm giá / Khuyến mãi</strong></td>
                <td style={cellStyle}>{formatCurrency(folio.discount_amount ?? 0)}</td>
              </tr>
              <tr>
                <td style={cellStyle}><strong>Tổng tiền phải trả</strong></td>
                <td style={cellStyle}><strong>{formatCurrency(folio.total_amount)}</strong></td>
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

          {Array.isArray(folio.items) && folio.items.length > 0 && (
            <>
              <h3 style={{ marginBottom: 8 }}>Chi tiết các khoản mục</h3>
              <table style={tableStyle}>
                <thead>
                  <tr style={{ background: '#f1f5f9' }}>
                    <th style={cellStyle}>Mô tả</th>
                    <th style={cellStyle}>Loại</th>
                    <th style={cellStyle}>Số tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {folio.items.map((item, idx) => (
                    <tr key={item.id || idx}>
                      <td style={cellStyle}>{item.description || item.name}</td>
                      <td style={cellStyle}>{item.item_type || item.type || '—'}</td>
                      <td style={cellStyle}>{formatCurrency(item.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}

          {Array.isArray(folio.payments) && folio.payments.length > 0 && (
            <>
              <h3 style={{ marginBottom: 8 }}>Lịch sử thanh toán</h3>
              <table style={tableStyle}>
                <thead>
                  <tr style={{ background: '#f1f5f9' }}>
                    <th style={cellStyle}>Thời gian</th>
                    <th style={cellStyle}>Phương thức</th>
                    <th style={cellStyle}>Số tiền</th>
                    <th style={cellStyle}>Ghi chú</th>
                  </tr>
                </thead>
                <tbody>
                  {folio.payments.map((pay, idx) => (
                    <tr key={pay.id || idx}>
                      <td style={cellStyle}>{pay.paid_at || pay.created_at || '—'}</td>
                      <td style={cellStyle}>{pay.payment_method || pay.method}</td>
                      <td style={cellStyle}>{formatCurrency(pay.amount)}</td>
                      <td style={cellStyle}>{pay.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </div>
      )}
    </div>
  );
}