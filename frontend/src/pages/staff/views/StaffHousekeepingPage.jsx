import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAuth } from '../../../context/AuthContext';
import { housekeepingApi, maintenanceApi, roomApi } from '../../../lib/api';
import Reveal from '../../../components/common/Reveal';
import StaffPageHead from '../common/StaffPageHead';
import StaffDataTable from '../common/StaffDataTable';
import StaffStatusTag from '../common/StaffStatusTag';
import {
  checkTaskOwnership,
  getCurrentStaffIdentity,
  getSeparatedRoomStatuses,
  isEndpointUnavailableError,
} from '../common/staffHelpers';

const FALLBACK_HK_TASKS = [
  {
    task_id: 201,
    room_id: 201,
    room_number: '201',
    task_type: 'Dọn phòng sau check-out',
    assigned_to: null,
    assignee_name: null,
    scheduled_at: '2026-12-08 12:15',
    status: 'PENDING',
  },
  {
    task_id: 202,
    room_id: 102,
    room_number: '102',
    task_type: 'Vệ sinh định kỳ',
    assigned_to: 999,
    assignee_name: 'Lê Thị C (NV #999)',
    scheduled_at: '2026-12-08 10:30',
    status: 'IN_PROGRESS',
  },
  {
    task_id: 203,
    room_id: 101,
    room_number: '101',
    task_type: 'Kiểm tra phòng sạch',
    assigned_to: 1,
    assignee_name: 'Nhân viên #1',
    scheduled_at: '2026-12-08 09:00',
    status: 'COMPLETED',
  },
];

const FALLBACK_MAINTENANCE_TICKETS = [
  {
    ticket_id: 301,
    room_id: 301,
    room_number: '301',
    description: 'Điều hòa kêu to, cần kiểm tra quạt gió',
    reported_by: 2,
    reported_by_name: 'Lễ tân #2',
    assigned_to: null,
    assignee_name: null,
    reported_at: '2026-12-08 08:40',
    status: 'OPEN',
  },
  {
    ticket_id: 302,
    room_id: 202,
    room_number: '202',
    description: 'Thay bóng đèn phòng tắm',
    reported_by: 2,
    reported_by_name: 'Lễ tân #2',
    assigned_to: 999,
    assignee_name: 'Kỹ thuật #999',
    reported_at: '2026-12-08 09:15',
    status: 'IN_PROGRESS',
  },
];

function normalizeTask(raw) {
  return {
    ...raw,
    task_id: raw.task_id ?? raw.id,
    room_number: raw.room_number ?? raw.room?.room_number ?? `Phòng #${raw.room_id ?? '-'}`,
    assigned_to: raw.assignee_id ?? raw.assigned_to ?? raw.staff_id ?? null,
    assignee_name: raw.assignee_name ?? raw.assigned_to_name ?? raw.staff_name ?? null,
    status: String(raw.status || 'PENDING').toUpperCase(),
  };
}

function normalizeTicket(raw) {
  return {
    ...raw,
    ticket_id: raw.ticket_id ?? raw.id,
    room_number: raw.room_number ?? raw.room?.room_number ?? `Phòng #${raw.room_id ?? '-'}`,
    assigned_to: raw.assignee_id ?? raw.assigned_to ?? raw.staff_id ?? null,
    assignee_name: raw.assignee_name ?? raw.assigned_to_name ?? raw.staff_name ?? null,
    status: String(raw.status || 'OPEN').toUpperCase(),
  };
}

