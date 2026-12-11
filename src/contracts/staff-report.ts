import { z } from 'zod';

const dateOnlySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày phải có dạng YYYY-MM-DD');

export const staffReportQuerySchema = z
  .object({
    timeRange: z
      .enum([
        'today',
        'yesterday',
        'last_7_days',
        'this_week',
        'last_week',
        'this_month',
        'last_month',
        'this_year',
        'custom',
      ])
      .default('this_month'),
    dateFrom: dateOnlySchema.optional().nullable(),
    dateTo: dateOnlySchema.optional().nullable(),
  })
  .superRefine((value, context) => {
    if (value.timeRange !== 'custom') return;
    if (!value.dateFrom || !value.dateTo) {
      context.addIssue({
        code: 'custom',
        path: ['dateFrom'],
        message: 'Vui lòng chọn đủ ngày bắt đầu và ngày kết thúc.',
      });
      return;
    }
    if (value.dateFrom > value.dateTo) {
      context.addIssue({
        code: 'custom',
        path: ['dateTo'],
        message: 'Ngày kết thúc phải từ ngày bắt đầu trở đi.',
      });
    }
  });

export type StaffReportQuery = z.infer<typeof staffReportQuerySchema>;
export type StaffReportTimeRange = StaffReportQuery['timeRange'];

export interface StaffReportSummaryDto {
  totalEmployees: number;
  activeEmployees: number;
  productiveEmployees: number;
  netRevenue: number;
  invoiceCount: number;
  averageRevenuePerInvoice: number;
  discountAmount: number;
  cancellationCount: number;
  cancelledAmount: number;
}

export interface StaffReportEmployeeRowDto {
  userId: string;
  displayName: string;
  username: string;
  roleName: string;
  status: 'ACTIVE' | 'DISABLED';
  lastSeenAt: number | null;
  invoiceCount: number;
  grossRevenue: number;
  discountAmount: number;
  netRevenue: number;
  averageRevenuePerInvoice: number;
  contributionPercentage: number;
  revenueGrowthPercentage: number | null;
  cancellationCount: number;
  cancelledAmount: number;
  peakHour: number | null;
}

export interface StaffReportTimelinePointDto {
  key: string;
  label: string;
  revenue: number;
  invoiceCount: number;
}

export interface StaffReportResponseDto {
  timeRange: StaffReportTimeRange;
  timezone: string;
  fromMs: number;
  toMs: number;
  generatedAt: number;
  summary: StaffReportSummaryDto;
  employees: StaffReportEmployeeRowDto[];
  timeline: StaffReportTimelinePointDto[];
}
