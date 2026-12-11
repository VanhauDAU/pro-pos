import { z } from 'zod';
import type { PosTheme } from './pos-theme';

export const openTableSchema = z.object({
  tableId: z.uuid(),
  expectedTableVersion: z.number().int().positive(),
});

export const createTakeawayOrderSchema = z.object({
  note: z.string().trim().max(500).nullable().optional(),
});

export const addOrderItemSchema = z.object({
  productId: z.uuid(),
  variantId: z.uuid().nullable().optional(),
  enteredUnitPriceVnd: z.number().int().nonnegative().optional(),
  quantityMilli: z.number().int().positive().max(1_000_000_000),
  timeStartedAtMs: z.number().int().positive().nullable().optional(),
  timeEndedAtMs: z.number().int().positive().nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
  expectedOrderVersion: z.number().int().positive(),
  discount: z
    .object({
      type: z.enum(['FIXED', 'PERCENT']),
      value: z.number().int().nonnegative(),
      reason: z.string().trim().min(1, 'Vui lòng nhập lý do giảm giá.').max(300),
    })
    .nullable()
    .optional(),
});

export const saveOrderItemSchema = addOrderItemSchema.omit({ expectedOrderVersion: true });

const saveOrderGuestSchema = z.object({
  guestCount: z.number().int().min(1).max(999).default(1),
  customerName: z.string().trim().max(100).nullable().optional(),
  customerPhone: z.string().trim().max(30).nullable().optional(),
  customerId: z.uuid().nullable().optional(),
});

export const openOrderCommandSchema = z
  .object({
    orderType: z.enum(['DINE_IN', 'TAKEAWAY']),
    tableId: z.uuid().optional(),
    expectedTableVersion: z.number().int().positive().optional(),
    items: z.array(saveOrderItemSchema).max(100),
    note: z.string().trim().max(500).nullable().optional(),
    guest: saveOrderGuestSchema.optional(),
    promotionIds: z.array(z.uuid()).max(50).optional(),
  })
  .superRefine((value, context) => {
    if (value.orderType === 'DINE_IN' && !value.tableId) {
      context.addIssue({ code: 'custom', path: ['tableId'], message: 'Thiếu bàn cần mở.' });
    }
    if (value.orderType === 'DINE_IN' && value.expectedTableVersion === undefined) {
      context.addIssue({
        code: 'custom',
        path: ['expectedTableVersion'],
        message: 'Thiếu phiên bản bàn.',
      });
    }
    if (value.orderType === 'TAKEAWAY' && value.items.length === 0) {
      context.addIssue({
        code: 'custom',
        path: ['items'],
        message: 'Đơn mang về cần ít nhất một mặt hàng.',
      });
    }
  });

export const saveExistingOrderCommandSchema = z
  .object({
    expectedOrderVersion: z.number().int().positive(),
    nextAction: z.enum(['STAY', 'BEGIN_CHECKOUT']).default('STAY'),
    addedItems: z.array(saveOrderItemSchema).max(100).default([]),
    updatedItems: z
      .array(
        z
          .object({
            itemId: z.uuid(),
            quantityMilli: z.number().int().nonnegative().max(1_000_000_000),
            variantId: z.uuid().nullable().optional(),
            enteredUnitPriceVnd: z.number().int().nonnegative().optional(),
            note: z.string().trim().max(500).nullable().optional(),
            discount: z
              .object({
                type: z.enum(['FIXED', 'PERCENT']),
                value: z.number().int().nonnegative(),
                reason: z.string().trim().min(1, 'Vui lòng nhập lý do giảm giá.').max(300),
              })
              .nullable()
              .optional(),
            removalReason: z.string().trim().max(500).optional(),
          })
          .superRefine((value, context) => {
            if (value.quantityMilli === 0 && !value.removalReason?.trim()) {
              context.addIssue({
                code: 'custom',
                path: ['removalReason'],
                message: 'Vui lòng nhập lý do xóa món.',
              });
            }
          }),
      )
      .max(100)
      .default([]),
    note: z.string().trim().max(500).nullable().optional(),
    guest: saveOrderGuestSchema.optional(),
    promotionIds: z.array(z.uuid()).max(50).optional(),
  })
  .refine((value) => value.addedItems.length + value.updatedItems.length <= 100, {
    message: 'Mỗi lần lưu tối đa 100 dòng thay đổi.',
    path: ['addedItems'],
  });

export type OpenOrderCommandInput = z.infer<typeof openOrderCommandSchema>;
export type SaveExistingOrderCommandInput = z.infer<typeof saveExistingOrderCommandSchema>;

export interface OrderCallBatchEntryDto {
  id: string;
  itemId: string | null;
  changeType: 'ADD' | 'ADJUST' | 'EDIT' | 'REMOVE';
  productId: string;
  variantId: string | null;
  productType: 'QUANTITY' | 'WEIGHT' | 'TIME';
  productName: string;
  variantName: string | null;
  unitName: string | null;
  unitPriceVnd: number;
  beforeQuantityMilli: number;
  deltaQuantityMilli: number;
  afterQuantityMilli: number;
  beforeNote: string | null;
  afterNote: string | null;
  beforeDiscount: { type: 'FIXED' | 'PERCENT'; value: number; reason: string | null } | null;
  afterDiscount: { type: 'FIXED' | 'PERCENT'; value: number; reason: string | null } | null;
  removalReason: string | null;
}

