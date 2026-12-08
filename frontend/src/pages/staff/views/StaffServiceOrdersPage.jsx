import { useMemo, useState } from 'react';
import StaffPageHead from '../common/StaffPageHead';
import StaffDataTable from '../common/StaffDataTable';
import StaffStatusTag from '../common/StaffStatusTag';

// Dữ liệu minh họa cấu trúc service_order + service_order_item + service từ DB
// để dựng khung UI Tuần 3; sẽ thay bằng GET /api/service-orders khi backend Tuần 4 hoàn thiện.
const INITIAL_SAMPLE_ORDERS = [
  {
    service_order_id: 101,
    stay_room_id: 12,
    room_number: '201',
    service_name: 'Ăn sáng tại phòng',
    category: 'FOOD',
    quantity: 2,
    unit_price: 120000,
    ordered_at: '2026-12-05 07:45',
    status: 'PENDING',
    note: 'Phục vụ lúc 08:00',
  },
  {
    service_order_id: 102,
    stay_room_id: 15,
    room_number: '101',
    service_name: 'Giặt ủi nhanh',
    category: 'LAUNDRY',
    quantity: 3,
    unit_price: 50000,
    ordered_at: '2026-12-05 08:20',
    status: 'IN_PROGRESS',
    note: '2 áo sơ mi, 1 quần tây',
  },
  {
    service_order_id: 103,
    stay_room_id: 18,
    room_number: '202',
    service_name: 'Minibar (Nước khoáng & Trà)',
    category: 'BEVERAGE',
    quantity: 1,
    unit_price: 80000,
    ordered_at: '2026-12-05 09:10',
    status: 'COMPLETED',
    note: 'Đã ghi nhận vào folio phòng 202',
  },
];

const CATEGORY_LABELS = {
  LAUNDRY: 'Giặt ủi',
  FOOD: 'Ẩm thực',
  BEVERAGE: 'Đồ uống',
};

