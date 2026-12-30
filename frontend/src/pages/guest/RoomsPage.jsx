import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { fetchAllRooms } from '../../lib/fetchAllRooms';
import ReviewAndMapSection from './ReviewAndMapSection';
import HeroSlider from '../../components/common/HeroSlider';
import { roomApi } from '../../lib/api';
import RoomGallery from '../../components/common/RoomGallery';
import { roomImage, roomGallery } from '../../lib/roomImages';
import './guest-ui.css';

const ITEMS_PER_PAGE = 6;

const HOTEL_SERVICES = [
  {
    service_id: 1,
    name: 'Giặt ủi',
    category: 'LAUNDRY',
    unit_price: 50000,
    image: '/images/giat_ui.jpg',
    description:
      'Dịch vụ giặt sấy, ủi phẳng và gấp gọn quần áo chuyên nghiệp trong ngày. Giao nhận tận phòng nhanh chóng, giúp trang phục luôn sạch thơm và sẵn sàng cho lịch trình của bạn.',
  },
  {
    service_id: 2,
    name: 'Ăn sáng',
    category: 'FOOD',
    unit_price: 120000,
    image: '/images/food.jpg',
    description:
      'Khởi đầu ngày mới trọn vị với thực đơn bữa sáng đa dạng từ món Việt truyền thống đến ẩm thực Âu nhẹ nhàng, chế biến từ nguyên liệu tươi ngon mỗi sáng.',
  },
  {
    service_id: 3,
    name: 'Minibar',
    category: 'BEVERAGE',
    unit_price: 80000,
    image: '/images/minibar.jpg',
    description:
      'Tiện nghi đồ uống giải khát, nước trái cây, cà phê và đồ ăn nhẹ được chuẩn bị sẵn ngay tại phòng, đáp ứng nhu cầu thư giãn bất cứ lúc nào.',
  },
];

