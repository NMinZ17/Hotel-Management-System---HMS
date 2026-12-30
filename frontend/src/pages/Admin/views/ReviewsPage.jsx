import { useCallback, useEffect, useMemo, useState } from 'react';
import apiClient from '../../../lib/api.js';
import { PageHead, Stat } from '../common/ui.jsx';

const STAR_FILTERS = [
  { id: 'ALL', label: 'Tất cả' },
  { id: '5', label: '5 ★' },
  { id: '4', label: '4 ★' },
  { id: '3', label: '3 ★' },
  { id: '2', label: '2 ★' },
  { id: '1', label: '1 ★' },
];

export default function ReviewsPage() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [starFilter, setStarFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [banner, setBanner] = useState('');

  const loadReviews = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/api/reviews');
      setRows(Array.isArray(res?.data) ? res.data : []);
      setBanner('');
    } catch (err) {
      setRows([]);
      setBanner(err?.message || 'Không thể tải danh sách đánh giá từ máy chủ.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const id = setTimeout(() => {
      loadReviews();
    }, 0);
    return () => clearTimeout(id);
  }, [loadReviews]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (starFilter !== 'ALL' && String(r.rating) !== starFilter) return false;
      if (!q) return true;
      return (
        String(r.guest_name || '').toLowerCase().includes(q) ||
        String(r.comment || '').toLowerCase().includes(q) ||
        String(r.stay_id || '').includes(q)
      );
    });
  }, [rows, starFilter, search]);

  const avgRating = useMemo(() => {
    if (rows.length === 0) return '--';
    const sum = rows.reduce((acc, r) => acc + Number(r.rating || 0), 0);
    return (sum / rows.length).toFixed(2);
  }, [rows]);

  const fiveStarCount = rows.filter((r) => Number(r.rating) === 5).length;

  return (
    <div className="crud-page">
      <PageHead
        title="Đánh giá khách hàng"
        subtitle="Tổng hợp phản hồi và số sao đánh giá sau lưu trú."
      >
        <button type="button" className="btn-secondary" onClick={loadReviews} disabled={loading}>
          {loading ? 'Đang tải...' : 'Làm mới'}
        </button>
      </PageHead>

      {banner && (
        <div className="report-banner report-banner--warn" style={{ marginBottom: 14 }}>
          {banner}
        </div>
      )}

      <div className="crud-stats">
        <Stat label="Tổng lượt đánh giá" value={rows.length} note="Từ khách đã trả phòng" />
        <Stat label="Điểm trung bình" value={avgRating === '--' ? '--' : `${avgRating} / 5 ★`} note="Mức độ hài lòng" />
        <Stat label="Đánh giá 5 sao" value={fiveStarCount} note="Xuất sắc" />
        <Stat label="Đang hiển thị" value={filtered.length} note="Theo bộ lọc" />
      </div>

      <div className="crud-toolbar">
        <div className="crud-tabs" role="tablist">
          {STAR_FILTERS.map((t) => (
            <button
              key={t.id}
              type="button"
              className={`crud-tab ${starFilter === t.id ? 'active' : ''}`}
              onClick={() => setStarFilter(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          className="crud-search"
          placeholder="Tìm theo tên khách, mã lưu trú, bình luận..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="dashboard-panel">
        <div className="table-scroll">
          <table className="activity-table">
            <thead>
              <tr>
                <th scope="col">Mã</th>
                <th scope="col">Khách hàng</th>
                <th scope="col">Mã lưu trú</th>
                <th scope="col">Số sao</th>
                <th scope="col">Bình luận</th>
                <th scope="col">Thời gian</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="cell-muted">
                    {loading ? 'Đang tải đánh giá...' : 'Chưa có đánh giá nào phù hợp.'}
                  </td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.review_id}>
                    <td><strong>#{r.review_id}</strong></td>
                    <td>{r.guest_name || `Khách #${r.guest_id ?? '--'}`}</td>
                    <td>#{r.stay_id}</td>
                    <td><strong>{'★'.repeat(Number(r.rating || 0))}</strong> ({r.rating}/5)</td>
                    <td>{r.comment || 'Không có bình luận'}</td>
                    <td>{String(r.created_at || '--').slice(0, 16).replace('T', ' ')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
