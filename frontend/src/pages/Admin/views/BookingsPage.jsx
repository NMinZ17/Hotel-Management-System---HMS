
import { useEffect, useMemo, useState } from 'react';
import { receptionApi } from '../../../lib/api.js';
import CrudPage from '../common/CrudPage.jsx';
import { StatusTag } from '../common/ui.jsx';
import { fmtDate, money, optionsOf } from '../common/utils.js';

const BOOKING_STATUS = {
  pending: { label: 'Chờ xác nhận', tone: 'warning' },
  confirmed: { label: 'Đã xác nhận', tone: 'success' },
  checkedin: { label: 'Đang lưu trú', tone: 'info' },
  checkedout: { label: 'Đã trả phòng', tone: 'neutral' },
  cancelled: { label: 'Đã hủy', tone: 'danger' },
};

const BOOKING_SOURCES = ['Website', 'Booking.com', 'Agoda', 'Trực tiếp'];

const bookingsConfig = {
  title: 'Đặt phòng',
  subtitle: 'Theo dõi đặt phòng, nhận phòng và trả phòng.',
  addLabel: 'Tạo đặt phòng',
  noun: 'đặt phòng',
  label: r => r.code,
  exportName: 'dat-phong',
  searchKeys: ['code', 'guest', 'room'],
  searchPlaceholder: 'Tìm theo mã, tên khách hoặc số phòng',

  // Backend hiện chưa có API đặt phòng.
  rows: [],

  stats: rows => {
    const count = s => rows.filter(r => r.status === s).length;
    return [
      { label: 'Tổng đặt phòng', value: rows.length, note: 'Đồng bộ từ máy chủ' },
      { label: 'Đang lưu trú', value: count('checkedin'), note: 'Khách đang ở' },
      { label: 'Chờ xác nhận', value: count('pending'), note: 'Cần xử lý' },
      { label: 'Đã hủy', value: count('cancelled'), note: 'Đơn đã hủy' },
    ];
  },

  tabs: [
    { id: 'all', label: 'Tất cả', match: () => true },
    { id: 'pending', label: 'Chờ xác nhận', match: r => r.status === 'pending' },
    { id: 'confirmed', label: 'Đã xác nhận', match: r => r.status === 'confirmed' },
    { id: 'checkedin', label: 'Đang lưu trú', match: r => r.status === 'checkedin' },
    { id: 'cancelled', label: 'Đã hủy', match: r => r.status === 'cancelled' },
  ],

  filters: [
    {
      id: 'source',
      all: 'Tất cả nguồn',
      options: BOOKING_SOURCES,
      get: r => r.source,
    },
    {
      id: 'status',
      all: 'Tất cả trạng thái',
      options: optionsOf(BOOKING_STATUS),
      get: r => r.status,
    },
  ],

  columns: [
    { key: 'code', label: 'Mã đặt phòng', strong: true },
    { key: 'guest', label: 'Khách' },
    { key: 'room', label: 'Phòng' },
    {
      key: 'checkIn',
      label: 'Nhận phòng',
      render: r => fmtDate(r.checkIn),
      text: r => fmtDate(r.checkIn),
    },
    {
      key: 'checkOut',
      label: 'Trả phòng',
      render: r => fmtDate(r.checkOut),
      text: r => fmtDate(r.checkOut),
    },
    { key: 'source', label: 'Nguồn' },
    {
      key: 'total',
      label: 'Tổng tiền',
      render: r => money(r.total),
      text: r => r.total,
    },
    {
      key: 'status',
      label: 'Trạng thái',
      render: r => (
        <StatusTag map={BOOKING_STATUS} value={r.status} />
      ),
      text: r => BOOKING_STATUS[r.status]?.label ?? '',
    },
  ],

  // Chưa có API tạo, sửa hoặc cập nhật trạng thái đặt phòng.
  fields: [],
};

const STATUS_MAP = {
  PENDING: 'pending',
  CONFIRMED: 'confirmed',
  CHECKED_IN: 'checkedin',
  CHECKED_OUT: 'checkedout',
  CANCELLED: 'cancelled',
};

export default function BookingsPage() {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    let active = true;
    receptionApi
      .searchReservations()
      .then((res) => {
        if (!active || !Array.isArray(res?.data)) return;
        setRows(
          res.data.map((r) => ({
            id: r.reservation_id,
            code: r.reservation_code || `#${r.reservation_id}`,
            guest: r.guest_name || r.guest?.full_name || `Khách #${r.guest_id ?? '--'}`,
            room: r.room_number || r.rooms?.map((rm) => rm.room_number).join(', ') || '--',
            checkIn: r.check_in_date,
            checkOut: r.check_out_date,
            source: r.source || 'Trực tiếp',
            total: Number(r.total_amount ?? 0),
            status: STATUS_MAP[String(r.status || '').toUpperCase()] || 'confirmed',
          }))
        );
      })
      .catch(() => {
        if (active) setRows([]);
      });
    return () => {
      active = false;
    };
  }, []);

  const config = useMemo(() => ({ ...bookingsConfig, rows }), [rows]);
  return <CrudPage config={config} />;
}

