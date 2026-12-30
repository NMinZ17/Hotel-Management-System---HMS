import { useCallback, useEffect, useMemo, useState } from 'react';
import CrudPage from '../common/CrudPage.jsx';
import { StatusTag } from '../common/ui.jsx';
import { count, money, optionsOf } from '../common/utils.js';
import { roomApi, roomTypeApi } from '../../../lib/api.js';

const ROOM_STATUS = {
  available: { label: 'Sẵn sàng', tone: 'success' },
  cleaning: { label: 'Cần dọn / Bẩn', tone: 'warning' },
  out: { label: 'Bảo trì / Ngừng phục vụ', tone: 'danger' },
};

const HK_OPTIONS = [
  { value: 'CLEAN', label: 'CLEAN (Sạch)' },
  { value: 'INSPECTED', label: 'INSPECTED (Đã kiểm tra)' },
  { value: 'DIRTY', label: 'DIRTY (Bẩn)' },
  { value: 'OUT_OF_SERVICE', label: 'OUT_OF_SERVICE (Ngừng phục vụ)' },
];

const MT_OPTIONS = [
  { value: 'OK', label: 'OK (Bình thường)' },
  { value: 'MINOR_ISSUE', label: 'MINOR_ISSUE (Lỗi nhẹ)' },
  { value: 'OUT_OF_ORDER', label: 'OUT_OF_ORDER (Hỏng / Khóa phòng)' },
];

const mapRoom = (room) => {
  const hk = String(room.housekeeping_status ?? 'CLEAN').toUpperCase();
  const mt = String(room.maintenance_status ?? 'OK').toUpperCase();

  let status = 'available';
  if ((mt && mt !== 'OK') || hk === 'OUT_OF_SERVICE') {
    status = 'out';
  } else if (hk === 'DIRTY') {
    status = 'cleaning';
  }

  return {
    id: room.room_id,
    room_number: room.room_number ?? '',
    number: room.room_number ?? '',
    room_type_id: String(room.room_type_id ?? room.room_type?.room_type_id ?? ''),
    type: room.room_type?.name ?? '',
    floor: room.floor ?? 1,
    price: Number(room.room_type?.base_price ?? 0),
    housekeeping_status: hk,
    maintenance_status: mt,
    status,
  };
};

