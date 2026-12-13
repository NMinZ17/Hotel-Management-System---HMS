import { useEffect, useMemo, useState } from 'react';
import { roomApi } from '../../../lib/api';
import Reveal from '../../../components/common/Reveal';
import StaffPageHead from '../common/StaffPageHead';
import StaffDataTable from '../common/StaffDataTable';
import StaffStatusTag from '../common/StaffStatusTag';
import { getSeparatedRoomStatuses } from '../common/staffHelpers';


export default function StaffRoomsPage() {
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [keyword, setKeyword] = useState('');
  const [floor, setFloor] = useState('ALL');
  const [hkFilter, setHkFilter] = useState('ALL');
  const [usageFilter, setUsageFilter] = useState('ALL');

  useEffect(() => {
    let active = true;

    roomApi
      .getAll()
      .then((res) => {
        const data = res?.data ?? res;
        const list = Array.isArray(data) ? data : data?.items ?? [];
        if (active) setRooms(list);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Không tải được danh sách phòng.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const floors = [...new Set(rooms.map((room) => room.floor).filter((v) => v != null))];

  const filteredRooms = useMemo(
    () =>
      rooms.filter((room) => {
        const { housekeepingStatus, usageStatus } = getSeparatedRoomStatuses(room);
        const matchesKeyword = String(room.room_number || '')
          .toLowerCase()
          .includes(keyword.trim().toLowerCase());
        const matchesFloor = floor === 'ALL' || String(room.floor) === floor;
        const matchesHk = hkFilter === 'ALL' || housekeepingStatus === hkFilter;
        const matchesUsage = usageFilter === 'ALL' || usageStatus === usageFilter;
        return matchesKeyword && matchesFloor && matchesHk && matchesUsage;
      }),
    [rooms, keyword, floor, hkFilter, usageFilter]
  );

  const columns = [
    { key: 'room_number', label: 'Số phòng', render: (room) => <strong>{room.room_number}</strong> },
    { key: 'floor', label: 'Tầng' },
    {
      key: 'room_type',
      label: 'Loại phòng',
      render: (room) => room.room_type?.name || 'Chưa có thông tin',
    },
    {
      key: 'max_guests',
      label: 'Sức chứa',
      render: (room) => room.room_type?.max_guests ?? '-',
    },
    {
      key: 'base_price',
      label: 'Giá cơ bản',
      render: (room) =>
        room.room_type?.base_price != null
          ? `${Number(room.room_type.base_price).toLocaleString('vi-VN')} ₫`
          : '-',
    },
    {
      key: 'housekeeping_status',
      label: 'Vệ sinh (CLEAN / DIRTY / CLEANING)',
      render: (room) => {
        const { housekeepingStatus } = getSeparatedRoomStatuses(room);
        return <StaffStatusTag status={housekeepingStatus} />;
      },
    },
    {
      key: 'usage_status',
      label: 'Sử dụng / Bảo trì (AVAILABLE / BLOCKED)',
      render: (room) => {
        const { usageStatus, maintenanceStatus } = getSeparatedRoomStatuses(room);
        return (
          <div>
            <StaffStatusTag status={usageStatus} />
            <div className="staff-submeta">
              Bảo trì: <StaffStatusTag status={maintenanceStatus} />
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
          title="Danh sách phòng"
          description="Tra cứu phòng với 2 nhóm trạng thái tách biệt: vệ sinh và sử dụng/bảo trì."
        />
      </Reveal>

      <div className="staff-toolbar">
        <input
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="Tìm số phòng..."
        />

        <select value={floor} onChange={(e) => setFloor(e.target.value)}>
          <option value="ALL">Tất cả tầng</option>
          {floors.map((value) => (
            <option key={value} value={value}>
              Tầng {value}
            </option>
          ))}
        </select>

        <select value={hkFilter} onChange={(e) => setHkFilter(e.target.value)}>
          <option value="ALL">Mọi trạng thái vệ sinh</option>
          <option value="CLEAN">CLEAN · Đã dọn</option>
          <option value="DIRTY">DIRTY · Chưa dọn</option>
          <option value="CLEANING">CLEANING · Đang dọn</option>
          <option value="INSPECTED">INSPECTED · Đã kiểm tra</option>
        </select>

        <select value={usageFilter} onChange={(e) => setUsageFilter(e.target.value)}>
          <option value="ALL">Mọi trạng thái sử dụng</option>
          <option value="AVAILABLE">AVAILABLE · Sẵn sàng</option>
          <option value="BLOCKED">BLOCKED · Khóa bảo trì</option>
        </select>
      </div>

      <StaffDataTable
        columns={columns}
        data={filteredRooms}
        loading={loading}
        error={error}
        rowKey="room_id"
        emptyText="Không tìm thấy phòng phù hợp."
      />
    </div>
  );
}

// HMS-W4-THU: separated housekeeping vs availability/maintenance room statuses
