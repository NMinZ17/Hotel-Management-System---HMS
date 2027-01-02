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
  { code: 'R01', label: 'Tỷ lệ lấp đầy' },
  { code: 'R02', label: 'Doanh thu' },
  { code: 'R03', label: 'Công nợ' },
  { code: 'R04', label: 'Đặt phòng' },
  { code: 'R05', label: 'Dịch vụ' },
  { code: 'R06', label: 'Vận hành & Đánh giá' },
];

export const REPORT_DEFINITIONS = [
  {
    code: 'R01',
    title: 'Tỷ lệ lấp đầy',
    endpoint: '/api/v1/reports/r01-occupancy',
    note: 'Tách biệt với báo cáo doanh thu và dòng tiền; mẫu số chỉ tính phòng đang hoạt động.',
  },
  {
    code: 'R02',
    title: 'Doanh thu, Giá bình quân & RevPAR',
    endpoint: '/api/v1/reports/r02-revenue',
    note: 'Chỉ tính hóa đơn đã phát hành hoặc đã thanh toán theo ngày xuất hóa đơn trong kỳ.',
  },
  {
    code: 'R03',
    title: 'Công nợ & Dòng tiền thực thu',
    endpoint: '/api/v1/reports/r03-billing-cashflow',
    note: 'Thực thu theo thời điểm thanh toán; không phản ánh tỷ lệ lấp đầy thực tế; bao gồm dư nợ phải thu và phòng đang lưu trú.',
  },
  {
    code: 'R04',
    title: 'Phễu đặt phòng & Khuyến mãi',
    endpoint: '/api/v1/reports/r04-booking-funnel',
    note: 'Lọc theo ngày tạo đặt phòng; gồm tỷ lệ hủy, không đến, thời gian đặt trước và hiệu quả mã giảm giá.',
  },
  {
    code: 'R05',
    title: 'Doanh thu & Thời gian xử lý dịch vụ',
    endpoint: '/api/v1/reports/r05-services',
    note: 'Lọc theo thời điểm đặt dịch vụ; doanh thu và thời gian xử lý chỉ tính đơn đã hoàn thành.',
  },
  {
    code: 'R06',
    title: 'Buồng phòng, Bảo trì & Đánh giá',
    endpoint: '/api/v1/reports/r06-operations-csat',
    note: 'Tổng hợp tỷ lệ hoàn thành dọn phòng, thời gian sửa chữa trung bình và điểm đánh giá 1–5 sao.',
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
