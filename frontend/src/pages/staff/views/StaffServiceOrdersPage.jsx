import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { serviceOrderApi } from '../../../lib/api';
import Reveal from '../../../components/common/Reveal';
import StaffPageHead from '../common/StaffPageHead';
import StaffDataTable from '../common/StaffDataTable';
import StaffStatusTag from '../common/StaffStatusTag';
import {
  checkTaskOwnership,
  getCurrentStaffIdentity,
  isEndpointUnavailableError,
} from '../common/staffHelpers';

// Dữ liệu minh họa khớp schema service_order + service_order_item khi backend Tuần 4 chưa merge endpoint
const FALLBACK_SAMPLE_ORDERS = [
  {
    service_order_id: 101,
    stay_room_id: 12,
    room_number: '201',
    service_name: 'Ăn sáng tại phòng',
    category: 'FOOD',
    quantity: 2,
    unit_price: 120000,
    ordered_at: '2026-12-08 07:45',
    status: 'PENDING',
    assigned_to: null,
    assignee_name: null,
    note: 'Chưa phân công — nhân viên có thể nhận việc',
  },
  {
    service_order_id: 102,
    stay_room_id: 15,
    room_number: '101',
    service_name: 'Giặt ủi nhanh',
    category: 'LAUNDRY',
    quantity: 3,
    unit_price: 50000,
    ordered_at: '2026-12-08 08:20',
    status: 'IN_PROGRESS',
    assigned_to: 999,
    assignee_name: 'Trần Văn B (NV #999)',
    note: 'Đơn thuộc nhân viên khác — nút thao tác phải bị khóa',
  },
  {
    service_order_id: 103,
    stay_room_id: 18,
    room_number: '202',
    service_name: 'Minibar (Nước khoáng & Trà)',
    category: 'BEVERAGE',
    quantity: 1,
    unit_price: 80000,
    ordered_at: '2026-12-08 09:10',
    status: 'COMPLETED',
    assigned_to: 1,
    assignee_name: 'Nhân viên #1',
    folio_item_id: 501,
    source_key: 'SO:103',
    note: 'Đã hoàn thành và ghi 1 lần vào folio',
  },
];

const CATEGORY_LABELS = {
  LAUNDRY: 'Giặt ủi',
  FOOD: 'Ẩm thực',
  BEVERAGE: 'Đồ uống',
  SPA: 'Spa',
  TRANSPORT: 'Đưa đón',
  OTHER: 'Khác',
};

function normalizeOrder(raw) {
  const firstItem = Array.isArray(raw.items) && raw.items.length > 0 ? raw.items[0] : null;
  return {
    ...raw,
    service_order_id: raw.service_order_id ?? raw.id,
    room_number: raw.room_number ?? raw.room?.room_number ?? '-',
    service_name:
      raw.service_name ??
      firstItem?.service_name ??
      firstItem?.name ??
      `Đơn dịch vụ #${raw.service_order_id ?? raw.id}`,
    category: raw.category ?? firstItem?.category ?? 'OTHER',
    quantity: Number(raw.quantity ?? firstItem?.quantity ?? 1),
    unit_price: Number(raw.unit_price ?? firstItem?.unit_price ?? raw.total_amount ?? 0),
    assigned_to: raw.assignee_id ?? raw.assigned_to ?? raw.staff_id ?? null,
    assignee_name: raw.assignee_name ?? raw.assigned_to_name ?? raw.staff_name ?? null,
    ordered_at: raw.ordered_at || '-',
    status: String(raw.status || 'PENDING').toUpperCase(),
  };
}

