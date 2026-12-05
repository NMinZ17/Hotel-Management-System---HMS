import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { roomApi, reservationApi } from '../lib/api';

const getHotelToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());

const diffDays = (checkIn, checkOut) => {
  const start = new Date(`${checkIn}T00:00:00Z`);
  const end = new Date(`${checkOut}T00:00:00Z`);
  return Math.round((end - start) / (1000 * 60 * 60 * 24));
};

export default function BookingPage() {
  // Danh sách loại phòng thực tế từ GET /api/rooms để lọc theo room_type_id
  const [roomTypeOptions, setRoomTypeOptions] = useState([]);

  // Bộ lọc tìm phòng (khớp GET /api/availability)
  const [searchParams, setSearchParams] = useState({
    check_in: '',
    check_out: '',
    guests: 1,
    room_type_id: '',
  });

  const [availabilityItems, setAvailabilityItems] = useState([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [searchError, setSearchError] = useState('');

  // State đặt phòng (khớp POST /api/reservations)
  const [selectedItem, setSelectedItem] = useState(null);
  const [bookingForm, setBookingForm] = useState({
    adults: 1,
    children: 0,
    companion_guest_ids: '',
    discount_code: '',
    note: '',
  });

  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [confirmationData, setConfirmationData] = useState(null);

  useEffect(() => {
    let active = true;
    roomApi
      .getAll()
      .then((res) => {
        const list = Array.isArray(res.data) ? res.data : [];
        const map = new Map();
        list.forEach((room) => {
          if (room.room_type?.room_type_id != null) {
            map.set(room.room_type.room_type_id, room.room_type.name || `Loại #${room.room_type.room_type_id}`);
          }
        });
        if (active) {
          setRoomTypeOptions(Array.from(map.entries()));
        }
      })
      .catch(() => {
        // Không chặn trang đặt phòng nếu danh mục loại phòng chưa tải được
      });
    return () => {
      active = false;
    };
  }, []);

  const validateDates = (checkIn, checkOut) => {
    if (!checkIn || !checkOut) {
      return 'Vui lòng chọn đầy đủ ngày nhận phòng và ngày trả phòng.';
    }
    const today = getHotelToday();
    if (checkIn < today) {
      return 'Ngày nhận phòng không được nhỏ hơn ngày hiện tại.';
    }
    if (checkOut <= checkIn) {
      return 'Ngày trả phòng phải sau ngày nhận phòng ít nhất 1 đêm.';
    }
    if (diffDays(checkIn, checkOut) > 30) {
      return 'Chỉ được đặt tối đa 30 đêm cho một đơn.';
    }
    return '';
  };

  const handleSearch = async (e) => {
    e.preventDefault();
    if (loadingRooms) return;

    setSearchError('');
    setBookingError('');
    setConfirmationData(null);
    setSelectedItem(null);

    const dateErr = validateDates(searchParams.check_in, searchParams.check_out);
    if (dateErr) {
      setSearchError(dateErr);
      return;
    }

    const guestsNum = Number(searchParams.guests) || 1;
    if (guestsNum < 1 || guestsNum > 40) {
      setSearchError('Số lượng khách tìm kiếm phải từ 1 đến 40.');
      return;
    }

    setLoadingRooms(true);
    try {
      const query = {
        check_in: searchParams.check_in,
        check_out: searchParams.check_out,
        guests: guestsNum,
      };
      if (searchParams.room_type_id) {
        query.room_type_id = Number(searchParams.room_type_id);
      }

      const res = await roomApi.searchAvailable(query);
      const list = Array.isArray(res.data) ? res.data : res.data?.items || [];
      setAvailabilityItems(list);
      setHasSearched(true);
    } catch (err) {
      setSearchError(err.message || 'Không thể tải danh sách loại phòng trống.');
      setAvailabilityItems([]);
    } finally {
      setLoadingRooms(false);
    }
  };

  const handleSelectRoomType = (item) => {
    setSelectedItem(item);
    setBookingError('');
    setConfirmationData(null);
    setBookingForm({
      adults: Math.max(1, Number(searchParams.guests) || 1),
      children: 0,
      companion_guest_ids: '',
      discount_code: '',
      note: '',
    });
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    if (submittingBooking || !selectedItem) return;

    setBookingError('');

    const dateErr = validateDates(searchParams.check_in, searchParams.check_out);
    if (dateErr) {
      setBookingError(dateErr);
      return;
    }

    const adults = Number(bookingForm.adults);
    const children = Number(bookingForm.children) || 0;
    const maxGuests = selectedItem.room_type?.max_guests;

    if (!Number.isInteger(adults) || adults < 1) {
      setBookingError('Số người lớn phải từ 1 trở lên.');
      return;
    }
    if (!Number.isInteger(children) || children < 0) {
      setBookingError('Số trẻ em không được âm.');
      return;
    }
    if (maxGuests != null && adults + children > maxGuests) {
      setBookingError(`Loại phòng này chứa tối đa ${maxGuests} khách.`);
      return;
    }

    const rawCompanionTokens = bookingForm.companion_guest_ids
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const companionGuestIds = [];
    for (const token of rawCompanionTokens) {
      const parsed = Number(token);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        setBookingError('Mã khách đi cùng (companion_guest_ids) phải là các số nguyên dương.');
        return;
      }
      companionGuestIds.push(parsed);
    }

    const payload = {
      room_type_id: selectedItem.room_type.room_type_id,
      check_in: searchParams.check_in,
      check_out: searchParams.check_out,
      adults,
      children,
      ...(companionGuestIds.length > 0 ? { companion_guest_ids: companionGuestIds } : {}),
      ...(bookingForm.discount_code.trim() ? { discount_code: bookingForm.discount_code.trim() } : {}),
      ...(bookingForm.note.trim() ? { note: bookingForm.note.trim() } : {}),
    };

    setSubmittingBooking(true);
    try {
      const res = await reservationApi.create(payload);
      setConfirmationData(res.data);
      const bookedTypeId = selectedItem.room_type.room_type_id;
      setSelectedItem(null);
      setAvailabilityItems((prev) =>
        prev
          .map((item) =>
            item.room_type.room_type_id === bookedTypeId
              ? { ...item, available_rooms: item.available_rooms - 1 }
              : item
          )
          .filter((item) => item.available_rooms > 0)
      );
    } catch (err) {
      setBookingError(err.message || 'Đặt phòng thất bại. Vui lòng thử lại.');
    } finally {
      setSubmittingBooking(false);
    }
  };

  return (
    <div style={{ maxWidth: 960, margin: '24px auto', padding: '0 16px' }}>
      <h1>Tìm kiếm & Đặt phòng</h1>

      {/* 1. Form tìm phòng trống */}
      <form
        onSubmit={handleSearch}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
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
            min={getHotelToday()}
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
            min={searchParams.check_in || getHotelToday()}
            value={searchParams.check_out}
            onChange={(e) => setSearchParams((p) => ({ ...p, check_out: e.target.value }))}
            disabled={loadingRooms}
            style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
          />
        </div>

        <div>
          <label htmlFor="guests" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
            Số khách
          </label>
          <input
            id="guests"
            type="number"
            min={1}
            max={40}
            value={searchParams.guests}
            onChange={(e) => setSearchParams((p) => ({ ...p, guests: e.target.value }))}
            disabled={loadingRooms}
            style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
          />
        </div>

        <div>
          <label htmlFor="room_type_id" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
            Loại phòng
          </label>
          <select
            id="room_type_id"
            value={searchParams.room_type_id}
            onChange={(e) => setSearchParams((p) => ({ ...p, room_type_id: e.target.value }))}
            disabled={loadingRooms}
            style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
          >
            <option value="">Tất cả loại phòng</option>
            {roomTypeOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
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

      {/* Phiếu xác nhận đặt phòng từ API (ReservationOut) */}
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
            <strong>Mã đơn đặt phòng:</strong> #{confirmationData.reservation_id}
          </p>
          <p>
            <strong>Trạng thái đơn:</strong> {confirmationData.status}
          </p>
          {Array.isArray(confirmationData.rooms) && confirmationData.rooms.length > 0 && (
            <div style={{ marginBottom: 10 }}>
              <strong>Phòng được xếp:</strong>
              <ul style={{ margin: '6px 0 0 18px' }}>
                {confirmationData.rooms.map((r) => (
                  <li key={r.reservation_room_id}>
                    Phòng {r.room_number || `#${r.room_id}`} ({r.room_type?.name || '—'}) —{' '}
                    {r.check_in_date} → {r.check_out_date} ({r.nights} đêm, {r.adults} người lớn
                    {r.children > 0 ? `, ${r.children} trẻ em` : ''}) —{' '}
                    {Number(r.line_total).toLocaleString('vi-VN')} VNĐ
                  </li>
                ))}
              </ul>
            </div>
          )}
          {confirmationData.discount_code && (
            <p>
              <strong>Mã giảm giá ({confirmationData.discount_code}):</strong> -
              {Number(confirmationData.discount_amount || 0).toLocaleString('vi-VN')} VNĐ
            </p>
          )}
          {confirmationData.total_price !== undefined && (
            <p>
              <strong>Tổng tiền dự kiến:</strong> {Number(confirmationData.total_price).toLocaleString('vi-VN')} VNĐ
            </p>
          )}
          {confirmationData.note && (
            <p>
              <strong>Ghi chú:</strong> {confirmationData.note}
            </p>
          )}
          <Link to="/my-reservations" style={{ fontWeight: 600, color: '#1976d2' }}>
            Xem danh sách đơn đặt phòng của tôi →
          </Link>
        </div>
      )}

      {/* 2. Kết quả tìm phòng theo loại (AvailabilityItem[]) */}
      {loadingRooms && <p>Đang tải danh sách phòng khả dụng...</p>}

      {!loadingRooms && hasSearched && availabilityItems.length === 0 && !searchError && (
        <div style={{ padding: 20, textAlign: 'center', border: '1px dashed #ccc', borderRadius: 8 }}>
          Không có phòng trống phù hợp với ngày và điều kiện bạn đã chọn.
        </div>
      )}

      {!loadingRooms && availabilityItems.length > 0 && (
        <div style={{ overflowX: 'auto', marginBottom: 24 }}>
          <h2>Danh sách loại phòng còn trống ({availabilityItems.length})</h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#f1f3f5', borderBottom: '2px solid #dee2e6' }}>
                <th style={{ padding: 10 }}>Loại phòng</th>
                <th style={{ padding: 10 }}>Sức chứa tối đa</th>
                <th style={{ padding: 10 }}>Số phòng trống</th>
                <th style={{ padding: 10 }}>Giá / đêm</th>
                <th style={{ padding: 10 }}>Tổng ({availabilityItems[0]?.nights ?? 0} đêm)</th>
                <th style={{ padding: 10 }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {availabilityItems.map((item) => {
                const typeId = item.room_type?.room_type_id;
                const isSelected = selectedItem?.room_type?.room_type_id === typeId;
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
                        onClick={() => handleSelectRoomType(item)}
                        style={{
                          padding: '6px 12px',
                          backgroundColor: isSelected ? '#2e7d32' : '#1976d2',
                          color: '#fff',
                          border: 'none',
                          borderRadius: 4,
                          cursor: 'pointer',
                        }}
                      >
                        {isSelected ? 'Đang chọn' : 'Chọn đặt phòng'}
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
      {selectedItem && (
        <div style={{ padding: 20, border: '1px solid #1976d2', borderRadius: 8, backgroundColor: '#f8fbff' }}>
          <h2 style={{ marginTop: 0 }}>
            Đặt phòng loại: {selectedItem.room_type?.name} ({searchParams.check_in} → {searchParams.check_out})
          </h2>

          {bookingError && (
            <div role="alert" style={{ padding: 12, marginBottom: 16, background: '#ffebee', color: '#c62828', borderRadius: 6 }}>
              <strong>Không thể đặt phòng:</strong> {bookingError}
            </div>
          )}

          <form onSubmit={handleCreateBooking}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, marginBottom: 12 }}>
              <div>
                <label htmlFor="adults" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                  Số người lớn <span style={{ color: 'red' }}>*</span>
                </label>
                <input
                  id="adults"
                  type="number"
                  min={1}
                  max={selectedItem.room_type?.max_guests || 20}
                  value={bookingForm.adults}
                  onChange={(e) => setBookingForm((p) => ({ ...p, adults: e.target.value }))}
                  disabled={submittingBooking}
                  style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label htmlFor="children" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                  Số trẻ em
                </label>
                <input
                  id="children"
                  type="number"
                  min={0}
                  max={20}
                  value={bookingForm.children}
                  onChange={(e) => setBookingForm((p) => ({ ...p, children: e.target.value }))}
                  disabled={submittingBooking}
                  style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label htmlFor="discount_code" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                  Mã giảm giá (nếu có)
                </label>
                <input
                  id="discount_code"
                  type="text"
                  maxLength={30}
                  value={bookingForm.discount_code}
                  onChange={(e) => setBookingForm((p) => ({ ...p, discount_code: e.target.value }))}
                  disabled={submittingBooking}
                  placeholder="Nhập mã ưu đãi..."
                  style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
                />
              </div>
            </div>

            <div style={{ marginBottom: 12 }}>
              <label htmlFor="companion_guest_ids" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                Mã khách đi cùng (ID, cách nhau bởi dấu phẩy — tùy chọn)
              </label>
              <input
                id="companion_guest_ids"
                type="text"
                value={bookingForm.companion_guest_ids}
                onChange={(e) => setBookingForm((p) => ({ ...p, companion_guest_ids: e.target.value }))}
                disabled={submittingBooking}
                placeholder="Ví dụ: 2, 3"
                style={{ width: '100%', padding: 8, boxSizing: 'border-box' }}
              />
            </div>

            <div style={{ marginBottom: 16 }}>
              <label htmlFor="note" style={{ display: 'block', marginBottom: 4, fontWeight: 600 }}>
                Ghi chú / Yêu cầu thêm (tối đa 200 ký tự)
              </label>
              <input
                id="note"
                type="text"
                maxLength={200}
                value={bookingForm.note}
                onChange={(e) => setBookingForm((p) => ({ ...p, note: e.target.value }))}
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
                onClick={() => setSelectedItem(null)}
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

// HMS-W3-THU: synced reservation payload & conflict handling