export default function RoomsPage() {
  const navigate = useNavigate();
  const [rooms, setRooms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchParams] = useSearchParams();
  const headerSearchText = searchParams.get('q') || '';

  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [capacityInput, setCapacityInput] = useState('');
  const [appliedFilter, setAppliedFilter] = useState({ capacity: 0 });
  const [sortBy, setSortBy] = useState('default');
  const [selectedRoomType, setSelectedRoomType] = useState('ALL');
  const [searchError, setSearchError] = useState('');
  const [compact, setCompact] = useState(false);

  useEffect(() => {
    const onScroll = () =>
      setCompact((c) => (c ? window.scrollY > 500 : window.scrollY > 650));
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const [currentPage, setCurrentPage] = useState(1);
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

  useEffect(() => {
    setCurrentPage(1);
  }, [headerSearchText]);

  const roomTypes = useMemo(() => {
    const map = new Map();
    rooms.forEach((r) => {
      if (r.room_type?.name) {
        map.set(r.room_type.room_type_id, r.room_type.name);
      }
    });
    return Array.from(map.entries());
  }, [rooms]);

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

    if (appliedFilter.typeIds) {
      result = result.filter((r) => appliedFilter.typeIds.includes(r.room_type_id));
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
  }, [rooms, headerSearchText, appliedFilter, selectedRoomType, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredRooms.length / ITEMS_PER_PAGE));
  const paginatedRooms = filteredRooms.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  const handleApplySearch = async () => {
    setSearchError('');
    const capacity = Number(capacityInput) || 0;
    let typeIds = null;

    if (checkIn || checkOut) {
      if (!checkIn || !checkOut) {
        setSearchError('Vui lòng chọn cả ngày nhận và ngày trả phòng.');
        return;
      }
      try {
        const res = await roomApi.searchAvailable({
          check_in: checkIn,
          check_out: checkOut,
          guests: Math.min(40, Math.max(1, capacity)),
        });
        typeIds = res.data
          .filter((item) => item.available_rooms > 0)
          .map((item) => item.room_type.room_type_id);
      } catch (err) {
        setSearchError(err.message || 'Không thể tìm phòng trống.');
        return;
      }
    }

    setAppliedFilter({ capacity, typeIds });
    setCurrentPage(1);
  };

  const getPageItems = (current, total) => {
    if (total <= 5) return Array.from({ length: total }, (_, i) => i + 1);
    if (current <= 2) return [1, 2, '...', total];
    if (current >= total - 1) return [1, '...', total - 1, total];
    return [1, '...', current - 1, current, current + 1, '...', total];
  };

  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })

  return (
    <div>
      <HeroSlider />
      <main className="main-container">
        <section className={`filter-toolbar ${compact ? 'compact' : ''}`}>
          <div className="filter-left-group">
            <div className="filter-box">
              <span>Nhận phòng:</span>
              <input
                type="date"
                min={today}
                value={checkIn}
                onChange={(e) => {
                  const v = e.target.value;
                  setCheckIn(v);
                  if (checkOut && checkOut <= v) setCheckOut('');
                }}
              />
            </div>

            <div className="filter-box">
              <span>Trả phòng:</span>
              <input
                type="date"
                min={checkIn || today}
                value={checkOut}
                onChange={(e) => setCheckOut(e.target.value)}
              />
            </div>

            <div className="filter-box">
              <span>Số khách:</span>
              <input
                type="number"
                min={1}
                max={10}
                placeholder="Số người"
                style={{ width: 80 }}
                value={capacityInput}
                onChange={(e) => setCapacityInput(e.target.value)}
              />
            </div>

            <button type="button" className="btn-search" onClick={handleApplySearch}>
              Tìm phòng
            </button>
          </div>

          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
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
                <option key={id} value={id}>{name}</option>
              ))}
            </select>

            <select
              className="sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="default">Sắp xếp: Mặc định</option>
              <option value="price_asc">Giá: Thấp → Cao</option>
              <option value="price_desc">Giá: Cao → Thấp</option>
            </select>
          </div>
        </section>
        {searchError && <p role="alert" style={{ color: 'var(--status-danger-text)' }}>{searchError}</p>}

        <div style={{ textAlign: 'center', marginBottom: 32 }}>
          <h1
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: 34,
              color: 'var(--hotel-gold)',
              letterSpacing: 0.5,
              marginBottom: 6,
            }}
          >
            PHÒNG NGHỈ &amp; SUITES
          </h1>
          <p style={{ color: 'var(--hotel-muted)', fontSize: 14 }}>
            Danh sách phòng hiện có tại HMS Demo Hotel
          </p>
        </div>

        {loading && <p style={{ textAlign: 'center' }}>Đang tải danh sách phòng...</p>}
        {error && <p style={{ color: '#ef4444', fontWeight: 600, textAlign: 'center' }}>{error}</p>}
        {!loading && !error && paginatedRooms.length === 0 && (
          <p style={{ textAlign: 'center', color: 'var(--hotel-muted)' }}>
            Không tìm thấy phòng phù hợp với điều kiện lọc.
          </p>
        )}

        {!loading && !error && paginatedRooms.length > 0 && (
          <section className="rooms-grid">
            {paginatedRooms.map((room, idx) => {
              const imgSrc = roomImage(room.room_type);;
              const priceText = Number(room.room_type?.base_price || 0).toLocaleString('vi-VN');
              const amenities = Array.isArray(room.amenities) ? room.amenities : [];

              return (
                <article key={room.room_id} className="room-card">
                  <div className="room-card-image-wrap">
                    <img src={imgSrc} alt={`Phòng ${room.room_number}`} />
                  </div>

                  <div className="room-card-body">
                    <h2 className="room-card-title">
                      {room.room_type?.name || 'Phòng'}
                    </h2>

                    <ul className="room-specs-list">
                      <li><strong>Số phòng:</strong> {room.room_number}</li>
                      <li><strong>Tầng:</strong> {room.floor}</li>
                      <li><strong>Sức chứa tối đa:</strong> {room.room_type?.max_guests ?? '—'} khách</li>
                    </ul>

                    {amenities.length > 0 && (
                      <div className="room-amenities-tags">
                        {amenities.map((item) => (
                          <span key={item} className="room-amenity-tag">{item}</span>
                        ))}
                      </div>
                    )}

                    <div className="room-card-footer">
                      <button
                        type="button"
                        className="btn-room-detail"
                        onClick={() => setDetailRoom({ ...room, imageUrl: imgSrc })}
                      >
                        Xem chi tiết
                      </button>

                      <div className="room-book-col">
                        <div className="room-price-label">{priceText} VNĐ / đêm</div>
                        <button
                          type="button"
                          className="room-book-link"
                          onClick={() => navigate('/booking')}
                        >
                          Đặt ngay
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>
        )}

        {!loading && !error && filteredRooms.length > 0 && (
          <nav className="pagination-bar" aria-label="Phân trang">
            <button
              type="button"
              className="page-btn"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              ◀
            </button>
            {getPageItems(currentPage, totalPages).map((item, idx) =>
              item === '...' ? (
                <span key={`e-${idx}`} style={{ padding: '0 6px', color: 'var(--hotel-muted)' }}>...</span>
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
            >
              ▶
            </button>
          </nav>
        )}
        
        <section className="g-section services-home-section">
          <div style={{ textAlign: 'center', marginBottom: 28 }}>
            <h2 className="luxury-section-title">DỊCH VỤ &amp; TIỆN ÍCH</h2>
            <p style={{ color: 'var(--hotel-muted)', fontSize: 14 }}>
              Các dịch vụ hiện có tại HMS Demo Hotel
            </p>
          </div>

          <div className="services-home-grid">
            {HOTEL_SERVICES.map((service) => (
              <article key={service.service_id} className="g-card service-home-card">
                <div className="service-home-img-wrap">
                  <img src={service.image} alt={service.name} className="g-photo" />
                  <span className="service-home-badge">{service.category}</span>
                </div>

                <div className="g-body">
                  <h3>{service.name}</h3>
                  <p className="g-muted" style={{ flex: 1 }}>
                    {service.description}
                  </p>
                  <div className="g-line service-home-footer">
                    <span className="g-price">
                      {Number(service.unit_price).toLocaleString('vi-VN')} VNĐ
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>

        <ReviewAndMapSection />
      </main>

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
            <RoomGallery key={detailRoom.room_id} images={roomGallery(detailRoom.room_type)} alt={`Phòng ${detailRoom.room_number}`} />
            <h2 style={{ fontFamily: 'var(--font-serif)', color: 'var(--hotel-gold)', fontSize: 26, marginBottom: 10 }}>
              Phòng {detailRoom.room_number} — {detailRoom.room_type?.name || 'Phòng'}
            </h2>
            <p style={{ marginBottom: 6 }}><strong>Tầng:</strong> {detailRoom.floor}</p>
            <p style={{ marginBottom: 6 }}><strong>Sức chứa tối đa:</strong> {detailRoom.room_type?.max_guests ?? '—'} khách</p>
            <p style={{ marginBottom: 14 }}>
              <strong>Giá niêm yết:</strong> {Number(detailRoom.room_type?.base_price || 0).toLocaleString('vi-VN')} VNĐ / đêm
            </p>
            {Array.isArray(detailRoom.amenities) && detailRoom.amenities.length > 0 && (
              <div style={{ marginBottom: 18 }}>
                <strong style={{ display: 'block', marginBottom: 6 }}>Tiện nghi:</strong>
                <div className="room-amenities-tags" style={{ marginBottom: 0 }}>
                  {detailRoom.amenities.map((a) => (
                    <span key={a} className="room-amenity-tag">{a}</span>
                  ))}
                </div>
              </div>
            )}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', borderTop: '1px solid var(--hotel-border)', paddingTop: 14 }}>
              <button type="button" className="sort-select" onClick={() => setDetailRoom(null)}>Đóng</button>
              <button
                type="button"
                className="btn-search"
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
    </div>
  );
}