import { useEffect, useMemo, useState } from 'react';
import Reveal from '../../../components/common/Reveal.jsx';
import { reportApi, roomApi } from '../../../lib/api.js';
import { PageHead, Tag } from '../common/ui.jsx';
import { exportCsv } from '../common/utils.js';
import {
  DEFAULT_PAYMENT_METHODS,
  DEFAULT_SERVICE_CATEGORIES,
  PAYMENT_METHOD_LABELS,
  REPORT_TABS,
  RESERVATION_STATUS_LABELS,
  SERVICE_CATEGORY_LABELS,
  formatDecimal,
  formatInt,
  formatMoneyVnd,
  formatPct,
  getDefaultReportPeriod,
  isReportEndpointUnavailable,
} from '../common/reportContracts.js';

export default function ReportsPage() {
  const defaultPeriod = useMemo(() => getDefaultReportPeriod(), []);
  const [draftFilters, setDraftFilters] = useState({
    from_date: defaultPeriod.from_date,
    to_date: defaultPeriod.to_date,
    room_type_id: '',
    granularity: 'DAY',
  });
  const [appliedFilters, setAppliedFilters] = useState({
    from_date: defaultPeriod.from_date,
    to_date: defaultPeriod.to_date,
    room_type_id: '',
    granularity: 'DAY',
  });

  const [activeTab, setActiveTab] = useState('ALL');
  const [roomTypes, setRoomTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterError, setFilterError] = useState('');
  const [hasMissingData, setHasMissingData] = useState(false);
  const [apiErrorText, setApiErrorText] = useState('');

  const [reports, setReports] = useState({
    R01: null,
    R02: null,
    R03: null,
    R04: null,
    R05: null,
    R06: null,
  });

  useEffect(() => {
    let active = true;
    roomApi
      .getAll()
      .then((res) => {
        if (!active) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        const seen = new Map();
        list.forEach((room) => {
          const rt = room.room_type;
          if (rt?.room_type_id && !seen.has(rt.room_type_id)) {
            seen.set(rt.room_type_id, rt.name || `Hạng phòng #${rt.room_type_id}`);
          }
        });
        setRoomTypes(Array.from(seen, ([id, name]) => ({ id, name })));
      })
      .catch(() => {
        if (active) setRoomTypes([]);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    const baseParams = {
      from_date: appliedFilters.from_date,
      to_date: appliedFilters.to_date,
    };
    const scopedParams = {
      ...baseParams,
      ...(appliedFilters.room_type_id
        ? { room_type_id: Number(appliedFilters.room_type_id) }
        : {}),
    };
    const r02Params = {
      ...scopedParams,
      granularity: appliedFilters.granularity || 'DAY',
    };

    const requests = [
      ['R01', () => reportApi.getOccupancy(scopedParams)],
      ['R02', () => reportApi.getRevenue(r02Params)],
      ['R03', () => reportApi.getBillingCashflow(baseParams)],
      ['R04', () => reportApi.getBookingFunnel(scopedParams)],
      ['R05', () => reportApi.getServices(baseParams)],
      ['R06', () => reportApi.getOperationsCsat(baseParams)],
    ];

    Promise.allSettled(requests.map(([, fn]) => fn())).then((results) => {
      if (!active) return;
      const nextReports = {};
      let missingAny = false;
      let firstError = '';

      results.forEach((res, idx) => {
        const code = requests[idx][0];
        if (res.status === 'fulfilled') {
          nextReports[code] = res.value?.data ?? null;
        } else {
          nextReports[code] = null;
          if (isReportEndpointUnavailable(res.reason)) {
            missingAny = true;
          } else if (!firstError) {
            firstError = res.reason?.message || 'Không thể tải dữ liệu báo cáo.';
          }
        }
      });

      setReports(nextReports);
      setHasMissingData(missingAny);
      setApiErrorText(firstError);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [appliedFilters]);

  const handleApplyFilters = (e) => {
    e.preventDefault();
    if (!draftFilters.from_date || !draftFilters.to_date) {
      setFilterError('Vui lòng chọn đầy đủ từ ngày và đến ngày.');
      return;
    }
    if (draftFilters.to_date <= draftFilters.from_date) {
      setFilterError('Ngày kết thúc phải lớn hơn ngày bắt đầu.');
      return;
    }
    setFilterError('');
    setLoading(true);
    setAppliedFilters({ ...draftFilters });
  };

  const handleResetFilters = () => {
    const reset = {
      from_date: defaultPeriod.from_date,
      to_date: defaultPeriod.to_date,
      room_type_id: '',
      granularity: 'DAY',
    };
    setFilterError('');
    setLoading(true);
    setDraftFilters(reset);
    setAppliedFilters(reset);
  };

  const handleRefresh = () => {
    setLoading(true);
    setAppliedFilters((prev) => ({ ...prev }));
  };

  const handleExportSummary = () => {
    const summaryRows = [
      {
        code: 'R01',
        name: 'Tỷ lệ lấp đầy',
        metric: 'Tỷ lệ lấp đầy',
        value: formatPct(reports.R01?.summary?.occupancy_rate_pct),
        detail: `${formatInt(reports.R01?.summary?.occupied_room_nights)} / ${formatInt(
          reports.R01?.summary?.total_room_nights
        )} đêm phòng`,
      },
      {
        code: 'R02',
        name: 'Doanh thu & Giá phòng',
        metric: 'Doanh thu có thuế',
        value: formatMoneyVnd(reports.R02?.summary?.gross_revenue),
        detail: `Giá phòng TB: ${formatMoneyVnd(reports.R02?.summary?.adr)} | RevPAR: ${formatMoneyVnd(
          reports.R02?.summary?.revpar
        )}`,
      },
      {
        code: 'R03',
        name: 'Công nợ & Dòng tiền',
        metric: 'Thực thu trong kỳ',
        value: formatMoneyVnd(reports.R03?.summary?.collected_total),
        detail: `Công nợ phải thu: ${formatMoneyVnd(
          reports.R03?.summary?.outstanding_ar_balance
        )} | Tạm tính đang ở: ${formatMoneyVnd(reports.R03?.summary?.unbilled_open_folio_total)}`,
      },
      {
        code: 'R04',
        name: 'Đặt phòng & Khuyến mãi',
        metric: 'Tổng đơn / Tỷ lệ hủy phòng',
        value: `${formatInt(reports.R04?.summary?.total_reservations)} đơn (${formatPct(
          reports.R04?.summary?.cancellation_rate_pct
        )})`,
        detail: `Số đêm ở TB: ${formatDecimal(
          reports.R04?.summary?.avg_length_of_stay_nights,
          'đêm'
        )} | Đặt trước TB: ${formatDecimal(reports.R04?.summary?.avg_lead_time_days, 'ngày')}`,
      },
      {
        code: 'R05',
        name: 'Dịch vụ bổ sung',
        metric: 'Doanh thu dịch vụ',
        value: formatMoneyVnd(reports.R05?.summary?.total_service_sales),
        detail: `Thời gian xử lý TB: ${formatDecimal(
          reports.R05?.summary?.avg_fulfillment_minutes,
          'phút'
        )} | Tỷ lệ dùng DV: ${formatPct(reports.R05?.summary?.service_attach_rate_pct)}`,
      },
      {
        code: 'R06',
        name: 'Vận hành & Đánh giá',
        metric: 'Hoàn thành dọn phòng / Điểm đánh giá',
        value: `${formatPct(reports.R06?.housekeeping?.completion_rate_pct)} / ${formatDecimal(
          reports.R06?.guest_satisfaction?.avg_rating,
          '★'
        )}`,
        detail: `Thời gian sửa TB: ${formatDecimal(
          reports.R06?.maintenance?.mttr_hours,
          'giờ'
        )} | Phòng tạm ngưng: ${formatInt(reports.R06?.maintenance?.out_of_order_rooms_now)}`,
      },
    ];

    exportCsv(
      `bao-cao-khach-san_${appliedFilters.from_date}_${appliedFilters.to_date}`,
      [
        { key: 'code', label: 'Mã' },
        { key: 'name', label: 'Báo cáo' },
        { key: 'metric', label: 'Chỉ tiêu chính' },
        { key: 'value', label: 'Giá trị' },
        { key: 'detail', label: 'Chi tiết' },
      ],
      summaryRows
    );
  };

  const showSection = (code) => activeTab === 'ALL' || activeTab === code;

  const r01 = reports.R01;
  const r02 = reports.R02;
  const r03 = reports.R03;
  const r04 = reports.R04;
  const r05 = reports.R05;
  const r06 = reports.R06;

  const r01Rows = r01?.breakdown_by_room_type ?? [];
  const r02Series = r02?.series ?? [];
  const r03Methods = r03?.collections_by_method ?? DEFAULT_PAYMENT_METHODS;
  const r03OpenFolios = r03?.open_folios ?? [];
  const r04Statuses = r04?.summary?.status_breakdown ?? {};
  const r04Promos = r04?.promo_performance ?? [];
  const r05Categories = r05?.breakdown_by_category ?? DEFAULT_SERVICE_CATEGORIES;
  const r06Ratings = r06?.guest_satisfaction?.rating_distribution ?? {
    5: null,
    4: null,
    3: null,
    2: null,
    1: null,
  };

  const granularityLabel =
    appliedFilters.granularity === 'MONTH'
      ? 'tháng'
      : appliedFilters.granularity === 'WEEK'
      ? 'tuần'
      : 'ngày';

  return (
    <div className="admin-dashboard report-page">
      <Reveal>
        <PageHead
          title="Báo cáo hoạt động khách sạn"
          subtitle={`Kỳ thống kê từ ${appliedFilters.from_date} đến ${appliedFilters.to_date}`}
        >
          <button
            type="button"
            className="dashboard-button"
            onClick={handleRefresh}
            disabled={loading}
          >
            {loading ? 'Đang tải...' : 'Làm mới'}
          </button>
          <button type="button" className="btn-primary" onClick={handleExportSummary}>
            Xuất CSV
          </button>
        </PageHead>
      </Reveal>

      <Reveal delay={40}>
        <form className="report-filter-bar" onSubmit={handleApplyFilters}>
          <div className="report-filter-field">
            <label htmlFor="rep-from-date">Từ ngày</label>
            <input
              id="rep-from-date"
              type="date"
              value={draftFilters.from_date}
              onChange={(e) =>
                setDraftFilters((p) => ({ ...p, from_date: e.target.value }))
              }
            />
          </div>

          <div className="report-filter-field">
            <label htmlFor="rep-to-date">Đến ngày</label>
            <input
              id="rep-to-date"
              type="date"
              value={draftFilters.to_date}
              onChange={(e) =>
                setDraftFilters((p) => ({ ...p, to_date: e.target.value }))
              }
            />
          </div>

          <div className="report-filter-field">
            <label htmlFor="rep-room-type">Hạng phòng</label>
            <select
              id="rep-room-type"
              value={draftFilters.room_type_id}
              onChange={(e) =>
                setDraftFilters((p) => ({ ...p, room_type_id: e.target.value }))
              }
            >
              <option value="">Tất cả hạng phòng</option>
              {roomTypes.map((rt) => (
                <option key={rt.id} value={rt.id}>
                  {rt.name}
                </option>
              ))}
            </select>
          </div>

          <div className="report-filter-field">
            <label htmlFor="rep-granularity">Xem theo</label>
            <select
              id="rep-granularity"
              value={draftFilters.granularity}
              onChange={(e) =>
                setDraftFilters((p) => ({ ...p, granularity: e.target.value }))
              }
            >
              <option value="DAY">Theo ngày</option>
              <option value="WEEK">Theo tuần</option>
              <option value="MONTH">Theo tháng</option>
            </select>
          </div>

          <button type="submit" className="btn-primary" disabled={loading}>
            Áp dụng bộ lọc
          </button>
          <button type="button" className="dashboard-button" onClick={handleResetFilters}>
            Đặt lại
          </button>
        </form>
      </Reveal>

      {filterError && (
        <div className="report-banner report-banner--error" role="alert">
          {filterError}
        </div>
      )}

      {!filterError && hasMissingData && (
        <div className="report-banner report-banner--warn" role="note">
          Chưa có dữ liệu báo cáo trong khoảng thời gian đã chọn.
        </div>
      )}

      {apiErrorText && (
        <div className="report-banner report-banner--error" role="alert">
          {apiErrorText}
        </div>
      )}

      <section className="report-kpi-grid" aria-label="Chỉ số tổng hợp">
        <article className="report-kpi-card report-kpi-card--featured">
          <span className="report-kpi-card-label">Doanh thu có thuế</span>
          <strong className="report-kpi-card-value">
            {formatMoneyVnd(r02?.summary?.gross_revenue)}
          </strong>
          <p className="report-kpi-card-note">
            Giá phòng TB: {formatMoneyVnd(r02?.summary?.adr)}
          </p>
        </article>

        <article className="report-kpi-card report-kpi-card--featured">
          <span className="report-kpi-card-label">Tỷ lệ lấp đầy</span>
          <strong className="report-kpi-card-value">
            {formatPct(r01?.summary?.occupancy_rate_pct)}
          </strong>
          <p className="report-kpi-card-note">
            {formatInt(r01?.summary?.occupied_room_nights)} / {formatInt(r01?.summary?.total_room_nights)} đêm khả dụng
          </p>
        </article>

        <article className="report-kpi-card">
          <span className="report-kpi-card-label">Thực thu trong kỳ</span>
          <strong className="report-kpi-card-value">
            {formatMoneyVnd(r03?.summary?.collected_total)}
          </strong>
          <p className="report-kpi-card-note">
            Công nợ phải thu: {formatMoneyVnd(r03?.summary?.outstanding_ar_balance)}
          </p>
        </article>

        <article className="report-kpi-card">
          <span className="report-kpi-card-label">Tổng lượt đặt phòng</span>
          <strong className="report-kpi-card-value">
            {formatInt(r04?.summary?.total_reservations)}
          </strong>
          <p className="report-kpi-card-note">
            Tỷ lệ hủy: {formatPct(r04?.summary?.cancellation_rate_pct)}
          </p>
        </article>

        <article className="report-kpi-card">
          <span className="report-kpi-card-label">Doanh thu dịch vụ</span>
          <strong className="report-kpi-card-value">
            {formatMoneyVnd(r05?.summary?.total_service_sales)}
          </strong>
          <p className="report-kpi-card-note">
            Xử lý TB: {formatDecimal(r05?.summary?.avg_fulfillment_minutes, 'phút')}
          </p>
        </article>

        <article className="report-kpi-card">
          <span className="report-kpi-card-label">Điểm đánh giá</span>
          <strong className="report-kpi-card-value">
            {formatDecimal(r06?.guest_satisfaction?.avg_rating, '★')}
          </strong>
          <p className="report-kpi-card-note">
            Hoàn thành dọn phòng: {formatPct(r06?.housekeeping?.completion_rate_pct)}
          </p>
        </article>
      </section>

      <div className="report-tabs" role="tablist" aria-label="Danh mục báo cáo">
        {REPORT_TABS.map((tab) => (
          <button
            key={tab.code}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.code}
            className={`report-tab-btn ${activeTab === tab.code ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.code)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {showSection('R01') && (
        <Reveal>
          <article className="dashboard-panel">
            <header className="panel-header">
              <div>
                <h2 className="panel-title">Tỷ lệ lấp đầy</h2>
                <p className="panel-subtitle">
                  Thống kê số đêm đã sử dụng trên tổng số đêm khả dụng của các phòng đang hoạt động.
                </p>
                <p className="report-note-muted">
                  ⓘ Tỷ lệ lấp đầy tính theo đêm lưu trú thực tế, nên mốc thời gian có thể khác với ngày xuất hóa đơn.
                </p>
              </div>
              <Tag tone={r01 ? 'success' : 'neutral'}>
                {r01 ? 'Đã cập nhật' : 'Chưa có dữ liệu'}
              </Tag>
            </header>

            <div className="report-mini-grid">
              <div className="report-kpi-box">
                <span>Phòng đang hoạt động</span>
                <strong>{formatInt(r01?.summary?.active_rooms)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Đêm khả dụng</span>
                <strong>{formatInt(r01?.summary?.total_room_nights)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Đêm có khách</span>
                <strong>{formatInt(r01?.summary?.occupied_room_nights)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Đêm còn trống</span>
                <strong>{formatInt(r01?.summary?.available_room_nights)}</strong>
              </div>
            </div>

            <div className="table-scroll">
              <table className="activity-table">
                <thead>
                  <tr>
                    <th scope="col">Hạng phòng</th>
                    <th scope="col" className="report-num">
                      Tổng đêm khả dụng
                    </th>
                    <th scope="col" className="report-num">
                      Đêm đã sử dụng
                    </th>
                    <th scope="col" className="report-num">
                      Tỷ lệ lấp đầy
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {r01Rows.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="cell-muted">
                        Chưa có dữ liệu tỷ lệ lấp đầy theo hạng phòng trong kỳ đã chọn.
                      </td>
                    </tr>
                  ) : (
                    r01Rows.map((row) => (
                      <tr key={row.room_type_id}>
                        <td className="cell-strong">{row.room_type_name}</td>
                        <td className="report-num">{formatInt(row.total_room_nights)}</td>
                        <td className="report-num">{formatInt(row.occupied_room_nights)}</td>
                        <td className="report-num">{formatPct(row.occupancy_rate_pct)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </Reveal>
      )}

      {showSection('R02') && (
        <Reveal>
          <article className="dashboard-panel">
            <header className="panel-header">
              <div>
                <h2 className="panel-title">Doanh thu &amp; Giá phòng</h2>
                <p className="panel-subtitle">
                  Tổng hợp doanh thu tiền phòng, dịch vụ, thuế và chỉ số giá bình quân theo hóa đơn phát hành.
                </p>
                <p className="report-note-muted">
                  ⓘ Doanh thu tổng hợp theo ngày xuất hóa đơn, khác với mốc tính theo đêm của tỷ lệ lấp đầy.
                </p>
              </div>
              <Tag tone={r02 ? 'success' : 'neutral'}>
                {r02 ? 'Đã cập nhật' : 'Chưa có dữ liệu'}
              </Tag>
            </header>

            <div className="report-mini-grid">
              <div className="report-kpi-box">
                <span>Số hóa đơn</span>
                <strong>{formatInt(r02?.summary?.invoice_count)} HĐ</strong>
              </div>
              <div className="report-kpi-box">
                <span>Doanh thu tiền phòng</span>
                <strong>{formatMoneyVnd(r02?.summary?.room_revenue)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Doanh thu dịch vụ</span>
                <strong>{formatMoneyVnd(r02?.summary?.service_revenue)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Doanh thu thuần</span>
                <strong>{formatMoneyVnd(r02?.summary?.net_revenue)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Thuế VAT</span>
                <strong>{formatMoneyVnd(r02?.summary?.tax_amount)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Doanh thu có thuế</span>
                <strong>{formatMoneyVnd(r02?.summary?.gross_revenue)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Giá phòng TB (ADR)</span>
                <strong>{formatMoneyVnd(r02?.summary?.adr)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>RevPAR</span>
                <strong>{formatMoneyVnd(r02?.summary?.revpar)}</strong>
              </div>
            </div>

            <div className="table-scroll">
              <table className="activity-table">
                <thead>
                  <tr>
                    <th scope="col">Mốc thời gian ({granularityLabel})</th>
                    <th scope="col" className="report-num">
                      Doanh thu phòng
                    </th>
                    <th scope="col" className="report-num">
                      Doanh thu dịch vụ
                    </th>
                    <th scope="col" className="report-num">
                      Doanh thu thuần
                    </th>
                    <th scope="col" className="report-num">
                      Doanh thu có thuế
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {r02Series.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="cell-muted">
                        Chưa có dữ liệu doanh thu theo {granularityLabel} trong kỳ đã chọn.
                      </td>
                    </tr>
                  ) : (
                    r02Series.map((pt) => (
                      <tr key={pt.bucket}>
                        <td className="cell-strong">{pt.bucket}</td>
                        <td className="report-num">{formatMoneyVnd(pt.room_revenue)}</td>
                        <td className="report-num">{formatMoneyVnd(pt.service_revenue)}</td>
                        <td className="report-num">{formatMoneyVnd(pt.net_revenue)}</td>
                        <td className="report-num">{formatMoneyVnd(pt.gross_revenue)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </article>
        </Reveal>
      )}

      {showSection('R03') && (
        <Reveal>
          <article className="dashboard-panel">
            <header className="panel-header">
              <div>
                <h2 className="panel-title">Công nợ &amp; Dòng tiền thực thu</h2>
                <p className="panel-subtitle">
                  Theo dõi tiền thực thu theo hình thức thanh toán, công nợ phải thu và chi phí phòng đang lưu trú.
                </p>
                <p className="report-note-muted">
                  ⓘ Phản ánh dòng tiền thực thu qua tiền mặt, chuyển khoản và công nợ, không phản ánh tỷ lệ lấp đầy.
                </p>
              </div>
              <Tag tone={r03 ? 'success' : 'neutral'}>
                {r03 ? 'Đã cập nhật' : 'Chưa có dữ liệu'}
              </Tag>
            </header>

            <div className="report-mini-grid">
              <div className="report-kpi-box">
                <span>Tổng phải thu</span>
                <strong>{formatMoneyVnd(r03?.summary?.billed_gross_total)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Thực thu trong kỳ</span>
                <strong>{formatMoneyVnd(r03?.summary?.collected_total)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Công nợ phải thu</span>
                <strong>{formatMoneyVnd(r03?.summary?.outstanding_ar_balance)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Tạm tính phòng đang ở</span>
                <strong>{formatMoneyVnd(r03?.summary?.unbilled_open_folio_total)}</strong>
              </div>
            </div>

            <div className="report-grid-2">
              <div className="table-scroll">
                <table className="report-table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Hình thức thanh toán</th>
                      <th scope="col" className="report-num">
                        Số giao dịch
                      </th>
                      <th scope="col" className="report-num">
                        Số tiền thực thu
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {r03Methods.map((m) => (
                      <tr key={m.method}>
                        <td className="cell-strong">
                          {PAYMENT_METHOD_LABELS[m.method] || m.method}
                        </td>
                        <td className="report-num">{formatInt(m.tx_count)}</td>
                        <td className="report-num">{formatMoneyVnd(m.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="table-scroll">
                <table className="report-table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Mã phiếu</th>
                      <th scope="col">Khách lưu trú</th>
                      <th scope="col">Phòng</th>
                      <th scope="col" className="report-num">
                        Chi phí tạm tính
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {r03OpenFolios.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="cell-muted">
                          Chưa có phòng đang mở sổ chi phí trong kỳ.
                        </td>
                      </tr>
                    ) : (
                      r03OpenFolios.map((f) => (
                        <tr key={f.folio_id}>
                          <td>#{f.folio_id}</td>
                          <td className="cell-strong">{f.guest_name}</td>
                          <td>{f.room_number}</td>
                          <td className="report-num">{formatMoneyVnd(f.accrued_amount)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </article>
        </Reveal>
      )}

      {showSection('R04') && (
        <Reveal>
          <article className="dashboard-panel">
            <header className="panel-header">
              <div>
                <h2 className="panel-title">Đặt phòng &amp; Khuyến mãi</h2>
                <p className="panel-subtitle">
                  Thống kê tình trạng đơn đặt phòng, tỷ lệ hủy và hiệu quả các chương trình ưu đãi.
                </p>
              </div>
              <Tag tone={r04 ? 'success' : 'neutral'}>
                {r04 ? 'Đã cập nhật' : 'Chưa có dữ liệu'}
              </Tag>
            </header>

            <div className="report-mini-grid">
              <div className="report-kpi-box">
                <span>Tổng lượt đặt</span>
                <strong>{formatInt(r04?.summary?.total_reservations)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Tỷ lệ hủy phòng</span>
                <strong>{formatPct(r04?.summary?.cancellation_rate_pct)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Tỷ lệ không đến</span>
                <strong>{formatPct(r04?.summary?.no_show_rate_pct)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Đặt trước TB / Số đêm TB</span>
                <strong>
                  {formatDecimal(r04?.summary?.avg_lead_time_days, 'ngày')} ·{' '}
                  {formatDecimal(r04?.summary?.avg_length_of_stay_nights, 'đêm')}
                </strong>
              </div>
            </div>

            <div className="report-grid-2">
              <div className="table-scroll">
                <table className="report-table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Trạng thái đặt phòng</th>
                      <th scope="col" className="report-num">
                        Số đơn
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(RESERVATION_STATUS_LABELS).map(([key, label]) => (
                      <tr key={key}>
                        <td>{label}</td>
                        <td className="report-num">{formatInt(r04Statuses[key])}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="table-scroll">
                <table className="report-table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Mã khuyến mãi</th>
                      <th scope="col">Hình thức</th>
                      <th scope="col" className="report-num">
                        Lượt áp dụng
                      </th>
                      <th scope="col" className="report-num">
                        Tổng tiền giảm
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {r04Promos.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="cell-muted">
                          Chưa có dữ liệu sử dụng mã khuyến mãi trong kỳ.
                        </td>
                      </tr>
                    ) : (
                      r04Promos.map((p) => (
                        <tr key={p.discount_id}>
                          <td className="cell-strong">{p.code}</td>
                          <td>{p.discount_type === 'PERCENT' ? 'Theo %' : 'Cố định'}</td>
                          <td className="report-num">{formatInt(p.usage_count)}</td>
                          <td className="report-num">{formatMoneyVnd(p.total_discount_amount)}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </article>
        </Reveal>
      )}

      {showSection('R05') && (
        <Reveal>
          <article className="dashboard-panel">
            <header className="panel-header">
              <div>
                <h2 className="panel-title">Dịch vụ bổ sung</h2>
                <p className="panel-subtitle">
                  Doanh thu theo nhóm dịch vụ, thời gian xử lý trung bình và tỷ lệ khách sử dụng dịch vụ.
                </p>
              </div>
              <Tag tone={r05 ? 'success' : 'neutral'}>
                {r05 ? 'Đã cập nhật' : 'Chưa có dữ liệu'}
              </Tag>
            </header>

            <div className="report-mini-grid">
              <div className="report-kpi-box">
                <span>Tổng đơn dịch vụ</span>
                <strong>{formatInt(r05?.summary?.total_orders)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Hoàn thành / Đang xử lý</span>
                <strong>
                  {formatInt(r05?.summary?.completed_orders)} /{' '}
                  {formatInt(r05?.summary?.in_progress_orders)}
                </strong>
              </div>
              <div className="report-kpi-box">
                <span>Doanh thu dịch vụ</span>
                <strong>{formatMoneyVnd(r05?.summary?.total_service_sales)}</strong>
              </div>
              <div className="report-kpi-box">
                <span>Thời gian xử lý TB</span>
                <strong>{formatDecimal(r05?.summary?.avg_fulfillment_minutes, 'phút')}</strong>
              </div>
            </div>

            <div className="table-scroll">
              <table className="activity-table">
                <thead>
                  <tr>
                    <th scope="col">Nhóm dịch vụ</th>
                    <th scope="col" className="report-num">
                      Số lượt gọi
                    </th>
                    <th scope="col" className="report-num">
                      Số lượng
                    </th>
                    <th scope="col" className="report-num">
                      Doanh thu
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {r05Categories.map((cat) => (
                    <tr key={cat.category}>
                      <td className="cell-strong">
                        {SERVICE_CATEGORY_LABELS[cat.category] || cat.category}
                      </td>
                      <td className="report-num">{formatInt(cat.order_items)}</td>
                      <td className="report-num">{formatDecimal(cat.quantity)}</td>
                      <td className="report-num">{formatMoneyVnd(cat.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </Reveal>
      )}

      {showSection('R06') && (
        <Reveal>
          <article className="dashboard-panel">
            <header className="panel-header">
              <div>
                <h2 className="panel-title">Buồng phòng, Bảo trì &amp; Đánh giá</h2>
                <p className="panel-subtitle">
                  Theo dõi tiến độ dọn phòng, thời gian khắc phục sự cố và đánh giá của khách lưu trú.
                </p>
              </div>
              <Tag tone={r06 ? 'success' : 'neutral'}>
                {r06 ? 'Đã cập nhật' : 'Chưa có dữ liệu'}
              </Tag>
            </header>

            <div className="report-grid-3">
              <div>
                <table className="report-table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Buồng phòng</th>
                      <th scope="col" className="report-num">
                        Kết quả
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Tổng công việc dọn phòng</td>
                      <td className="report-num">{formatInt(r06?.housekeeping?.total_active_tasks)}</td>
                    </tr>
                    <tr>
                      <td>Đã hoàn thành</td>
                      <td className="report-num">{formatInt(r06?.housekeeping?.completed_tasks)}</td>
                    </tr>
                    <tr>
                      <td>Đang chờ / Đang dọn</td>
                      <td className="report-num">
                        {formatInt(r06?.housekeeping?.pending_or_in_progress)}
                      </td>
                    </tr>
                    <tr>
                      <td>Tỷ lệ hoàn thành</td>
                      <td className="report-num">
                        {formatPct(r06?.housekeeping?.completion_rate_pct)}
                      </td>
                    </tr>
                    <tr>
                      <td>Thời gian dọn TB</td>
                      <td className="report-num">
                        {formatDecimal(r06?.housekeeping?.avg_turnaround_minutes, 'phút')}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div>
                <table className="report-table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Bảo trì</th>
                      <th scope="col" className="report-num">
                        Kết quả
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Tổng phiếu báo sự cố</td>
                      <td className="report-num">{formatInt(r06?.maintenance?.total_tickets)}</td>
                    </tr>
                    <tr>
                      <td>Đang mở / Đang sửa</td>
                      <td className="report-num">
                        {formatInt(r06?.maintenance?.open_or_in_progress)}
                      </td>
                    </tr>
                    <tr>
                      <td>Đã khắc phục / Đã đóng</td>
                      <td className="report-num">
                        {formatInt(r06?.maintenance?.resolved_or_closed)}
                      </td>
                    </tr>
                    <tr>
                      <td>Thời gian sửa TB</td>
                      <td className="report-num">
                        {formatDecimal(r06?.maintenance?.mttr_hours, 'giờ')}
                      </td>
                    </tr>
                    <tr>
                      <td>Phòng tạm ngưng hiện tại</td>
                      <td className="report-num">
                        {formatInt(r06?.maintenance?.out_of_order_rooms_now)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>

              <div>
                <table className="report-table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Đánh giá khách hàng</th>
                      <th scope="col" className="report-num">
                        Kết quả
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Số lượt đánh giá</td>
                      <td className="report-num">
                        {formatInt(r06?.guest_satisfaction?.review_count)}
                      </td>
                    </tr>
                    <tr>
                      <td>Điểm đánh giá</td>
                      <td className="report-num">
                        {formatDecimal(r06?.guest_satisfaction?.avg_rating, '/ 5')}
                      </td>
                    </tr>
                    <tr>
                      <td>Tỷ lệ đánh giá 5 sao</td>
                      <td className="report-num">
                        {formatPct(r06?.guest_satisfaction?.five_star_share_pct)}
                      </td>
                    </tr>
                    <tr>
                      <td>Số lượt 5★ / 4★ / 3★</td>
                      <td className="report-num">
                        {formatInt(r06Ratings['5'])} / {formatInt(r06Ratings['4'])} /{' '}
                        {formatInt(r06Ratings['3'])}
                      </td>
                    </tr>
                    <tr>
                      <td>Số lượt 2★ / 1★</td>
                      <td className="report-num">
                        {formatInt(r06Ratings['2'])} / {formatInt(r06Ratings['1'])}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </article>
        </Reveal>
      )}
    </div>
  );
}

// HMS-W4-THU: refined Admin reports UI in natural Vietnamese with R01-R06 tables
