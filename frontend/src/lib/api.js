import axios from 'axios';

const rawBaseUrl =
  import.meta.env.VITE_API_URL ||
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://localhost:8000' : '');
const normalizedBaseUrl = rawBaseUrl.replace(/\/api\/?$/, '').replace(/\/+$/, '');

const apiClient = axios.create({
  baseURL: normalizedBaseUrl,
  headers: {
    'Content-Type': 'application/json',
  },
});

export function extractApiErrorMessage(data) {
  if (!data) return '';
  if (typeof data === 'string') return data;

  const detail = data.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    const messages = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object') {
          return item.msg || item.message || '';
        }
        return '';
      })
      .filter(Boolean);
    if (messages.length > 0) return messages.join('; ');
  }
  if (detail && typeof detail === 'object') {
    return detail.message || detail.code || '';
  }

  if (typeof data.message === 'string') return data.message;
  return '';
}

// Tự động gắn token nếu có
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Chuẩn hóa thông báo lỗi trả về từ API / Mạng (theo Mục 6 UI Conventions)
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (!error.response) {
      return Promise.reject({
        type: 'NETWORK_ERROR',
        message: 'Không thể kết nối đến máy chủ. Vui lòng kiểm tra đường truyền mạng.',
      });
    }

    const { status, data } = error.response;
    const errorCode =
      data?.detail && typeof data.detail === 'object' && !Array.isArray(data.detail)
        ? data.detail.code
        : undefined;
    const serverMessage = extractApiErrorMessage(data);

    if (status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.dispatchEvent(new Event('hms:auth-expired'));
      return Promise.reject({
        type: 'AUTH_ERROR',
        status,
        code: errorCode,
        message: serverMessage || 'Phiên đăng nhập hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.',
      });
    }
    if (status === 403) {
      return Promise.reject({
        type: 'FORBIDDEN_ERROR',
        status,
        code: errorCode,
        message: serverMessage || 'Bạn không có quyền truy cập dữ liệu này.',
      });
    }

    if (status === 409) {
      return Promise.reject({
        type: 'CONFLICT_ERROR',
        status,
        code: errorCode,
        message: serverMessage || 'Phòng đã hết hoặc bị trùng lịch trong khoảng thời gian đã chọn.',
      });
    }

    return Promise.reject({
      type: 'API_ERROR',
      status,
      code: errorCode,
      message: serverMessage || 'Đã xảy ra lỗi trong quá trình xử lý yêu cầu.',
    });
  }
);


// 1. API Xác thực
export const authApi = {
  login: (credentials) => apiClient.post('/api/auth/login', credentials),
  register: (payload) => apiClient.post('/api/auth/register', payload),
  getRegisterOtpConfig: () => apiClient.get('/api/auth/register/otp-config'),
  sendRegisterOtp: (email) => apiClient.post('/api/auth/register/send-otp', { email }),
  registerWithOtp: (payload) => apiClient.post('/api/auth/register/complete', payload),
  logout: () => apiClient.post('/api/auth/logout'),
  getMe: () => apiClient.get('/api/auth/me'),
  updateMe: (payload) => apiClient.patch('/api/auth/me', payload),
  sendForgotPasswordOtp: (email) => apiClient.post('/api/auth/forgot-password/send-otp', { email }),
  resetPasswordComplete: (payload) => apiClient.post('/api/auth/forgot-password/complete', payload),
};

// 2. API Phòng, Loại phòng, Tiện nghi & Tìm phòng trống
export const roomApi = {
  getAll: (params) => apiClient.get('/api/rooms', { params }),
  searchAvailable: (params) => apiClient.get('/api/availability', { params }),
  create: (payload) => apiClient.post('/api/rooms', payload),
  update: (roomId, payload) => apiClient.patch(`/api/rooms/${roomId}`, payload),
  remove: (roomId) => apiClient.delete(`/api/rooms/${roomId}`),
  getAmenities: (roomId) => apiClient.get(`/api/rooms/${roomId}/amenities`),
  setAmenities: (roomId, amenityIds) =>
    apiClient.put(`/api/rooms/${roomId}/amenities`, { amenity_ids: amenityIds }),
};

