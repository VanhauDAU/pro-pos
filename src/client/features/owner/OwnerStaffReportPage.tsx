import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  FileExcelOutlined,
  FilterOutlined,
  RightOutlined,
  SearchOutlined,
  TrophyOutlined,
} from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import {
  Alert,
  Button,
  DatePicker,
  Drawer,
  Empty,
  Grid,
  Input,
  Select,
  Skeleton,
  message,
} from 'antd';
import dayjs from 'dayjs';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';

import { apiRequest } from '@client/lib/api';
import type {
  StaffReportEmployeeRowDto,
  StaffReportResponseDto,
  StaffReportTimeRange,
} from '@contracts/staff-report';

const { RangePicker } = DatePicker;

const RANGE_OPTIONS: Array<{ value: StaffReportTimeRange; label: string }> = [
  { value: 'today', label: 'Hôm nay' },
  { value: 'yesterday', label: 'Hôm qua' },
  { value: 'last_7_days', label: '7 ngày gần đây' },
  { value: 'this_week', label: 'Tuần này' },
  { value: 'last_week', label: 'Tuần trước' },
  { value: 'this_month', label: 'Tháng này' },
  { value: 'last_month', label: 'Tháng trước' },
  { value: 'this_year', label: 'Năm nay' },
  { value: 'custom', label: 'Khoảng tùy chọn' },
];

function money(value: number) {
  return `${new Intl.NumberFormat('vi-VN').format(value)} đ`;
}

function formatDateTime(value: number | null, timezone: string) {
  if (!value) return 'Chưa ghi nhận';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: timezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value));
}

function formatReportDate(value: number, timezone: string) {
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: timezone,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date(value));
}

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
}

