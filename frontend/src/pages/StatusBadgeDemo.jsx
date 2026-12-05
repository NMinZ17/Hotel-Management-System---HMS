
import { useState } from 'react';

import StatusBadge from '../components/common/StatusBadge';
import DataTable from '../components/common/DataTable';
import FormField from '../components/common/FormField';
import FilterBar from '../components/common/FilterBar';
import Notification from '../components/common/Notification';

function StatusBadgeDemo() {
  const [filters, setFilters] = useState({
    roomNumber: '',
    roomType: '',
    status: '',
    checkIn: '',
  });

  const [roomNumber, setRoomNumber] = useState('');
  const [roomError, setRoomError] = useState('');

  const [notifications, setNotifications] = useState([
    { id: 1, type: 'success', message: 'Lưu thông tin phòng thành công!' },
    { id: 2, type: 'error', message: 'Không thể tải danh sách phòng.' },
    { id: 3, type: 'warning', message: 'Vui lòng kiểm tra thông tin.' },
    { id: 4, type: 'info', message: 'Đang xử lý yêu cầu.' },
  ]);

  const filterConfig = [
    {
      key: 'roomNumber',
      label: 'Số phòng',
      type: 'text',
      placeholder: 'Nhập số phòng',
    },
    {
      key: 'roomType',
      label: 'Loại phòng',
      type: 'select',
      placeholder: 'Tất cả loại phòng',
      options: [
        { label: 'Standard', value: 'STANDARD' },
        { label: 'Deluxe', value: 'DELUXE' },
        { label: 'Suite', value: 'SUITE' },
      ],
    },
    {
      key: 'status',
      label: 'Trạng thái',
      type: 'select',
      placeholder: 'Tất cả trạng thái',
      options: [
        { label: 'Sạch', value: 'CLEAN' },
        { label: 'Chưa dọn', value: 'DIRTY' },
        { label: 'Đang dọn', value: 'CLEANING' },
      ],
    },
    {
      key: 'checkIn',
      label: 'Ngày nhận phòng',
      type: 'date',
    },
  ];

  const roomColumns = [
    { key: 'roomNumber', label: 'Số phòng' },
    { key: 'roomType', label: 'Loại phòng' },
    {
      key: 'status',
      label: 'Trạng thái',
      render: (value) => <StatusBadge status={value} />,
    },
  ];

  const roomData = [
    { id: 1, roomNumber: '101', roomType: 'Standard', status: 'CLEAN' },
    { id: 2, roomNumber: '102', roomType: 'Deluxe', status: 'DIRTY' },
    { id: 3, roomNumber: '201', roomType: 'Suite', status: 'CLEANING' },
    { id: 4, roomNumber: '202', roomType: 'Deluxe', status: 'AVAILABLE' },
  ];

  const handleFilterChange = (key, value) => {
    setFilters((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const handleReset = () => {
    setFilters({
      roomNumber: '',
      roomType: '',
      status: '',
      checkIn: '',
    });
  };

  const handleClose = (id) => {
    setNotifications((previous) =>
      previous.filter((item) => item.id !== id)
    );
  };

  const handleRoomChange = (value) => {
    setRoomNumber(value);
    setRoomError('');
  };

  const handleRoomSubmit = (event) => {
    event.preventDefault();

    if (!roomNumber.trim()) {
      setRoomError('Vui lòng nhập số phòng.');
      return;
    }

    setNotifications((previous) => [
      ...previous,
      {
        id: Date.now(),
        type: 'success',
        message: `Đã nhập số phòng ${roomNumber}.`,
      },
    ]);

    setRoomNumber('');
  };

  return (
    <div style={{ padding: '24px' }}>
      <h1>Kiểm thử 5 component dùng chung</h1>

      <hr />
      <h2>1. StatusBadge</h2>
      <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
        <StatusBadge status="CONFIRMED" />
        <StatusBadge status="PENDING" />
        <StatusBadge status="CANCELLED" />
        <StatusBadge status="CLEAN" />
        <StatusBadge status="DIRTY" />
        <StatusBadge status="CLEANING" />
        <StatusBadge status="AVAILABLE" />
        <StatusBadge status="BLOCKED" />
      </div>

      <hr />
      <h2>2. DataTable</h2>
      <DataTable columns={roomColumns} data={roomData} />

      <hr />
      <h2>3. FormField</h2>
      <form onSubmit={handleRoomSubmit} style={{ maxWidth: '400px' }}>
        <FormField
          id="roomNumber"
          name="roomNumber"
          label="Số phòng"
          value={roomNumber}
          onChange={handleRoomChange}
          placeholder="Nhập số phòng"
          required
          error={roomError}
        />
        <button type="submit" style={{ marginTop: '12px' }}>
          Kiểm thử FormField
        </button>
      </form>

      <hr />
      <h2>4. FilterBar</h2>
      <FilterBar
        filters={filterConfig}
        values={filters}
        onChange={handleFilterChange}
        onReset={handleReset}
      />

      <h3>Giá trị bộ lọc hiện tại:</h3>
      <pre>{JSON.stringify(filters, null, 2)}</pre>

      <hr />
      <h2>5. Notification</h2>
      {notifications.map((item) => (
        <Notification
          key={item.id}
          type={item.type}
          message={item.message}
          onClose={() => handleClose(item.id)}
        />
      ))}
    </div>
  );
}

export default StatusBadgeDemo;