export const roomTypeApi = {
  list: (params) => apiClient.get('/api/room-types', { params }),
  create: (payload) => apiClient.post('/api/room-types', payload),
  update: (roomTypeId, payload) => apiClient.patch(`/api/room-types/${roomTypeId}`, payload),
  remove: (roomTypeId) => apiClient.delete(`/api/room-types/${roomTypeId}`),
};

export const amenityApi = {
  list: (params) => apiClient.get('/api/amenities', { params }),
  create: (payload) => apiClient.post('/api/amenities', payload),
  update: (amenityId, payload) => apiClient.patch(`/api/amenities/${amenityId}`, payload),
  remove: (amenityId) => apiClient.delete(`/api/amenities/${amenityId}`),
};

export const guestApi = {
  list: (params) => apiClient.get('/api/guests', { params }),
  create: (payload) => apiClient.post('/api/guests', payload),
  update: (guestId, payload) => apiClient.patch(`/api/guests/${guestId}`, payload),
  remove: (guestId) => apiClient.delete(`/api/guests/${guestId}`),
};

export const employeeApi = {
  list: (params) => apiClient.get('/api/employees', { params }),
  create: (payload) => apiClient.post('/api/employees', payload),
  update: (employeeId, payload) => apiClient.patch(`/api/employees/${employeeId}`, payload),
  remove: (employeeId) => apiClient.delete(`/api/employees/${employeeId}`),
};

// 3. API Đặt phòng & Check-in
export const reservationApi = {
  create: (payload) => apiClient.post('/api/reservations', payload),
  getMyReservations: () => apiClient.get('/api/reservations/mine'),
  getById: (id) => apiClient.get(`/api/reservations/${id}`),
  cancel: (id, reason) => apiClient.post(`/api/reservations/${id}/cancel`, reason ? { reason } : undefined),
  checkIn: (id) => apiClient.post(`/api/reservations/${id}/check-in`),
  payDeposit: (id, payload) => apiClient.post(`/api/reservations/${id}/deposit`, payload),
  confirmDeposit: (reservationId, depositId) =>
    apiClient.post(`/api/reservations/${reservationId}/deposits/${depositId}/confirm`),
};

// 4. API Lưu trú, Folio, Hóa đơn & Thanh toán (Tuần 3)
export const stayApi = {
  getById: (stayId) => apiClient.get(`/api/stays/${stayId}`),
  checkOut: (stayId) => apiClient.post(`/api/stays/${stayId}/check-out`),
};

export const folioApi = {
  getById: (folioId) => apiClient.get(`/api/folios/${folioId}`),
  issueInvoice: (folioId) => apiClient.post(`/api/folios/${folioId}/invoices`),
};

export const invoiceApi = {
  getById: (invoiceId) => apiClient.get(`/api/invoices/${invoiceId}`),
  recordPayment: (invoiceId, payload) => apiClient.post(`/api/invoices/${invoiceId}/payments`, payload),
};

export const receptionApi = {
  searchReservations: (params) => apiClient.get('/api/reservations', { params }),
  getReservationDetail: (id) => apiClient.get(`/api/reservations/${id}`),
  checkIn: (id) => apiClient.post(`/api/reservations/${id}/check-in`),
};

export const serviceApi = {
  getCatalog: (params) => apiClient.get('/api/services', { params }),
  create: (payload) => apiClient.post('/api/services', payload),
  update: (serviceId, payload) => apiClient.patch(`/api/services/${serviceId}`, payload),
  remove: (serviceId) => apiClient.delete(`/api/services/${serviceId}`),
  getOrders: (params) => apiClient.get('/api/service-orders', { params }),
  createOrder: (payload) => apiClient.post('/api/service-orders', payload),
};

