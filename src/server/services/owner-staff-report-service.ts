import type {
  StaffReportEmployeeRowDto,
  StaffReportQuery,
  StaffReportResponseDto,
} from '@contracts/staff-report';
import { AppError } from '@server/lib/app-error';
import { OwnerRevenueReportRepository } from '@server/repositories/owner-revenue-report-repository';
import {
  businessDateForTimestamp,
  getZonedParts,
  resolveRevenueReportRange,
} from '@server/services/owner-revenue-report-service';
import type { AppEnv } from '@server/types';

function percentage(value: number, total: number) {
  return total > 0 ? Number(((value / total) * 100).toFixed(1)) : 0;
}

function growth(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

export class OwnerStaffReportService {
  private readonly repository: OwnerRevenueReportRepository;

  constructor(env: AppEnv['Bindings']) {
    this.repository = new OwnerRevenueReportRepository(env.DB);
  }

  async getStaffReport(
    storeId: string,
    query: StaffReportQuery,
    nowMs = Date.now(),
  ): Promise<StaffReportResponseDto> {
    const settings = await this.repository.getStoreSettings(storeId);
    if (!settings) throw new AppError('STORE_NOT_FOUND', 'Không tìm thấy cửa hàng.', 404);

    const timezone = settings.timezone || 'Asia/Ho_Chi_Minh';
    const cutoffMinutes = Math.max(0, Math.min(1_439, settings.businessDayCutoffMinutes ?? 0));
    const range = resolveRevenueReportRange(
      {
        ...query,
        reportType: 'STAFF_REVENUE',
        employeeId: null,
        hourMode: 'all',
        fromHour: 0,
        fromMinute: 0,
        toHour: 0,
        toMinute: 0,
      },
      timezone,
      cutoffMinutes,
      nowMs,
    );
    const duration = range.toMs - range.fromMs + 1;
    const previousFromMs = range.fromMs - duration;
    const previousToMs = range.fromMs - 1;

    const [members, allInvoices, allPreviousInvoices, allCancellations] = await Promise.all([
      this.repository.getStaffMembers(storeId),
      this.repository.getCompletedInvoices(storeId, range.fromMs, range.toMs),
      this.repository.getCompletedInvoices(storeId, previousFromMs, previousToMs),
      this.repository.getCancelledOrders(storeId, range.fromMs, range.toMs),
    ]);
    const memberIds = new Set(members.map((member) => member.userId));
    const invoices = allInvoices.filter((invoice) => memberIds.has(invoice.issuedBy));
    const previousInvoices = allPreviousInvoices.filter((invoice) =>
      memberIds.has(invoice.issuedBy),
    );
    const cancellations = allCancellations.filter((order) => memberIds.has(order.cancelledBy));

    const totalRevenue = invoices.reduce((sum, invoice) => sum + invoice.total, 0);
    const employeeRows: StaffReportEmployeeRowDto[] = members.map((member) => {
      const employeeInvoices = invoices.filter((invoice) => invoice.issuedBy === member.userId);
      const previousRevenue = previousInvoices
        .filter((invoice) => invoice.issuedBy === member.userId)
        .reduce((sum, invoice) => sum + invoice.total, 0);
      const employeeCancellations = cancellations.filter(
        (order) => order.cancelledBy === member.userId,
      );
      const netRevenue = employeeInvoices.reduce((sum, invoice) => sum + invoice.total, 0);
      const hourTotals = employeeInvoices.reduce((hours, invoice) => {
        const hour = getZonedParts(invoice.issuedAt, timezone).hour;
        hours.set(hour, (hours.get(hour) ?? 0) + invoice.total);
        return hours;
      }, new Map<number, number>());
      const peakHour = [...hourTotals.entries()].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? null;

      return {
        ...member,
        invoiceCount: employeeInvoices.length,
        grossRevenue: employeeInvoices.reduce((sum, invoice) => sum + invoice.subtotal, 0),
        discountAmount: employeeInvoices.reduce((sum, invoice) => sum + invoice.discountTotal, 0),
        netRevenue,
        averageRevenuePerInvoice:
          employeeInvoices.length > 0 ? Math.round(netRevenue / employeeInvoices.length) : 0,
        contributionPercentage: percentage(netRevenue, totalRevenue),
        revenueGrowthPercentage: growth(netRevenue, previousRevenue),
        cancellationCount: employeeCancellations.length,
        cancelledAmount: employeeCancellations.reduce((sum, order) => sum + order.total, 0),
        peakHour,
      };
    });

    const timelineMap = new Map<string, { revenue: number; invoiceCount: number }>();
    for (const invoice of invoices) {
      const key = businessDateForTimestamp(invoice.issuedAt, timezone, cutoffMinutes);
      const point = timelineMap.get(key) ?? { revenue: 0, invoiceCount: 0 };
      point.revenue += invoice.total;
      point.invoiceCount += 1;
      timelineMap.set(key, point);
    }
    const timeline = [...timelineMap.entries()]
      .toSorted(([left], [right]) => left.localeCompare(right))
      .map(([key, point]) => ({
        key,
        label: new Intl.DateTimeFormat('vi-VN', {
          timeZone: 'UTC',
          day: '2-digit',
          month: '2-digit',
        }).format(new Date(`${key}T00:00:00Z`)),
        ...point,
      }));

    const sortedEmployees = employeeRows.toSorted(
      (left, right) =>
        right.netRevenue - left.netRevenue ||
        left.displayName.localeCompare(right.displayName, 'vi'),
    );
    const totalCancelledAmount = cancellations.reduce((sum, order) => sum + order.total, 0);

    return {
      timeRange: query.timeRange,
      timezone,
      fromMs: range.fromMs,
      toMs: range.toMs,
      generatedAt: nowMs,
      summary: {
        totalEmployees: members.length,
        activeEmployees: members.filter((member) => member.status === 'ACTIVE').length,
        productiveEmployees: sortedEmployees.filter((employee) => employee.invoiceCount > 0).length,
        netRevenue: totalRevenue,
        invoiceCount: invoices.length,
        averageRevenuePerInvoice:
          invoices.length > 0 ? Math.round(totalRevenue / invoices.length) : 0,
        discountAmount: invoices.reduce((sum, invoice) => sum + invoice.discountTotal, 0),
        cancellationCount: cancellations.length,
        cancelledAmount: totalCancelledAmount,
      },
      employees: sortedEmployees,
      timeline,
    };
  }
}