export default function RoomsPage() {
  const [rows, setRows] = useState([]);
  const [roomTypes, setRoomTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [roomsRes, typesRes] = await Promise.all([
        roomApi.getAll({ limit: 200 }),
        roomTypeApi.list({ limit: 200 }),
      ]);
      const mapped = Array.isArray(roomsRes.data) ? roomsRes.data.map(mapRoom) : [];
      setRows(mapped);
      setRoomTypes(Array.isArray(typesRes.data) ? typesRes.data : []);
    } catch (err) {
      setError(err?.message || 'Không thể tải danh sách phòng.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const typeOptions = useMemo(
    () =>
      roomTypes.map((rt) => ({
        value: String(rt.room_type_id),
        label: `${rt.name} (${money(Number(rt.base_price || 0))})`,
      })),
    [roomTypes]
  );

  const typeFilterOptions = useMemo(
    () => [...new Set(rows.map((r) => r.type).filter(Boolean))].map((t) => ({ value: t, label: t })),
    [rows]
  );

  const floorFilterOptions = useMemo(
    () =>
      [...new Set(rows.map((r) => String(r.floor)).filter(Boolean))]
        .sort((a, b) => Number(a) - Number(b))
        .map((f) => ({ value: f, label: `Tầng ${f}` })),
    [rows]
  );

  const handleSave = async (values, modal) => {
    const payload = {
      room_number: String(values.room_number || '').trim(),
      room_type_id: Number(values.room_type_id),
      floor: Number(values.floor),
      housekeeping_status: values.housekeeping_status || 'CLEAN',
      maintenance_status: values.maintenance_status || 'OK',
    };
    if (!payload.room_number) {
      throw new Error('Vui lòng nhập số phòng.');
    }
    if (!Number.isFinite(payload.room_type_id) || payload.room_type_id <= 0) {
      throw new Error('Vui lòng chọn loại phòng hợp lệ.');
    }
    if (modal.mode === 'edit') {
      await roomApi.update(modal.row.id, payload);
    } else {
      await roomApi.create(payload);
    }
    await loadData();
  };

  const handleDelete = async (row) => {
    await roomApi.remove(row.id);
    await loadData();
  };

  const config = useMemo(
    () => ({
      title: 'Quản lý phòng',
      subtitle: 'Thêm, cập nhật thông tin, loại phòng và trạng thái vận hành phòng.',
      addLabel: 'Thêm phòng',
      noun: 'phòng',
      label: (r) => `Phòng ${r.number}`,
      exportName: 'danh-sach-phong',
      searchKeys: ['number', 'type'],
      searchPlaceholder: 'Tìm theo số phòng hoặc loại phòng...',
      rows,
      stats: (list) => [
        { label: 'Tổng số phòng', value: list.length, note: 'Đang hoạt động' },
        { label: 'Sẵn sàng', value: count(list, (r) => r.status === 'available'), note: 'CLEAN / INSPECTED' },
        { label: 'Cần dọn', value: count(list, (r) => r.status === 'cleaning'), note: 'Trạng thái DIRTY' },
        { label: 'Bảo trì / Ngừng', value: count(list, (r) => r.status === 'out'), note: 'Cần kỹ thuật xử lý' },
      ],
      tabs: [
        { id: 'all', label: 'Tất cả', match: () => true },
        { id: 'available', label: 'Sẵn sàng', match: (r) => r.status === 'available' },
        { id: 'cleaning', label: 'Cần dọn', match: (r) => r.status === 'cleaning' },
        { id: 'out', label: 'Bảo trì / Ngừng', match: (r) => r.status === 'out' },
      ],
      filters: [
        { id: 'type', all: 'Tất cả loại phòng', options: typeFilterOptions, get: (r) => r.type },
        { id: 'floor', all: 'Mọi tầng', options: floorFilterOptions, get: (r) => String(r.floor) },
        { id: 'status', all: 'Mọi trạng thái', options: optionsOf(ROOM_STATUS), get: (r) => r.status },
      ],
      columns: [
        { key: 'number', label: 'Số phòng', strong: true },
        { key: 'type', label: 'Loại phòng' },
        {
          key: 'floor',
          label: 'Tầng',
          render: (r) => (r.floor != null ? `Tầng ${r.floor}` : '—'),
          text: (r) => String(r.floor ?? ''),
        },
        {
          key: 'price',
          label: 'Giá / đêm',
          render: (r) => money(r.price),
          text: (r) => String(r.price ?? ''),
        },
        {
          key: 'housekeeping_status',
          label: 'Buồng phòng',
        },
        {
          key: 'maintenance_status',
          label: 'Bảo trì',
        },
        {
          key: 'status',
          label: 'Tổng trạng thái',
          render: (r) => <StatusTag map={ROOM_STATUS} value={r.status} />,
          text: (r) => ROOM_STATUS[r.status]?.label ?? '',
        },
      ],
      fields: [
        { name: 'room_number', label: 'Số phòng', required: true, placeholder: 'VD: 401' },
        {
          name: 'room_type_id',
          label: 'Loại phòng',
          type: 'select',
          options: typeOptions.length ? typeOptions : [{ value: '', label: 'Chưa có loại phòng' }],
          required: true,
        },
        { name: 'floor', label: 'Tầng', type: 'number', min: 0, default: 1, required: true },
        {
          name: 'housekeeping_status',
          label: 'Trạng thái buồng phòng',
          type: 'select',
          options: HK_OPTIONS,
          default: 'CLEAN',
        },
        {
          name: 'maintenance_status',
          label: 'Trạng thái bảo trì',
          type: 'select',
          options: MT_OPTIONS,
          default: 'OK',
        },
      ],
      onSave: handleSave,
      onDelete: handleDelete,
    }),
    [rows, typeOptions, typeFilterOptions, floorFilterOptions]
  );

  if (loading) return <div className="admin-dashboard"><p>Đang tải danh sách phòng...</p></div>;
  if (error) {
    return (
      <div className="admin-dashboard">
        <h2>Quản lý phòng</h2>
        <p role="alert">{error}</p>
        <button type="button" className="btn-secondary" onClick={loadData}>Thử lại</button>
      </div>
    );
  }

  return <CrudPage config={config} />;
}
