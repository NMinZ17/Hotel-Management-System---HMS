import { useCallback, useEffect, useMemo, useState } from 'react';
import CrudPage from '../common/CrudPage.jsx';
import { StatusTag } from '../common/ui.jsx';
import { count, money, optionsOf } from '../common/utils.js';
import { roomTypeApi } from '../../../lib/api.js';

const TYPE_STATUS = {
  active: { label: 'Đang hoạt động', tone: 'success' },
  inactive: { label: 'Tạm ngưng', tone: 'neutral' },
};

const mapRoomType = (rt) => ({
  id: rt.room_type_id,
  name: rt.name ?? '',
  max_guests: Number(rt.max_guests ?? 1),
  base_price: Number(rt.base_price ?? 0),
  room_count: Number(rt.room_count ?? 0),
  active_room_count: Number(rt.active_room_count ?? 0),
  status: rt.is_active ? 'active' : 'inactive',
});

export default function RoomTypesPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadRoomTypes = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await roomTypeApi.list({ include_inactive: true, limit: 200 });
      setRows(Array.isArray(res.data) ? res.data.map(mapRoomType) : []);
    } catch (err) {
      setError(err?.message || 'Không thể tải danh sách loại phòng từ API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRoomTypes();
  }, [loadRoomTypes]);

  const handleSave = async (values, modal) => {
    const payload = {
      name: String(values.name || '').trim(),
      max_guests: Number(values.max_guests),
      base_price: Number(values.base_price),
      is_active: values.status !== 'inactive',
    };
    if (!payload.name) throw new Error('Vui lòng nhập tên loại phòng.');
    if (modal.mode === 'edit') {
      await roomTypeApi.update(modal.row.id, payload);
    } else {
      await roomTypeApi.create(payload);
    }
    await loadRoomTypes();
  };

  const handleDelete = async (row) => {
    await roomTypeApi.remove(row.id);
    await loadRoomTypes();
  };

  const config = useMemo(
    () => ({
      title: 'Loại phòng',
      subtitle: 'Quản lý hạng phòng, sức chứa tối đa và giá niêm yết mỗi đêm.',
      addLabel: 'Thêm loại phòng',
      noun: 'loại phòng',
      label: (r) => r.name,
      exportName: 'loai-phong',
      searchKeys: ['name'],
      searchPlaceholder: 'Tìm theo tên loại phòng...',
      rows,
      stats: (list) => {
        const prices = list.map((r) => r.base_price).filter(Number.isFinite);
        return [
          { label: 'Tổng loại phòng', value: list.length, note: `${count(list, (r) => r.status === 'active')} đang hoạt động` },
          { label: 'Giá thấp nhất', value: prices.length ? money(Math.min(...prices)) : '--', note: 'Mỗi đêm' },
          { label: 'Giá cao nhất', value: prices.length ? money(Math.max(...prices)) : '--', note: 'Mỗi đêm' },
          {
            label: 'Tổng số phòng',
            value: list.reduce((sum, r) => sum + r.active_room_count, 0),
            note: 'Phòng đang hoạt động',
          },
        ];
      },
      tabs: [
        { id: 'all', label: 'Tất cả', match: () => true },
        { id: 'active', label: 'Đang hoạt động', match: (r) => r.status === 'active' },
        { id: 'inactive', label: 'Tạm ngưng', match: (r) => r.status === 'inactive' },
      ],
      filters: [
        {
          id: 'status',
          all: 'Mọi trạng thái',
          options: optionsOf(TYPE_STATUS),
          get: (r) => r.status,
        },
      ],
      columns: [
        { key: 'name', label: 'Loại phòng', strong: true },
        {
          key: 'max_guests',
          label: 'Sức chứa',
          render: (r) => `${r.max_guests} khách`,
          text: (r) => String(r.max_guests),
        },
        {
          key: 'base_price',
          label: 'Giá / đêm',
          render: (r) => money(r.base_price),
          text: (r) => String(r.base_price),
        },
        {
          key: 'active_room_count',
          label: 'Số phòng hoạt động',
          render: (r) => `${r.active_room_count} / ${r.room_count}`,
          text: (r) => String(r.active_room_count),
        },
        {
          key: 'status',
          label: 'Trạng thái',
          render: (r) => <StatusTag map={TYPE_STATUS} value={r.status} />,
          text: (r) => TYPE_STATUS[r.status]?.label ?? '',
        },
      ],
      fields: [
        { name: 'name', label: 'Tên loại phòng', required: true, placeholder: 'VD: Executive Suite' },
        { name: 'max_guests', label: 'Sức chứa tối đa', type: 'number', min: 1, default: 2, required: true },
        { name: 'base_price', label: 'Giá niêm yết / đêm (VNĐ)', type: 'number', min: 0, default: 1000000, required: true },
        {
          name: 'status',
          label: 'Trạng thái',
          type: 'select',
          options: optionsOf(TYPE_STATUS),
          default: 'active',
        },
      ],
      onSave: handleSave,
      onDelete: handleDelete,
    }),
    [rows]
  );

  if (loading) return <div className="admin-dashboard"><p>Đang tải danh sách loại phòng...</p></div>;
  if (error) {
    return (
      <div className="admin-dashboard">
        <h2>Loại phòng</h2>
        <p role="alert">{error}</p>
        <button type="button" className="btn-secondary" onClick={loadRoomTypes}>Thử tải lại</button>
      </div>
    );
  }

  return <CrudPage config={config} />;
}