export const reviewApi = {
  list: (params) => apiClient.get('/api/reviews', { params }),
  getByStay: (stayId) => apiClient.get('/api/reviews', { params: { stay_id: stayId } }),
  getEligibleStays: () => apiClient.get('/api/reviews/eligible-stays'),
  create: (payload) => apiClient.post('/api/reviews', payload),
  update: (reviewId, payload) => apiClient.patch(`/api/reviews/${reviewId}`, payload),
  remove: (reviewId) => apiClient.delete(`/api/reviews/${reviewId}`),
};

// 5. API Dịch vụ bổ sung (Tuần 4)
export const serviceOrderApi = {
  list: (params) => apiClient.get('/api/service-orders', { params }),
  listCatalog: (params) => apiClient.get('/api/services', { params }),
  create: (payload) => apiClient.post('/api/service-orders', payload),
  assign: (orderId, payload) => apiClient.post(`/api/service-orders/${orderId}/assign`, payload),
  claim: (orderId) => apiClient.post(`/api/service-orders/${orderId}/claim`),
  complete: (orderId) => apiClient.post(`/api/service-orders/${orderId}/complete`),
  cancel: (orderId, payload) => apiClient.post(`/api/service-orders/${orderId}/cancel`, payload),
};

// 6. API Dọn phòng & Bảo trì (Tuần 4)
export const housekeepingApi = {
  list: (params) => apiClient.get('/api/housekeeping-tasks', { params }),
  create: (payload) => apiClient.post('/api/housekeeping-tasks', payload),
  assign: (taskId, payload) => apiClient.post(`/api/housekeeping-tasks/${taskId}/assign`, payload),
  start: (taskId) => apiClient.post(`/api/housekeeping-tasks/${taskId}/start`),
  complete: (taskId) => apiClient.post(`/api/housekeeping-tasks/${taskId}/complete`),
  cancel: (taskId) => apiClient.post(`/api/housekeeping-tasks/${taskId}/cancel`),
  updateRoomStatus: (roomId, payload) =>
    apiClient.patch(`/api/rooms/${roomId}/housekeeping-status`, payload),
};

export const maintenanceApi = {
  list: (params) => apiClient.get('/api/maintenance-tickets', { params }),
  create: (payload) => apiClient.post('/api/maintenance-tickets', payload),
  assign: (ticketId, payload) =>
    apiClient.post(`/api/maintenance-tickets/${ticketId}/assign`, payload),
  start: (ticketId) => apiClient.post(`/api/maintenance-tickets/${ticketId}/start`),
  resolve: (ticketId, payload) =>
    apiClient.post(`/api/maintenance-tickets/${ticketId}/resolve`, payload),
  close: (ticketId) => apiClient.post(`/api/maintenance-tickets/${ticketId}/close`),
};

// 7. API Báo cáo Admin R01-R06 (Tuần 4-5, theo docs/REPORT_FORMULAS_R01_R06.md)
export const reportApi = {
  getOccupancy: (params) => apiClient.get('/api/v1/reports/r01-occupancy', { params }),
  getRevenue: (params) => apiClient.get('/api/v1/reports/r02-revenue', { params }),
  getBillingCashflow: (params) => apiClient.get('/api/v1/reports/r03-billing-cashflow', { params }),
  getBookingFunnel: (params) => apiClient.get('/api/v1/reports/r04-booking-funnel', { params }),
  getServices: (params) => apiClient.get('/api/v1/reports/r05-services', { params }),
  getOperationsCsat: (params) => apiClient.get('/api/v1/reports/r06-operations-csat', { params }),
};

// 8. API Trợ lý Chatbot tích hợp (RBAC + dữ liệu HMS thật + tùy chọn Gemini)
export const chatApi = {
  getStatus: () => apiClient.get('/api/chat/status'),
  sendMessage: (payload) => apiClient.post('/api/chat', payload),
};

export default apiClient;
