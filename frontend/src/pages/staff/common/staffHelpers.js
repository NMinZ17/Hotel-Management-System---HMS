export function getCurrentStaffIdentity(user) {
  const employeeId = user?.employee_id ?? user?.staff_id ?? null;
  const userId = user?.user_id ?? null;
  const actorId = employeeId ?? userId ?? null;
  const roles = Array.isArray(user?.roles)
    ? user.roles.map((r) => String(r).toUpperCase())
    : [];

  return {
    employeeId,
    userId,
    actorId,
    fullName: user?.full_name || user?.email || null,
    roles,
    isAuthenticated: Boolean(actorId),
    isSupervisor: roles.some((r) => ['ADMIN', 'RECEPTION', 'MANAGER'].includes(r)),
  };
}

export function getTaskAssignee(item) {
  const assigneeId =
    item?.assignee_id ??
    item?.assigned_to ??
    item?.staff_id ??
    item?.assigned_employee_id ??
    null;
  const assigneeName =
    item?.assignee_name ??
    item?.assigned_to_name ??
    item?.staff_name ??
    null;

  return {
    assigneeId: assigneeId === '' ? null : assigneeId,
    assigneeName,
  };
}

/**
 * Kiểm tra quyền sở hữu công việc của nhân viên đang đăng nhập:
 * - So sánh assignee_id / assigned_to / staff_id với employee_id / staff_id / user_id của user.
 * - Nhân viên chỉ được thao tác các việc giao cho chính mình.
 */
export function checkTaskOwnership(item, user) {
  const identity = getCurrentStaffIdentity(user);
  const { assigneeId, assigneeName } = getTaskAssignee(item);
  const isUnassigned = assigneeId == null;

  const actorIds = [identity.employeeId, identity.userId]
    .filter((v) => v != null && v !== '')
    .map(String);

  const isAssignedToMe = !isUnassigned && actorIds.includes(String(assigneeId));
  const isAssignedToOther = !isUnassigned && !isAssignedToMe;

  let lockReason = '';
  if (!identity.isAuthenticated) {
    lockReason = 'Chưa đăng nhập tài khoản nhân viên (không thể xác thực chủ sở hữu).';
  } else if (isUnassigned) {
    lockReason = 'Công việc chưa được phân công — cần nhận việc hoặc phân công trước khi xử lý.';
  } else if (isAssignedToOther) {
    lockReason = `Khóa thao tác: công việc đang giao cho nhân viên khác (#${assigneeId}${
      assigneeName ? ` - ${assigneeName}` : ''
    }).`;
  }

  return {
    assigneeId,
    assigneeName,
    isUnassigned,
    isAssignedToMe,
    isAssignedToOther,
    canOperate: identity.isAuthenticated && isAssignedToMe,
    canClaim: identity.isAuthenticated && isUnassigned,
    canAssign: identity.isAuthenticated && (identity.isSupervisor || isUnassigned),
    lockReason,
    identity,
  };
}

/**
 * Tách biệt 2 nhóm trạng thái phòng:
 * - Nhóm vệ sinh: CLEAN / DIRTY / CLEANING (hỗ trợ INSPECTED / OUT_OF_SERVICE nếu DB trả về)
 * - Nhóm sử dụng / bảo trì: AVAILABLE / BLOCKED (tách bạch hoàn toàn với trạng thái sạch/bẩn)
 */
export function getSeparatedRoomStatuses(room) {
  const hkRaw = String(room?.housekeeping_status || '').toUpperCase();
  const maintRaw = String(room?.maintenance_status || 'OK').toUpperCase();
  const explicitUsage = String(
    room?.usage_status || room?.availability_status || ''
  ).toUpperCase();

  const isBlocked =
    explicitUsage === 'BLOCKED' ||
    room?.is_active === false ||
    maintRaw === 'OUT_OF_ORDER' ||
    hkRaw === 'OUT_OF_SERVICE';

  return {
    housekeepingStatus: hkRaw || 'UNKNOWN',
    usageStatus: isBlocked ? 'BLOCKED' : 'AVAILABLE',
    maintenanceStatus: maintRaw,
    isBlocked,
  };
}

export function isEndpointUnavailableError(err) {
  return (
    err?.type === 'NETWORK_ERROR' ||
    [404, 405, 501].includes(Number(err?.status))
  );
}
