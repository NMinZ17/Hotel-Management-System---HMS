const STATUS_LABELS = {
  available: 'Còn trống',
  occupied: 'Đang có khách',
  cleaning: 'Đang dọn',
  maintenance: 'Đang bảo trì',
  clean: 'Đã dọn',
  inspected: 'Đã kiểm tra',
  dirty: 'Chưa dọn',
  out_of_service: 'Ngừng phục vụ',
  ok: 'Bình thường',
  minor_issue: 'Lỗi nhẹ',
  out_of_order: 'Hỏng',
  blocked: 'Bị khóa',
  pending: 'Đang chờ',
  in_progress: 'Đang xử lý',
  completed: 'Hoàn thành',
  confirmed: 'Đã xác nhận',
  in_house: 'Đang lưu trú',
  checked_in: 'Đã nhận phòng',
  checked_out: 'Đã trả phòng',
  cancelled: 'Đã hủy',
  no_show: 'Không đến',
};

export default function StaffStatusTag({ status }) {
  const value = String(status || '').toLowerCase();
  const label = STATUS_LABELS[value] || status || 'Chưa có dữ liệu';

  return (
    <span className={`staff-status staff-status-${value || 'unknown'}`}>
      {label}
    </span>
  );
}

// HMS-W3-THU: added service order status tags
