import { useCallback, useEffect, useMemo, useState } from 'react';
import CrudPage from '../common/CrudPage.jsx';
import { StatusTag } from '../common/ui.jsx';
import { count } from '../common/utils.js';
import { amenityApi } from '../../../lib/api.js';

const USAGE_STATUS = {
  assigned: { label: 'Đã gắn phòng', tone: 'success' },
  unused: { label: 'Chưa gắn phòng', tone: 'neutral' },
};

const mapAmenity = (a) => {
  const roomCount = Number(a.room_count ?? 0);
  return {
    id: a.amenity_id,
    name: a.name ?? '',
    room_count: roomCount,
    status: roomCount > 0 ? 'assigned' : 'unused',
  };
};

export default function AmenitiesPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAmenities = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const res = await amenityApi.list({ limit: 200 });
      setRows(Array.isArray(res.data) ? res.data.map(mapAmenity) : []);
    } catch (err) {
      setError(err?.message || 'Không thể tải danh sách tiện nghi.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAmenities();
  }, [loadAmenities]);

  const handleSave = async (values, modal) => {
    const name = String(values.name || '').trim();
    if (!name) throw new Error('Vui lòng nhập tên tiện nghi.');
    if (modal.mode === 'edit') {
      await amenityApi.update(modal.row.id, { name });
    } else {
      await amenityApi.create({ name });
    }
    await loadAmenities();
  };

  const handleDelete = async (row) => {
    await amenityApi.remove(row.id);
    await loadAmenities();
  };

  const config = useMemo(
    () => ({
      title: 'Tiện nghi',
      subtitle: 'Quản lý danh mục tiện nghi phòng từ bảng amenity trong PostgreSQL.',
      addLabel: 'Thêm tiện nghi',
      noun: 'tiện nghi',
      label: (r) => r.name,
      exportName: 'tien-nghi',
      searchKeys: ['name'],
      searchPlaceholder: 'Tìm theo tên tiện nghi...',
      rows,
      stats: (list) => [
        { label: 'Tổng tiện nghi', value: list.length, note: 'Trong danh mục' },
        { label: 'Đã gắn cho phòng', value: count(list, (r) => r.room_count > 0), note: 'Đang sử dụng' },
        { label: 'Chưa gắn phòng', value: count(list, (r) => r.room_count === 0), note: 'Có thể gán thêm' },
        {
          label: 'Tổng lượt gắn',
          value: list.reduce((sum, r) => sum + r.room_count, 0),
          note: 'Liên kết room_amenity',
        },
      ],
      tabs: [
        { id: 'all', label: 'Tất cả', match: () => true },
        { id: 'assigned', label: 'Đã gắn phòng', match: (r) => r.room_count > 0 },
        { id: 'unused', label: 'Chưa gắn phòng', match: (r) => r.room_count === 0 },
      ],
      filters: [],
      columns: [
        { key: 'id', label: 'Mã', render: (r) => `#${r.id}`, text: (r) => String(r.id) },
        { key: 'name', label: 'Tên tiện nghi', strong: true },
        {
          key: 'room_count',
          label: 'Số phòng sử dụng',
          render: (r) => `${r.room_count} phòng`,
          text: (r) => String(r.room_count),
        },
        {
          key: 'status',
          label: 'Tình trạng',
          render: (r) => <StatusTag map={USAGE_STATUS} value={r.status} />,
          text: (r) => USAGE_STATUS[r.status]?.label ?? '',
        },
      ],
      fields: [
        { name: 'name', label: 'Tên tiện nghi', required: true, full: true, placeholder: 'VD: Bồn tắm nằm, Máy pha cà phê...' },
      ],
      onSave: handleSave,
      onDelete: handleDelete,
    }),
    [rows]
  );

  if (loading) return <div className="admin-dashboard"><p>Đang tải danh sách tiện nghi...</p></div>;
  if (error) {
    return (
      <div className="admin-dashboard">
        <h2>Tiện nghi</h2>
        <p role="alert">{error}</p>
        <button type="button" className="btn-secondary" onClick={loadAmenities}>Thử lại</button>
      </div>
    );
  }

  return <CrudPage config={config} />;
}
