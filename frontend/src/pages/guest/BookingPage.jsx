import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { roomApi, reservationApi } from '../../lib/api';

import { fetchAllRooms } from '../../lib/fetchAllRooms';

const ROOM_IMAGES = [
  'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=800&q=80',
];

function diffDays(checkIn, checkOut) {
  if (!checkIn || !checkOut) return 1;
  const ms = new Date(checkOut) - new Date(checkIn);
  const days = Math.round(ms / (1000 * 60 * 60 * 24));
  return days > 0 ? days : 1;
}

export default function BookingPage() {
  // Bộ lọc tìm phòng
  const [searchParams, setSearchParams] = useState({
    check_in: '',
    check_out: '',
    guests: 1,
    room_type: '',
  });

  const [availabilityItems, setAvailabilityItems] = useState([]);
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
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });

  const [recommendedRooms, setRecommendedRooms] = useState([]);

  useEffect(() => {
    const loadRecommended = async () => {
      try {
        const response = await fetchAllRooms();
        const list = Array.isArray(response) ? response : response?.data || [];
        setRecommendedRooms(list.slice(0, 3));
      } catch {
        setRecommendedRooms([]);
      }
    };
    loadRecommended();
  }, []);
  const validateDates = (checkIn, checkOut) => {
    if (!checkIn || !checkOut) {
      return 'Vui lòng chọn đầy đủ ngày nhận phòng và ngày trả phòng.';
    }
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

      const res = await roomApi.searchAvailable(query);
      let list = Array.isArray(res.data) ? res.data : res.data?.items || [];

      // Lọc theo loại phòng người dùng chọn
      if (searchParams.room_type) {
        const keyword = searchParams.room_type.toLowerCase();
        list = list.filter((item) =>
          (item.room_type?.name || '').toLowerCase().includes(keyword)
        );
      }

      // Lọc theo số khách / phòng (nếu có nhập)
      const minGuests = Number(searchParams.guests) || 1;
      if (minGuests > 1) {
        list = list.filter(
          (item) => item.room_type?.max_guests == null || item.room_type.max_guests >= minGuests
        );
      }

      setAvailabilityItems(list);
      setHasSearched(true);
    } catch (err) {
      setSearchError(err.message || 'Không thể tải danh sách phòng trống.');
      setAvailabilityItems([]);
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
      ...(discountCode.trim() ? { discount_code: discountCode.trim() } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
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
      setBookingError(err.message || 'Đặt phòng thất bại. Vui lòng thử lại.');
    } finally {
      setSubmittingBooking(false);
    }
  };

  const estimatedSubtotal = bookingLines.reduce(
    (sum, line) => sum + line.nightly_price * (line.nights || 1),
    0
  );

  const inputStyle = {
    width: '100%',
    padding: '9px 12px',
    boxSizing: 'border-box',
    backgroundColor: 'var(--hotel-input-bg)',
    color: 'var(--hotel-input-text)',
    border: '1px solid var(--hotel-input-border)',
    borderRadius: 6,
    fontSize: 14,
  };

  return (
    <div style={{ maxWidth: 1120, margin: '24px auto', padding: '0 20px', color: '#0f172a' }}>
      <div style={{ textAlign: 'center', marginBottom: 24 }}>
        <h1
          style={{
            margin: '0 0 6px 0',
            fontFamily: 'var(--font-serif)',
            fontSize: 32,
            color: 'var(--hotel-gold)',
            letterSpacing: 0.5,
          }}
        >
          ĐẶT PHÒNG
        </h1>
        <p style={{ margin: 0, color: 'var(--hotel-muted)', fontSize: 14 }}>
          Chọn ngày lưu trú để xem các hạng phòng còn trống và đặt nhiều phòng trong cùng một đơn.
        </p>
      </div>

      {/* 1. Form tìm phòng */}
      <form
        onSubmit={handleSearch}
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 14,
          padding: 20,
          backgroundColor: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 10,
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)',
          marginBottom: 24,
        }}
      >
        <div>
          <label htmlFor="check_in" style={{ display: 'block', marginBottom: 6, fontWeight: 600, fontSize: 13, color: 'var(--hotel-text)' }}>
            Ngày nhận phòng <span style={{ color: '#dc2626' }}>*</span>
          </label>
          <input
            id="check_in"
            type="date"
            min={today}
            value={searchParams.check_in}
            onChange={(e) => {
              const newCheckIn = e.target.value;
              setSearchParams((p) => ({ ...p, check_in: newCheckIn,
                check_out: p.check_out && p.check_out <= newCheckIn ? '' : p.check_out,}));
            }}
            disabled={loadingRooms}
            style={inputStyle}
          />
        </div>

        <div>
          <label htmlFor="check_out" style={{ display: 'block', marginBottom: 6, fontWeight: 600, fontSize: 13, color: 'var(--hotel-text)' }}>
            Ngày trả phòng <span style={{ color: '#dc2626' }}>*</span>
          </label>
          <input
            id="check_out"
            type="date"
            min={searchParams.check_in || today}
            value={searchParams.check_out}
            onChange={(e) => setSearchParams((p) => ({ ...p, check_out: e.target.value }))}
            disabled={loadingRooms}
            style={inputStyle}
          />
        </div>

        <div>
          <label htmlFor="guests" style={{ display: 'block', marginBottom: 6, fontWeight: 600, fontSize: 13, color: 'var(--hotel-text)' }}>
            Số khách / phòng
          </label>
          <input
            id="guests"
            type="number"
            min={1}
            max={40}
            value={searchParams.guests}
            onChange={(e) => setSearchParams((p) => ({ ...p, guests: e.target.value }))}
            disabled={loadingRooms}
            style={inputStyle}
          />
        </div>

        <div>
          <label htmlFor="room_type" style={{ display: 'block', marginBottom: 6, fontWeight: 600, fontSize: 13, color: 'var(--hotel-text)' }}>
            Loại phòng
          </label>
          <select
            id="room_type"
            value={searchParams.room_type}
            onChange={(e) => setSearchParams((p) => ({ ...p, room_type: e.target.value }))}
            disabled={loadingRooms}
            style={inputStyle}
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
            className="btn-primary-gold"
            style={{ width: '100%' }}
          >
            {loadingRooms ? 'Đang tìm...' : 'Tìm phòng trống'}
          </button>
        </div>
      </form>

      {/* Thông báo lỗi tìm kiếm */}
      {searchError && (
        <div
          role="alert"
          style={{
            padding: 14,
            marginBottom: 20,
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            borderRadius: 8,
          }}
        >
          <strong>Lỗi tìm kiếm:</strong> {searchError}
        </div>
      )}

      {/* Phiếu xác nhận đặt phòng từ API */}
      {confirmationData && (
        <div
          role="status"
          style={{
            padding: 20,
            marginBottom: 24,
            backgroundColor: '#f0fdf4',
            border: '1px solid #86efac',
            color: '#14532d',
            borderRadius: 10,
          }}
        >
          <h2 style={{ marginTop: 0, color: '#15803d' }}>Đặt phòng thành công!</h2>
          <p style={{ margin: '6px 0' }}>
            <strong>Mã đơn đặt phòng:</strong> #{confirmationData.reservation_id} •{' '}
            <strong>Trạng thái:</strong> {confirmationData.status}
          </p>
          {Array.isArray(confirmationData.rooms) && confirmationData.rooms.length > 0 && (
            <div style={{ margin: '10px 0' }}>
              <strong>Chi tiết phòng được xếp:</strong>
              <ul style={{ margin: '6px 0 0 18px' }}>
                {confirmationData.rooms.map((r) => (
                  <li key={r.reservation_room_id} style={{ marginBottom: 4 }}>
                    Phòng <strong>{r.room_number || `#${r.room_id}`}</strong> ({r.room_type?.name || '—'}) —{' '}
                    {r.check_in_date} → {r.check_out_date} ({r.nights} đêm, {r.adults} người lớn
                    {r.children > 0 ? `, ${r.children} trẻ em` : ''}) —{' '}
                    <strong>{Number(r.line_total).toLocaleString('vi-VN')} VNĐ</strong>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {confirmationData.discount_code && (
            <p style={{ margin: '6px 0' }}>
              <strong>Mã giảm giá ({confirmationData.discount_code}):</strong> -
              {Number(confirmationData.discount_amount || 0).toLocaleString('vi-VN')} VNĐ
            </p>
          )}
          {confirmationData.total_price !== undefined && (
            <p style={{ margin: '6px 0' }}>
              <strong>Tổng tiền phòng (chưa gồm VAT):</strong> {Number(confirmationData.total_price).toLocaleString('vi-VN')} VNĐ
            </p>
          )}
          {confirmationData.note && (
            <p style={{ margin: '6px 0' }}>
              <strong>Ghi chú:</strong> {confirmationData.note}
            </p>
          )}
          <div style={{ marginTop: 12 }}>
            <Link to="/my-reservations" style={{ fontWeight: 600, color: '#1d4ed8', textDecoration: 'none' }}>
              Xem danh sách đơn đặt phòng của tôi →
            </Link>
          </div>
        </div>
      )}

      {/* 2. Kết quả tìm phòng theo loại */}
      {loadingRooms && <p style={{ color: '#475569' }}>Đang tải danh sách phòng khả dụng...</p>}

      {!loadingRooms && hasSearched && availabilityItems.length === 0 && !searchError && (
        <div
          style={{
            padding: 24,
            textAlign: 'center',
            backgroundColor: '#ffffff',
            border: '1px dashed #cbd5e1',
            color: '#475569',
            borderRadius: 10,
          }}
        >
          Không có phòng trống phù hợp với ngày và điều kiện bạn đã chọn.
        </div>
      )}

      {!loadingRooms && availabilityItems.length > 0 && (
        <div
          style={{
            backgroundColor: '#ffffff',
            border: '1px solid #e2e8f0',
            borderRadius: 10,
            padding: 20,
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)',
            marginBottom: 24,
            overflowX: 'auto',
          }}
        >
          <h2 style={{ marginTop: 0, marginBottom: 14, fontSize: 18, color: '#0f172a' }}>
            Danh sách loại phòng còn trống ({availabilityItems.length})
          </h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
            <thead>
              <tr style={{ backgroundColor: '#f8fafc', borderBottom: '2px solid #e2e8f0' }}>
                <th style={{ padding: 12, color: '#334155', fontSize: 13 }}>Loại phòng</th>
                <th style={{ padding: 12, color: '#334155', fontSize: 13 }}>Sức chứa tối đa</th>
                <th style={{ padding: 12, color: '#334155', fontSize: 13 }}>Tình trạng</th>
                <th style={{ padding: 12, color: '#334155', fontSize: 13 }}>Giá / đêm</th>
                <th style={{ padding: 12, color: '#334155', fontSize: 13 }}>Tổng ({availabilityItems[0]?.nights ?? 0} đêm)</th>
                <th style={{ padding: 12, color: '#334155', fontSize: 13 }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {availabilityItems.map((item) => {
                const typeId = item.room_type?.room_type_id;
                const nightly = item.nightly_price ?? item.room_type?.base_price;
                return (
                  <tr key={typeId} style={{ borderBottom: '1px solid #f1f5f9' }}>
                    <td style={{ padding: 12, color: '#0f172a' }}>
                      <strong style={{ fontSize: 15 }}>{item.room_type?.name || `Loại #${typeId}`}</strong>
                    </td>
                    <td style={{ padding: 12, color: '#334155' }}>
                      {item.room_type?.max_guests != null ? `${item.room_type.max_guests} khách` : '—'}
                    </td>
                    <td style={{ padding: 12 }}>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '3px 10px',
                          borderRadius: 999,
                          fontSize: 12,
                          fontWeight: 600,
                          backgroundColor: '#dcfce7',
                          color: '#166534',
                        }}
                      >
                        Còn {item.available_rooms} phòng
                      </span>
                    </td>
                    <td style={{ padding: 12, color: '#0f172a' }}>
                      {nightly != null ? `${Number(nightly).toLocaleString('vi-VN')} VNĐ` : 'Chưa có giá'}
                    </td>
                    <td style={{ padding: 12, fontWeight: 600, color: '#0f172a' }}>
                      {item.total_price != null
                        ? `${Number(item.total_price).toLocaleString('vi-VN')} VNĐ`
                        : '—'}
                    </td>
                    <td style={{ padding: 12 }}>
                      <button
                        type="button"
                        onClick={() => handleAddRoomLine(item)}
                        style={{
                          padding: '7px 14px',
                          backgroundColor: '#2563eb',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: 6,
                          fontWeight: 500,
                          fontSize: 13,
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

      {/* 3. Giỏ đặt nhiều phòng & Biểu mẫu xác nhận */}
      {bookingLines.length > 0 && (
        <div
          style={{
            padding: 24,
            border: '1px solid #93c5fd',
            borderRadius: 10,
            backgroundColor: '#f8fafc',
            boxShadow: '0 2px 6px rgba(37, 99, 235, 0.08)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
            <h2 style={{ margin: 0, fontSize: 18, color: '#0f172a' }}>
              Đơn đặt phòng ({bookingLines.length} phòng • {searchParams.check_in} → {searchParams.check_out})
            </h2>
            <span style={{ fontSize: 15, fontWeight: 700, color: '#1d4ed8' }}>
              Tạm tính (chưa gồm VAT): {estimatedSubtotal.toLocaleString('vi-VN')} VNĐ
            </span>
          </div>

          {bookingError && (
            <div
              role="alert"
              style={{
                padding: 12,
                marginBottom: 16,
                backgroundColor: '#fef2f2',
                border: '1px solid #fecaca',
                color: '#b91c1c',
                borderRadius: 8,
              }}
            >
              <strong>Không thể đặt phòng:</strong> {bookingError}
            </div>
          )}

          <form onSubmit={handleCreateBooking}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 18 }}>
              {bookingLines.map((line, index) => (
                <div
                  key={line.key}
                  style={{
                    padding: 14,
                    border: '1px solid #cbd5e1',
                    borderRadius: 8,
                    backgroundColor: '#ffffff',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                    gap: 12,
                    alignItems: 'end',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a' }}>
                      Phòng {index + 1}: {line.room_type_name}
                    </div>
                    <div style={{ fontSize: 13, color: '#475569', marginTop: 2 }}>
                      Tối đa {line.max_guests ?? '—'} khách • {line.nightly_price.toLocaleString('vi-VN')} VNĐ/đêm ({line.nights} đêm)
                    </div>
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: 4, fontWeight: 600, fontSize: 13, color: '#1e293b' }}>
                      Số người lớn <span style={{ color: '#dc2626' }}>*</span>
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={line.max_guests || 20}
                      value={line.adults}
                      onChange={(e) => handleUpdateLine(line.key, 'adults', e.target.value)}
                      disabled={submittingBooking}
                      style={inputStyle}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', marginBottom: 4, fontWeight: 600, fontSize: 13, color: '#1e293b' }}>
                      Số trẻ em
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={20}
                      value={line.children}
                      onChange={(e) => handleUpdateLine(line.key, 'children', e.target.value)}
                      disabled={submittingBooking}
                      style={inputStyle}
                    />
                  </div>

                  <button
                    type="button"
                    disabled={submittingBooking}
                    onClick={() => handleRemoveLine(line.key)}
                    style={{
                      padding: '9px 12px',
                      backgroundColor: '#fee2e2',
                      color: '#b91c1c',
                      border: '1px solid #fca5a5',
                      borderRadius: 6,
                      fontWeight: 600,
                      fontSize: 13,
                      cursor: submittingBooking ? 'not-allowed' : 'pointer',
                    }}
                  >
                    Xóa phòng
                  </button>
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginBottom: 20 }}>
              <div>
                <label htmlFor="discount_code" style={{ display: 'block', marginBottom: 6, fontWeight: 600, fontSize: 13, color: '#1e293b' }}>
                  Mã giảm giá (nếu có)
                </label>
                <input
                  id="discount_code"
                  type="text"
                  maxLength={30}
                  value={discountCode}
                  onChange={(e) => setDiscountCode(e.target.value)}
                  disabled={submittingBooking}
                  placeholder="Ví dụ: WELCOME10"
                  style={inputStyle}
                />
              </div>

              <div>
                <label htmlFor="companion_guest_ids" style={{ display: 'block', marginBottom: 6, fontWeight: 600, fontSize: 13, color: '#1e293b' }}>
                  Mã khách đi cùng (ID, cách nhau dấu phẩy)
                </label>
                <input
                  id="companion_guest_ids"
                  type="text"
                  value={companionGuestIds}
                  onChange={(e) => setCompanionGuestIds(e.target.value)}
                  disabled={submittingBooking}
                  placeholder="Ví dụ: 2, 3"
                  style={inputStyle}
                />
              </div>

              <div>
                <label htmlFor="note" style={{ display: 'block', marginBottom: 6, fontWeight: 600, fontSize: 13, color: '#1e293b' }}>
                  Ghi chú / Yêu cầu thêm (tối đa 200 ký tự)
                </label>
                <input
                  id="note"
                  type="text"
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  disabled={submittingBooking}
                  placeholder="Ví dụ: Nhận phòng muộn sau 20h"
                  style={inputStyle}
                />
              </div>
            </div>

            <div style={{ display: 'flex', gap: 12 }}>
              <button
                type="submit"
                disabled={submittingBooking}
                style={{
                  padding: '10px 22px',
                  backgroundColor: submittingBooking ? '#86efac' : '#15803d',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 6,
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: submittingBooking ? 'not-allowed' : 'pointer',
                }}
              >
                {submittingBooking
                  ? 'Đang gửi yêu cầu đặt phòng...'
                  : `Lưu & Xác nhận đặt ${bookingLines.length} phòng`}
              </button>

              <button
                type="button"
                disabled={submittingBooking}
                onClick={() => setBookingLines([])}
                style={{
                  padding: '10px 18px',
                  backgroundColor: '#e2e8f0',
                  color: '#334155',
                  border: '1px solid #cbd5e1',
                  borderRadius: 6,
                  fontWeight: 600,
                  fontSize: 14,
                  cursor: submittingBooking ? 'not-allowed' : 'pointer',
                }}
              >
                Hủy bỏ
              </button>
            </div>
          </form>
        </div>
      )}
      {!hasSearched && recommendedRooms.length > 0 && (
        <section style={{ marginTop: 12 }}>
          <h2
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: 22,
              color: 'var(--hotel-gold)',
              letterSpacing: 0.4,
              marginBottom: 16,
            }}
          >
            PHÒNG GỢI Ý CHO BẠN
          </h2>
          <div className="rooms-grid">
            {recommendedRooms.map((room, idx) => {
              const imgSrc = ROOM_IMAGES[(room.room_id || idx) % ROOM_IMAGES.length];
              const priceText = Number(room.room_type?.base_price || 0).toLocaleString('vi-VN');
              return (
                <article key={room.room_id} className="room-card">
                  <div className="room-card-image-wrap">
                    <img src={imgSrc} alt={`Phòng ${room.room_number}`} />
                    <span className="room-badge-top">
                      Phòng {room.room_number} • Tầng {room.floor}
                    </span>
                  </div>
                  <div className="room-card-body">
                    <h3 className="room-card-title">{room.room_type?.name || 'Phòng nghỉ'}</h3>
                    <ul className="room-specs-list">
                      <li><strong>Sức chứa tối đa:</strong> {room.room_type?.max_guests ?? '—'} khách</li>
                      <li><strong>Giá tham khảo:</strong> {priceText} VNĐ / đêm</li>
                    </ul>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}