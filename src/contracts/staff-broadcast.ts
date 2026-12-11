import { z } from 'zod';

export const broadcastPrioritySchema = z.enum(['NORMAL', 'IMPORTANT', 'URGENT']);
export type BroadcastPriority = z.infer<typeof broadcastPrioritySchema>;

export const broadcastDisplayModeSchema = z.enum([
  'MODAL_AND_TOAST',
  'TOAST_ONLY',
  'MODAL_BLOCKING',
]);
export type BroadcastDisplayMode = z.infer<typeof broadcastDisplayModeSchema>;

export const broadcastSoundModeSchema = z.enum(['DEFAULT', 'CHIME', 'ALARM', 'SILENT']);
export type BroadcastSoundMode = z.infer<typeof broadcastSoundModeSchema>;

export const broadcastTargetTypeSchema = z.enum(['ALL', 'ROLE', 'SPECIFIC']);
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
    displayMode: broadcastDisplayModeSchema.default('MODAL_AND_TOAST'),
    soundMode: broadcastSoundModeSchema.default('DEFAULT'),
    enableVibration: z.boolean().default(true),
    sendPush: z.boolean().default(true),
    targetType: broadcastTargetTypeSchema.default('ALL'),
    targetRoles: z.array(z.string().trim()).default([]),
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
    autoDismissSeconds: z.number().int().min(5).max(3600).nullable().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.targetType === 'SPECIFIC' && data.targetUserIds.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetUserIds'],
        message: 'Vui lòng chọn ít nhất một nhân viên nhận thông báo',
      });
    }
    if (data.targetType === 'ROLE' && data.targetRoles.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['targetRoles'],
        message: 'Vui lòng chọn ít nhất một vai trò nhân viên',
      });
    }
  });

export type CreateStaffBroadcastInput = z.input<typeof createStaffBroadcastSchema>;
export type CreateStaffBroadcastParsed = z.infer<typeof createStaffBroadcastSchema>;

export const storeBroadcastSettingsSchema = z.object({
  defaultPriority: broadcastPrioritySchema.default('NORMAL'),
  defaultDisplayMode: broadcastDisplayModeSchema.default('MODAL_AND_TOAST'),
  defaultSoundMode: broadcastSoundModeSchema.default('DEFAULT'),
  defaultEnableVibration: z.boolean().default(true),
  defaultSendPush: z.boolean().default(true),
  defaultAutoDismissSeconds: z.number().int().min(5).max(3600).nullable().default(null),
});
export type StoreBroadcastSettingsDto = z.infer<typeof storeBroadcastSettingsSchema>;

export const updateStoreBroadcastSettingsSchema = z.object({
  defaultPriority: broadcastPrioritySchema.optional(),
  defaultDisplayMode: broadcastDisplayModeSchema.optional(),
  defaultSoundMode: broadcastSoundModeSchema.optional(),
  defaultEnableVibration: z.boolean().optional(),
  defaultSendPush: z.boolean().optional(),
  defaultAutoDismissSeconds: z.number().int().min(5).max(3600).nullable().optional(),
  // Fallback unprefixed keys
  priority: broadcastPrioritySchema.optional(),
  displayMode: broadcastDisplayModeSchema.optional(),
  soundMode: broadcastSoundModeSchema.optional(),
  enableVibration: z.boolean().optional(),
  sendPush: z.boolean().optional(),
  autoDismissSeconds: z.number().int().min(5).max(3600).nullable().optional(),
});
export type UpdateStoreBroadcastSettingsInput = z.infer<typeof updateStoreBroadcastSettingsSchema>;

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
  displayMode: BroadcastDisplayMode;
  soundMode: BroadcastSoundMode;
  enableVibration: boolean;
  sendPush: boolean;
  targetType: BroadcastTargetType;
  targetRoles: string[];
  targetUserIds: string[];
  buttons: BroadcastButtonDto[];
  status: 'ACTIVE' | 'CANCELLED' | 'EXPIRED';
  expiresAt: number | null;
  autoDismissSeconds: number | null;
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
  displayMode: BroadcastDisplayMode;
  soundMode: BroadcastSoundMode;
  enableVibration: boolean;
  autoDismissSeconds: number | null;
  buttons: BroadcastButtonDto[];
  createdAt: number;
}
