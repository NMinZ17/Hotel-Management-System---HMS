import { useEffect, useMemo, useState } from 'react';
import Reveal from '../../../components/common/Reveal.jsx';
import { reportApi } from '../../../lib/api.js';
import {
  formatDecimal,
  formatInt,
  formatMoneyVnd,
  formatPct,
  getDefaultReportPeriod,
} from './reportContracts.js';

export default function DashboardR06Section({ onOpenReports }) {
  const period = useMemo(() => getDefaultReportPeriod(), []);
  const [data, setData] = useState({
    R01: null,
    R02: null,
    R03: null,
    R04: null,
    R05: null,
    R06: null,
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const params = { from_date: period.from_date, to_date: period.to_date };

    Promise.allSettled([
      reportApi.getOccupancy(params),
      reportApi.getRevenue({ ...params, granularity: 'DAY' }),
      reportApi.getBillingCashflow(params),
      reportApi.getBookingFunnel(params),
      reportApi.getServices(params),
      reportApi.getOperationsCsat(params),
    ])
      .then((results) => {
        if (!active) return;
        const keys = ['R01', 'R02', 'R03', 'R04', 'R05', 'R06'];
        const next = {};
        results.forEach((res, idx) => {
          next[keys[idx]] = res.status === 'fulfilled' ? res.value?.data ?? null : null;
        });
        setData(next);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [period.from_date, period.to_date]);

  const cards = [
    {
      code: 'R01',
      title: 'Công suất phòng',
      metrics: [
        { label: 'Tỷ lệ lấp đầy', value: formatPct(data.R01?.summary?.occupancy_rate_pct) },
        {
          label: 'Đêm đã bán / Khả dụng',
          value: `${formatInt(data.R01?.summary?.occupied_room_nights)} / ${formatInt(
            data.R01?.summary?.total_room_nights
          )}`,
        },
      ],
    },
    {
      code: 'R02',
      title: 'Doanh thu & Giá phòng',
      metrics: [
        { label: 'Doanh thu có thuế', value: formatMoneyVnd(data.R02?.summary?.gross_revenue) },
        {
          label: 'Giá phòng TB / RevPAR',
          value: `${formatMoneyVnd(data.R02?.summary?.adr)} · ${formatMoneyVnd(
            data.R02?.summary?.revpar
          )}`,
        },
      ],
    },
    {
      code: 'R03',
      title: 'Công nợ & Dòng tiền',
      metrics: [
        { label: 'Thực thu trong kỳ', value: formatMoneyVnd(data.R03?.summary?.collected_total) },
        {
          label: 'Công nợ phải thu',
          value: formatMoneyVnd(data.R03?.summary?.outstanding_ar_balance),
        },
      ],
    },
    {
      code: 'R04',
      title: 'Đặt phòng & Khuyến mãi',
      metrics: [
        {
          label: 'Tổng đơn / Tỷ lệ hủy phòng',
          value: `${formatInt(data.R04?.summary?.total_reservations)} · ${formatPct(
            data.R04?.summary?.cancellation_rate_pct
          )}`,
        },
        {
          label: 'Số đêm ở TB / Đặt trước TB',
          value: `${formatDecimal(
            data.R04?.summary?.avg_length_of_stay_nights,
            'đêm'
          )} · ${formatDecimal(data.R04?.summary?.avg_lead_time_days, 'ngày')}`,
        },
      ],
    },
    {
      code: 'R05',
      title: 'Dịch vụ bổ sung',
      metrics: [
        { label: 'Doanh thu dịch vụ', value: formatMoneyVnd(data.R05?.summary?.total_service_sales) },
        {
          label: 'Thời gian xử lý TB / Dùng DV',
          value: `${formatDecimal(
            data.R05?.summary?.avg_fulfillment_minutes,
            'phút'
          )} · ${formatPct(data.R05?.summary?.service_attach_rate_pct)}`,
        },
      ],
    },
    {
      code: 'R06',
      title: 'Vận hành & Hài lòng khách',
      metrics: [
        {
          label: 'Dọn phòng / Thời gian sửa TB',
          value: `${formatPct(data.R06?.housekeeping?.completion_rate_pct)} · ${formatDecimal(
            data.R06?.maintenance?.mttr_hours,
            'giờ'
          )}`,
        },
        {
          label: 'Điểm hài lòng khách',
          value: formatDecimal(data.R06?.guest_satisfaction?.avg_rating, '/ 5 ★'),
        },
      ],
    },
  ];

  return (
    <Reveal delay={60}>
      <section className="dashboard-panel" aria-label="Tổng hợp 6 chỉ tiêu vận hành">
        <header className="panel-header">
          <div>
            <h2 className="panel-title">Tổng hợp 6 chỉ tiêu vận hành</h2>
            <p className="panel-subtitle">
              {loading
                ? 'Đang tải số liệu tổng hợp...'
                : `Kỳ hiện tại từ ${period.from_date} đến ${period.to_date}`}
            </p>
          </div>
          <button
            type="button"
            className="link-button"
            onClick={onOpenReports}
            disabled={!onOpenReports}
          >
            Xem chi tiết báo cáo →
          </button>
        </header>

        <div className="dashboard-r06-grid">
          {cards.map((card) => (
            <article className="dashboard-r06-card" key={card.code}>
              <div className="dashboard-r06-head">
                <strong>
                  <span className="report-code-pill">{card.code}</span>
                  {card.title}
                </strong>
                <span className="panel-time">
                  {data[card.code] ? 'Đã cập nhật' : 'Chưa có dữ liệu'}
                </span>
              </div>
              <dl className="dashboard-r06-metrics">
                {card.metrics.map((m) => (
                  <div key={m.label}>
                    <dt>{m.label}</dt>
                    <dd>{m.value}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </div>
      </section>
    </Reveal>
  );
}