export default function StaffServiceOrdersPage() {
  const { user } = useAuth();
  const identity = useMemo(() => getCurrentStaffIdentity(user), [user]);

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');
  const [isFallbackMode, setIsFallbackMode] = useState(false);
  const [actionFeedback, setActionFeedback] = useState({ type: '', text: '' });
  const [submittingId, setSubmittingId] = useState(null);
  const [assignDrafts, setAssignDrafts] = useState({});

  const [keyword, setKeyword] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [onlyMine, setOnlyMine] = useState(false);

  const loadOrders = useCallback(async ({ showLoading = true } = {}) => {
    if (showLoading) {
      setLoading(true);
    }
    setApiError('');
    try {
      const res = await serviceOrderApi.list();
      const data = res?.data ?? res;
      const list = Array.isArray(data) ? data : data?.items ?? data?.service_orders ?? [];
      setOrders(list.map(normalizeOrder));
      setIsFallbackMode(false);
    } catch (err) {
      if (isEndpointUnavailableError(err)) {
        setIsFallbackMode(true);
        setOrders(FALLBACK_SAMPLE_ORDERS.map(normalizeOrder));
        setApiError(
          'Backend hiện tại chưa có endpoint /api/service-orders (chờ merge Tuần 4 từ Minh). Giao diện đang hiển thị dữ liệu mẫu đúng cấu trúc DB để kiểm tra luồng phân công, nhận/hoàn thành và khóa quyền sở hữu.'
        );
      } else {
        setIsFallbackMode(false);
        setOrders([]);
        setApiError(err?.message || 'Không tải được danh sách yêu cầu dịch vụ.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    serviceOrderApi
      .list()
      .then((res) => {
        if (!active) return;
        const data = res?.data ?? res;
        const list = Array.isArray(data) ? data : data?.items ?? data?.service_orders ?? [];
        setOrders(list.map(normalizeOrder));
        setIsFallbackMode(false);
        setApiError('');
      })
      .catch((err) => {
        if (!active) return;
        if (isEndpointUnavailableError(err)) {
          setIsFallbackMode(true);
          setOrders(FALLBACK_SAMPLE_ORDERS.map(normalizeOrder));
          setApiError(
            'Backend hiện tại chưa có endpoint /api/service-orders (chờ merge Tuần 4 từ Minh). Giao diện đang hiển thị dữ liệu mẫu đúng cấu trúc DB để kiểm tra luồng phân công, nhận/hoàn thành và khóa quyền sở hữu.'
          );
        } else {
          setIsFallbackMode(false);
          setOrders([]);
          setApiError(err?.message || 'Không tải được danh sách yêu cầu dịch vụ.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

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
      const ownership = checkTaskOwnership(order, user);
      const matchesKeyword =
        !q ||
        String(order.service_order_id).includes(q) ||
        String(order.room_number).toLowerCase().includes(q) ||
        String(order.service_name).toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'ALL' || order.status === statusFilter;
      const matchesCategory = categoryFilter === 'ALL' || order.category === categoryFilter;
      const matchesMine = !onlyMine || ownership.isAssignedToMe;
      return matchesKeyword && matchesStatus && matchesCategory && matchesMine;
    });
  }, [orders, keyword, statusFilter, categoryFilter, onlyMine, user]);

  const applyLocalOrderUpdate = (orderId, patch) => {
    setOrders((prev) =>
      prev.map((item) =>
        item.service_order_id === orderId ? normalizeOrder({ ...item, ...patch }) : item
      )
    );
  };

  const handleAssign = async (order, targetStaffIdRaw) => {
    const ownership = checkTaskOwnership(order, user);
    if (!ownership.canAssign) {
      setActionFeedback({ type: 'error', text: ownership.lockReason });
      return;
    }

    const parsedId = Number(targetStaffIdRaw);
    if (!Number.isInteger(parsedId) || parsedId <= 0) {
      setActionFeedback({
        type: 'error',
        text: 'Vui lòng nhập mã nhân viên (employee_id) hợp lệ để phân công.',
      });
      return;
    }

    setSubmittingId(order.service_order_id);
    setActionFeedback({ type: '', text: '' });

    if (isFallbackMode) {
      applyLocalOrderUpdate(order.service_order_id, {
        assigned_to: parsedId,
        assignee_id: parsedId,
        assignee_name:
          String(parsedId) === String(identity.actorId)
            ? `${identity.fullName || 'Tôi'} (NV #${parsedId})`
            : `Nhân viên #${parsedId}`,
      });
      setActionFeedback({
        type: 'warn',
        text: `[Fallback Preview] Đã phân công đơn #${order.service_order_id} cho NV #${parsedId} trên UI (chưa lưu DB vì backend Tuần 4 chưa merge endpoint).`,
      });
      setSubmittingId(null);
      return;
    }

    try {
      const res = await serviceOrderApi.assign(order.service_order_id, {
        assigned_to: parsedId,
        assignee_id: parsedId,
      });
      const updated = res?.data;
      if (updated && typeof updated === 'object') {
        applyLocalOrderUpdate(order.service_order_id, updated);
      } else {
        await loadOrders();
      }
      setActionFeedback({
        type: 'info',
        text: `Đã phân công đơn dịch vụ #${order.service_order_id} cho nhân viên #${parsedId}.`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: err?.message || 'Không thể phân công đơn dịch vụ.',
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const handleClaim = async (order) => {
    const ownership = checkTaskOwnership(order, user);
    if (!ownership.canClaim) {
      setActionFeedback({ type: 'error', text: ownership.lockReason });
      return;
    }

    const myId = identity.actorId;
    setSubmittingId(order.service_order_id);
    setActionFeedback({ type: '', text: '' });

    if (isFallbackMode) {
      applyLocalOrderUpdate(order.service_order_id, {
        assigned_to: myId,
        assignee_id: myId,
        assignee_name: `${identity.fullName || 'Tôi'} (#${myId})`,
        status: 'IN_PROGRESS',
      });
      setActionFeedback({
        type: 'warn',
        text: `[Fallback Preview] Bạn (#${myId}) đã nhận xử lý đơn #${order.service_order_id} trên UI (chưa ghi DB vì backend Tuần 4 chưa merge).`,
      });
      setSubmittingId(null);
      return;
    }

    try {
      const res = await serviceOrderApi.claim(order.service_order_id);
      const updated = res?.data;
      if (updated && typeof updated === 'object') {
        applyLocalOrderUpdate(order.service_order_id, updated);
      } else {
        await loadOrders();
      }
      setActionFeedback({
        type: 'info',
        text: `Bạn đã nhận xử lý đơn dịch vụ #${order.service_order_id}.`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: err?.message || 'Không thể nhận xử lý đơn dịch vụ.',
      });
    } finally {
      setSubmittingId(null);
    }
  };

  const handleStatusTransition = async (order, nextStatus, actionLabel) => {
    const ownership = checkTaskOwnership(order, user);
    if (!ownership.canOperate) {
      setActionFeedback({
        type: 'error',
        text: ownership.lockReason || 'Bạn không có quyền thao tác đơn dịch vụ này.',
      });
      return;
    }

    setSubmittingId(order.service_order_id);
    setActionFeedback({ type: '', text: '' });

    if (isFallbackMode) {
      applyLocalOrderUpdate(order.service_order_id, {
        status: nextStatus,
        source_key: nextStatus === 'COMPLETED' ? `SO:${order.service_order_id}` : order.source_key,
      });
      setActionFeedback({
        type: 'warn',
        text: `[Fallback Preview] Đã chuyển đơn #${order.service_order_id} sang ${nextStatus} (${actionLabel}). Khi nối API thật, thao tác Hoàn thành sẽ ghi phí đúng 1 lần vào folio.`,
      });
      setSubmittingId(null);
      return;
    }

    try {
      let res;
      if (nextStatus === 'IN_PROGRESS') {
        res = await serviceOrderApi.claim(order.service_order_id);
      } else if (nextStatus === 'COMPLETED') {
        res = await serviceOrderApi.complete(order.service_order_id);
      } else {
        res = await serviceOrderApi.cancel(order.service_order_id);
      }
      const updated = res?.data;
      if (updated && typeof updated === 'object') {
        applyLocalOrderUpdate(order.service_order_id, updated);
      } else {
        await loadOrders();
      }
      setActionFeedback({
        type: 'info',
        text:
          nextStatus === 'COMPLETED'
            ? `Đã hoàn thành đơn #${order.service_order_id} và đồng bộ phí dịch vụ vào folio.`
            : `Đã cập nhật đơn #${order.service_order_id} sang trạng thái ${nextStatus}.`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: err?.message || `Thao tác "${actionLabel}" thất bại.`,
      });
    } finally {
      setSubmittingId(null);
    }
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
        `${Number(order.quantity * order.unit_price).toLocaleString('vi-VN')} ₫`,
    },
    {
      key: 'assigned_to',
      label: 'Người phụ trách',
      render: (order) => {
        const ownership = checkTaskOwnership(order, user);
        if (ownership.isUnassigned) {
          return <span className="staff-muted">Chưa phân công</span>;
        }
        return (
          <div>
            <strong>
              {ownership.assigneeName || `Nhân viên #${ownership.assigneeId}`}
            </strong>
            <div className="staff-submeta">
              {ownership.isAssignedToMe
                ? 'Giao cho bạn'
                : ownership.isAssignedToOther
                ? 'Nhân viên khác'
                : `ID: ${ownership.assigneeId}`}
            </div>
          </div>
        );
      },
    },
    {
      key: 'status',
      label: 'Trạng thái',
      render: (order) => <StaffStatusTag status={order.status} />,
    },
    {
      key: 'actions',
      label: 'Thao tác',
      render: (order) => {
        const ownership = checkTaskOwnership(order, user);
        const isBusy = submittingId === order.service_order_id;
        const isFinal = ['COMPLETED', 'CANCELLED'].includes(order.status);

        if (isFinal) {
          return (
            <div>
              <span className="staff-muted">Đã chốt</span>
              {order.source_key && (
                <div className="staff-submeta">Folio key: {order.source_key}</div>
              )}
            </div>
          );
        }

        const draftValue = assignDrafts[order.service_order_id] ?? '';

        return (
          <div>
            <div className="staff-action-group">
              {ownership.isUnassigned && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canClaim || isBusy}
                  title={ownership.canClaim ? 'Nhận đơn dịch vụ về cho tài khoản của bạn' : ownership.lockReason}
                  onClick={() => handleClaim(order)}
                >
                  Nhận việc
                </button>
              )}

              {!ownership.isUnassigned && order.status === 'PENDING' && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canOperate || isBusy}
                  title={ownership.canOperate ? 'Bắt đầu xử lý dịch vụ' : ownership.lockReason}
                  onClick={() => handleStatusTransition(order, 'IN_PROGRESS', 'Nhận xử lý')}
                >
                  Nhận xử lý
                </button>
              )}

              {!ownership.isUnassigned && order.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canOperate || isBusy}
                  title={
                    ownership.canOperate
                      ? 'Hoàn thành dịch vụ và ghi phí 1 lần vào folio'
                      : ownership.lockReason
                  }
                  onClick={() => handleStatusTransition(order, 'COMPLETED', 'Hoàn thành')}
                >
                  Hoàn thành
                </button>
              )}

              {!ownership.isUnassigned && (
                <button
                  type="button"
                  className="staff-action-btn"
                  disabled={!ownership.canOperate || isBusy}
                  title={ownership.canOperate ? 'Hủy yêu cầu dịch vụ' : ownership.lockReason}
                  onClick={() => handleStatusTransition(order, 'CANCELLED', 'Hủy')}
                >
                  Hủy
                </button>
              )}

              {ownership.canAssign && (
                <span className="staff-assign-inline">
                  <input
                    type="number"
                    min="1"
                    className="staff-assign-input"
                    placeholder="ID NV"
                    aria-label={`Mã nhân viên phân công cho đơn ${order.service_order_id}`}
                    value={draftValue}
                    onChange={(e) =>
                      setAssignDrafts((prev) => ({
                        ...prev,
                        [order.service_order_id]: e.target.value,
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="staff-action-btn"
                    disabled={isBusy || !draftValue}
                    onClick={() => handleAssign(order, draftValue)}
                  >
                    Phân công
                  </button>
                </span>
              )}
            </div>

            {!ownership.canOperate && !ownership.isUnassigned && (
              <span className="staff-ownership-lock">
                🔒 {ownership.lockReason}
              </span>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="staff-page">
      <Reveal>
        <StaffPageHead
          title="Phân công & Xử lý dịch vụ"
          description="Nhận việc, xử lý và hoàn thành yêu cầu dịch vụ lưu trú (ghi phí vào folio đúng 1 lần)."
        >
          <button type="button" className="staff-action-btn" onClick={loadOrders} disabled={loading}>
            {loading ? 'Đang tải...' : 'Làm mới'}
          </button>
        </StaffPageHead>
      </Reveal>

      <div className="staff-identity-bar">
        <div>
          <strong>Nhân viên đang đăng nhập: </strong>
          {identity.isAuthenticated ? (
            <span>
              {identity.fullName || 'Nhân viên'} (
              {identity.employeeId != null ? `employee_id: #${identity.employeeId}` : `user_id: #${identity.userId}`}
              )
            </span>
          ) : (
            <span>Chưa đăng nhập — mọi thao tác xử lý đang bị khóa theo quy tắc sở hữu.</span>
          )}
        </div>
        <div className="staff-identity-badges">
          {identity.roles.map((r) => (
            <span className="staff-chip" key={r}>
              {r}
            </span>
          ))}
          <span className="staff-chip staff-chip--lock">
            Chỉ thao tác đơn giao cho chính mình
          </span>
        </div>
      </div>

      {apiError && (
        <div
          className={`staff-notice ${isFallbackMode ? 'staff-notice--warn' : 'staff-notice--error'}`}
          role="note"
        >
          <h3>
            {isFallbackMode
              ? 'Chế độ Fallback (Chờ backend Tuần 4)'
              : 'Lỗi tải dữ liệu dịch vụ'}
          </h3>
          <p>{apiError}</p>
        </div>
      )}

      {actionFeedback.text && (
        <div
          className={`staff-notice ${
            actionFeedback.type === 'error'
              ? 'staff-notice--error'
              : actionFeedback.type === 'warn'
              ? 'staff-notice--warn'
              : 'staff-notice--info'
          }`}
          role="status"
        >
          <p>{actionFeedback.text}</p>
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
          <option value="SPA">Spa (SPA)</option>
          <option value="TRANSPORT">Đưa đón (TRANSPORT)</option>
          <option value="OTHER">Khác (OTHER)</option>
        </select>

        <button
          type="button"
          className={`staff-action-btn ${onlyMine ? 'staff-action-btn--primary' : ''}`}
          onClick={() => setOnlyMine((v) => !v)}
        >
          {onlyMine ? 'Đang lọc: Việc của tôi' : 'Lọc việc của tôi'}
        </button>
      </div>

      <StaffDataTable
        columns={columns}
        data={filteredOrders}
        loading={loading}
        rowKey="service_order_id"
        emptyText="Không có yêu cầu dịch vụ nào phù hợp bộ lọc."
      />
    </div>
  );
}

// HMS-W4-THU: wired /api/service-orders, assignment, fallback & strict staff ownership guard
