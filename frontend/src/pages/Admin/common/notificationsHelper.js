const READ_STORAGE_PREFIX = 'hms_notif_read';

export function getNotifStorageKey(user, scope = 'admin') {
  const id = user?.user_id || user?.email || 'anon';
  const role = String(user?.role || (Array.isArray(user?.roles) ? user.roles[0] : '') || scope).toUpperCase();
  return `${READ_STORAGE_PREFIX}:${scope}:${id}:${role}`;
}

export function loadReadNotifIds(storageKey) {
  try {
    const raw = window.localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed.map(String) : []);
  } catch {
    return new Set();
  }
}

export function saveReadNotifIds(storageKey, idSet) {
  try {
    const list = Array.from(idSet).slice(-300);
    window.localStorage.setItem(storageKey, JSON.stringify(list));
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export function buildOperationalNotifications({
  reservations = [],
  hkTasks = [],
  maintenanceTickets = [],
  scope = 'admin',
}) {
  const bookingTarget = scope === 'staff' ? '/staff/bookings' : 'bookings';
  const hkTarget = scope === 'staff' ? '/staff/housekeeping' : 'housekeeping';

  const items = [];

  reservations.forEach((r) => {
    const resId = r?.reservation_id;
    const st = String(r?.status || '').toUpperCase();
    const firstRoom = r?.rooms?.[0]?.room_number || r?.room_number || '--';
    const guestLabel = r?.guest_name || r?.guest?.full_name || 'Khách';

    if (st === 'PENDING') {
      items.push({
        key: `res-pending-${resId}`,
        type: 'booking',
        title: `Đơn đặt phòng #${resId} chờ xác nhận`,
        sub: `${guestLabel} · Phòng ${firstRoom}`,
        target: bookingTarget,
      });
    }

    (r?.deposits || []).forEach((d) => {
      if (String(d?.status || '').toUpperCase() === 'PENDING') {
        const amountStr = Number(d?.amount ?? 0).toLocaleString('vi-VN');
        items.push({
          key: `dep-pending-${resId}-${d.deposit_id}`,
          type: 'deposit',
          title: `Khoản cọc chờ duyệt · Đơn #${resId}`,
          sub: `${amountStr} ₫ · Phòng ${firstRoom}`,
          target: bookingTarget,
        });
      }
    });
  });

  hkTasks.forEach((t) => {
    const st = String(t?.status || '').toUpperCase();
    if (st === 'OPEN' || st === 'PENDING') {
      items.push({
        key: `hk-pending-${t.task_id}`,
        type: 'housekeeping',
        title: `Yêu cầu buồng phòng #${t.task_id}`,
        sub: `Phòng ${t.room_number || t.room_id || '--'} đang chờ dọn`,
        target: hkTarget,
      });
    }
  });

  maintenanceTickets.forEach((mt) => {
    const st = String(mt?.status || '').toUpperCase();
    if (st === 'OPEN' || st === 'PENDING') {
      items.push({
        key: `mt-open-${mt.ticket_id}`,
        type: 'maintenance',
        title: `Phiếu bảo trì #${mt.ticket_id}`,
        sub: `Phòng ${mt.room_number || mt.room_id || '--'} · ${mt.title || mt.description || 'Cần xử lý'}`,
        target: hkTarget,
      });
    }
  });

  return items;
}