function Growth({ value }: { value: number | null }) {
  if (value === null) return <span className="staff-report-growth is-new">Mới có doanh thu</span>;
  if (value === 0) return <span className="staff-report-growth">Không đổi</span>;
  const up = value > 0;
  return (
    <span className={`staff-report-growth ${up ? 'is-up' : 'is-down'}`}>
      {up ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
      {Math.abs(value)}%
    </span>
  );
}

function PerformanceChart({ data }: { data: StaffReportResponseDto }) {
  const max = Math.max(...data.timeline.map((point) => point.revenue), 1);
  return (
    <section className="staff-report-panel staff-report-chart-panel">
      <div className="staff-report-section-head">
        <div>
          <span>XU HƯỚNG CỬA HÀNG</span>
          <h2>Doanh thu theo ngày</h2>
        </div>
        <small>{data.summary.invoiceCount} hóa đơn hoàn tất</small>
      </div>
      {data.timeline.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có doanh thu trong kỳ" />
      ) : (
        <div className="staff-report-chart" role="img" aria-label="Biểu đồ doanh thu theo ngày">
          {data.timeline.map((point, index) => (
            <div className="staff-report-chart__column" key={point.key}>
              <motion.span
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: `${Math.max((point.revenue / max) * 100, 4)}%`, opacity: 1 }}
                transition={{ delay: index * 0.035, type: 'spring', stiffness: 110, damping: 18 }}
                title={`${point.label}: ${money(point.revenue)}`}
              />
              <small>{point.label}</small>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function EmployeeDetail({
  employee,
  timezone,
  onClose,
}: {
  employee: StaffReportEmployeeRowDto | null;
  timezone: string;
  onClose: () => void;
}) {
  const reduceMotion = useReducedMotion();
  return (
    <Drawer
      open={employee !== null}
      onClose={onClose}
      width={460}
      placement="right"
      className="staff-report-drawer"
      title="Chi tiết hiệu suất"
    >
      {employee ? (
        <motion.div
          className="staff-report-detail"
          initial={reduceMotion ? false : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 210, damping: 23 }}
        >
          <div className="staff-report-detail__identity">
            <span className="staff-report-avatar is-large">{initials(employee.displayName)}</span>
            <div>
              <h2>{employee.displayName}</h2>
              <p>
                {employee.roleName} · @{employee.username}
              </p>
              <span className={`staff-report-status is-${employee.status.toLowerCase()}`}>
                {employee.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã ngừng hoạt động'}
              </span>
            </div>
          </div>
          <div className="staff-report-detail__hero">
            <span>Doanh thu thuần</span>
            <strong>{money(employee.netRevenue)}</strong>
            <Growth value={employee.revenueGrowthPercentage} />
          </div>
          <div className="staff-report-detail__grid">
            <div>
              <span>Hóa đơn</span>
              <strong>{employee.invoiceCount}</strong>
            </div>
            <div>
              <span>Trung bình / HĐ</span>
              <strong>{money(employee.averageRevenuePerInvoice)}</strong>
            </div>
            <div>
              <span>Doanh thu gộp</span>
              <strong>{money(employee.grossRevenue)}</strong>
            </div>
            <div>
              <span>Giảm giá</span>
              <strong>{money(employee.discountAmount)}</strong>
            </div>
            <div>
              <span>Đơn hủy</span>
              <strong>{employee.cancellationCount}</strong>
            </div>
            <div>
              <span>Giá trị đơn hủy</span>
              <strong>{money(employee.cancelledAmount)}</strong>
            </div>
          </div>
          <div className="staff-report-detail__facts">
            <div>
              <ClockCircleOutlined />
              <span>Lần hoạt động gần nhất</span>
              <strong>{formatDateTime(employee.lastSeenAt, timezone)}</strong>
            </div>
            <div>
              <TrophyOutlined />
              <span>Khung giờ bán tốt nhất</span>
              <strong>
                {employee.peakHour === null
                  ? 'Chưa đủ dữ liệu'
                  : `${String(employee.peakHour).padStart(2, '0')}:00–${String((employee.peakHour + 1) % 24).padStart(2, '0')}:00`}
              </strong>
            </div>
          </div>
        </motion.div>
      ) : null}
    </Drawer>
  );
}

export function OwnerStaffReportPage() {
  const [messageApi, holder] = message.useMessage();
  const reduceMotion = useReducedMotion();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const [timeRange, setTimeRange] = useState<StaffReportTimeRange>('this_month');
  const [dates, setDates] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [search, setSearch] = useState('');
  const [role, setRole] = useState('all');
  const [status, setStatus] = useState<'all' | 'ACTIVE' | 'DISABLED'>('all');
  const [selected, setSelected] = useState<StaffReportEmployeeRowDto | null>(null);

  const queryString = useMemo(() => {
    const query = new URLSearchParams({ timeRange });
    if (timeRange === 'custom' && dates) {
      query.set('dateFrom', dates[0].format('YYYY-MM-DD'));
      query.set('dateTo', dates[1].format('YYYY-MM-DD'));
    }
    return query.toString();
  }, [dates, timeRange]);

  const report = useQuery({
    queryKey: ['owner-staff-report', queryString],
    queryFn: () =>
      apiRequest<StaffReportResponseDto>(`/api/v1/owner/analytics/reports/staff?${queryString}`),
    enabled: timeRange !== 'custom' || dates !== null,
  });
  const data = report.data;

  const roles = useMemo(
    () => [...new Set(data?.employees.map((employee) => employee.roleName) ?? [])].toSorted(),
    [data],
  );
  const filteredEmployees = useMemo(() => {
    const keyword = search.trim().toLocaleLowerCase('vi');
    return (data?.employees ?? []).filter(
      (employee) =>
        (role === 'all' || employee.roleName === role) &&
        (status === 'all' || employee.status === status) &&
        (!keyword ||
          employee.displayName.toLocaleLowerCase('vi').includes(keyword) ||
          employee.username.toLocaleLowerCase('vi').includes(keyword)),
    );
  }, [data, role, search, status]);

  const exportExcel = () => {
    if (!data) return;
    const rows = filteredEmployees.map((employee, index) => ({
      'Xếp hạng': index + 1,
      'Nhân viên': employee.displayName,
      'Tên đăng nhập': employee.username,
      'Vai trò': employee.roleName,
      'Trạng thái': employee.status === 'ACTIVE' ? 'Đang hoạt động' : 'Ngừng hoạt động',
      'Số hóa đơn': employee.invoiceCount,
      'Doanh thu gộp': employee.grossRevenue,
      'Giảm giá': employee.discountAmount,
      'Doanh thu thuần': employee.netRevenue,
      'Trung bình / hóa đơn': employee.averageRevenuePerInvoice,
      'Tỷ trọng (%)': employee.contributionPercentage,
      'Tăng trưởng (%)': employee.revenueGrowthPercentage ?? 'Mới',
      'Số đơn hủy': employee.cancellationCount,
      'Giá trị đơn hủy': employee.cancelledAmount,
      'Giờ bán tốt nhất': employee.peakHour === null ? '' : `${employee.peakHour}:00`,
      'Hoạt động gần nhất': formatDateTime(employee.lastSeenAt, data.timezone),
    }));
    const workbook = XLSX.utils.book_new();
    const worksheet = XLSX.utils.json_to_sheet(rows);
    worksheet['!cols'] = Object.keys(rows[0] ?? {}).map((key) => ({
      wch: Math.max(14, key.length + 3),
    }));
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Nhân viên');
    XLSX.writeFile(workbook, `bao-cao-nhan-vien-${dayjs(data.fromMs).format('YYYY-MM-DD')}.xlsx`);
    messageApi.success('Đã xuất báo cáo nhân viên');
  };

  const rangeText = data
    ? `${formatReportDate(data.fromMs, data.timezone)} – ${formatReportDate(data.toMs, data.timezone)}`
    : '';
  const maxRevenue = Math.max(...filteredEmployees.map((employee) => employee.netRevenue), 1);

  return (
    <div className="owner-staff-report-page">
      {holder}
      <motion.header
        className="staff-report-hero"
        initial={reduceMotion ? false : { opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
      >
        <div>
          <span>BÁO CÁO · NHÂN SỰ</span>
          <h1>Hiệu suất nhân viên</h1>
          <p>Doanh thu, hóa đơn và chất lượng vận hành trong một góc nhìn.</p>
        </div>
        <motion.div
          className="staff-report-export-action"
          whileTap={reduceMotion ? {} : { scale: 0.9, rotate: -2 }}
          transition={{ type: 'spring', stiffness: 420, damping: 20 }}
        >
          <Button
            className="staff-report-export-btn"
            icon={<FileExcelOutlined />}
            onClick={exportExcel}
            disabled={!data}
            aria-label="Xuất báo cáo nhân viên ra Excel"
            title="Xuất Excel"
          >
            <span className="staff-report-export-label">Xuất Excel</span>
          </Button>
        </motion.div>
      </motion.header>

      <motion.section
        className="staff-report-filter-bar"
        initial={reduceMotion ? false : { opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.08, type: 'spring', stiffness: 190, damping: 22 }}
      >
        <label>
          <span>
            <CalendarOutlined /> Thời gian
          </span>
          <Select
            value={timeRange}
            options={RANGE_OPTIONS}
            onChange={(value) => {
              setTimeRange(value);
              if (value !== 'custom') setDates(null);
            }}
          />
        </label>
        {timeRange === 'custom' ? (
          <label className="is-date-range">
            <span>Khoảng ngày</span>
            <RangePicker
              value={dates}
              format="DD/MM/YYYY"
              allowClear={false}
              onChange={(value) => setDates(value as [dayjs.Dayjs, dayjs.Dayjs] | null)}
            />
          </label>
        ) : null}
        <div className="staff-report-filter-spacer" />
        <small>{rangeText}</small>
      </motion.section>

      {report.isError ? (
        <Alert
          showIcon
          type="error"
          title="Chưa tải được báo cáo nhân viên"
          description="Vui lòng kiểm tra kết nối và thử lại."
          action={<Button onClick={() => void report.refetch()}>Thử lại</Button>}
        />
      ) : timeRange === 'custom' && dates === null ? (
        <div className="staff-report-loading">
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Chọn ngày bắt đầu và kết thúc để xem báo cáo"
          />
        </div>
      ) : report.isLoading || !data ? (
        <div className="staff-report-loading">
          <Skeleton active paragraph={{ rows: 9 }} />
        </div>
      ) : (
        <AnimatePresence mode="wait">
          <motion.div
            key={queryString}
            className="staff-report-content"
            initial={reduceMotion ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24 }}
          >
            <section className="staff-report-kpis" aria-label="Chỉ số tổng quan">
              {[
                {
                  label: 'Doanh thu nhân viên',
                  value: money(data.summary.netRevenue),
                  detail: `${data.summary.invoiceCount} hóa đơn`,
                  tone: 'blue',
                },
                {
                  label: 'Nhân viên có doanh thu',
                  value: `${data.summary.productiveEmployees}/${data.summary.totalEmployees}`,
                  detail: `${data.summary.activeEmployees} đang hoạt động`,
                  tone: 'green',
                },
                {
                  label: 'Trung bình / hóa đơn',
                  value: money(data.summary.averageRevenuePerInvoice),
                  detail: `Giảm giá ${money(data.summary.discountAmount)}`,
                  tone: 'violet',
                },
                {
                  label: 'Đơn đã hủy',
                  value: String(data.summary.cancellationCount),
                  detail: money(data.summary.cancelledAmount),
                  tone: 'orange',
                },
              ].map((item, index) => (
                <motion.article
                  className={`staff-report-kpi is-${item.tone}`}
                  key={item.label}
                  initial={
                    reduceMotion
                      ? false
                      : isMobile
                        ? { opacity: 0, x: 24, scale: 0.96 }
                        : { opacity: 0, y: 14, scale: 0.98 }
                  }
                  animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                  whileTap={reduceMotion ? {} : { scale: 0.975 }}
                  transition={{
                    delay: index * (isMobile ? 0.085 : 0.055),
                    type: 'spring',
                    stiffness: 190,
                    damping: 19,
                  }}
                >
                  <span>{item.label}</span>
                  <strong>{item.value}</strong>
                  <small>{item.detail}</small>
                </motion.article>
              ))}
            </section>

            <PerformanceChart data={data} />

            <section className="staff-report-panel staff-report-ranking-panel">
              <div className="staff-report-section-head">
                <div>
                  <span>XẾP HẠNG HIỆU SUẤT</span>
                  <h2>Chi tiết theo nhân viên</h2>
                </div>
                <small>{filteredEmployees.length} kết quả</small>
              </div>
              <div className="staff-report-list-filters">
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder="Tìm tên hoặc tài khoản"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
                <Select
                  value={role}
                  onChange={setRole}
                  suffixIcon={<FilterOutlined />}
                  options={[
                    { value: 'all', label: 'Tất cả vai trò' },
                    ...roles.map((item) => ({ value: item, label: item })),
                  ]}
                />
                <Select
                  value={status}
                  onChange={setStatus}
                  options={[
                    { value: 'all', label: 'Tất cả trạng thái' },
                    { value: 'ACTIVE', label: 'Đang hoạt động' },
                    { value: 'DISABLED', label: 'Đã ngừng' },
                  ]}
                />
              </div>

              {filteredEmployees.length === 0 ? (
                <Empty description="Không có nhân viên phù hợp bộ lọc" />
              ) : (
                <div className="staff-report-ranking-list">
                  <div className="staff-report-ranking-head" aria-hidden="true">
                    <span>Nhân viên</span>
                    <span>Hóa đơn</span>
                    <span>Doanh thu</span>
                    <span>TB / hóa đơn</span>
                    <span>Tăng trưởng</span>
                    <span />
                  </div>
                  {filteredEmployees.map((employee, index) => (
                    <motion.button
                      type="button"
                      className="staff-report-employee-row"
                      key={employee.userId}
                      onClick={() => setSelected(employee)}
                      initial={
                        reduceMotion
                          ? false
                          : isMobile
                            ? { opacity: 0, y: 18, scale: 0.985 }
                            : { opacity: 0, x: -12 }
                      }
                      animate={{ opacity: 1, x: 0, y: 0, scale: 1 }}
                      whileTap={reduceMotion ? {} : { scale: 0.985 }}
                      transition={{
                        delay: Math.min(index * (isMobile ? 0.055 : 0.035), 0.32),
                        type: isMobile ? 'spring' : 'tween',
                        stiffness: 210,
                        damping: 22,
                      }}
                    >
                      <span className="staff-report-employee">
                        <span className={`staff-report-rank is-${Math.min(index + 1, 4)}`}>
                          #{index + 1}
                        </span>
                        <span className="staff-report-avatar">
                          {initials(employee.displayName)}
                        </span>
                        <span className="staff-report-employee__copy">
                          <strong>{employee.displayName}</strong>
                          <small>
                            {employee.roleName} · @{employee.username}
                          </small>
                          <span className="staff-report-mobile-progress">
                            <motion.i
                              initial={reduceMotion ? false : { scaleX: 0 }}
                              animate={{ scaleX: 1 }}
                              transition={{ delay: 0.18 + index * 0.045, duration: 0.48 }}
                              style={{
                                width: `${(employee.netRevenue / maxRevenue) * 100}%`,
                                transformOrigin: 'left center',
                              }}
                            />
                          </span>
                        </span>
                      </span>
                      <span data-label="Hóa đơn">
                        <strong>{employee.invoiceCount}</strong>
                        <small>{employee.contributionPercentage}% tổng DT</small>
                      </span>
                      <span data-label="Doanh thu">
                        <strong>{money(employee.netRevenue)}</strong>
                        <small>Giảm {money(employee.discountAmount)}</small>
                      </span>
                      <span data-label="TB / hóa đơn">
                        <strong>{money(employee.averageRevenuePerInvoice)}</strong>
                        <small>{employee.cancellationCount} đơn hủy</small>
                      </span>
                      <span data-label="Tăng trưởng">
                        <Growth value={employee.revenueGrowthPercentage} />
                      </span>
                      <RightOutlined className="staff-report-row-arrow" />
                    </motion.button>
                  ))}
                </div>
              )}
            </section>
          </motion.div>
        </AnimatePresence>
      )}
      <EmployeeDetail
        employee={selected}
        timezone={data?.timezone ?? 'Asia/Ho_Chi_Minh'}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}
