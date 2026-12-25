import { pad } from './utils.js';

export function getDefaultReportPeriod() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const fromDate = `${y}-${pad(m + 1)}-01`;
  const nextMonth = new Date(y, m + 1, 1);
  const toDate = `${nextMonth.getFullYear()}-${pad(nextMonth.getMonth() + 1)}-01`;
  return { from_date: fromDate, to_date: toDate };
}

export function formatMoneyVnd(val) {
  if (val == null || val === '') return '--';
  const num = Number(val);
  if (Number.isNaN(num)) return '--';
  return `${num.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ₫`;
}

export function formatPct(val) {
  if (val == null || val === '') return '--';
  const num = Number(val);
  if (Number.isNaN(num)) return '--';
  return `${num.toLocaleString('vi-VN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}%`;
}

export function formatInt(val) {
  if (val == null || val === '') return '--';
  const num = Number(val);
  if (Number.isNaN(num)) return '--';
  return Math.round(num).toLocaleString('vi-VN');
}

export function formatDecimal(val, unit = '') {
  if (val == null || val === '') return '--';
  const num = Number(val);
  if (Number.isNaN(num)) return '--';
  const formatted = num.toLocaleString('vi-VN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return unit ? `${formatted} ${unit}` : formatted;
}

export const PAYMENT_METHOD_LABELS = {
  CASH: 'Tiền mặt',
  CARD: 'Thẻ',
  TRANSFER: 'Chuyển khoản',
  EWALLET: 'Ví điện tử',
};

export const SERVICE_CATEGORY_LABELS = {
  FOOD: 'Ẩm thực',
  BEVERAGE: 'Đồ uống',
  LAUNDRY: 'Giặt ủi',
  SPA: 'Spa',
  TRANSPORT: 'Đưa đón',
  OTHER: 'Khác',
};

export const RESERVATION_STATUS_LABELS = {
  PENDING: 'Chờ xác nhận',
  CONFIRMED: 'Đã xác nhận',
  CHECKED_IN: 'Đang lưu trú',
  CHECKED_OUT: 'Đã trả phòng',
  CANCELLED: 'Đã hủy',
  NO_SHOW: 'Không đến',
};

export const REPORT_TABS = [
  { code: 'ALL', label: 'Tất cả' },
  { code: 'R01', label: 'R01 Công suất' },
  { code: 'R02', label: 'R02 Doanh thu' },
  { code: 'R03', label: 'R03 Công nợ' },
  { code: 'R04', label: 'R04 Đặt phòng' },
  { code: 'R05', label: 'R05 Dịch vụ' },
  { code: 'R06', label: 'R06 Vận hành & CSAT' },
];

export const REPORT_DEFINITIONS = [
  {
    code: 'R01',
    title: 'Công suất phòng (Occupancy)',
    endpoint: '/api/v1/reports/r01-occupancy',
    note: 'Tách biệt với R02/R03; mẫu số chỉ tính phòng active và maintenance_status <> OUT_OF_ORDER.',
  },
  {
    code: 'R02',
    title: 'Doanh thu, ADR & RevPAR',
    endpoint: '/api/v1/reports/r02-revenue',
    note: 'Chỉ tính hóa đơn ISSUED/PARTIAL/PAID theo invoice.issued_at trong kỳ nửa mở [from_date, to_date).',
  },
  {
    code: 'R03',
    title: 'Công nợ & Dòng tiền thực thu',
    endpoint: '/api/v1/reports/r03-billing-cashflow',
    note: 'Thực thu theo payment.paid_at; không phải công suất thực ở; bao gồm dư nợ A/R và Open Folio.',
  },
  {
    code: 'R04',
    title: 'Phễu đặt phòng & Khuyến mãi',
    endpoint: '/api/v1/reports/r04-booking-funnel',
    note: 'Lọc theo reservation.created_at; gồm tỷ lệ hủy, No-Show, Lead Time, ALOS và hiệu quả mã giảm giá.',
  },
  {
    code: 'R05',
    title: 'Doanh thu & SLA Dịch vụ bổ sung',
    endpoint: '/api/v1/reports/r05-services',
    note: 'Lọc theo ordered_at; doanh thu và SLA chỉ tính đơn COMPLETED.',
  },
  {
    code: 'R06',
    title: 'Buồng phòng, Bảo trì & CSAT',
    endpoint: '/api/v1/reports/r06-operations-csat',
    note: 'Tổng hợp hoàn thành dọn phòng, MTTR bảo trì (giờ) và điểm hài lòng CSAT 1–5 sao.',
  },
];

export const DEFAULT_PAYMENT_METHODS = ['CASH', 'CARD', 'TRANSFER', 'EWALLET'].map((method) => ({
  method,
  tx_count: null,
  amount: null,
}));

export const DEFAULT_SERVICE_CATEGORIES = [
  'FOOD',
  'LAUNDRY',
  'BEVERAGE',
  'SPA',
  'TRANSPORT',
  'OTHER',
].map((category) => ({
  category,
  order_items: null,
  quantity: null,
  revenue: null,
}));

export function isReportEndpointUnavailable(err) {
  return (
    err?.type === 'NETWORK_ERROR' ||
    [404, 405, 501].includes(Number(err?.status))
  );
}
