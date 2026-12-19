import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fetchAllRooms } from '../lib/fetchAllRooms';

const ROOM_IMAGES = [
  'https://images.unsplash.com/photo-1611892440504-42a792e24d32?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1582719478250-c89cae4dc85b?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1566665797739-1674de7a421a?auto=format&fit=crop&w=800&q=80',
];

const ITEMS_PER_PAGE = 6;

export default function RoomsPage() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchParams] = useSearchParams();
  const headerSearchText = searchParams.get('q') || '';

  // Bộ lọc & Thanh tìm kiếm
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [capacityInput, setCapacityInput] = useState('');
  const [appliedFilter, setAppliedFilter] = useState({ capacity: 0 });
  const [sortBy, setSortBy] = useState('default');
  const [selectedRoomType, setSelectedRoomType] = useState('ALL');

  // Phân trang & Modal
  const [currentPage, setCurrentPage] = useState(1);
  const [availableTypeIds, setAvailableTypeIds] = useState(null);
  const [detailRoom, setDetailRoom] = useState(null);

  useEffect(() => {
    const fetchRooms = async () => {
      try {
        const response = await fetchAllRooms();
        const list = Array.isArray(response) ? response : response?.data || [];
        setRooms(list);
      } catch (err) {
        setError('Không thể tải danh sách phòng. Vui lòng kiểm tra kết nối backend.');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    fetchRooms();
  }, []);

  // Reset về trang 1 khi từ khóa tìm kiếm trên header thay đổi
  useEffect(() => {
    setCurrentPage(1);
  }, [headerSearchText]);

  const handleFilterChange = (key, value) => {
    if (key === 'checkIn') setCheckIn(value);
    else if (key === 'checkOut') setCheckOut(value);
    else if (key === 'capacityInput') setCapacityInput(value);
  };

  const handleResetFilters = () => {
    setCheckIn('');
    setCheckOut('');
    setCapacityInput('');
    setAppliedFilter({ capacity: 0 });
    setAvailableTypeIds(null);
    setSelectedRoomType('ALL');
    setSortBy('default');
    setError(null);
    setCurrentPage(1);
  };

  // Danh sách loại phòng duy nhất cho dropdown Bộ lọc/sắp xếp
  const roomTypes = useMemo(() => {
    const map = new Map();
    rooms.forEach((r) => {
      if (r.room_type?.name) {
        map.set(r.room_type.room_type_id, r.room_type.name);
      }
    });
    return Array.from(map.entries());
  }, [rooms]);

  // Lọc và sắp xếp danh sách phòng
  const filteredRooms = useMemo(() => {
    let result = [...rooms];

    if (headerSearchText.trim()) {
      const kw = headerSearchText.toLowerCase();
      result = result.filter(
        (r) =>
          (r.room_number || '').toLowerCase().includes(kw) ||
          (r.room_type?.name || '').toLowerCase().includes(kw)
      );
    }

    if (appliedFilter.capacity > 0) {
      result = result.filter(
        (r) => (r.room_type?.max_guests || 0) >= appliedFilter.capacity
      );
    }

    if (selectedRoomType !== 'ALL') {
      result = result.filter(
        (r) => String(r.room_type_id) === String(selectedRoomType)
      );
    }

    if (sortBy === 'price_asc') {
      result.sort(
        (a, b) => Number(a.room_type?.base_price || 0) - Number(b.room_type?.base_price || 0)
      );
    } else if (sortBy === 'price_desc') {
      result.sort(
        (a, b) => Number(b.room_type?.base_price || 0) - Number(a.room_type?.base_price || 0)
      );
    }

    return result;
  }, [rooms, headerSearchText, appliedFilter, availableTypeIds, selectedRoomType, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredRooms.length / ITEMS_PER_PAGE));
  const paginatedRooms = filteredRooms.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleApplySearch = () => {
    setAppliedFilter({ capacity: Number(capacityInput) || 0 });
    setCurrentPage(1);
  };

  const getPageItems = (current, total) => {
    if (total <= 5) {
      return Array.from({ length: total }, (_, i) => i + 1);
    }
    if (current <= 2) {
      return [1, 2, '...', total];
    }
    if (current >= total - 1) {
      return [1, '...', total - 1, total];
    }
    return [1, '...', current - 1, current, current + 1, '...', total];
  };

  const today = new Date().toISOString().split('T')[0];
  return (
    <div>
      <main className="main-container">
        {/* THANH TÌM KIẾM & BỘ LỌC */}
        <section className="filter-toolbar">
          <div className="filter-left-group">
            <div className="filter-box">
              <span>Ngày đặt:</span>
              <input
                type="date"
                min={today}
                value={checkIn}
                onChange={(e) => {
                  const newCheckIn = e.target.value;
                  setCheckIn(newCheckIn);
                  if (checkOut && checkOut <= newCheckIn) {
                    setCheckOut('');
                  }
                }}
              />
            </div>

            <div className="filter-box">
              <span>Ngày trả:</span>
              <input
                type="date"
                min={checkIn || today}
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
              />
            </div>

            <div className="filter-box">
              <span>Sức chứa:</span>
              <input
                type="number"
                min={1}
                max={10}
                placeholder="Số người"
                style={{ width: 85 }}
                value={capacityInput}
                onChange={(e) => setCapacityInput(e.target.value)}
              />
            </div>

            <button type="button" className="btn-search" onClick={handleApplySearch}>
              Tìm
            </button>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <select
              className="sort-select"
              value={selectedRoomType}
              onChange={(e) => {
                setSelectedRoomType(e.target.value);
                setCurrentPage(1);
              }}
            >
              <option value="ALL">Loại phòng: Tất cả</option>
              {roomTypes.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>

            <select
              className="sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="default">Bộ lọc/sắp xếp</option>
              <option value="price_asc">Giá: Thấp → Cao</option>
              <option value="price_desc">Giá: Cao → Thấp</option>
            </select>
          </div>
        </section>

        {/* TRẠNG THÁI LOADING / LỖI / LƯỚI PHÒNG */}
        {loading && <p>Đang tải danh sách phòng...</p>}
        {error && <p style={{ color: '#dc2626', fontWeight: 600 }}>{error}</p>}

        {!loading && !error && paginatedRooms.length === 0 && (
          <p>Không tìm thấy phòng phù hợp với điều kiện lọc.</p>
        )}

        {!loading && !error && paginatedRooms.length > 0 && (
          <section className="rooms-grid">
            {paginatedRooms.map((room, idx) => {
              const imgSrc = ROOM_IMAGES[(room.room_id || idx) % ROOM_IMAGES.length];
              return (
                <article key={room.room_id} className="room-card">
                  <div className="room-card-image-wrap">
                    <img src={imgSrc} alt={`Phòng ${room.room_number}`} />
                    <span className="room-badge-top">
                      Phòng {room.room_number} • Tầng {room.floor}
                    </span>
                  </div>

                  <div className="room-card-body">
                    <div className="room-card-title">
                      {room.room_type?.name || 'Phòng tiêu chuẩn'}
                    </div>
                    <div className="room-card-meta">
                      Sức chứa tối đa: {room.room_type?.max_guests ?? 2} khách
                    </div>
                    <div className="room-card-price">
                      {Number(room.room_type?.base_price || 0).toLocaleString('vi-VN')} VNĐ / đêm
                    </div>

                    <button
                      type="button"
                      className="btn-room-detail"
                      onClick={() => setDetailRoom({ ...room, imageUrl: imgSrc })}
                    >
                      Chi tiết phòng
                    </button>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {/* PHÂN TRANG RÚT GỌN: ◀ 1 2 ... 34 ▶ */}
        {!loading && !error && filteredRooms.length > 0 && (
          <nav className="pagination-bar" aria-label="Phân trang">
            <button
              type="button"
              className="page-btn"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              title="Trang trước"
            >
              ◀
            </button>

            {getPageItems(currentPage, totalPages).map((item, idx) =>
              item === '...' ? (
                <span
                  key={`ellipsis-${idx}`}
                  style={{ padding: '0 6px', color: '#64748b', fontWeight: 600, userSelect: 'none' }}
                >
                  ...
                </span>
              ) : (
                <button
                  key={item}
                  type="button"
                  className={`page-btn ${currentPage === item ? 'active' : ''}`}
                  onClick={() => setCurrentPage(item)}
                >
                  {item}
                </button>
              )
            )}

            <button
              type="button"
              className="page-btn"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              title="Trang sau"
            >
              ▶
            </button>
          </nav>
        )}
      </main>

      {/* MODAL XEM CHI TIẾT PHÒNG */}
      {detailRoom && (
        <div className="modal-overlay" onClick={() => setDetailRoom(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="modal-close-btn"
              onClick={() => setDetailRoom(null)}
              aria-label="Đóng"
            >
              ✕
            </button>
            <img
              src={detailRoom.imageUrl}
              alt={`Phòng ${detailRoom.room_number}`}
              style={{ width: '100%', height: 220, objectFit: 'cover', borderRadius: 6, marginBottom: 14 }}
            />
            <h2 style={{ marginBottom: 8 }}>
              Phòng {detailRoom.room_number} — {detailRoom.room_type?.name || 'Phòng tiêu chuẩn'}
            </h2>
            <p style={{ marginBottom: 6 }}>
              <strong>Tầng:</strong> {detailRoom.floor} • <strong>Sức chứa tối đa:</strong> {detailRoom.room_type?.max_guests ?? 2} khách
            </p>
            <p style={{ marginBottom: 14 }}>
              <strong>Giá niêm yết:</strong> {Number(detailRoom.room_type?.base_price || 0).toLocaleString('vi-VN')} VNĐ / đêm
            </p>
            {detailRoom.room_type?.description && (
              <p style={{ marginBottom: 16, color: '#4b5563', fontSize: 14 }}>
                {detailRoom.room_type.description}
              </p>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn-search"
                onClick={() => setDetailRoom(null)}
              >
                Đóng
              </button>
              <button
                type="button"
                className="btn-search"
                style={{ backgroundColor: '#2563eb', color: '#fff', borderColor: '#2563eb' }}
                onClick={() => {
                  setDetailRoom(null);
                  navigate('/booking');
                }}
              >
                Đặt phòng ngay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* FOOTER */}
      <footer className="home-footer">
        <span>
          <strong>HMS Demo Hotel</strong> — Hệ thống đặt phòng khách sạn trực tuyến
        </span>
        <span>Hotline: 20066688 • Địa chỉ: Thanh Xuân, Hà Nội, Việt Nam</span>
      </footer>
    </div>
  );
}