export default function StaffServiceOrdersPage() {
  const [orders, setOrders] = useState(INITIAL_SAMPLE_ORDERS);
  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [previewNotice, setPreviewNotice] = useState('');

  const stats = useMemo(
    () => ({
      total: orders.length,
      pending: orders.filter((o) => o.status === 'PENDING').length,
      inProgress: orders.filter((o) => o.status === 'IN_PROGRESS').length,
      completed: orders.filter((o) => o.status === 'COMPLETED').length,
    }),
    [orders]
  );

  const filteredOrders = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return orders.filter((order) => {
      const matchesKeyword =
        !q ||
        String(order.service_order_id).includes(q) ||
        String(order.room_number).toLowerCase().includes(q) ||
        String(order.service_name).toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'ALL' || order.status === statusFilter;
      const matchesCategory = categoryFilter === 'ALL' || order.category === categoryFilter;
      return matchesKeyword && matchesStatus && matchesCategory;
    });
  }, [orders, keyword, statusFilter, categoryFilter]);

  const handlePreviewTransition = (order, nextStatus, actionLabel) => {
    setOrders((prev) =>
      prev.map((item) =>
        item.service_order_id === order.service_order_id
          ? { ...item, status: nextStatus }
          : item
      )
    );
    setPreviewNotice(
      `[UI Preview] Đã chuyển đơn dịch vụ #${order.service_order_id} (Phòng ${order.room_number}) sang "${nextStatus}" khi bấm "${actionLabel}". Chưa gọi API thật do /api/service-orders dự kiến triển khai ở Tuần 4.`
    );
  };

  const columns = [
    {
      key: 'service_order_id',
      label: 'Mã đơn',
      render: (order) => <strong>#{order.service_order_id}</strong>,
    },
    { key: 'room_number', label: 'Phòng' },
    {
      key: 'service_name',
      label: 'Dịch vụ',
      render: (order) => (
        <div>
          <strong>{order.service_name}</strong>
          <div className="staff-muted">{CATEGORY_LABELS[order.category] || order.category}</div>
        </div>
      ),
    },
    { key: 'quantity', label: 'SL' },
    {
      key: 'total',
      label: 'Thành tiền',
      render: (order) =>
        `${Number(order.quantity * order.unit_price).toLocaleString('vi-VN')} VNĐ`,
    },
    { key: 'ordered_at', label: 'Thời gian đặt' },
    {
      key: 'status',
      label: 'Trạng thái',
      render: (order) => <StaffStatusTag status={order.status} />,
    },
    {
      key: 'actions',
      label: 'Thao tác',
      render: (order) => (
        <div className="staff-action-group">
          {order.status === 'PENDING' && (
            <button
              type="button"
              className="staff-action-btn staff-action-btn--primary"
              onClick={() => handlePreviewTransition(order, 'IN_PROGRESS', 'Nhận xử lý')}
            >
              Nhận xử lý
            </button>
          )}
          {order.status === 'IN_PROGRESS' && (
            <button
              type="button"
              className="staff-action-btn staff-action-btn--primary"
              onClick={() => handlePreviewTransition(order, 'COMPLETED', 'Hoàn thành')}
            >
              Hoàn thành
            </button>
          )}
          {['PENDING', 'IN_PROGRESS'].includes(order.status) && (
            <button
              type="button"
              className="staff-action-btn"
              onClick={() => handlePreviewTransition(order, 'CANCELLED', 'Hủy yêu cầu')}
            >
              Hủy
            </button>
          )}
          {['COMPLETED', 'CANCELLED'].includes(order.status) && (
            <span className="staff-muted">Đã chốt</span>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="staff-page">
      <StaffPageHead
        title="Nhận dịch vụ"
        description="Tiếp nhận, xử lý và hoàn thành yêu cầu dịch vụ lưu trú (khung giao diện chuẩn bị Tuần 4)."
      />

      <div className="staff-notice staff-notice--info" role="note">
        <h3>Chưa kết nối API /api/service-orders (dự kiến Tuần 4)</h3>
        <p>
          Khung giao diện được chuẩn bị trước theo cấu trúc bảng <code>service_order</code> và{' '}
          <code>service_order_item</code>. Dữ liệu hiển thị bên dưới là dữ liệu mẫu giao diện để kiểm thử luồng thao tác của nhân viên.
        </p>
      </div>

      {previewNotice && (
        <div className="staff-notice staff-notice--info" role="status">
          <p>{previewNotice}</p>
        </div>
      )}

      <section className="staff-stat-grid">
        <article className="staff-stat-card">
          <span>Tổng yêu cầu</span>
          <strong>{stats.total}</strong>
        </article>
        <article className="staff-stat-card">
          <span>Chờ tiếp nhận (PENDING)</span>
          <strong>{stats.pending}</strong>
        </article>
        <article className="staff-stat-card">
          <span>Đang thực hiện (IN_PROGRESS)</span>
          <strong>{stats.inProgress}</strong>
        </article>
        <article className="staff-stat-card">
          <span>Hoàn thành (COMPLETED)</span>
          <strong>{stats.completed}</strong>
        </article>
      </section>

      <div className="staff-toolbar">
        <input
          type="text"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="Tìm mã đơn, số phòng, tên dịch vụ..."
        />

        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="ALL">Tất cả trạng thái</option>
          <option value="PENDING">Đang chờ (PENDING)</option>
          <option value="IN_PROGRESS">Đang xử lý (IN_PROGRESS)</option>
          <option value="COMPLETED">Hoàn thành (COMPLETED)</option>
          <option value="CANCELLED">Đã hủy (CANCELLED)</option>
        </select>

        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
          <option value="ALL">Tất cả nhóm dịch vụ</option>
          <option value="FOOD">Ẩm thực (FOOD)</option>
          <option value="LAUNDRY">Giặt ủi (LAUNDRY)</option>
          <option value="BEVERAGE">Đồ uống (BEVERAGE)</option>
        </select>
      </div>

      <StaffDataTable
        columns={columns}
        data={filteredOrders}
        rowKey="service_order_id"
        emptyText="Không có yêu cầu dịch vụ nào phù hợp bộ lọc."
      />
    </div>
  );
}

// HMS-W3-THU: staff service orders UI frame for W4
