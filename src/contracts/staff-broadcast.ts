import { z } from 'zod';

export const broadcastPrioritySchema = z.enum(['NORMAL', 'IMPORTANT', 'URGENT']);
export type BroadcastPriority = z.infer<typeof broadcastPrioritySchema>;

export const broadcastTargetTypeSchema = z.enum(['ALL', 'SPECIFIC']);
export type BroadcastTargetType = z.infer<typeof broadcastTargetTypeSchema>;

export const broadcastButtonStyleSchema = z.enum(['primary', 'default', 'danger', 'success']);
export type BroadcastButtonStyle = z.infer<typeof broadcastButtonStyleSchema>;

export const broadcastButtonActionSchema = z.enum(['DISMISS', 'LINK']);
export type BroadcastButtonAction = z.infer<typeof broadcastButtonActionSchema>;

export const broadcastButtonSchema = z
  .object({
    id: z.string().trim().min(1, 'ID nút không được để trống'),
    label: z
      .string()
      .trim()
      .min(1, 'Tên nút không được để trống')
      .max(50, 'Tên nút tối đa 50 ký tự'),
    style: broadcastButtonStyleSchema.default('primary'),
    action: broadcastButtonActionSchema.default('DISMISS'),
    url: z.string().trim().optional().nullable(),
  })
  .superRefine((data, ctx) => {
    if (data.action === 'LINK') {
      if (!data.url || data.url.trim() === '') {
        ctx.addIssue({
          code: 'custom',
          path: ['url'],
          message: 'Vui lòng nhập đường dẫn liên kết cho nút',
        });
      } else {
        try {
          const parsedUrl = new URL(data.url);
          if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
            throw new Error('Invalid protocol');
          }
        } catch {
          ctx.addIssue({
            code: 'custom',
            path: ['url'],
            message: 'Đường dẫn liên kết không hợp lệ (cần bắt đầu bằng http:// hoặc https://)',
          });
        }
      }
    }
  });
export type BroadcastButtonDto = z.infer<typeof broadcastButtonSchema>;

export const createStaffBroadcastSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập tiêu đề thông báo')
      .max(200, 'Tiêu đề tối đa 200 ký tự'),
    message: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập nội dung thông báo')
      .max(2000, 'Nội dung tối đa 2000 ký tự'),
    priority: broadcastPrioritySchema.default('NORMAL'),
    targetType: broadcastTargetTypeSchema.default('ALL'),
    targetUserIds: z.array(z.string().trim()).default([]),
    buttons: z
      .array(broadcastButtonSchema)
      .min(1, 'Cần ít nhất 1 nút phản hồi')
      .max(5, 'Tối đa 5 nút phản hồi')
      .default([
        {
          id: 'ack',
          label: 'Đã hiểu',
          style: 'primary',
          action: 'DISMISS',
        },
      ]),
    expiresAt: z.number().int().positive().nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.targetType === 'SPECIFIC' && data.targetUserIds.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetUserIds'],
        message: 'Vui lòng chọn ít nhất một nhân viên nhận thông báo',
      });
    }
  });

export type CreateStaffBroadcastInput = z.infer<typeof createStaffBroadcastSchema>;

export const posBroadcastRespondSchema = z.object({
  buttonId: z.string().trim().min(1, 'ID nút không được để trống'),
  buttonLabel: z.string().trim().min(1, 'Tên nút không được để trống').max(50),
});
export type PosBroadcastRespondInput = z.infer<typeof posBroadcastRespondSchema>;

export interface StaffBroadcastSummaryDto {
  id: string;
  title: string;
  message: string;
  priority: BroadcastPriority;
  targetType: BroadcastTargetType;
  targetUserIds: string[];
  buttons: BroadcastButtonDto[];
  status: 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
  expiresAt: number | null;
  createdAt: number;
  updatedAt: number;
  createdByName: string;
  totalTargets: number;
  deliveredCount: number;
  respondedCount: number;
}

export type DeliveryStatus = 'PENDING' | 'DELIVERED' | 'RESPONDED';

export interface StaffBroadcastRecipientDto {
  userId: string;
  displayName: string;
  username: string;
  roleName: string;
  deliveryStatus: DeliveryStatus;
  deliveredAt: number | null;
  respondedAt: number | null;
  clickedButtonId: string | null;
  clickedButtonLabel: string | null;
}

export interface ButtonStatDto {
  buttonId: string;
  label: string;
  count: number;
  percentage: number;
}

export interface StaffBroadcastDetailDto extends StaffBroadcastSummaryDto {
  recipients: StaffBroadcastRecipientDto[];
  buttonStats: ButtonStatDto[];
}

export interface PosActiveBroadcastDto {
  id: string;
  title: string;
  message: string;
  priority: BroadcastPriority;
  buttons: BroadcastButtonDto[];
  createdAt: number;
}
