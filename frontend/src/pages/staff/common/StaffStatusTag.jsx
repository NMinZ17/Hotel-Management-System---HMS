const STATUS_LABELS = {
  available: 'AVAILABLE · Sẵn sàng',
  occupied: 'Đang có khách',
  cleaning: 'CLEANING · Đang dọn',
  maintenance: 'Đang bảo trì',
  clean: 'CLEAN · Đã dọn',
  inspected: 'INSPECTED · Đã kiểm tra',
  dirty: 'DIRTY · Chưa dọn',
  out_of_service: 'OUT_OF_SERVICE · Ngừng phục vụ',
  ok: 'OK · Bình thường',
  minor_issue: 'MINOR_ISSUE · Lỗi nhẹ',
  out_of_order: 'OUT_OF_ORDER · Hỏng',
  blocked: 'BLOCKED · Khóa sử dụng',
  open: 'OPEN · Mới mở',
  resolved: 'RESOLVED · Đã khắc phục',
  closed: 'CLOSED · Đã đóng',
  pending: 'PENDING · Đang chờ',
  in_progress: 'IN_PROGRESS · Đang xử lý',
  completed: 'COMPLETED · Hoàn thành',
  confirmed: 'Đã xác nhận',
  in_house: 'Đang lưu trú',
  checked_in: 'Đã nhận phòng',
  checked_out: 'Đã trả phòng',
  cancelled: 'CANCELLED · Đã hủy',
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

// HMS-W4-THU: expanded W4 status tags for housekeeping, maintenance & room availability separation