export default function StaffHousekeepingPage() {
  const { user } = useAuth();
  const identity = useMemo(() => getCurrentStaffIdentity(user), [user]);

  const [activeTab, setActiveTab] = useState('tasks');
  const [rooms, setRooms] = useState([]);
  const [hkTasks, setHkTasks] = useState([]);
  const [tickets, setTickets] = useState([]);

  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [loadingTickets, setLoadingTickets] = useState(true);

  const [roomsError, setRoomsError] = useState('');
  const [hkFallbackNotice, setHkFallbackNotice] = useState('');
  const [mtFallbackNotice, setMtFallbackNotice] = useState('');
  const [feedback, setFeedback] = useState({ type: '', text: '' });
  const [busyKey, setBusyKey] = useState('');

  const [hkStatusFilter, setHkStatusFilter] = useState('ALL');
  const [usageFilter, setUsageFilter] = useState('ALL');
  const [assignDrafts, setAssignDrafts] = useState({});

  const [newTaskRoomId, setNewTaskRoomId] = useState('');
  const [newTaskAssignee, setNewTaskAssignee] = useState('');
  const [newTicketRoomId, setNewTicketRoomId] = useState('');
  const [newTicketDesc, setNewTicketDesc] = useState('');
  const [newTicketAssignee, setNewTicketAssignee] = useState('');

  const loadRooms = useCallback(async () => {
    setLoadingRooms(true);
    setRoomsError('');
    try {
      const res = await roomApi.getAll();
      const data = res?.data ?? res;
      const list = Array.isArray(data) ? data : data?.items ?? [];
      setRooms(list);
      if (list.length > 0) {
        setNewTaskRoomId((prev) => prev || String(list[0].room_id));
        setNewTicketRoomId((prev) => prev || String(list[0].room_id));
      }
    } catch (err) {
      setRoomsError(err?.message || 'Không tải được dữ liệu phòng.');
    } finally {
      setLoadingRooms(false);
    }
  }, []);

  const loadHkTasks = useCallback(async () => {
    setLoadingTasks(true);
    setHkFallbackNotice('');
    try {
      const res = await housekeepingApi.list();
      const data = res?.data ?? res;
      const list = Array.isArray(data) ? data : data?.items ?? data?.tasks ?? [];
      setHkTasks(list.map(normalizeTask));
    } catch (err) {
      if (isEndpointUnavailableError(err)) {
        setHkTasks(FALLBACK_HK_TASKS.map(normalizeTask));
        setHkFallbackNotice(
          'Backend Tuần 4 chưa cung cấp /api/housekeeping-tasks — đang hiển thị danh sách mẫu theo cấu trúc bảng housekeeping_task (vẫn áp dụng khóa quyền theo assignee_id).'
        );
      } else {
        setHkFallbackNotice(err?.message || 'Không tải được danh sách dọn phòng.');
      }
    } finally {
      setLoadingTasks(false);
    }
  }, []);

  const loadTickets = useCallback(async () => {
    setLoadingTickets(true);
    setMtFallbackNotice('');
    try {
      const res = await maintenanceApi.list();
      const data = res?.data ?? res;
      const list = Array.isArray(data) ? data : data?.items ?? data?.tickets ?? [];
      setTickets(list.map(normalizeTicket));
    } catch (err) {
      if (isEndpointUnavailableError(err)) {
        setTickets(FALLBACK_MAINTENANCE_TICKETS.map(normalizeTicket));
        setMtFallbackNotice(
          'Backend Tuần 4 chưa cung cấp /api/maintenance-tickets — đang hiển thị danh sách mẫu theo cấu trúc bảng maintenance_ticket (vẫn áp dụng khóa quyền theo assignee_id).'
        );
      } else {
        setMtFallbackNotice(err?.message || 'Không tải được danh sách phiếu bảo trì.');
      }
    } finally {
      setLoadingTickets(false);
    }
  }, []);

  useEffect(() => {
    let active = true;

    roomApi
      .getAll()
      .then((res) => {
        if (!active) return;
        const data = res?.data ?? res;
        const list = Array.isArray(data) ? data : data?.items ?? [];
        setRooms(list);
        if (list.length > 0) {
          setNewTaskRoomId((prev) => prev || String(list[0].room_id));
          setNewTicketRoomId((prev) => prev || String(list[0].room_id));
        }
      })
      .catch((err) => {
        if (active) setRoomsError(err?.message || 'Không tải được dữ liệu phòng.');
      })
      .finally(() => {
        if (active) setLoadingRooms(false);
      });

    housekeepingApi
      .list()
      .then((res) => {
        if (!active) return;
        const data = res?.data ?? res;
        const list = Array.isArray(data) ? data : data?.items ?? data?.tasks ?? [];
        setHkTasks(list.map(normalizeTask));
      })
      .catch((err) => {
        if (!active) return;
        if (isEndpointUnavailableError(err)) {
          setHkTasks(FALLBACK_HK_TASKS.map(normalizeTask));
          setHkFallbackNotice(
            'Backend Tuần 4 chưa cung cấp /api/housekeeping-tasks — đang hiển thị danh sách mẫu theo cấu trúc bảng housekeeping_task (vẫn áp dụng khóa quyền theo assignee_id).'
          );
        } else {
          setHkFallbackNotice(err?.message || 'Không tải được danh sách dọn phòng.');
        }
      })
      .finally(() => {
        if (active) setLoadingTasks(false);
      });

    maintenanceApi
      .list()
      .then((res) => {
        if (!active) return;
        const data = res?.data ?? res;
        const list = Array.isArray(data) ? data : data?.items ?? data?.tickets ?? [];
        setTickets(list.map(normalizeTicket));
      })
      .catch((err) => {
        if (!active) return;
        if (isEndpointUnavailableError(err)) {
          setTickets(FALLBACK_MAINTENANCE_TICKETS.map(normalizeTicket));
          setMtFallbackNotice(
            'Backend Tuần 4 chưa cung cấp /api/maintenance-tickets — đang hiển thị danh sách mẫu theo cấu trúc bảng maintenance_ticket (vẫn áp dụng khóa quyền theo assignee_id).'
          );
        } else {
          setMtFallbackNotice(err?.message || 'Không tải được danh sách phiếu bảo trì.');
        }
      })
      .finally(() => {
        if (active) setLoadingTickets(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const roomOptions = useMemo(
    () =>
      rooms.map((r) => ({
        room_id: r.room_id,
        room_number: r.room_number,
      })),
    [rooms]
  );

  const filteredRooms = useMemo(() => {
    return rooms.filter((room) => {
      const { housekeepingStatus, usageStatus } = getSeparatedRoomStatuses(room);
      const matchesHk = hkStatusFilter === 'ALL' || housekeepingStatus === hkStatusFilter;
      const matchesUsage = usageFilter === 'ALL' || usageStatus === usageFilter;
      return matchesHk && matchesUsage;
    });
  }, [rooms, hkStatusFilter, usageFilter]);

  const handleCreateTask = async (e) => {
    e.preventDefault();
    const roomId = Number(newTaskRoomId);
    if (!roomId) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn phòng cần dọn.' });
      return;
    }
    const assignee = newTaskAssignee ? Number(newTaskAssignee) : null;
    setBusyKey('create-hk');
    setFeedback({ type: '', text: '' });

    if (hkFallbackNotice) {
      const matchedRoom = rooms.find((r) => Number(r.room_id) === roomId);
      const created = normalizeTask({
        task_id: Date.now(),
        room_id: roomId,
        room_number: matchedRoom?.room_number || String(roomId),
        task_type: 'Dọn phòng theo yêu cầu',
        assigned_to: assignee,
        assignee_name: assignee ? `Nhân viên #${assignee}` : null,
        scheduled_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
        status: 'PENDING',
      });
      setHkTasks((prev) => [created, ...prev]);
      setNewTaskAssignee('');
      setFeedback({
        type: 'warn',
        text: `[Fallback Preview] Đã tạo nhiệm vụ dọn phòng ${created.room_number} trên UI.`,
      });
      setBusyKey('');
      return;
    }

    try {
      await housekeepingApi.create({
        room_id: roomId,
        assigned_to: assignee,
      });
      setNewTaskAssignee('');
      await loadHkTasks();
      setFeedback({ type: 'info', text: 'Đã tạo nhiệm vụ dọn phòng.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tạo nhiệm vụ dọn phòng.' });
    } finally {
      setBusyKey('');
    }
  };

  const handleCreateTicket = async (e) => {
    e.preventDefault();
    const roomId = Number(newTicketRoomId);
    const desc = newTicketDesc.trim();
    if (!roomId || !desc) {
      setFeedback({ type: 'error', text: 'Vui lòng chọn phòng và nhập mô tả sự cố.' });
      return;
    }
    const assignee = newTicketAssignee ? Number(newTicketAssignee) : null;
    setBusyKey('create-mt');
    setFeedback({ type: '', text: '' });

    if (mtFallbackNotice) {
      const matchedRoom = rooms.find((r) => Number(r.room_id) === roomId);
      const created = normalizeTicket({
        ticket_id: Date.now(),
        room_id: roomId,
        room_number: matchedRoom?.room_number || String(roomId),
        description: desc,
        reported_by: identity.actorId,
        reported_by_name: identity.fullName || 'Nhân viên hiện tại',
        assigned_to: assignee,
        assignee_name: assignee ? `Nhân viên #${assignee}` : null,
        reported_at: new Date().toISOString().slice(0, 16).replace('T', ' '),
        status: 'OPEN',
      });
      setTickets((prev) => [created, ...prev]);
      setNewTicketDesc('');
      setNewTicketAssignee('');
      setFeedback({
        type: 'warn',
        text: `[Fallback Preview] Đã tạo phiếu bảo trì phòng ${created.room_number} trên UI.`,
      });
      setBusyKey('');
      return;
    }

    try {
      await maintenanceApi.create({
        room_id: roomId,
        description: desc,
        assigned_to: assignee,
      });
      setNewTicketDesc('');
      setNewTicketAssignee('');
      await loadTickets();
      setFeedback({ type: 'info', text: 'Đã tạo phiếu báo bảo trì.' });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Không thể tạo phiếu bảo trì.' });
    } finally {
      setBusyKey('');
    }
  };

  const handleTaskAction = async (task, action) => {
    const ownership = checkTaskOwnership(task, user);

    if (action === 'assign') {
      if (!ownership.canAssign) {
        setFeedback({ type: 'error', text: ownership.lockReason });
        return;
      }
      const draftId = Number(assignDrafts[`hk-${task.task_id}`]);
      if (!Number.isInteger(draftId) || draftId <= 0) {
        setFeedback({ type: 'error', text: 'Nhập mã nhân viên hợp lệ để phân công.' });
        return;
      }
      setBusyKey(`hk-${task.task_id}`);
      if (hkFallbackNotice) {
        setHkTasks((prev) =>
          prev.map((item) =>
            item.task_id === task.task_id
              ? normalizeTask({
                  ...item,
                  assigned_to: draftId,
                  assignee_name: `Nhân viên #${draftId}`,
                })
              : item
          )
        );
        setFeedback({
          type: 'warn',
          text: `[Fallback Preview] Đã phân công task dọn phòng #${task.task_id} cho NV #${draftId}.`,
        });
        setBusyKey('');
        return;
      }
      try {
        await housekeepingApi.assign(task.task_id, { assigned_to: draftId });
        await loadHkTasks();
        setFeedback({ type: 'info', text: `Đã phân công task #${task.task_id} cho NV #${draftId}.` });
      } catch (err) {
        setFeedback({ type: 'error', text: err?.message || 'Phân công thất bại.' });
      } finally {
        setBusyKey('');
      }
      return;
    }

    if (action === 'claim') {
      if (!ownership.canClaim) {
        setFeedback({ type: 'error', text: ownership.lockReason });
        return;
      }
      const myId = identity.actorId;
      setBusyKey(`hk-${task.task_id}`);
      if (hkFallbackNotice) {
        setHkTasks((prev) =>
          prev.map((item) =>
            item.task_id === task.task_id
              ? normalizeTask({
                  ...item,
                  assigned_to: myId,
                  assignee_name: `${identity.fullName || 'Tôi'} (#${myId})`,
                  status: 'IN_PROGRESS',
                })
              : item
          )
        );
        setFeedback({
          type: 'warn',
          text: `[Fallback Preview] Bạn (#${myId}) đã nhận dọn task #${task.task_id}.`,
        });
        setBusyKey('');
        return;
      }
      try {
        await housekeepingApi.assign(task.task_id, { assigned_to: myId });
        await housekeepingApi.start(task.task_id);
        await loadHkTasks();
        setFeedback({ type: 'info', text: `Bạn đã nhận dọn task #${task.task_id}.` });
      } catch (err) {
        setFeedback({ type: 'error', text: err?.message || 'Không thể nhận dọn.' });
      } finally {
        setBusyKey('');
      }
      return;
    }

    if (!ownership.canOperate) {
      setFeedback({ type: 'error', text: ownership.lockReason });
      return;
    }

    setBusyKey(`hk-${task.task_id}`);
    const nextStatus =
      action === 'start' ? 'IN_PROGRESS' : action === 'complete' ? 'COMPLETED' : 'CANCELLED';

    if (hkFallbackNotice) {
      setHkTasks((prev) =>
        prev.map((item) =>
          item.task_id === task.task_id ? normalizeTask({ ...item, status: nextStatus }) : item
        )
      );
      setFeedback({
        type: 'warn',
        text: `[Fallback Preview] Task dọn phòng #${task.task_id} chuyển sang ${nextStatus}.`,
      });
      setBusyKey('');
      return;
    }

    try {
      if (action === 'start') await housekeepingApi.start(task.task_id);
      if (action === 'complete') await housekeepingApi.complete(task.task_id);
      if (action === 'cancel') await housekeepingApi.cancel(task.task_id);
      await Promise.all([loadHkTasks(), loadRooms()]);
      setFeedback({ type: 'info', text: `Đã cập nhật task #${task.task_id} (${nextStatus}).` });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Cập nhật nhiệm vụ dọn phòng thất bại.' });
    } finally {
      setBusyKey('');
    }
  };

  const handleTicketAction = async (ticket, action) => {
    const ownership = checkTaskOwnership(ticket, user);

    if (action === 'assign') {
      if (!ownership.canAssign) {
        setFeedback({ type: 'error', text: ownership.lockReason });
        return;
      }
      const draftId = Number(assignDrafts[`mt-${ticket.ticket_id}`]);
      if (!Number.isInteger(draftId) || draftId <= 0) {
        setFeedback({ type: 'error', text: 'Nhập mã nhân viên hợp lệ để phân công phiếu bảo trì.' });
        return;
      }
      setBusyKey(`mt-${ticket.ticket_id}`);
      if (mtFallbackNotice) {
        setTickets((prev) =>
          prev.map((item) =>
            item.ticket_id === ticket.ticket_id
              ? normalizeTicket({
                  ...item,
                  assigned_to: draftId,
                  assignee_name: `Nhân viên #${draftId}`,
                })
              : item
          )
        );
        setFeedback({
          type: 'warn',
          text: `[Fallback Preview] Đã phân công phiếu #${ticket.ticket_id} cho NV #${draftId}.`,
        });
        setBusyKey('');
        return;
      }
      try {
        await maintenanceApi.assign(ticket.ticket_id, { assigned_to: draftId });
        await loadTickets();
        setFeedback({
          type: 'info',
          text: `Đã phân công phiếu bảo trì #${ticket.ticket_id} cho NV #${draftId}.`,
        });
      } catch (err) {
        setFeedback({ type: 'error', text: err?.message || 'Phân công phiếu bảo trì thất bại.' });
      } finally {
        setBusyKey('');
      }
      return;
    }

    if (action === 'claim') {
      if (!ownership.canClaim) {
        setFeedback({ type: 'error', text: ownership.lockReason });
        return;
      }
      const myId = identity.actorId;
      setBusyKey(`mt-${ticket.ticket_id}`);
      if (mtFallbackNotice) {
        setTickets((prev) =>
          prev.map((item) =>
            item.ticket_id === ticket.ticket_id
              ? normalizeTicket({
                  ...item,
                  assigned_to: myId,
                  assignee_name: `${identity.fullName || 'Tôi'} (#${myId})`,
                  status: 'IN_PROGRESS',
                })
              : item
          )
        );
        setFeedback({
          type: 'warn',
          text: `[Fallback Preview] Bạn (#${myId}) đã nhận xử lý phiếu #${ticket.ticket_id}.`,
        });
        setBusyKey('');
        return;
      }
      try {
        await maintenanceApi.assign(ticket.ticket_id, { assigned_to: myId });
        await maintenanceApi.start(ticket.ticket_id);
        await loadTickets();
        setFeedback({ type: 'info', text: `Bạn đã nhận xử lý phiếu bảo trì #${ticket.ticket_id}.` });
      } catch (err) {
        setFeedback({ type: 'error', text: err?.message || 'Không thể nhận phiếu bảo trì.' });
      } finally {
        setBusyKey('');
      }
      return;
    }

    if (!ownership.canOperate) {
      setFeedback({ type: 'error', text: ownership.lockReason });
      return;
    }

    setBusyKey(`mt-${ticket.ticket_id}`);
    const nextStatus =
      action === 'start' ? 'IN_PROGRESS' : action === 'resolve' ? 'RESOLVED' : 'CLOSED';

    if (mtFallbackNotice) {
      setTickets((prev) =>
        prev.map((item) =>
          item.ticket_id === ticket.ticket_id ? normalizeTicket({ ...item, status: nextStatus }) : item
        )
      );
      setFeedback({
        type: 'warn',
        text: `[Fallback Preview] Phiếu bảo trì #${ticket.ticket_id} chuyển sang ${nextStatus}.`,
      });
      setBusyKey('');
      return;
    }

    try {
      if (action === 'start') await maintenanceApi.start(ticket.ticket_id);
      if (action === 'resolve') await maintenanceApi.resolve(ticket.ticket_id, {});
      if (action === 'close') await maintenanceApi.close(ticket.ticket_id);
      await Promise.all([loadTickets(), loadRooms()]);
      setFeedback({ type: 'info', text: `Đã cập nhật phiếu #${ticket.ticket_id} (${nextStatus}).` });
    } catch (err) {
      setFeedback({ type: 'error', text: err?.message || 'Cập nhật phiếu bảo trì thất bại.' });
    } finally {
      setBusyKey('');
    }
  };

  const hkColumns = [
    { key: 'task_id', label: 'Mã việc', render: (t) => <strong>#{t.task_id}</strong> },
    { key: 'room_number', label: 'Phòng' },
    {
      key: 'task_type',
      label: 'Nội dung',
      render: (t) => t.task_type || 'Dọn phòng theo lịch',
    },
    {
      key: 'assigned_to',
      label: 'Nhân viên phụ trách',
      render: (t) => {
        const ownership = checkTaskOwnership(t, user);
        if (ownership.isUnassigned) return <span className="staff-muted">Chưa phân công</span>;
        return (
          <div>
            <strong>{ownership.assigneeName || `NV #${ownership.assigneeId}`}</strong>
            <div className="staff-submeta">
              {ownership.isAssignedToMe ? 'Giao cho bạn' : 'Nhân viên khác'}
            </div>
          </div>
        );
      },
    },
    { key: 'scheduled_at', label: 'Thời gian hẹn' },
    {
      key: 'status',
      label: 'Trạng thái',
      render: (t) => <StaffStatusTag status={t.status} />,
    },
    {
      key: 'actions',
      label: 'Thao tác',
      render: (t) => {
        const ownership = checkTaskOwnership(t, user);
        const isBusy = busyKey === `hk-${t.task_id}`;
        const isFinal = ['COMPLETED', 'CANCELLED'].includes(t.status);
        if (isFinal) return <span className="staff-muted">Đã chốt</span>;

        const draft = assignDrafts[`hk-${t.task_id}`] ?? '';
        return (
          <div>
            <div className="staff-action-group">
              {ownership.isUnassigned && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canClaim || isBusy}
                  title={ownership.canClaim ? 'Nhận dọn phòng' : ownership.lockReason}
                  onClick={() => handleTaskAction(t, 'claim')}
                >
                  Nhận dọn
                </button>
              )}
              {!ownership.isUnassigned && t.status === 'PENDING' && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canOperate || isBusy}
                  title={ownership.canOperate ? 'Bắt đầu dọn phòng' : ownership.lockReason}
                  onClick={() => handleTaskAction(t, 'start')}
                >
                  Bắt đầu
                </button>
              )}
              {!ownership.isUnassigned && t.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canOperate || isBusy}
                  title={ownership.canOperate ? 'Hoàn thành dọn phòng' : ownership.lockReason}
                  onClick={() => handleTaskAction(t, 'complete')}
                >
                  Hoàn thành
                </button>
              )}
              {!ownership.isUnassigned && (
                <button
                  type="button"
                  className="staff-action-btn"
                  disabled={!ownership.canOperate || isBusy}
                  title={ownership.canOperate ? 'Hủy nhiệm vụ' : ownership.lockReason}
                  onClick={() => handleTaskAction(t, 'cancel')}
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
                    value={draft}
                    onChange={(e) =>
                      setAssignDrafts((p) => ({ ...p, [`hk-${t.task_id}`]: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    className="staff-action-btn"
                    disabled={isBusy || !draft}
                    onClick={() => handleTaskAction(t, 'assign')}
                  >
                    Giao việc
                  </button>
                </span>
              )}
            </div>
            {!ownership.canOperate && !ownership.isUnassigned && (
              <span className="staff-ownership-lock">🔒 {ownership.lockReason}</span>
            )}
          </div>
        );
      },
    },
  ];

  const ticketColumns = [
    { key: 'ticket_id', label: 'Mã phiếu', render: (t) => <strong>#{t.ticket_id}</strong> },
    { key: 'room_number', label: 'Phòng' },
    { key: 'description', label: 'Mô tả sự cố' },
    {
      key: 'assigned_to',
      label: 'Kỹ thuật phụ trách',
      render: (t) => {
        const ownership = checkTaskOwnership(t, user);
        if (ownership.isUnassigned) return <span className="staff-muted">Chưa phân công</span>;
        return (
          <div>
            <strong>{ownership.assigneeName || `NV #${ownership.assigneeId}`}</strong>
            <div className="staff-submeta">
              {ownership.isAssignedToMe ? 'Giao cho bạn' : 'Nhân viên khác'}
            </div>
          </div>
        );
      },
    },
    { key: 'reported_at', label: 'Thời gian báo' },
    {
      key: 'status',
      label: 'Trạng thái',
      render: (t) => <StaffStatusTag status={t.status} />,
    },
    {
      key: 'actions',
      label: 'Thao tác',
      render: (t) => {
        const ownership = checkTaskOwnership(t, user);
        const isBusy = busyKey === `mt-${t.ticket_id}`;
        if (t.status === 'CLOSED') return <span className="staff-muted">Đã đóng</span>;

        const draft = assignDrafts[`mt-${t.ticket_id}`] ?? '';
        return (
          <div>
            <div className="staff-action-group">
              {ownership.isUnassigned && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canClaim || isBusy}
                  title={ownership.canClaim ? 'Nhận xử lý sự cố' : ownership.lockReason}
                  onClick={() => handleTicketAction(t, 'claim')}
                >
                  Nhận sửa
                </button>
              )}
              {!ownership.isUnassigned && t.status === 'OPEN' && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canOperate || isBusy}
                  title={ownership.canOperate ? 'Bắt đầu sửa chữa' : ownership.lockReason}
                  onClick={() => handleTicketAction(t, 'start')}
                >
                  Bắt đầu
                </button>
              )}
              {!ownership.isUnassigned && t.status === 'IN_PROGRESS' && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canOperate || isBusy}
                  title={ownership.canOperate ? 'Đánh dấu đã khắc phục' : ownership.lockReason}
                  onClick={() => handleTicketAction(t, 'resolve')}
                >
                  Đã khắc phục
                </button>
              )}
              {!ownership.isUnassigned && t.status === 'RESOLVED' && (
                <button
                  type="button"
                  className="staff-action-btn staff-action-btn--primary"
                  disabled={!ownership.canOperate || isBusy}
                  title={ownership.canOperate ? 'Đóng phiếu bảo trì' : ownership.lockReason}
                  onClick={() => handleTicketAction(t, 'close')}
                >
                  Đóng phiếu
                </button>
              )}
              {ownership.canAssign && (
                <span className="staff-assign-inline">
                  <input
                    type="number"
                    min="1"
                    className="staff-assign-input"
                    placeholder="ID NV"
                    value={draft}
                    onChange={(e) =>
                      setAssignDrafts((p) => ({ ...p, [`mt-${t.ticket_id}`]: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    className="staff-action-btn"
                    disabled={isBusy || !draft}
                    onClick={() => handleTicketAction(t, 'assign')}
                  >
                    Giao việc
                  </button>
                </span>
              )}
            </div>
            {!ownership.canOperate && !ownership.isUnassigned && (
              <span className="staff-ownership-lock">🔒 {ownership.lockReason}</span>
            )}
          </div>
        );
      },
    },
  ];

  const roomColumns = [
    { key: 'room_number', label: 'Số phòng', render: (r) => <strong>{r.room_number}</strong> },
    {
      key: 'room_type',
      label: 'Loại phòng',
      render: (r) => r.room_type?.name || '-',
    },
    {
      key: 'housekeeping_status',
      label: 'Nhóm 1 · Trạng thái vệ sinh',
      render: (room) => {
        const { housekeepingStatus } = getSeparatedRoomStatuses(room);
        return <StaffStatusTag status={housekeepingStatus} />;
      },
    },
    {
      key: 'usage_status',
      label: 'Nhóm 2 · Trạng thái sử dụng / bảo trì',
      render: (room) => {
        const { usageStatus, maintenanceStatus } = getSeparatedRoomStatuses(room);
        return (
          <div>
            <StaffStatusTag status={usageStatus} />
            <div className="staff-submeta">
              Chi tiết bảo trì: <StaffStatusTag status={maintenanceStatus} />
            </div>
          </div>
        );
      },
    },
  ];

  return (
    <div className="staff-page">
      <Reveal>
        <StaffPageHead
          title="Dọn phòng, Bảo trì & Trạng thái phòng"
          description="Quản lý danh sách dọn phòng, phiếu bảo trì (theo quyền nhân viên) và tách biệt trạng thái vệ sinh với trạng thái sử dụng."
        >
          <button
            type="button"
            className="staff-action-btn"
            onClick={() => {
              loadRooms();
              loadHkTasks();
              loadTickets();
            }}
          >
            Làm mới
          </button>
        </StaffPageHead>
      </Reveal>

      <div className="staff-identity-bar">
        <div>
          <strong>Nhân viên hiện tại: </strong>
          {identity.isAuthenticated ? (
            <span>
              {identity.fullName || 'Nhân viên'} (
              {identity.employeeId != null ? `employee_id: #${identity.employeeId}` : `user_id: #${identity.userId}`}
              )
            </span>
          ) : (
            <span>Chưa đăng nhập — các thao tác nhận/hoàn thành công việc đang khóa.</span>
          )}
        </div>
        <div className="staff-identity-badges">
          <span className="staff-chip">Vệ sinh: CLEAN / DIRTY / CLEANING</span>
          <span className="staff-chip">Sử dụng: AVAILABLE / BLOCKED</span>
        </div>
      </div>

      {feedback.text && (
        <div
          className={`staff-notice ${
            feedback.type === 'error'
              ? 'staff-notice--error'
              : feedback.type === 'warn'
              ? 'staff-notice--warn'
              : 'staff-notice--info'
          }`}
          role="status"
        >
          <p>{feedback.text}</p>
        </div>
      )}

      <div className="staff-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'tasks'}
          className={`staff-tab ${activeTab === 'tasks' ? 'active' : ''}`}
          onClick={() => setActiveTab('tasks')}
        >
          Danh sách dọn phòng ({hkTasks.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'maintenance'}
          className={`staff-tab ${activeTab === 'maintenance' ? 'active' : ''}`}
          onClick={() => setActiveTab('maintenance')}
        >
          Phiếu bảo trì ({tickets.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'rooms'}
          className={`staff-tab ${activeTab === 'rooms' ? 'active' : ''}`}
          onClick={() => setActiveTab('rooms')}
        >
          Trạng thái phòng tách biệt ({rooms.length})
        </button>
      </div>

      {activeTab === 'tasks' && (
        <>
          {hkFallbackNotice && (
            <div className="staff-notice staff-notice--warn" role="note">
              <h3>Chế độ Fallback (Chờ backend Tuần 4)</h3>
              <p>{hkFallbackNotice}</p>
            </div>
          )}

          <form className="staff-form-card" onSubmit={handleCreateTask}>
            <h3>Tạo nhiệm vụ dọn phòng</h3>
            <div className="staff-form-grid">
              <div className="staff-form-field">
                <label htmlFor="hk-room">Phòng</label>
                <select
                  id="hk-room"
                  value={newTaskRoomId}
                  onChange={(e) => setNewTaskRoomId(e.target.value)}
                >
                  {roomOptions.length === 0 && <option value="">Đang tải phòng...</option>}
                  {roomOptions.map((r) => (
                    <option key={r.room_id} value={r.room_id}>
                      Phòng {r.room_number} (#{r.room_id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="staff-form-field">
                <label htmlFor="hk-assignee">Mã NV phụ trách (tùy chọn)</label>
                <input
                  id="hk-assignee"
                  type="number"
                  min="1"
                  placeholder="Để trống nếu chưa phân công"
                  value={newTaskAssignee}
                  onChange={(e) => setNewTaskAssignee(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="staff-action-btn staff-action-btn--primary"
                disabled={busyKey === 'create-hk' || !newTaskRoomId}
              >
                + Thêm việc dọn phòng
              </button>
            </div>
          </form>

          <StaffDataTable
            columns={hkColumns}
            data={hkTasks}
            loading={loadingTasks}
            rowKey="task_id"
            emptyText="Chưa có nhiệm vụ dọn phòng nào."
          />
        </>
      )}

      {activeTab === 'maintenance' && (
        <>
          {mtFallbackNotice && (
            <div className="staff-notice staff-notice--warn" role="note">
              <h3>Chế độ Fallback (Chờ backend Tuần 4)</h3>
              <p>{mtFallbackNotice}</p>
            </div>
          )}

          <form className="staff-form-card" onSubmit={handleCreateTicket}>
            <h3>Báo sự cố & Tạo phiếu bảo trì</h3>
            <div className="staff-form-grid">
              <div className="staff-form-field">
                <label htmlFor="mt-room">Phòng</label>
                <select
                  id="mt-room"
                  value={newTicketRoomId}
                  onChange={(e) => setNewTicketRoomId(e.target.value)}
                >
                  {roomOptions.length === 0 && <option value="">Đang tải phòng...</option>}
                  {roomOptions.map((r) => (
                    <option key={r.room_id} value={r.room_id}>
                      Phòng {r.room_number} (#{r.room_id})
                    </option>
                  ))}
                </select>
              </div>

              <div className="staff-form-field">
                <label htmlFor="mt-desc">Mô tả sự cố</label>
                <input
                  id="mt-desc"
                  type="text"
                  maxLength={200}
                  placeholder="Ví dụ: Rò rỉ vòi sen, hỏng khóa từ..."
                  value={newTicketDesc}
                  onChange={(e) => setNewTicketDesc(e.target.value)}
                />
              </div>

              <div className="staff-form-field">
                <label htmlFor="mt-assignee">Mã kỹ thuật viên (tùy chọn)</label>
                <input
                  id="mt-assignee"
                  type="number"
                  min="1"
                  placeholder="Để trống nếu chưa giao"
                  value={newTicketAssignee}
                  onChange={(e) => setNewTicketAssignee(e.target.value)}
                />
              </div>

              <button
                type="submit"
                className="staff-action-btn staff-action-btn--primary"
                disabled={busyKey === 'create-mt' || !newTicketRoomId}
              >
                + Tạo phiếu bảo trì
              </button>
            </div>
          </form>

          <StaffDataTable
            columns={ticketColumns}
            data={tickets}
            loading={loadingTickets}
            rowKey="ticket_id"
            emptyText="Chưa có phiếu bảo trì nào."
          />
        </>
      )}

      {activeTab === 'rooms' && (
        <>
          <div className="staff-toolbar">
            <select value={hkStatusFilter} onChange={(e) => setHkStatusFilter(e.target.value)}>
              <option value="ALL">Mọi trạng thái vệ sinh</option>
              <option value="CLEAN">CLEAN (Đã dọn)</option>
              <option value="DIRTY">DIRTY (Chưa dọn)</option>
              <option value="CLEANING">CLEANING (Đang dọn)</option>
              <option value="INSPECTED">INSPECTED (Đã kiểm tra)</option>
            </select>

            <select value={usageFilter} onChange={(e) => setUsageFilter(e.target.value)}>
              <option value="ALL">Mọi trạng thái sử dụng</option>
              <option value="AVAILABLE">AVAILABLE (Sẵn sàng)</option>
              <option value="BLOCKED">BLOCKED (Khóa do bảo trì/ngừng phục vụ)</option>
            </select>
          </div>

          <StaffDataTable
            columns={roomColumns}
            data={filteredRooms}
            loading={loadingRooms}
            error={roomsError}
            rowKey="room_id"
            emptyText="Không có phòng nào khớp bộ lọc."
          />
        </>
      )}
    </div>
  );
}

// HMS-W4-THU: housekeeping tasks, maintenance tickets, ownership guards & separated room statuses
