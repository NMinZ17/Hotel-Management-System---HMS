
import { useEffect, useMemo, useState } from 'react';
import { housekeepingApi } from '../../../lib/api.js';
import CrudPage from '../common/CrudPage.jsx';
import { StatusTag } from '../common/ui.jsx';
import { optionsOf } from '../common/utils.js';

const HK_STATUS = {
  pending: { label: 'Chờ xử lý', tone: 'warning' },
  progress: { label: 'Đang xử lý', tone: 'info' },
  done: { label: 'Hoàn thành', tone: 'success' },
};

const HK_PRIORITY = {
  high: { label: 'Cao', tone: 'danger' },
  medium: { label: 'Trung bình', tone: 'warning' },
  low: { label: 'Thấp', tone: 'neutral' },
};

const housekeepingConfig = {
  title: 'Buồng phòng',
  subtitle: 'Phân công và theo dõi công việc dọn phòng trong ngày.',
  addLabel: 'Thêm công việc',
  noun: 'công việc',
  label: r => `${r.task} – phòng ${r.room}`,
  exportName: 'buong-phong',
  searchKeys: ['room', 'task', 'staff'],
  searchPlaceholder: 'Tìm theo phòng, công việc hoặc nhân viên',

  // Backend hiện chưa có API quản lý công việc buồng phòng.
  rows: [],

  stats: rows => {
    const count = s => rows.filter(r => r.status === s).length;
    return [
      { label: 'Chờ xử lý', value: count('pending'), note: 'Đồng bộ từ máy chủ' },
      { label: 'Đang xử lý', value: count('progress'), note: 'Đang thực hiện' },
      { label: 'Hoàn thành', value: count('done'), note: 'Đã xong' },
      {
        label: 'Ưu tiên cao',
        value: rows.filter(r => r.priority === 'high').length,
        note: 'Cần ưu tiên',
      },
    ];
  },

  tabs: [
    { id: 'all', label: 'Tất cả', match: () => true },
    { id: 'pending', label: 'Chờ xử lý', match: r => r.status === 'pending' },
    { id: 'progress', label: 'Đang xử lý', match: r => r.status === 'progress' },
    { id: 'done', label: 'Hoàn thành', match: r => r.status === 'done' },
  ],

  filters: [
    {
      id: 'staff',
      all: 'Tất cả nhân viên',
      options: [],
      get: r => r.staff,
    },
    {
      id: 'priority',
      all: 'Mọi mức ưu tiên',
      options: optionsOf(HK_PRIORITY),
      get: r => r.priority,
    },
  ],

  columns: [
    { key: 'room', label: 'Phòng', strong: true },
    { key: 'task', label: 'Công việc' },
    { key: 'staff', label: 'Nhân viên phụ trách' },
    {
      key: 'priority',
      label: 'Ưu tiên',
      render: r => (
        <StatusTag map={HK_PRIORITY} value={r.priority} />
      ),
      text: r => HK_PRIORITY[r.priority]?.label ?? '',
    },
    { key: 'time', label: 'Giờ' },
    {
      key: 'status',
      label: 'Trạng thái',
      render: r => (
        <StatusTag map={HK_STATUS} value={r.status} />
      ),
      text: r => HK_STATUS[r.status]?.label ?? '',
    },
  ],

  // Chưa có API thêm, sửa hoặc cập nhật công việc.
  fields: [],
};

const HK_STATUS_MAP = {
  PENDING: 'pending',
  IN_PROGRESS: 'progress',
  COMPLETED: 'done',
};

const HK_PRIO_MAP = {
  HIGH: 'high',
  MEDIUM: 'medium',
  LOW: 'low',
};

export default function HousekeepingPage() {
  const [rows, setRows] = useState([]);

  useEffect(() => {
    let active = true;
    housekeepingApi
      .list()
      .then((res) => {
        if (!active || !Array.isArray(res?.data)) return;
        setRows(
          res.data.map((t) => ({
            id: t.task_id,
            room: t.room_number || `Phòng ${t.room_id ?? '--'}`,
            task: t.task_type || t.note || 'Dọn phòng',
            staff: t.assignee_name || (t.assigned_to ? `NV #${t.assigned_to}` : 'Chưa phân công'),
            priority: HK_PRIO_MAP[String(t.priority || '').toUpperCase()] || 'medium',
            time: String(t.created_at || '--').slice(0, 16).replace('T', ' '),
            status: HK_STATUS_MAP[String(t.status || '').toUpperCase()] || 'pending',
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

  const config = useMemo(() => ({ ...housekeepingConfig, rows }), [rows]);
  return <CrudPage config={config} />;
}

