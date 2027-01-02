// Hiển thị folio đúng theo FolioOut của backend (HMS-W5-LINH).
// Chỉ hiển thị số backend trả về; UI KHÔNG tự cộng/tính lại số phải thu.
const money = (val) =>
  val === undefined || val === null || val === '' ? '—' : `${Number(val).toLocaleString('vi-VN')} VNĐ`;

const ENTRY_LABELS = {
  ROOM: 'Tiền phòng',
  SERVICE: 'Dịch vụ',
  DISCOUNT: 'Giảm giá',
  TAX: 'Thuế',
  CHARGE: 'Phí lưu trú',
};

const cell = { padding: '8px 10px', borderBottom: '1px solid #e5e7eb', fontSize: 14 };

export default function FolioTotals({ folio }) {
  if (!folio) return null;
  const items = Array.isArray(folio.items) ? folio.items : [];
  const balance = Number(folio.balance_due ?? 0);

  return (
    <div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', marginBottom: 12 }}>
          <thead>
            <tr style={{ background: '#f1f3f5', textAlign: 'left' }}>
              <th style={cell}>Khoản mục</th>
              <th style={cell}>Loại</th>
              <th style={{ ...cell, textAlign: 'right' }}>SL</th>
              <th style={{ ...cell, textAlign: 'right' }}>Đơn giá</th>
              <th style={{ ...cell, textAlign: 'right' }}>Thành tiền</th>
            </tr>
          </thead>
          <tbody>
            {items.length === 0 && (
              <tr>
                <td style={cell} colSpan={5}>Chưa có khoản phí nào trong folio.</td>
              </tr>
            )}
            {items.map((it) => (
              <tr key={it.folio_item_id}>
                <td style={cell}>{it.description}</td>
                <td style={cell}>{ENTRY_LABELS[it.entry_type] || it.entry_type}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{Number(it.quantity)}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{money(it.unit_price)}</td>
                <td style={{ ...cell, textAlign: 'right' }}>{money(it.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <tbody>
          <tr><td style={cell}><strong>Tạm tính (trước giảm giá)</strong></td><td style={{ ...cell, textAlign: 'right' }}>{money(folio.subtotal)}</td></tr>
          <tr><td style={cell}><strong>Giảm giá</strong></td><td style={{ ...cell, textAlign: 'right' }}>-{money(folio.discount_total ?? 0)}</td></tr>
          <tr><td style={cell}><strong>Thuế VAT</strong></td><td style={{ ...cell, textAlign: 'right' }}>{money(folio.tax_amount)}</td></tr>
          <tr><td style={cell}><strong>Tổng sau thuế</strong></td><td style={{ ...cell, textAlign: 'right' }}><strong>{money(folio.gross_total)}</strong></td></tr>
          <tr><td style={cell}><strong>Đã thanh toán</strong></td><td style={{ ...cell, textAlign: 'right' }}>{money(folio.paid_total)}</td></tr>
          <tr>
            <td style={cell}><strong>Còn phải thu</strong></td>
            <td style={{ ...cell, textAlign: 'right' }}>
              <strong style={{ color: balance > 0 ? '#dc2626' : '#16a34a' }}>
                {money(folio.balance_due)} {balance > 0 ? '(còn nợ)' : '(đã đủ)'}
              </strong>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
