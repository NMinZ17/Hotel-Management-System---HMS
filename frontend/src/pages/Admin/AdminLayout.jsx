import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import {
  guestApi,
  housekeepingApi,
  maintenanceApi,
  receptionApi,
  reportApi,
  roomApi,
} from '../../lib/api.js';
import DashboardR06Section from './common/DashboardR06Section.jsx';
import {
  buildOperationalNotifications,
  getNotifStorageKey,
  loadReadNotifIds,
  saveReadNotifIds,
} from './common/notificationsHelper.js';
import { formatMoneyVnd, getDefaultReportPeriod } from './common/reportContracts.js';
import './AdminLayout.css';

/* Menu + icons */
const menuItems = [
  { id: 'dashboard', label: 'Tổng quan', icon: 'grid' },
  { id: 'rooms', label: 'Quản lý phòng', icon: 'bed' },
  { id: 'room-types', label: 'Loại phòng', icon: 'layers' },
  { id: 'amenities', label: 'Tiện nghi', icon: 'star' },
  { id: 'bookings', label: 'Đặt phòng', icon: 'calendar' },
  { id: 'guests', label: 'Khách hàng', icon: 'users' },
  { id: 'housekeeping', label: 'Buồng phòng', icon: 'brush' },
  { id: 'staff', label: 'Nhân viên', icon: 'user' },
  { id: 'reviews', label: 'Đánh giá', icon: 'star' },
  { id: 'reports', label: 'Báo cáo', icon: 'chart' },
];

const iconPaths = {
  grid: <><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></>,
  bed: <><path d="M3 18V6"/><path d="M3 14h18v4"/><path d="M5 14V9h6a3 3 0 0 1 3 3v2"/><path d="M14 11h5a2 2 0 0 1 2 2v1"/></>,
  layers: <><path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5"/><path d="m3 16 9 5 9-5"/></>,
  star: <><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
  users: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
  brush: <><path d="m14 6 4 4"/><path d="m5 21 9-9 4 4-9 9H5z"/><path d="m14 6 3-3 4 4-3 3"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></>,
  chart: <><path d="M3 3v18h18"/><path d="m8 15 4-4 4 3 5-7"/></>,
  settings: <><circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a8 8 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a8 8 0 0 1 0 2Z"/></>,
  panel: <><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/></>,
  menu: <><path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/></>,
  close: <><path d="M18 6 6 18"/><path d="m6 6 12 12"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></>,
  bell: <><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9Z"/><path d="M10 20a2 2 0 0 0 4 0"/></>,
  chevron: <><path d="m6 9 6 6 6-6"/></>,
  help: <><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7"/><path d="M12 17h.01"/></>,
  download: <><path d="M12 4v11"/><path d="m7 11 5 5 5-5"/><path d="M5 20h14"/></>,
  arrow: <><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></>,
  check: <><path d="m5 12 5 5 9-10"/></>,
};

function Icon({ name, size = 20 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {iconPaths[name]}
    </svg>
  );
}

function PageLink({ children, onClick }) {
  return (
    <button type="button" className="link-button" onClick={onClick} disabled={!onClick}>
      {children}
      <Icon name="arrow" size={14} />
    </button>
  );
}

