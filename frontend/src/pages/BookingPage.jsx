import { useState } from 'react';
import { Link } from 'react-router-dom';
import { roomApi, reservationApi } from '../lib/api';

export default function BookingPage() {
  // Bộ lọc tìm phòng
  const [searchParams, setSearchParams] = useState({
    check_in: '',
    check_out: '',
    room_type: '',
  });

  const [rooms, setRooms] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [searchError, setSearchError] = useState('');

  // State đặt phòng 
  const [bookingLines, setBookingLines] = useState([]); // Danh sách các phòng đã chọn
  const [companionGuestIds, setCompanionGuestIds] = useState('');
  const [discountCode, setDiscountCode] = useState('');
  const [note, setNote] = useState('');

  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [confirmationData, setConfirmationData] = useState(null);

  const validateDates = (checkIn, checkOut) => {
    if (!checkIn || !checkOut) {
      return 'Vui lòng chọn đầy đủ ngày nhận phòng và ngày trả phòng.';
    }
    const today = new Date().toISOString().split('T')[0];
    if (checkIn < today) {
      return 'Ngày nhận phòng không được nhỏ hơn ngày hiện tại.';
    }
    if (checkOut <= checkIn) {
      return 'Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.';
    }
    return '';
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    if (loadingRooms) return;

    setSearchError('');
    setBookingError('');
    setConfirmationData(null);
    setBookingLines([]);

    const dateErr = validateDates(searchParams.check_in, searchParams.check_out);
    if (dateErr) {
      setSearchError(dateErr);
      return;
    }

    setLoadingRooms(true);
    try {
      const query = {
        check_in: searchParams.check_in,
        check_out: searchParams.check_out,
      };
      if (searchParams.room_type) {
        query.room_type = searchParams.room_type;
      }

      const res = await roomApi.searchAvailable(query);
      const list = Array.isArray(res.data) ? res.data : res.data?.items || [];
      setRooms(list);
      setHasSearched(true);
    } catch (err) {
      setSearchError(err.message || 'Không thể tải danh sách phòng trống.');
      setRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  };

  const handleAddRoomLine = (item) => {
    setBookingError('');
    setConfirmationData(null);

    const typeId = item.room_type?.room_type_id;
    // Đếm xem đã chọn bao nhiêu phòng loại này rồi để không vượt quá available_rooms
    const pickedCount = bookingLines.filter((l) => l.room_type_id === typeId).length;
    if (pickedCount >= item.available_rooms) {
      setBookingError(`Loại phòng "${item.room_type?.name}" chỉ còn ${item.available_rooms} phòng trống.`);
      return;
    }

    setBookingLines((prev) => [
      ...prev,
      {
        key: `${typeId}-${Date.now()}-${Math.random()}`,
        room_type_id: typeId,
        room_type_name: item.room_type?.name || `Loại #${typeId}`,
        max_guests: item.room_type?.max_guests ?? null,
        check_in: searchParams.check_in,
        check_out: searchParams.check_out,
        nights: item.nights || diffDays(searchParams.check_in, searchParams.check_out),
        nightly_price: Number(item.nightly_price ?? item.room_type?.base_price ?? 0),
        adults: Math.max(1, Number(searchParams.guests) || 1),
        children: 0,
      },
    ]);
  };

  const handleUpdateLine = (key, field, value) => {
    setBookingLines((prev) =>
      prev.map((line) => (line.key === key ? { ...line, [field]: Number(value) } : line))
    );
  };

  const handleRemoveLine = (key) => {
    setBookingLines((prev) => prev.filter((line) => line.key !== key));
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    if (submittingBooking || bookingLines.length === 0) return;

    setBookingError('');

    for (let i = 0; i < bookingLines.length; i += 1) {
      const line = bookingLines[i];
      const dateErr = validateDates(line.check_in, line.check_out);
      if (dateErr) {
        setBookingError(`Phòng #${i + 1} (${line.room_type_name}): ${dateErr}`);
        return;
      }

      if (!Number.isInteger(line.adults) || line.adults < 1) {
        setBookingError(`Phòng #${i + 1} (${line.room_type_name}): Số người lớn phải từ 1 trở lên.`);
        return;
      }
      if (!Number.isInteger(line.children) || line.children < 0) {
        setBookingError(`Phòng #${i + 1} (${line.room_type_name}): Số trẻ em không được âm.`);
        return;
      }
      if (line.max_guests != null && line.adults + line.children > line.max_guests) {
        setBookingError(`Phòng #${i + 1} (${line.room_type_name}): Loại phòng này chứa tối đa ${line.max_guests} khách.`);
        return;
      }
    }

    const rawCompanionTokens = companionGuestIds
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const companionIds = [];
    for (const token of rawCompanionTokens) {
      const parsed = Number(token);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        setBookingError('Mã khách đi cùng (companion_guest_ids) phải là các số nguyên dương.');
        return;
      }
      companionIds.push(parsed);
    }

    const payload = {
      rooms: bookingLines.map((line) => ({
        room_type_id: line.room_type_id,
        check_in: line.check_in,
        check_out: line.check_out,
        adults: line.adults,
        children: line.children,
      })),
      ...(companionIds.length > 0 ? { companion_guest_ids: companionIds } : {}),
      ...(bookingForm.discount_code.trim() ? { discount_code: bookingForm.discount_code.trim() } : {}),
      ...(note.trim() ? { note: bookingForm.note.trim() } : {}),
    };

    setSubmittingBooking(true);
    try {
      const res = await reservationApi.create(payload);
      setConfirmationData(res.data);
      const bookedCounts = new Map();
      bookingLines.forEach((line) => {
        bookedCounts.set(line.room_type_id, (bookedCounts.get(line.room_type_id) || 0) + 1);
      });
      setAvailabilityItems((prev) =>
        prev
          .map((item) => {
            const used = bookedCounts.get(item.room_type.room_type_id) || 0;
            return used > 0 ? { ...item, available_rooms: item.available_rooms - used } : item;
          })
          .filter((item) => item.available_rooms > 0)
      );
    } catch (err) {
      // Hiển thị rõ lỗi hết phòng (409), lỗi ngày sai (400/422) hoặc chưa đăng nhập (401)
      setBookingError(err.message || 'Đặt phòng thất bại. Vui lòng thử lại.');
    } finally {
      setSubmittingBooking(false);
    }
  };

  return (
    <div style={{ maxWidth: 960, margin: '24px auto', padding: '0 16px' }}>
      <h1>Tìm kiếm & Đặt phòng</h1>

      {/* 1. Form tìm phòng */}
      <form
        onSubmit={handleSearch}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 12,
          padding: 16,
          backgroundColor: '#f8f9fa',
          border: '1px solid #ddd',
          borderRadius: 8,
          marginBottom: 20,
        }}
      >
        <div>
          <label htmlFor="check_in" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
            Ngày nhận phòng <span style={{ color: 'red' }}>*</span>
          </label>
          <input
            id="check_in"
            type="date"
            value={searchParams.check_in}
            onChange={(e) => setSearchParams((p) => ({ ...p, check_in: e.target.value }))}
            disabled={loadingRooms}
            style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
          />
        </div>

        <div>
          <label htmlFor="check_out" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
            Ngày trả phòng <span style={{ color: 'red' }}>*</span>
          </label>
          <input
            id="check_out"
            type="date"
            value={searchParams.check_out}
            onChange={(e) => setSearchParams((p) => ({ ...p, check_out: e.target.value }))}
            disabled={loadingRooms}
            style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
          />
        </div>

        <div>
          <label htmlFor="room_type" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
            Loại phòng
          </label>
          <select
            id="room_type"
            value={searchParams.room_type}
            onChange={(e) => setSearchParams((p) => ({ ...p, room_type: e.target.value }))}
            disabled={loadingRooms}
            style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
          >
            <option value="">Tất cả loại phòng</option>
            <option value="standard">Phòng Tiêu chuẩn (Standard)</option>
            <option value="deluxe">Phòng Cao cấp (Deluxe)</option>
            <option value="suite">Phòng Suite</option>
          </select>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end' }}>
          <button
            type="submit"
            disabled={loadingRooms}
            style={{
              width: '100%',
              padding: 9,
              backgroundColor: loadingRooms ? '#90caf9' : '#1976d2',
              color: '#fff',
              border: 'none',
              borderRadius: 6,
              fontWeight: 600,
              cursor: loadingRooms ? 'not-allowed' : 'pointer',
            }}
          >
            {loadingRooms ? 'Đang tìm...' : 'Tìm phòng'}
          </button>
        </div>
      </form>

      {/* Thông báo lỗi tìm kiếm */}
      {searchError && (
        <div role="alert" style={{ padding: 12, marginBottom: 16, background: '#ffebee', color: '#c62828', borderRadius: 6 }}>
          <strong>Lỗi tìm kiếm:</strong> {searchError}
        </div>
      )}

      {/* Phiếu xác nhận đặt phòng từ API */}
      {confirmationData && (
        <div
          role="status"
          style={{
            padding: 16,
            marginBottom: 20,
            backgroundColor: '#e8f5e9',
            border: '1px solid #81c784',
            borderRadius: 8,
          }}
        >
          <h2 style={{ marginTop: 0, color: '#2e7d32' }}>Xác nhận đặt phòng thành công</h2>
          <p>
            <strong>Mã đơn đặt phòng:</strong> #{confirmationData.id || confirmationData.reservation_code}
          </p>
          <p>
            <strong>Phòng:</strong> {confirmationData.room_number || confirmationData.room?.room_number || confirmationData.room_id}
          </p>
          <p>
            <strong>Thời gian lưu trú:</strong> {confirmationData.check_in} đến {confirmationData.check_out}
          </p>
          <p>
            <strong>Trạng thái đơn:</strong> {confirmationData.status}
          </p>
          {confirmationData.total_amount !== undefined && (
            <p>
              <strong>Tổng tiền dự kiến:</strong> {Number(confirmationData.total_amount).toLocaleString('vi-VN')} VNĐ
            </p>
          )}
          <Link to="/my-reservations" style={{ fontWeight: 600, color: '#1976d2' }}>
            Xem danh sách đơn đặt phòng của tôi →
          </Link>
        </div>
      )}

      {/* 2. Kết quả tìm phòng */}
      {loadingRooms && <p>Đang tải danh sách phòng khả dụng...</p>}

      {!loadingRooms && hasSearched && rooms.length === 0 && !searchError && (
        <div style={{ padding: 20, textAlign: 'center', border: '1px dashed #ccc', borderRadius: 8 }}>
          Không có phòng trống phù hợp với ngày và loại phòng bạn đã chọn.
        </div>
      )}

      {!loadingRooms && rooms.length > 0 && (
        <div style={{ overflowX: 'auto', marginBottom: 24 }}>
          <h2>Danh sách phòng có thể đặt ({rooms.length})</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f3f5', borderBottom: '2px solid #dee2e6' }}>
                <th style={{ padding: 10 }}>Số phòng</th>
                <th style={{ padding: 10 }}>Loại phòng</th>
                <th style={{ padding: 10 }}>Sức chứa</th>
                <th style={{ padding: 10 }}>Giá / đêm</th>
                <th style={{ padding: 10 }}>Trạng thái nghiệp vụ</th>
                <th style={{ padding: 10 }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {availabilityItems.map((item) => {
                const typeId = item.room_type?.room_type_id;
                const nightly = item.nightly_price ?? item.room_type?.base_price;
                return (
                  <tr key={typeId} style={{ borderBottom: '1px solid #dee2e6' }}>
                    <td style={{ padding: 10 }}>
                      <strong>{item.room_type?.name || `Loại #${typeId}`}</strong>
                    </td>
                    <td style={{ padding: 10 }}>
                      {item.room_type?.max_guests != null ? `${item.room_type.max_guests} khách` : '—'}
                    </td>
                    <td style={{ padding: 10 }}>{item.available_rooms} phòng</td>
                    <td style={{ padding: 10 }}>
                      {nightly != null ? `${Number(nightly).toLocaleString('vi-VN')} VNĐ` : 'Chưa có giá'}
                    </td>
                    <td style={{ padding: 10 }}>
                      {item.total_price != null
                        ? `${Number(item.total_price).toLocaleString('vi-VN')} VNĐ`
                        : '—'}
                    </td>
                    <td style={{ padding: 10 }}>
                      <button
                        type="button"
                        onClick={() => handleAddRoomLine(item)}
                        style={{
                          padding: '6px 12px',
                          backgroundColor: '#1976d2',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 4,
                          cursor: 'pointer',
                        }}
                      >
                        + Thêm vào đơn đặt phòng
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 3. Biểu mẫu đặt phòng */}
      {selectedRoom && (
        <div style={{ padding: 20, border: '1px solid #1976d2', borderRadius: 8, backgroundColor: '#f8fbff' }}>
          <h2 style={{ marginTop: 0 }}>
            Đặt phòng: {selectedRoom.room_number || `#${selectedRoom.id}`} ({searchParams.check_in} → {searchParams.check_out})
          </h2>

          {bookingError && (
            <div role="alert" style={{ padding: 12, marginBottom: 16, background: '#ffebee', color: '#c62828', borderRadius: 6 }}>
              <strong>Không thể đặt phòng:</strong> {bookingError}
            </div>
          )}

          <form onSubmit={handleCreateBooking}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginBottom: 12 }}>
              <div>
                <label htmlFor="guests_count" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                  Số lượng khách <span style={{ color: 'red' }}>*</span>
                </label>
                <input
                  id="guests_count"
                  type="number"
                  min={1}
                  max={selectedRoom.capacity || 10}
                  value={bookingForm.guests_count}
                  onChange={(e) => setBookingForm((p) => ({ ...p, guests_count: e.target.value }))}
                  disabled={submittingBooking}
                  style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label htmlFor="promo_code" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                  Mã giảm giá (nếu có)
                </label>
                <input
                  id="promo_code"
                  type="text"
                  value={bookingForm.promo_code}
                  onChange={(e) => setBookingForm((p) => ({ ...p, promo_code: e.target.value }))}
                  disabled={submittingBooking}
                  placeholder="Nhập mã ưu đãi..."
                  style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label htmlFor="guest_names" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                Danh sách tên khách lưu trú (mỗi khách một dòng)
              </label>
              <textarea
                id="guest_names"
                rows={3}
                value={bookingForm.guest_names}
                onChange={(e) => setBookingForm((p) => ({ ...p, guest_names: e.target.value }))}
                disabled={submittingBooking}
                placeholder="Nguyễn Văn A&#10;Trần Thị B"
                style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ marginBottom: 16 }}>
              <label htmlFor="special_requests" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                Ghi chú / Yêu cầu thêm
              </label>
              <input
                id="special_requests"
                type="text"
                value={bookingForm.special_requests}
                onChange={(e) => setBookingForm((p) => ({ ...p, special_requests: e.target.value }))}
                disabled={submittingBooking}
                placeholder="Ví dụ: Nhận phòng muộn sau 20h"
                style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 12 }}>
              <button
                type="submit"
                disabled={submittingBooking}
                style={{
                  padding: '10px 20px',
                  backgroundColor: submittingBooking ? '#90caf9' : '#2e7d32',
                  color: '#fff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 600,
                  cursor: submittingBooking ? 'not-allowed' : 'pointer',
                }}
              >
                {submittingBooking ? 'Đang gửi yêu cầu đặt phòng...' : 'Lưu & Xác nhận đặt phòng'}
              </button>

              <button
                type="button"
                disabled={submittingBooking}
                onClick={() => setBookingLines([])}
                style={{
                  padding: '10px 16px',
                  backgroundColor: '#e0e0e0',
                  border: 'none',
                  borderRadius: 6,
                  cursor: submittingBooking ? 'not-allowed' : 'pointer',
                }}
              >
                Hủy bỏ
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}