import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { roomApi, reservationApi } from '../../lib/api';
import { roomImage } from '../../lib/roomImages';
import './guest-ui.css';
import { depositOf, DEPOSIT_PERCENT, FREE_CANCEL_DAYS } from '../../lib/deposit';
import { fetchAllRooms } from '../../lib/fetchAllRooms';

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
  const [payDepositNow, setPayDepositNow] = useState(true);
  const [depositMethod, setDepositMethod] = useState('TRANSFER');
  const [depositTxRef, setDepositTxRef] = useState('');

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
      pay_deposit_now: payDepositNow,
      ...(payDepositNow
        ? {
            deposit_method: depositMethod,
            deposit_transaction_ref:
              depositTxRef.trim() ||
              `DEP-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`}`,
          }
        : {}),
    };

    setSubmittingBooking(true);
    try {
      const res = await reservationApi.create(payload);
      setConfirmationData(res.data);
      setBookingLines([]);
      setDepositTxRef('');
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
  const estimatedDeposit = Math.round(estimatedSubtotal * 0.3);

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
    <div style={{ maxWidth: 1120, margin: '24px auto', padding: '0 20px', color: 'var(--hotel-text)' }}>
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
        data-aos="fade-up"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
          gap: 14,
          padding: 20,
          backgroundColor: 'var(--hotel-surface)',
          border: '1px solid var(--hotel-border)',
          borderRadius: 10,
          boxShadow: '0 1px 3px rgba(15, 23, 42, 0.06)',
          marginBottom: 24,
        }}
      >
        <div>
          <label htmlFor="check_in" style={{ display: 'block', marginBottom: 6, fontWeight: 600, fontSize: 13, color: 'var(--hotel-text)' }}>
            Ngày nhận phòng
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
            Ngày trả phòng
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
        <div className="g-overlay">
        <div role="dialog" aria-modal="true" aria-label="Đặt phòng thành công" className="g-card g-ticket">
          <div className="g-check">✓</div>
          <h2>Đặt phòng thành công!</h2>
          <p className="g-muted">
            Mã đơn <strong>#{confirmationData.reservation_id}</strong>{' '}
            <span className="g-status g-confirmed">
              {confirmationData.status === 'CONFIRMED' ? 'Đã xác nhận' : confirmationData.status}
            </span>
          </p>

          {confirmationData.rooms?.map((r) => (
            <div key={r.reservation_room_id} className="g-line g-ticket-row">
              <div>
                <strong>Phòng {r.room_number || r.room_id} · {r.room_type?.name || '—'}</strong>
                <small className="g-muted">
                  {String(r.check_in_date).split('-').reverse().join('/')} → {String(r.check_out_date).split('-').reverse().join('/')} · {r.nights} đêm · {r.adults} người lớn
                  {r.children > 0 ? `, ${r.children} trẻ em` : ''}
                </small>
              </div>
              <span>{Number(r.line_total).toLocaleString('vi-VN')} VNĐ</span>
            </div>
          ))}

          {confirmationData.discount_code && (
            <div className="g-line g-ticket-row">
              <span>Mã giảm giá ({confirmationData.discount_code})</span>
              <span>-{Number(confirmationData.discount_amount || 0).toLocaleString('vi-VN')} VNĐ</span>
            </div>
          )}
          {confirmationData.total_price !== undefined && (
            <div className="g-line g-price g-ticket-row">
              <span>Giá phòng</span>
              <span>{Number(confirmationData.total_price).toLocaleString('vi-VN')} VNĐ</span>
            </div>
          )}
          {confirmationData.deposit_paid != null && (
            <p className="g-muted">
              Tiền cọc ({confirmationData.deposit_status}):{' '}
              <strong>{Number(confirmationData.deposit_paid).toLocaleString('vi-VN')} VNĐ</strong>
              {' / '}yêu cầu {Number(confirmationData.deposit_required || 0).toLocaleString('vi-VN')} VNĐ
            </p>
          )}
          <small className="g-muted">Chưa cộng VAT và các chi phí dịch vụ phát sinh</small>
          {confirmationData.note && <p className="g-muted">Ghi chú: {confirmationData.note}</p>}

          <div className="g-actions g-ticket-actions">
            <Link to="/profile?tab=reservations" className="g-btn g-btn-main">Xem đơn của tôi</Link>
            <button type="button" className="g-btn" onClick={() => setConfirmationData(null)}>Đóng</button>
          </div>
        </div>
        </div>
      )}

      {/* 2. Kết quả tìm phòng theo loại */}
      {loadingRooms && <p style={{ color: 'var(--hotel-muted)' }}>Đang tải danh sách phòng khả dụng...</p>}

      {!loadingRooms && hasSearched && availabilityItems.length === 0 && !searchError && (
        <div
          style={{
            padding: 24,
            textAlign: 'center',
            backgroundColor: 'var(--hotel-surface)',
            border: '1px dashed var(--hotel-border)',
            color: 'var(--hotel-muted)',
            borderRadius: 10,
          }}
        >
          Không có phòng trống phù hợp với ngày và điều kiện bạn đã chọn.
        </div>
      )}

      {!loadingRooms && availabilityItems.length > 0 && (
        <section className="g-section">
          <h2 style={{ fontFamily: 'var(--font-serif)' }}>
            Loại phòng còn trống ({availabilityItems.length})
            </h2>
          <div className="g-grid">
            {availabilityItems.map((item) => {
              const type = item.room_type || {};
              const nightly = item.nightly_price ?? type.base_price;
              const picked = bookingLines.filter((l) => l.room_type_id === type.room_type_id).length;
              return (
                <article key={type.room_type_id} className="g-card" data-aos="fade-up" data-aos-delay={(item.room_type_id % 3) * 100}>
                  <img className="g-photo" src={roomImage(type)} alt={type.name} />
                  <div className="g-body">
                    <h3>{type.name}</h3>
                    <p className="g-muted">Tối đa {type.max_guests ?? '—'} khách · Còn {item.available_rooms} phòng</p>
                    <p className="g-price">{nightly != null ? `${Number(nightly).toLocaleString('vi-VN')} VNĐ / đêm` : 'Chưa có giá'}</p>
                    {nightly != null && (
                      <p className="g-muted">Tổng {item.nights} đêm: {(Number(nightly) * item.nights).toLocaleString('vi-VN')} VNĐ</p>
                    )}
                    <button type="button" className="g-btn g-btn-main" disabled={picked >= item.available_rooms} onClick={() => handleAddRoomLine(item)}>
                      {picked ? `Thêm phòng (đã chọn ${picked})` : 'Chọn phòng'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Giỏ đặt nhiều phòng & Biểu mẫu xác nhận */}
      {bookingLines.length > 0 && (
        <form className="g-checkout" onSubmit={handleCreateBooking}>
          <div className="g-card g-body">
            <h3>Thông tin đặt phòng</h3>
            {bookingError && <p role="alert" className="g-danger">{bookingError}</p>}

            {bookingLines.map((line, index) => (
              <div key={line.key} className="g-room">
                <div className="g-line">
                  <strong>Phòng {index + 1}: {line.room_type_name}</strong>
                  <button type="button" className="g-link g-danger" disabled={submittingBooking} onClick={() => handleRemoveLine(line.key)}>Xóa</button>
                </div>
                {[['adults', 'Người lớn', 1], ['children', 'Trẻ em', 0]].map(([field, label, min]) => (
                  <div key={field} className="g-line">
                    <span>{label}</span>
                    <span className="g-stepper">
                      <button type="button" aria-label={`Bớt ${label}`} disabled={submittingBooking || line[field] <= min}
                        onClick={() => handleUpdateLine(line.key, field, line[field] - 1)}>−</button>
                      <b>{line[field]}</b>
                      <button type="button" aria-label={`Thêm ${label}`} disabled={submittingBooking || line.adults + line.children >= (line.max_guests ?? 20)}
                        onClick={() => handleUpdateLine(line.key, field, line[field] + 1)}>+</button>
                    </span>
                  </div>
                ))}
              </div>
            ))}

            <label className="g-field">Mã giảm giá
              <input maxLength={30} value={discountCode} onChange={(e) => setDiscountCode(e.target.value)} placeholder="Ví dụ: WELCOME10" />
            </label>
            <label className="g-field">Mã khách đi cùng (cách nhau dấu phẩy)
              <input value={companionGuestIds} onChange={(e) => setCompanionGuestIds(e.target.value)} placeholder="Ví dụ: 2, 3" />
            </label>
            <label className="g-field">Ghi chú
              <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ví dụ: Nhận phòng sau 20h" />
            </label>

            <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px dashed var(--hotel-border)' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={payDepositNow}
                  onChange={(e) => setPayDepositNow(e.target.checked)}
                />
                Thanh toán tiền cọc giữ phòng ngay (30% tổng đơn)
              </label>
              {payDepositNow && (
                <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
                  <label className="g-field">Phương thức đặt cọc
                    <select value={depositMethod} onChange={(e) => setDepositMethod(e.target.value)}>
                      <option value="TRANSFER">Chuyển khoản (TRANSFER)</option>
                      <option value="CARD">Thẻ (CARD)</option>
                      <option value="EWALLET">Ví điện tử (EWALLET)</option>
                    </select>
                  </label>
                  <label className="g-field">Mã giao dịch tham chiếu (tự sinh nếu để trống)
                    <input
                      maxLength={80}
                      value={depositTxRef}
                      onChange={(e) => setDepositTxRef(e.target.value)}
                      placeholder="VD: VCB-20270101-001"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>

          <aside className="g-card g-body g-summary">
            <h3>Tóm tắt</h3>
            <p className="g-muted">{searchParams.check_in} → {searchParams.check_out}</p>
            {bookingLines.map((line) => (
              <div key={line.key} className="g-line">
                <span>{line.room_type_name} × {line.nights} đêm</span>
                <span>{(line.nightly_price * line.nights).toLocaleString('vi-VN')} VNĐ</span>
              </div>
            ))}
            <div className="g-line g-price">
              <span>Giá phòng</span>
              <span>{estimatedSubtotal.toLocaleString('vi-VN')} VNĐ</span>
            </div>
            <div className="g-line">
              <span>Tiền cọc tối thiểu (30%)</span>
              <strong>{estimatedDeposit.toLocaleString('vi-VN')} VNĐ</strong>
            </div>
            {discountCode.trim() && (
              <small className="g-muted">Số tiền cọc chính thức (30%) sẽ tự động trừ theo mã giảm giá khi tạo đơn.</small>
            )}
            <small className="g-muted">Chưa cộng VAT và các chi phí dịch vụ phát sinh</small>
            <div className="g-line">
              <strong>Cọc trước {DEPOSIT_PERCENT}%</strong>
              <strong>{depositOf(estimatedSubtotal).toLocaleString('vi-VN')} VNĐ</strong>
            </div>
            <small className="g-muted">
              Hủy khi còn dưới {FREE_CANCEL_DAYS} ngày trước ngày nhận phòng sẽ không được hoàn cọc.
            </small>
            <button type="submit" className="g-btn g-btn-main" disabled={submittingBooking}>
              {submittingBooking ? 'Đang gửi...' : `Xác nhận đặt ${bookingLines.length} phòng`}
            </button>
            <button type="button" className="g-btn" disabled={submittingBooking} onClick={() => setBookingLines([])}>Hủy bỏ</button>
          </aside>
        </form>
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
              const imgSrc = roomImage(room.room_type);
              const priceText = Number(room.room_type?.base_price || 0).toLocaleString('vi-VN');
              return (
                <article key={room.room_id} className="room-card" data-aos="fade-up" data-aos-delay={(idx % 3) * 100}>
                  <div className="room-card-image-wrap">
                    <img src={imgSrc} alt={`Phòng ${room.room_number}`} />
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