function MiniSparkline({ points = [12, 18, 14, 22, 19, 27, 25], stroke = '#c5a059' }) {
  const w = 72;
  const h = 24;
  const max = Math.max(...points);
  const min = Math.min(...points);
  const span = max - min || 1;
  const coords = points.map((v, i) => [
    (i / (points.length - 1)) * w,
    h - 3 - ((v - min) / span) * (h - 6),
  ]);
  const d = coords.reduce(
    (acc, [x, y], i, arr) => {
      if (i === 0) return `M${x.toFixed(1)},${y.toFixed(1)}`;
      const [px, py] = arr[i - 1];
      const cx = ((px + x) / 2).toFixed(1);
      return `${acc} C${cx},${py.toFixed(1)} ${cx},${y.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
    },
    ''
  );
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" style={{ marginTop: 2 }}>
      <path d={d} fill="none" stroke={stroke} strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function StatCard({ icon, tone, label, value = '--', note, linkLabel, onLink, spark }) {
  return (
    <article className="dashboard-card stat-card stat-card--link">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span className={`stat-icon stat-icon--${tone}`} aria-hidden="true">
          <Icon name={icon} size={20} />
        </span>
        {spark && <MiniSparkline points={spark} />}
      </div>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      <div className="stat-foot">
        <span>{note}</span>
      </div>
      <PageLink onClick={onLink}>{linkLabel}</PageLink>
    </article>
  );
}

function RevenueAreaChart({ series, bookingsSeries, hasLiveData, metricTab, rangeTab }) {
  const [hoverIdx, setHoverIdx] = useState(null);

  const sampleRevenue7 = [
    { label: 'T2', value: 18500000 },
    { label: 'T3', value: 22400000 },
    { label: 'T4', value: 19800000 },
    { label: 'T5', value: 26100000 },
    { label: 'T6', value: 31500000 },
    { label: 'T7', value: 38200000 },
    { label: 'CN', value: 34900000 },
  ];
  const sampleBookings7 = [
    { label: 'T2', value: 8 },
    { label: 'T3', value: 11 },
    { label: 'T4', value: 9 },
    { label: 'T5', value: 14 },
    { label: 'T6', value: 17 },
    { label: 'T7', value: 21 },
    { label: 'CN', value: 18 },
  ];

  const limit = rangeTab === '30D' ? 30 : 7;
  let rows;
  if (metricTab === 'BOOKINGS') {
    rows =
      Array.isArray(bookingsSeries) && bookingsSeries.length > 1
        ? bookingsSeries.slice(-limit)
        : sampleBookings7;
  } else {
    rows =
      Array.isArray(series) && series.length > 1
        ? series.slice(-limit).map((item, idx) => ({
            label: (item.period || item.date || `K${idx + 1}`).slice(-5),
            value: Number(item.gross_revenue ?? item.net_revenue ?? 0),
          }))
        : sampleRevenue7;
  }

  const W = 520;
  const H = 152;
  const padX = 16;
  const padY = 14;
  const maxVal = Math.max(...rows.map((r) => r.value), 1);
  const pts = rows.map((r, i) => ({
    ...r,
    x: padX + (i / Math.max(rows.length - 1, 1)) * (W - padX * 2),
    y: padY + (1 - r.value / maxVal) * (H - padY * 2 - 14),
  }));

  const linePath = pts.reduce((acc, pt, i, arr) => {
    if (i === 0) return `M${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
    const prev = arr[i - 1];
    const cx = ((prev.x + pt.x) / 2).toFixed(1);
    return `${acc} C${cx},${prev.y.toFixed(1)} ${cx},${pt.y.toFixed(1)} ${pt.x.toFixed(1)},${pt.y.toFixed(1)}`;
  }, '');

  const baseY = H - 14;
  const areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)},${baseY} L${pts[0].x.toFixed(1)},${baseY} Z`;
  const activePt = hoverIdx != null ? pts[hoverIdx] : null;

  return (
    <div className="area-chart-wrap">
      {activePt && (
        <div className="area-tooltip">
          <span>{activePt.label}</span>
          <strong>
            {metricTab === 'BOOKINGS'
              ? `${activePt.value} lượt đặt`
              : formatMoneyVnd(activePt.value)}
          </strong>
        </div>
      )}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="area-chart-svg"
        role="img"
        aria-label="Biểu đồ đường cong doanh thu và đặt phòng"
      >
        <defs>
          <linearGradient id="hmsAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#c5a059" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#c5a059" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <path d={areaPath} fill="url(#hmsAreaGrad)" />
        <path d={linePath} fill="none" stroke="#c5a059" strokeWidth="2.8" strokeLinecap="round" />
        {pts.map((pt, idx) => (
          <g key={`${pt.label}-${idx}`}>
            <text
              x={pt.x}
              y={H - 1}
              textAnchor="middle"
              fontSize="10.5"
              fill="#6b655c"
            >
              {pt.label}
            </text>
            <circle
              cx={pt.x}
              cy={pt.y}
              r={hoverIdx === idx ? 5.5 : 3.5}
              fill={hoverIdx === idx ? '#111318' : '#c5a059'}
              stroke="#ffffff"
              strokeWidth="1.5"
              style={{ cursor: 'pointer' }}
              onMouseEnter={() => setHoverIdx(idx)}
              onMouseLeave={() => setHoverIdx(null)}
            />
          </g>
        ))}
      </svg>
      <p className="panel-subtitle" style={{ marginTop: 4 }}>
        {hasLiveData
          ? 'Số liệu tổng hợp từ máy chủ HMS.'
          : 'Đang hiển thị số liệu minh họa (tự động đồng bộ khi API trực tuyến).'}
      </p>
    </div>
  );
}

function getAvatarInitials(nameOrEmail, fallback = '--') {
  const cleaned = String(nameOrEmail || '')
    .replace(/\(.*?\)/g, '')
    .trim();
  if (!cleaned) return fallback;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0].charAt(0)}${words[words.length - 1].charAt(0)}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

function RevenueDonutChart({ roomAmount, serviceAmount }) {
  const rVal = Number(roomAmount) || 0;
  const sVal = Number(serviceAmount) || 0;
  const total = rVal + sVal;
  const roomPct = total > 0 ? Math.round((rVal / total) * 100) : 81;
  const servicePct = total > 0 ? 100 - roomPct : 19;

  const radius = 72;
  const circ = 2 * Math.PI * radius;
  const roomDash = (roomPct / 100) * circ;

  return (
    <div className="donut-wrap">
      <div className="donut-svg-box">
        <svg viewBox="0 0 180 180" width="204" height="204" role="img" aria-label="Tỷ trọng doanh thu">
          <circle cx="90" cy="90" r={radius} fill="none" stroke="#efe9dc" strokeWidth="16" />
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="#5c432c"
            strokeWidth="16"
            strokeDasharray={`${circ} ${circ}`}
            transform="rotate(-90 90 90)"
          />
          <circle
            cx="90"
            cy="90"
            r={radius}
            fill="none"
            stroke="#c5a059"
            strokeWidth="16"
            strokeDasharray={`${roomDash} ${circ}`}
            strokeLinecap="round"
            transform="rotate(-90 90 90)"
          />
        </svg>
        <div className="donut-center">
          <small>Tổng thu</small>
          <strong>{formatMoneyVnd(total || 191400000)}</strong>
        </div>
      </div>

      <ul className="donut-legend">
        <li>
          <span className="donut-legend-left">
            <span className="donut-dot" style={{ background: '#c5a059' }} />
            Tiền phòng
          </span>
          <strong>{roomPct}%</strong>
        </li>
        <li>
          <span className="donut-legend-left">
            <span className="donut-dot" style={{ background: '#5c432c' }} />
            Dịch vụ bổ sung
          </span>
          <strong>{servicePct}%</strong>
        </li>
      </ul>
    </div>
  );
}

export function AdminDashboard({ onNavigate, onExport, onViewAllActivities }) {
  const go = id => (onNavigate ? () => onNavigate(id) : undefined);
  const [revData, setRevData] = useState(null);
  const [rooms, setRooms] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [hkTasks, setHkTasks] = useState([]);
  const [metricTab, setMetricTab] = useState('REVENUE');
  const [rangeTab, setRangeTab] = useState('7D');

  useEffect(() => {
    let active = true;
    const period = getDefaultReportPeriod();
    Promise.allSettled([
      reportApi.getRevenue({ ...period, granularity: 'DAY' }),
      roomApi.getAll(),
      receptionApi.searchReservations(),
      housekeepingApi.list(),
    ]).then(([revRes, roomRes, resvRes, hkRes]) => {
      if (!active) return;
      if (revRes.status === 'fulfilled' && revRes.value?.data) {
        setRevData(revRes.value.data);
      }
      if (roomRes.status === 'fulfilled' && Array.isArray(roomRes.value?.data)) {
        setRooms(roomRes.value.data);
      }
      if (resvRes.status === 'fulfilled' && Array.isArray(resvRes.value?.data)) {
        setReservations(resvRes.value.data);
      }
      if (hkRes.status === 'fulfilled' && Array.isArray(hkRes.value?.data)) {
        setHkTasks(hkRes.value.data);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const hasLiveRev = Boolean(revData?.summary);
  const totalRevenueVal = hasLiveRev ? Number(revData.summary.gross_revenue ?? 0) : 191400000;
  const roomRevenueVal = hasLiveRev ? Number(revData.summary.room_revenue ?? 0) : 154200000;
  const serviceRevenueVal = hasLiveRev ? Number(revData.summary.service_revenue ?? 0) : 37200000;

  const totalRoomsCount = rooms.length;
  const cleanRoomsCount = rooms.filter((r) => r.housekeeping_status === 'CLEAN').length;
  const dirtyRoomsCount = rooms.filter((r) => r.housekeeping_status === 'DIRTY').length;
  const checkedInCount = reservations.filter((r) => r.status === 'CHECKED_IN').length;
  const pendingCount = reservations.filter((r) => r.status === 'PENDING').length;
  const confirmedCount = reservations.filter((r) => r.status === 'CONFIRMED').length;
  const cancelledCount = reservations.filter((r) => r.status === 'CANCELLED').length;
  const checkedOutCount = reservations.filter((r) => r.status === 'CHECKED_OUT').length;

  const ACTIVITY_STATUS_MAP = {
    CHECKED_OUT: { label: 'Đã trả phòng', cls: 'tag-neutral' },
    CHECKED_IN: { label: 'Đang lưu trú', cls: 'tag-success' },
    CONFIRMED: { label: 'Đã xác nhận', cls: 'tag-info' },
    PENDING: { label: 'Chờ xác nhận', cls: 'tag-warning' },
    CANCELLED: { label: 'Đã hủy', cls: 'tag-danger' },
    DONE: { label: 'Hoàn thành', cls: 'tag-success' },
    IN_PROGRESS: { label: 'Đang thực hiện', cls: 'tag-info' },
  };

  const recentRows =
    reservations.length > 0
      ? reservations.slice(0, 5).map((r) => ({
          id: r.reservation_id,
          time: String(r.created_at || r.check_in_date || '--').slice(0, 10),
          action: 'Đặt phòng',
          actor: r.guest_name || r.guest?.full_name || `Khách #${r.guest_id ?? '--'}`,
          room: r.room_number || r.rooms?.[0]?.room_number || '--',
          status: r.status || 'CONFIRMED',
        }))
      : hkTasks.slice(0, 5).map((t) => ({
          id: t.task_id,
          time: String(t.created_at || '--').slice(0, 10),
          action: 'Buồng phòng',
          actor: t.assignee_name || 'Nhân viên',
          room: t.room_number || t.room_id || '--',
          status: t.status || 'PENDING',
        }));

  return (
    <div className="admin-dashboard">
      <section className="dashboard-head">
        <div>
          <h1 className="dashboard-title">Tổng quan khách sạn</h1>
          <p className="dashboard-subtitle">
            Theo dõi nhanh doanh thu và tình hình vận hành khách sạn.
          </p>
        </div>

        <div className="dashboard-actions">
          <button
            type="button"
            className="dashboard-button"
            onClick={onExport}
            disabled={!onExport}
          >
            <Icon name="download" size={15} />
            Xuất báo cáo
          </button>
        </div>
      </section>

      <section className="revenue-spotlight" aria-label="Tổng quan doanh thu">
        <article className="revenue-hero-card">
          <div className="revenue-hero-top">
            <span className="revenue-hero-kicker">Doanh thu trong kỳ</span>
            <span className="revenue-hero-badge">
              {hasLiveRev ? 'Dữ liệu thực tế' : 'Dữ liệu minh họa'}
            </span>
          </div>

          <strong className="revenue-hero-amount">{formatMoneyVnd(totalRevenueVal)}</strong>

          <div className="revenue-hero-subgrid">
            <div>
              <span>Doanh thu tiền phòng</span>
              <strong>{formatMoneyVnd(roomRevenueVal)}</strong>
            </div>
            <div>
              <span>Doanh thu dịch vụ</span>
              <strong>{formatMoneyVnd(serviceRevenueVal)}</strong>
            </div>
          </div>

          <div className="revenue-hero-foot">
            <span>
              {hasLiveRev
                ? `${revData.summary.invoice_count ?? 0} hóa đơn phát hành`
                : 'Chưa kết nối API doanh thu'}
            </span>
            <button
              type="button"
              className="revenue-hero-cta"
              onClick={go('reports')}
              disabled={!onNavigate}
            >
              Chi tiết báo cáo →
            </button>
          </div>
        </article>

        <article className="dashboard-panel">
          <header className="panel-header">
            <div>
              <h2 className="panel-title">Xu hướng doanh thu &amp; đặt phòng</h2>
              <p className="panel-subtitle">Di chuột vào từng điểm để xem chi tiết</p>
            </div>
            <div className="chart-controls">
              <div className="chart-seg" role="tablist" aria-label="Chọn chỉ số biểu đồ">
                <button
                  type="button"
                  className={metricTab === 'REVENUE' ? 'active' : ''}
                  onClick={() => setMetricTab('REVENUE')}
                >
                  Doanh thu
                </button>
                <button
                  type="button"
                  className={metricTab === 'BOOKINGS' ? 'active' : ''}
                  onClick={() => setMetricTab('BOOKINGS')}
                >
                  Đặt phòng
                </button>
              </div>
              <div className="chart-seg" role="tablist" aria-label="Chọn khoảng thời gian">
                <button
                  type="button"
                  className={rangeTab === '7D' ? 'active' : ''}
                  onClick={() => setRangeTab('7D')}
                >
                  7 ngày
                </button>
                <button
                  type="button"
                  className={rangeTab === '30D' ? 'active' : ''}
                  onClick={() => setRangeTab('30D')}
                >
                  30 ngày
                </button>
              </div>
            </div>
          </header>
          <RevenueAreaChart
            series={revData?.series}
            hasLiveData={hasLiveRev}
            metricTab={metricTab}
            rangeTab={rangeTab}
          />
        </article>
      </section>

      <section className="dashboard-statistics" aria-label="Thống kê nhanh">
        <StatCard
          icon="bed"
          tone="teal"
          label="Tổng số phòng"
          value={totalRoomsCount > 0 ? totalRoomsCount : '--'}
          note={totalRoomsCount > 0 ? `${cleanRoomsCount} phòng sạch` : 'Chưa kết nối API phòng'}
          linkLabel="Xem danh sách phòng"
          onLink={go('rooms')}
          spark={[14, 16, 15, 18, 20, 19, 22]}
        />
        <StatCard
          icon="users"
          tone="amber"
          label="Đang lưu trú"
          value={reservations.length > 0 ? checkedInCount : '--'}
          note={reservations.length > 0 ? `${confirmedCount} đơn đã xác nhận` : 'Chưa có dữ liệu lấp đầy'}
          linkLabel="Xem đặt phòng"
          onLink={go('bookings')}
          spark={[8, 10, 12, 11, 15, 14, 17]}
        />
        <StatCard
          icon="check"
          tone="green"
          label="Phòng cần dọn"
          value={totalRoomsCount > 0 ? dirtyRoomsCount : '--'}
          note={hkTasks.length > 0 ? `${hkTasks.length} công việc buồng phòng` : 'Chưa có dữ liệu'}
          linkLabel="Buồng phòng"
          onLink={go('housekeeping')}
          spark={[6, 5, 7, 4, 5, 3, 4]}
        />
        <StatCard
          icon="chart"
          tone="violet"
          label="Tổng đơn đặt"
          value={reservations.length > 0 ? reservations.length : '--'}
          note={hasLiveRev ? `${revData.summary.invoice_count ?? 0} hóa đơn` : 'Đang đồng bộ'}
          linkLabel="Xem báo cáo"
          onLink={go('reports')}
          spark={[10, 14, 13, 18, 22, 25, 24]}
        />
      </section>

      <section className="dashboard-middle">
        <article className="dashboard-panel">
          <header className="panel-header">
            <div>
              <h2 className="panel-title">Tỷ trọng doanh thu</h2>
              <p className="panel-subtitle">Phân bổ tiền phòng và dịch vụ</p>
            </div>
            <PageLink onClick={go('reports')}>Xem báo cáo</PageLink>
          </header>
          <RevenueDonutChart roomAmount={roomRevenueVal} serviceAmount={serviceRevenueVal} />
        </article>

        <article className="dashboard-panel">
          <header className="panel-header">
            <div>
              <h2 className="panel-title">Thống kê đặt phòng</h2>
              <p className="panel-subtitle">
                {reservations.length > 0 ? 'Tổng hợp từ hệ thống đặt phòng' : 'Chưa có dữ liệu đặt phòng'}
              </p>
            </div>
            <PageLink onClick={go('bookings')}>Xem đặt phòng</PageLink>
          </header>

          <div className="booking-hero">
            <strong>{reservations.length > 0 ? reservations.length : '--'}</strong>
            <span>Lượt đặt phòng</span>
          </div>
          <p className="booking-trend">
            {reservations.length > 0
              ? `${checkedInCount} đang lưu trú · ${pendingCount} chờ xác nhận`
              : 'Chưa có dữ liệu đặt phòng'}
          </p>

          <dl className="booking-grid">
            <div>
              <dt>Đã nhận phòng</dt>
              <dd>{reservations.length > 0 ? checkedInCount : '--'}</dd>
            </div>
            <div>
              <dt>Chờ xác nhận</dt>
              <dd>{reservations.length > 0 ? pendingCount : '--'}</dd>
            </div>
            <div>
              <dt>Trả phòng</dt>
              <dd>{reservations.length > 0 ? checkedOutCount : '--'}</dd>
            </div>
            <div>
              <dt>Đã hủy</dt>
              <dd>{reservations.length > 0 ? cancelledCount : '--'}</dd>
            </div>
          </dl>
        </article>
      </section>

      <DashboardR06Section onOpenReports={go('reports')} />

      <section className="dashboard-bottom">
        <article className="dashboard-panel">
          <header className="panel-header">
            <div>
              <h2 className="panel-title">Hoạt động gần đây</h2>
              <p className="panel-subtitle">Các hoạt động mới nhất trong khách sạn</p>
            </div>
            <PageLink onClick={onViewAllActivities ?? go('housekeeping')}>
              Xem tất cả
            </PageLink>
          </header>

          <div className="table-scroll">
            <table className="activity-table">
              <thead>
                <tr>
                  <th scope="col">Ngày</th>
                  <th scope="col">Hoạt động</th>
                  <th scope="col">Khách / nhân viên</th>
                  <th scope="col">Phòng</th>
                  <th scope="col">Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {recentRows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="cell-muted">
                      Chưa có dữ liệu hoạt động
                    </td>
                  </tr>
                ) : (
                  recentRows.map((row) => {
                    const st = ACTIVITY_STATUS_MAP[row.status] || {
                      label: row.status,
                      cls: 'tag-neutral',
                    };
                    return (
                      <tr key={row.id}>
                        <td>{row.time}</td>
                        <td>{row.action}</td>
                        <td>{row.actor}</td>
                        <td>{row.room}</td>
                        <td>
                          <span className={`activity-status-badge ${st.cls}`}>{st.label}</span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </article>
      </section>
    </div>
  );
}

export default function AdminLayout({
  activePage = 'dashboard',
  onNavigate,
  children,
}) {
  const { user, isAuthenticated, logout } = useAuth();
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [hoverIndicator, setHoverIndicator] = useState({ top: 0, height: 45, opacity: 0 });
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [searchSource, setSearchSource] = useState({
    rooms: [],
    reservations: [],
    guests: [],
    hkTasks: [],
    maintenanceTickets: [],
  });
  const notifStorageKey = getNotifStorageKey(user, 'admin');
  const [readNotifState, setReadNotifState] = useState(() => ({
    key: notifStorageKey,
    ids: loadReadNotifIds(notifStorageKey),
  }));
  const readNotifIds =
    readNotifState.key === notifStorageKey
      ? readNotifState.ids
      : loadReadNotifIds(notifStorageKey);
  const navRef = useRef(null);
  const userMenuRef = useRef(null);
  const notifRef = useRef(null);
  const searchRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      roomApi.getAll(),
      receptionApi.searchReservations(),
      guestApi.list(),
      housekeepingApi.list(),
      maintenanceApi.list(),
    ]).then(([roomRes, resvRes, guestRes, hkRes, mtRes]) => {
      if (!active) return;
      setSearchSource({
        rooms: roomRes.status === 'fulfilled' && Array.isArray(roomRes.value?.data) ? roomRes.value.data : [],
        reservations: resvRes.status === 'fulfilled' && Array.isArray(resvRes.value?.data) ? resvRes.value.data : [],
        guests: guestRes.status === 'fulfilled' && Array.isArray(guestRes.value?.data) ? guestRes.value.data : [],
        hkTasks: hkRes.status === 'fulfilled' && Array.isArray(hkRes.value?.data) ? hkRes.value.data : [],
        maintenanceTickets: mtRes.status === 'fulfilled' && Array.isArray(mtRes.value?.data) ? mtRes.value.data : [],
      });
    });
    return () => {
      active = false;
    };
  }, []);

  const trimmedQuery = searchText.trim().toLowerCase();
  const searchResults = trimmedQuery
    ? [
        ...searchSource.rooms
          .filter(
            (r) =>
              String(r.room_number || '').toLowerCase().includes(trimmedQuery) ||
              String(r.room_type_name || '').toLowerCase().includes(trimmedQuery),
          )
          .slice(0, 4)
          .map((r) => ({
            key: `room-${r.room_id || r.room_number}`,
            title: `Phòng ${r.room_number}`,
            sub: r.room_type_name || 'Phòng lưu trú',
            type: 'Phòng',
            target: 'rooms',
          })),
        ...searchSource.reservations
          .filter(
            (b) =>
              String(b.reservation_id || '').toLowerCase().includes(trimmedQuery) ||
              String(b.guest_name || '').toLowerCase().includes(trimmedQuery) ||
              String(b.room_number || '').toLowerCase().includes(trimmedQuery),
          )
          .slice(0, 4)
          .map((b) => ({
            key: `booking-${b.reservation_id}`,
            title: `Đơn #${b.reservation_id} · ${b.guest_name || 'Khách'}`,
            sub: `Phòng ${b.room_number || '--'} · ${b.check_in_date || ''}`,
            type: 'Đặt phòng',
            target: 'bookings',
          })),
        ...searchSource.guests
          .filter(
            (g) =>
              String(g.full_name || '').toLowerCase().includes(trimmedQuery) ||
              String(g.email || '').toLowerCase().includes(trimmedQuery) ||
              String(g.phone || '').toLowerCase().includes(trimmedQuery),
          )
          .slice(0, 4)
          .map((g) => ({
            key: `guest-${g.guest_id || g.user_id || g.email}`,
            title: g.full_name || g.email || 'Khách hàng',
            sub: g.phone || g.email || '',
            type: 'Khách hàng',
            target: 'guests',
          })),
      ].slice(0, 8)
    : [];

  const allNotifications = buildOperationalNotifications({
    reservations: searchSource.reservations,
    hkTasks: searchSource.hkTasks,
    maintenanceTickets: searchSource.maintenanceTickets,
    scope: 'admin',
  });
  const unreadNotifications = allNotifications.filter((n) => !readNotifIds.has(n.key));
  const unreadCount = unreadNotifications.length;

  const markNotifRead = (key) => {
    setReadNotifState((prev) => {
      const base = prev.key === notifStorageKey ? prev.ids : loadReadNotifIds(notifStorageKey);
      const next = new Set(base);
      next.add(key);
      saveReadNotifIds(notifStorageKey, next);
      return { key: notifStorageKey, ids: next };
    });
  };

  const markAllNotifsRead = () => {
    setReadNotifState((prev) => {
      const base = prev.key === notifStorageKey ? prev.ids : loadReadNotifIds(notifStorageKey);
      const next = new Set(base);
      allNotifications.forEach((n) => next.add(n.key));
      saveReadNotifIds(notifStorageKey, next);
      return { key: notifStorageKey, ids: next };
    });
  };

  const displayName = user?.full_name || user?.email || 'Tài khoản';
  const roleText = user?.role || (Array.isArray(user?.roles) ? user.roles[0] : '') || 'Chưa đăng nhập';
  const initials = getAvatarInitials(user?.full_name || user?.email, '--');

  const handleLogout = () => {
    logout();
    setUserMenuOpen(false);
    navigate('/login');
  };

  const activeItem = menuItems.find(item => item.id === activePage);

  const handleItemHover = (e) => {
    const navEl = navRef.current;
    if (!navEl) return;
    const itemRect = e.currentTarget.getBoundingClientRect();
    const navRect = navEl.getBoundingClientRect();
    setHoverIndicator({
      top: itemRect.top - navRect.top,
      height: itemRect.height,
      opacity: 1,
    });
  };

  const handleNavLeave = () => {
    setHoverIndicator((prev) => ({ ...prev, opacity: 0 }));
  };

  return (
    <div className={`admin-layout ${expanded ? 'sidebar-open' : ''} ${mobileMenuOpen ? 'mobile-menu-open' : ''}`}>
      {mobileMenuOpen && (
        <div
          className="admin-mobile-backdrop"
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}
      <aside
        className={`admin-sidebar ${expanded ? 'expanded' : 'collapsed'} ${mobileMenuOpen ? 'mobile-open' : ''}`}
        aria-label="Thanh điều hướng"
      >
        <div className="admin-brand">
          <div className="admin-brand-logo">
            <img src="/logo_hms.jpg" alt="HMS" className="admin-logo-img" />
          </div>
          <span className="admin-brand-subtitle">HOTEL MANAGEMENT</span>
        </div>

        <button
          type="button"
          className="admin-menu-toggle"
          onClick={() => setExpanded(!expanded)}
          aria-label={expanded ? 'Thu gọn menu' : 'Mở rộng menu'}
          aria-expanded={expanded}
          title={!expanded ? 'Mở rộng menu' : undefined}
        >
          <span className="admin-nav-icon">
            <Icon name="panel" size={20} />
          </span>
          <span className="admin-nav-label">
            {expanded ? 'Thu gọn menu' : 'Mở rộng menu'}
          </span>
        </button>

        <div className="admin-menu-label">QUẢN LÝ KHÁCH SẠN</div>

        <nav
          ref={navRef}
          className="admin-nav"
          aria-label="Menu chính"
          onMouseLeave={handleNavLeave}
        >
          <span
            className="admin-nav-glide"
            aria-hidden="true"
            style={{
              transform: `translateY(${hoverIndicator.top}px)`,
              height: `${hoverIndicator.height}px`,
              opacity: hoverIndicator.opacity,
            }}
          />

          {menuItems.map(item => (
            <button
              type="button"
              key={item.id}
              className={`admin-nav-item ${activePage === item.id ? 'active' : ''}`}
              aria-current={activePage === item.id ? 'page' : undefined}
              onMouseEnter={handleItemHover}
              onClick={() => {
                onNavigate?.(item.id);
                setMobileMenuOpen(false);
              }}
              title={!expanded ? item.label : undefined}
            >
              <span className="admin-nav-icon">
                <Icon name={item.icon} />
              </span>
              <span className="admin-nav-label">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="admin-sidebar-footer">
          <button
            type="button"
            className="admin-nav-item"
            title={!expanded ? 'Trợ giúp' : undefined}
          >
            <span className="admin-nav-icon">
              <Icon name="help" />
            </span>
            <span className="admin-nav-label">Trợ giúp &amp; hỗ trợ</span>
          </button>

          <div className="admin-hotel-short" aria-hidden={expanded}>
            HMS
          </div>
          <div className="admin-hotel-card" aria-hidden={!expanded}>
            <strong>Khách sạn</strong>
            <span>Thông tin chưa được cấu hình</span>
          </div>
        </div>
      </aside>

      <div className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-left">
            <button
              type="button"
              className="admin-mobile-toggle"
              aria-label={mobileMenuOpen ? 'Đóng menu' : 'Mở menu'}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((prev) => !prev)}
            >
              <Icon name={mobileMenuOpen ? 'close' : 'menu'} size={20} />
            </button>
            <div className="admin-breadcrumb">
              {activeItem?.label || 'Quản trị'}
            </div>
          </div>

          <div className="admin-topbar-right">
            <div className="admin-search-wrap" ref={searchRef}>
              <label className="admin-search">
                <Icon name="search" size={16} />
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => {
                    setSearchText(e.target.value);
                    setSearchOpen(true);
                  }}
                  onFocus={() => setSearchOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchResults.length > 0) {
                      e.preventDefault();
                      onNavigate?.(searchResults[0].target);
                      setSearchOpen(false);
                    }
                  }}
                  placeholder="Tìm phòng, khách, đặt phòng..."
                  aria-label="Tìm kiếm"
                />
              </label>

              {searchOpen && trimmedQuery && (
                <div className="admin-search-dropdown" role="listbox">
                  {searchResults.length === 0 ? (
                    <div className="admin-search-empty">
                      Không tìm thấy kết quả phù hợp cho &ldquo;{searchText.trim()}&rdquo;
                    </div>
                  ) : (
                    searchResults.map((item) => (
                      <button
                        key={item.key}
                        type="button"
                        className="admin-search-item"
                        onClick={() => {
                          onNavigate?.(item.target);
                          setSearchOpen(false);
                        }}
                      >
                        <div>
                          <strong>{item.title}</strong>
                          <span>{item.sub}</span>
                        </div>
                        <span className="admin-search-type">{item.type}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <div className="admin-notif-wrap" ref={notifRef}>
              <button
                type="button"
                className="admin-icon-button"
                aria-label="Thông báo"
                aria-expanded={notifOpen}
                onClick={() => setNotifOpen((prev) => !prev)}
              >
                <Icon name="bell" size={19} />
                {unreadCount > 0 && (
                  <span className="admin-notify-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
                )}
              </button>

              {notifOpen && (
                <div className="admin-notif-dropdown" role="menu">
                  <div className="admin-notif-head">
                    <span>Thông báo{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        className="admin-notif-readall"
                        onClick={markAllNotifsRead}
                      >
                        Đánh dấu tất cả đã đọc
                      </button>
                    )}
                  </div>
                  {unreadNotifications.length === 0 ? (
                    <div className="admin-search-empty">Không có thông báo mới</div>
                  ) : (
                    unreadNotifications.map((item) => (
                      <div key={item.key} className="admin-notif-row">
                        <button
                          type="button"
                          className="admin-notif-item"
                          onClick={() => {
                            markNotifRead(item.key);
                            onNavigate?.(item.target);
                            setNotifOpen(false);
                          }}
                        >
                          <strong>{item.title}</strong>
                          <span>{item.sub}</span>
                        </button>
                        <button
                          type="button"
                          className="admin-notif-mark"
                          title="Đánh dấu đã đọc"
                          onClick={(e) => {
                            e.stopPropagation();
                            markNotifRead(item.key);
                          }}
                        >
                          Đã đọc
                        </button>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            <img src="/logo_hms.jpg" alt="HMS" className="admin-topbar-logo" />

            <div className="admin-user-wrap" ref={userMenuRef}>
              <button
                type="button"
                className="admin-user-btn"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
              >
                <div className="admin-avatar">{initials}</div>
                <div className="admin-user-text">
                  <strong>{displayName}</strong>
                  <small>{roleText}</small>
                </div>
                <Icon name="chevron" size={14} />
              </button>

              {userMenuOpen && (
                <div className="admin-user-dropdown" role="menu">
                  {isAuthenticated && user ? (
                    <>
                      <div className="admin-user-dropdown-head">
                        <strong>{user.full_name || 'Quản trị viên'}</strong>
                        <span>{user.email}</span>
                        <span className="admin-user-role-tag">{roleText}</span>
                      </div>
                      <button
                        type="button"
                        className="admin-user-action"
                        onClick={() => {
                          setUserMenuOpen(false);
                          navigate('/');
                        }}
                      >
                        Trang chủ
                      </button>
                      <div className="admin-user-divider" />
                      <button
                        type="button"
                        className="admin-user-action danger"
                        onClick={handleLogout}
                      >
                        Đăng xuất
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="admin-user-action"
                      onClick={() => {
                        setUserMenuOpen(false);
                        navigate('/login');
                      }}
                    >
                      Đăng nhập
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="admin-content">
          {children ??
            (activePage === 'dashboard' ? (
              <AdminDashboard onNavigate={onNavigate} />
            ) : null)}
        </main>
      </div>
    </div>
  );
}