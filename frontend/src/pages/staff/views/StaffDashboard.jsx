import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  housekeepingApi,
  maintenanceApi,
  receptionApi,
  roomApi,
  serviceOrderApi,
} from '../../../lib/api';
import Reveal from '../../../components/common/Reveal';

const shortcuts = [
  {
    icon: '▦',
    title: 'Danh sách phòng',
    description: 'Tra cứu phòng, tầng và trạng thái hiện tại.',
    path: '/staff/rooms',
    color: 'blue',
  },
  {
    icon: '♙',
    title: 'Khách hàng',
    description: 'Tra cứu thông tin khách lưu trú.',
    path: '/staff/guests',
    color: 'purple',
  },
  {
    icon: '▣',
    title: 'Đặt phòng',
    description: 'Theo dõi thông tin đặt phòng.',
    path: '/staff/bookings',
    color: 'orange',
  },
  {
    icon: '✧',
    title: 'Tình trạng phòng',
    description: 'Theo dõi thông tin dọn dẹp và bảo trì.',
    path: '/staff/housekeeping',
    color: 'green',
  },
];

export default function StaffDashboard() {
  const [rooms, setRooms] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [hkTasks, setHkTasks] = useState([]);
  const [mtTickets, setMtTickets] = useState([]);
  const [serviceOrders, setServiceOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let mounted = true;

    async function loadDashboard() {
      setLoading(true);
      setError('');

      const [roomRes, resvRes, hkRes, mtRes, soRes] = await Promise.allSettled([
        roomApi.getAll(),
        receptionApi.searchReservations(),
        housekeepingApi.list(),
        maintenanceApi.list(),
        serviceOrderApi.list(),
      ]);

      if (!mounted) return;

      if (roomRes.status === 'fulfilled') {
        const data = roomRes.value?.data;
        const list = Array.isArray(data) ? data : data?.items ?? data?.rooms ?? [];
        setRooms(list);
      } else {
        setError(roomRes.reason?.message || 'Không thể tải danh sách phòng.');
      }

      if (resvRes.status === 'fulfilled' && Array.isArray(resvRes.value?.data)) {
        setReservations(resvRes.value.data);
      }
      if (hkRes.status === 'fulfilled' && Array.isArray(hkRes.value?.data)) {
        setHkTasks(hkRes.value.data);
      }
      if (mtRes.status === 'fulfilled' && Array.isArray(mtRes.value?.data)) {
        setMtTickets(mtRes.value.data);
      }
      if (soRes.status === 'fulfilled' && Array.isArray(soRes.value?.data)) {
        setServiceOrders(soRes.value.data);
      }

      setLoading(false);
    }

    loadDashboard();

    return () => {
      mounted = false;
    };
  }, []);

  const roomStats = useMemo(() => {
    const upper = (val) => String(val || '').toUpperCase();
    const hasOccupancyData = rooms.some(
      (room) =>
        room.status &&
        ['available', 'vacant', 'occupied', 'booked'].includes(
          String(room.status).toLowerCase()
        )
    );

    const readyClean = rooms.filter(
      (room) =>
        ['CLEAN', 'INSPECTED'].includes(upper(room.housekeeping_status)) &&
        (!room.maintenance_status || upper(room.maintenance_status) === 'OK')
    ).length;

    const dirty = rooms.filter((room) =>
      ['DIRTY', 'CLEANING'].includes(upper(room.housekeeping_status))
    ).length;

    const maintenance = rooms.filter(
      (room) =>
        (room.maintenance_status && upper(room.maintenance_status) !== 'OK') ||
        upper(room.housekeeping_status) === 'OUT_OF_SERVICE'
    ).length;

    return {
      total: rooms.length,
      available: hasOccupancyData
        ? rooms.filter((room) =>
            ['available', 'vacant'].includes(String(room.status || '').toLowerCase())
          ).length
        : '--',
      occupied: hasOccupancyData
        ? rooms.filter((room) =>
            ['occupied', 'booked'].includes(String(room.status || '').toLowerCase())
          ).length
        : '--',
      readyClean,
      dirty,
      maintenance,
    };
  }, [rooms]);

  const activeBookings = reservations.filter((r) =>
    ['PENDING', 'CONFIRMED', 'CHECKED_IN'].includes(String(r.status || '').toUpperCase())
  ).length;
  const openOpsCount =
    hkTasks.filter((t) => ['PENDING', 'IN_PROGRESS'].includes(String(t.status || '').toUpperCase())).length +
    mtTickets.filter((t) => ['OPEN', 'IN_PROGRESS'].includes(String(t.status || '').toUpperCase())).length;
  const pendingServicesCount = serviceOrders.filter((o) =>
    ['PENDING', 'IN_PROGRESS'].includes(String(o.status || '').toUpperCase())
  ).length;

  const statCards = [
    {
      icon: '▦',
      color: 'blue',
      label: 'Tổng số phòng',
      value: loading ? '...' : roomStats.total,
      linkLabel: 'Xem danh sách',
      path: '/staff/rooms',
    },
    {
      icon: '▣',
      color: 'green',
      label: 'Đặt phòng hiệu lực',
      value: loading ? '...' : activeBookings,
      linkLabel: 'Quản lý đặt phòng',
      path: '/staff/bookings',
    },
    {
      icon: '✧',
      color: 'orange',
      label: 'Dọn phòng & Bảo trì chờ',
      value: loading ? '...' : openOpsCount,
      linkLabel: 'Xử lý công việc',
      path: '/staff/housekeeping',
    },
    {
      icon: '✦',
      color: 'purple',
      label: 'Đơn dịch vụ chờ / đang làm',
      value: loading ? '...' : pendingServicesCount,
      linkLabel: 'Nhận dịch vụ',
      path: '/staff/services',
    },
  ];

  const statusItems = [
    { label: 'Còn trống', value: roomStats.available, color: 'available' },
    { label: 'Đang sử dụng', value: roomStats.occupied, color: 'occupied' },
    { label: 'Bảo trì', value: roomStats.maintenance, color: 'maintenance' },
    { label: 'Sạch & sẵn sàng (CLEAN/INSPECTED)', value: roomStats.readyClean, color: 'available' },
    { label: 'Chờ dọn (DIRTY)', value: roomStats.dirty, color: 'occupied' },
    { label: 'Bảo trì / Ngừng phục vụ', value: roomStats.maintenance, color: 'maintenance' },
  ];

  return (
    <div className="staff-dashboard">
      <Reveal>
        <section className="staff-welcome">
          <div>
            <span className="staff-welcome-label">
              HOTEL MANAGEMENT SYSTEM
            </span>
            <h1>Tổng quan nhân viên</h1>
            <p>
              Chào mừng bạn đến với hệ thống quản lý khách sạn.
              Theo dõi thông tin và tình hình hoạt động tại đây.
            </p>
            <Link to="/staff/rooms" className="staff-welcome-button">
              Xem danh sách phòng <span>→</span>
            </Link>
          </div>
        </section>
      </Reveal>

      <Reveal delay={60}>
        <div className="staff-section-heading">
          <div>
            <h2>Tổng quan hoạt động</h2>
            <p>Các thông tin hiện có trong hệ thống</p>
          </div>
          <span className="staff-live-label">
            <span /> Dữ liệu phòng
          </span>
        </div>
      </Reveal>

      <section className="staff-stat-grid">
        {statCards.map((card, index) => (
          <Reveal key={card.label} delay={index * 85}>
            <article className="staff-stat-card">
              <div className={`staff-stat-icon ${card.color}`}>{card.icon}</div>
              <div className="staff-stat-label">{card.label}</div>
              <div className="staff-stat-value">{card.value}</div>
              <Link to={card.path}>
                {card.linkLabel} <span>→</span>
              </Link>
            </article>
          </Reveal>
        ))}
      </section>

      {error && (
        <div className="staff-dashboard-error">
          {error}
          <button onClick={() => window.location.reload()}>
            Thử lại
          </button>
        </div>
      )}

      <section className="staff-dashboard-content">
        <Reveal>
          <div className="staff-dashboard-panel">
            <div className="staff-panel-heading">
              <div>
                <h2>Trạng thái phòng</h2>
                <p>Tổng hợp theo dữ liệu phòng hiện có</p>
              </div>
              <Link to="/staff/rooms">Chi tiết →</Link>
            </div>

            {loading ? (
              <p className="staff-muted">Đang tải dữ liệu...</p>
            ) : (
              <>
                <div className="staff-status-total">
                  <strong>{roomStats.total}</strong>
                  <span>Tổng số phòng</span>
                </div>

                <div className="staff-status-list">
                  {statusItems.map((item) => (
                    <div className="staff-status-row" key={item.label}>
                      <div className="staff-status-row-label">
                        <span className={`staff-dot ${item.color}`} />
                        {item.label}
                      </div>
                      <strong>{item.value}</strong>
                    </div>
                  ))}
                </div>

                {rooms.length === 0 && (
                  <p className="staff-muted">Chưa có dữ liệu phòng.</p>
                )}
              </>
            )}
          </div>
        </Reveal>

        <Reveal delay={100}>
          <div className="staff-dashboard-panel">
            <div className="staff-panel-heading">
              <div>
                <h2>Truy cập nhanh</h2>
                <p>Các chức năng dành cho nhân viên</p>
              </div>
            </div>

            <div className="staff-shortcut-list">
              {shortcuts.map((item) => (
                <Link
                  to={item.path}
                  className="staff-shortcut"
                  key={item.path}
                >
                  <div className={`staff-shortcut-icon ${item.color}`}>
                    {item.icon}
                  </div>
                  <div className="staff-shortcut-info">
                    <strong>{item.title}</strong>
                    <span>{item.description}</span>
                  </div>
                  <span className="staff-shortcut-arrow">→</span>
                </Link>
              ))}
            </div>
          </div>
        </Reveal>
      </section>

      <Reveal delay={80}>
        <section className="staff-dashboard-note">
          <div className="staff-note-icon">i</div>
          <div>
            <strong>Lưu ý về dữ liệu hệ thống</strong>
            <p>
              Thông tin phòng được tải từ API hiện có. Các chức năng
              khách hàng, đặt phòng và dọn dẹp/bảo trì sẽ hiển thị dữ liệu
              khi backend cung cấp endpoint tương ứng.
            </p>
          </div>
        </section>
      </Reveal>
    </div>
  );
}