export interface OrderCallBatchDto {
  id: string;
  sequenceNo: number;
  actorId: string | null;
  actorName: string;
  createdAt: number;
  entries: OrderCallBatchEntryDto[];
}

export interface OrderCallBatchPageDto {
  items: OrderCallBatchDto[];
  nextBeforeSequence: number | null;
}

export interface PosOverviewTable {
  id: string;
  name: string;
  status: 'AVAILABLE' | 'OCCUPIED' | 'DISABLED';
  version: number;
  areaId: string;
  areaName: string;
  areaSortOrder: number;
  sortOrder: number;
  timeProductId?: string | null;
  timeProductName?: string | null;
  defaultPriceVnd?: number | null;
  defaultDurationSeconds?: number | null;
  activeOrderId: string | null;
  occupiedSince: number | null;
  timeSessionStatus?: 'RUNNING' | 'PAUSED' | 'ENDED' | null;
  totalVnd?: number;
  itemCount?: number;
  guestCount?: number | null;
}

export interface PosOverviewOrder {
  id: string;
  displayCode: string;
  orderType: 'DINE_IN' | 'TAKEAWAY';
  status: string;
  version: number;
  openedAt: number;
  itemCount: number;
  totalVnd: number;
  tableId?: string | null;
  tableName?: string | null;
  areaId?: string | null;
  areaName?: string | null;
  timeStatus?: string | null;
}

export interface PosOverviewSnapshot {
  tables: PosOverviewTable[];
  orders: PosOverviewOrder[];
  serverNowMs: number;
}

export interface PosStaffContext {
  posTheme: PosTheme;
  posThemeExpiresAt: number | null;
  storeId: string;
  storeName: string;
  employeeId: string;
  employeeName: string;
  storePhone?: string | null;
  storeAddress?: string | null;
  bankName?: string | null;
  bankAccountNumber?: string | null;
  bankAccountName?: string | null;
  permissions: string[];
  capabilities: {
    posRealtime: boolean;
    posCommandsV2: boolean;
    posPaymentSnapshotV2: boolean;
    posRealtimeDeltasV2: boolean;
  };
}

export interface PosOverviewDelta {
  order?: PosOverviewOrder;
  tables?: PosOverviewTable[];
  closedOrderId?: string;
  serverNowMs: number;
}

export interface OrderClosureSnapshot {
  orderId: string;
  status: 'CANCELLED';
  tableSummaries: PosOverviewTable[];
  serverNowMs: number;
}

export const updateOrderItemSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
  quantityMilli: z.number().int().positive().max(1_000_000_000),
  variantId: z.string().nullable().optional(),
  discount: z
    .object({
      type: z.enum(['FIXED', 'PERCENT']),
      value: z.number().int().nonnegative(),
      reason: z.string().trim().min(1, 'Vui lòng nhập lý do giảm giá.').max(300),
    })
    .nullable()
    .optional(),
  timeStartedAtMs: z.number().int().positive().nullable().optional(),
  timeEndedAtMs: z.number().int().positive().nullable().optional(),
  note: z.string().trim().max(500).nullable().optional(),
});

export const removeOrderItemSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do xóa').max(500),
});

export const removeTimeSessionSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
  reason: z.string().trim().min(1, 'Vui lòng nhập lý do xóa tiền giờ').max(500),
});

export const updateOrderNoteSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
  note: z.string().trim().max(500).nullable(),
});

export const checkoutSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
  paymentSnapshotId: z.string().trim().min(1).max(64).optional(),
  // Legacy bank-account rows backfilled from SQLite use a 32-character hex id;
  // newly created rows use UUIDs. Store ownership and active status are enforced
  // by the checkout service before the account can be used.
  bankAccountId: z.string().trim().min(1).max(64).optional(),
  method: z.enum(['CASH', 'BANK_TRANSFER']),
  cashReceivedVnd: z.number().int().nonnegative().nullable().optional(),
  allocations: z
    .array(
      z.object({
        method: z.enum(['CASH', 'BANK_TRANSFER']),
        amountVnd: z.number().int().nonnegative(),
        tenderedVnd: z.number().int().nonnegative().optional(),
      }),
    )
    .optional(),
  debtAmountVnd: z.number().int().nonnegative().default(0),
});

export const timeActionSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
});

export const updateTimeRangeSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
  startedAtMs: z.number().int().positive(),
  endedAtMs: z.number().int().positive().nullable(),
});

export const transferTableSchema = z.object({
  targetTableId: z.uuid(),
  expectedOrderVersion: z.number().int().positive(),
  expectedSourceTableVersion: z.number().int().positive(),
  expectedTargetTableVersion: z.number().int().positive(),
});

export const cancelOrderSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
  reason: z.string().trim().min(1).max(500),
});

export const stopTimeSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
});

export const resumeCheckoutSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
});

export const updateOrderGuestSchema = z.object({
  expectedOrderVersion: z.number().int().positive(),
  guestCount: z.number().int().positive().min(1).max(999),
  customerName: z.string().trim().max(100).nullable().optional(),
  customerPhone: z.string().trim().max(30).nullable().optional(),
  customerId: z.uuid().nullable().optional(),
});
