import 'antd/dist/reset.css';
import '@client/styles/base.css';
import './mobile-product-picker.css';

import {
  AppstoreFilled,
  AppstoreOutlined,
  BankOutlined,
  BarChartOutlined,
  BellOutlined,
  BookOutlined,
  CarOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleFilled,
  CloseCircleOutlined,
  CloseOutlined,
  CoffeeOutlined,
  CopyOutlined,
  CreditCardOutlined,
  CustomerServiceOutlined,
  DeleteOutlined,
  DownOutlined,
  EditOutlined,
  EllipsisOutlined,
  EnvironmentOutlined,
  FileTextOutlined,
  FireFilled,
  FireOutlined,
  GiftOutlined,
  HistoryOutlined,
  HomeOutlined,
  LaptopOutlined,
  LeftOutlined,
  LogoutOutlined,
  MedicineBoxOutlined,
  MinusOutlined,
  PauseCircleOutlined,
  PhoneOutlined,
  PlayCircleOutlined,
  PlusCircleOutlined,
  PlusOutlined,
  PrinterOutlined,
  QrcodeOutlined,
  RightOutlined,
  SearchOutlined,
  ShopOutlined,
  ShoppingCartOutlined,
  ShoppingOutlined,
  SkinOutlined,
  SmileOutlined,
  StopOutlined,
  SwapOutlined,
  SyncOutlined,
  TagsFilled,
  TagsOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  ToolOutlined,
  UnlockOutlined,
  UpOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Avatar,
  Button,
  Card,
  Checkbox,
  ConfigProvider,
  Divider,
  Drawer,
  Dropdown,
  Empty,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Result,
  Select,
  Skeleton,
  Space,
  Spin,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import type { MenuProps } from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import {
  lazy,
  memo,
  Suspense,
  type ReactNode,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Navigate, useLocation, useNavigate, useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';

import type { AuthContextResponse } from '@contracts/auth';
import type { AppBootstrapResponse } from '@contracts/app-bootstrap';
import { posThumbnailUrl } from '@contracts/media';
import type {
  OrderCallBatchDto,
  OrderCallBatchPageDto,
  OrderClosureSnapshot,
  PosOverviewOrder,
  PosOverviewSnapshot,
  PosOverviewTable,
  PosStaffContext,
} from '@contracts/pos';
import type {
  GuestOrderRequestDto,
  ServiceRequestDto,
  TableOpenRequestDto,
} from '@contracts/qr-order';
import type { BankAccountDto, StorePrintSettings } from '@contracts/store';
import type { PricingConfigSnapshot } from '@domain/pricing/types';
import {
  buildPrintDataFromInvoice,
  buildPrintDataFromQuote,
  type PosReceiptPrintOptions,
} from '@domain/receipt/receipt-generator';
import { buildFixedVietQrImageUrl } from '@domain/receipt/receipt-document';
import { PosCustomerSelector } from './PosCustomerSelector';
import { MobileCatalogList } from './MobileCatalogList';
import { MobileProductRow } from './MobileProductRow';
import { MobileAddDishTab } from './MobileAddDishTab';
import { closedOrderExit, useClosedOrderExit } from './useClosedOrderExit';
import { runIdempotentAction } from './idempotent-action';
import { quickCashAmounts } from './quick-cash';
import { isCustomVariantName } from './variant-name';
import { getPosCustomerAccess } from './pos-customer-access';
import { PickerProductImage } from './PickerProductImage';
import {
  DESKTOP_PRIORITY_PRODUCT_IMAGES,
  MOBILE_PRIORITY_PRODUCT_IMAGES,
  posCatalogQueryOptions,
  type CatalogProduct,
  type CatalogVariant,
} from './pos-catalog-query';
import { posThemePrimaryColor } from '@contracts/pos-theme';
import { PosAppSplash } from './PosAppSplash';
import { PosThemeOverlay, posThemeShellClass, usePosTheme } from './PosTheme';
import { StaffDateTimeInput } from './StaffDateTimeInput';
import { toast } from 'sonner';
import type { CustomerSummary } from '@contracts/customer';
import type { PosPromotionOption, PromotionPreviewResult } from '@contracts/promotion';
import { PushNotificationControl } from '@client/features/pwa/PushNotificationControl';
import { PosWeatherSettingItem } from '@client/features/weather/PosWeatherSettingItem';
import {
  invoicePrintIdentity,
  PaymentSubmissionGuard,
  printIdentityAfterCheckout,
  provisionalPrintIdentity,
} from '@client/lib/print-document-identity';
import { ApiError, apiRequest, jsonRequest } from '@client/lib/api';
import {
  finishPosInteraction,
  setPosPerformanceCsrfToken,
  startPosInteraction,
} from '@client/lib/pos-performance';
import {
  playCancelOrderSound,
  playOrderSaveSound,
  playPaymentSuccessSound,
} from '@client/lib/sound';
import { RealtimeProvider, useRealtime } from '@client/realtime/RealtimeProvider';
import {
  armPaymentReturn,
  clearPaymentPageActive,
  isReturningFromPayment,
  markPaymentNavigationStarted,
} from './payment-return-state';
import { canonicalPaymentPath } from './payment-navigation';
import { posErrorText } from './pos-error';
import { orderQuoteQueryOptions, quoteIsVerifiedForInteraction } from './pos-order-query';
import {
  PosNotificationsProvider,
  StaffBottomNav,
  StaffHeader,
  StaffNotificationCenter,
  usePosNotifications,
} from './StaffPosShellShared';

function prefersReducedMotion() {
  return (
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  );
}

const OwnerInvoicesPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerInvoicesPage');
  return { default: module.OwnerInvoicesPage };
});

const OrderDetailPage = lazy(async () => {
  const module = await import('./OrderDetailPage');
  return { default: module.OrderDetailPage };
});

const OwnerProductReportPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerProductReportPage');
  return { default: module.OwnerProductReportPage };
});

const OwnerRevenueReportPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerRevenueReportPage');
  return { default: module.OwnerRevenueReportPage };
});

const OwnerCategoryDetailPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerCatalogPages');
  return { default: module.OwnerCategoryDetailPage };
});

const OwnerCategoryListPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerCatalogPages');
  return { default: module.OwnerCategoryListPage };
});

const OwnerProductFormPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerCatalogPages');
  return { default: module.OwnerProductFormPage };
});

const OwnerProductListPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerCatalogPages');
  return { default: module.OwnerProductListPage };
});

const OwnerCustomerDetailPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerCustomerPages');
  return { default: module.OwnerCustomerDetailPage };
});

const OwnerCustomerFormPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerCustomerPages');
  return { default: module.OwnerCustomerFormPage };
});

const OwnerCustomerGroupFormPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerCustomerPages');
  return { default: module.OwnerCustomerGroupFormPage };
});

const OwnerCustomerGroupListPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerCustomerPages');
  return { default: module.OwnerCustomerGroupListPage };
});

const OwnerCustomerListPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerCustomerPages');
  return { default: module.OwnerCustomerListPage };
});

const OwnerEmployeeFormPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerStaffPages');
  return { default: module.OwnerEmployeeFormPage };
});

const OwnerStaffListPage = lazy(async () => {
  const module = await import('@client/features/owner/OwnerStaffPages');
  return { default: module.OwnerStaffListPage };
});

const ReceiptPreviewModal = lazy(async () => {
  const module = await import('./ReceiptPreviewModal');
  return { default: module.ReceiptPreviewModal };
});

const ReceiptPreviewPaper = lazy(async () => {
  const module = await import('./ReceiptPreviewModal');
  return { default: module.ReceiptPreviewPaper };
});

const TableQrModal = lazy(async () => {
  const module = await import('@client/components/TableQrModal');
  return { default: module.TableQrModal };
});

const StaffPrinterSettingsPage = lazy(async () => {
  const module = await import('./StaffPrinterSettingsPage');
  return { default: module.StaffPrinterSettingsPage };
});

/**
 * A job handed to the Print Agent is only queued; "Đã in" would be a guess. The agent's
 * PRINT_JOB_COMPLETED / FAILED events report the real outcome as toasts.
 */
function receiptPrintStatus(result: { success: boolean; isRemote?: boolean }) {
  if (!result.success) return 'FAILED' as const;
  return result.isRemote ? ('SENT' as const) : ('PRINTED' as const);
}

async function printReceipt(
  options: PosReceiptPrintOptions,
  documentIdentity?: {
    type: 'invoice' | 'provisional' | 'debt_payment';
    id: string;
  },
  csrfToken?: string | null,
) {
  const printer = await import('@client/lib/pos-receipt-printer');
  return printer.smartPrintReceipt(options, documentIdentity, csrfToken);
}

function PosRouteLoadingFallback() {
  return (
    <div aria-label="Đang tải nội dung" style={{ minHeight: 320, padding: 24, background: '#fff' }}>
      <Skeleton active title={{ width: '36%' }} paragraph={{ rows: 6 }} />
    </div>
  );
}

function ReceiptPreviewLoadingModal({ title, onCancel }: { title: string; onCancel: () => void }) {
  return (
    <Modal open title={title} footer={null} width={650} centered onCancel={onCancel}>
      <Skeleton active title={false} paragraph={{ rows: 10 }} />
    </Modal>
  );
}

function renderLazyPosRoute(content: ReactNode) {
  return <Suspense fallback={<PosRouteLoadingFallback />}>{content}</Suspense>;
}

const BRAND = '#0975f7';

const PAYMENT_SUCCESS_AUTO_CLOSE_MS = 5_000;
const MOBILE_PULL_REFRESH_THRESHOLD_PX = 64;
const MOBILE_PULL_REFRESH_MAX_PX = 96;
const MOBILE_PULL_REFRESH_LOADING_PX = 52;

const ALL_CATEGORY_ICON = <AppstoreFilled />;

function normalizeCategoryName(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('vi-VN')
    .replace(/đ/g, 'd')
    .trim();
}

function categoryNameIncludes(name: string, keywords: string[]) {
  return keywords.some(
    (keyword) =>
      name === keyword ||
      name.startsWith(`${keyword} `) ||
      name.endsWith(` ${keyword}`) ||
      name.includes(` ${keyword} `),
  );
}

function categoryIcon(name: string): ReactNode {
  const normalized = normalizeCategoryName(name);

  if (
    categoryNameIncludes(normalized, [
      'do an',
      'mon an',
      'thuc an',
      'do nuong',
      'banh',
      'com',
      'pho',
      'bun',
      'food',
    ])
  ) {
    return <FireOutlined />;
  }
  if (
    categoryNameIncludes(normalized, [
      'do uong',
      'nuoc',
      'ca phe',
      'coffee',
      'tra',
      'bia',
      'ruou',
      'drink',
    ])
  ) {
    return <CoffeeOutlined />;
  }
  if (categoryNameIncludes(normalized, ['dich vu', 'service', 'sua chua', 'bao tri'])) {
    return <ToolOutlined />;
  }
  if (categoryNameIncludes(normalized, ['quan ao', 'thoi trang', 'giay', 'tui', 'fashion'])) {
    return <SkinOutlined />;
  }
  if (
    categoryNameIncludes(normalized, ['dien tu', 'cong nghe', 'may tinh', 'dien thoai', 'laptop'])
  ) {
    return <LaptopOutlined />;
  }
  if (categoryNameIncludes(normalized, ['suc khoe', 'thuoc', 'y te', 'duoc'])) {
    return <MedicineBoxOutlined />;
  }
  if (categoryNameIncludes(normalized, ['xe', 'van chuyen', 'giao hang', 'transport'])) {
    return <CarOutlined />;
  }
  if (categoryNameIncludes(normalized, ['sach', 'van phong pham', 'giao duc', 'book'])) {
    return <BookOutlined />;
  }
  if (categoryNameIncludes(normalized, ['gia dung', 'noi that', 'nha cua', 'home'])) {
    return <HomeOutlined />;
  }
  if (categoryNameIncludes(normalized, ['giai tri', 'am nhac', 'game', 'tro choi'])) {
    return <CustomerServiceOutlined />;
  }

  const hash = [...normalized].reduce((value, char) => value + char.charCodeAt(0), 0);
  const icons = [<TagsFilled />, <ShoppingOutlined />, <ThunderboltOutlined />, <SmileOutlined />];
  return icons[hash % icons.length];
}

type StaffContext = PosStaffContext;

type PosTable = PosOverviewTable;

interface OrderQuote {
  order: {
    id: string;
    displayCode: string | null;
    orderType: 'DINE_IN' | 'TAKEAWAY';
    tableId: string | null;
    tableName: string | null;
    areaName: string | null;
    version: number;
    openedAt: number;
    openedByName?: string | null;
    status: 'OPEN' | 'PAYMENT_PENDING' | 'PAID' | 'CANCELLED';
    note: string | null;
    guestCount?: number;
    customerName?: string | null;
    customerPhone?: string | null;
    customerId?: string | null;
    hasCallHistory: boolean;
  };
  items: Array<{
    id: string;
    productId: string;
    variantId: string | null;
    productType: 'QUANTITY' | 'WEIGHT';
    productName: string;
    variantName: string | null;
    priceVariantCount: number;
    unitName: string | null;
    unitPriceVnd: number;
    quantityMilli: number;
    note: string | null;
    discountType: 'FIXED' | 'PERCENT' | null;
    discountInputValue: number | null;
    discountReason: string | null;
    grossLineTotalVnd: number;
    discountAmountVnd: number;
    netLineTotalVnd: number;
    promotionGift?: {
      promotionId: string;
      promotionName: string;
    };
  }>;
  time: null | {
    status: 'RUNNING' | 'PAUSED' | 'ENDED';
    startedAtMs: number;
    endedAtMs: number | null;
    pausedAtMs?: number | null;
    elapsedSeconds: number;
    amountBeforeRoundingVnd: number;
    amountAfterRoundingVnd: number;
    segments: Array<{
      type: 'FIRST_PERIOD' | 'SPECIAL' | 'BASE';
      name: string;
      startedAtMs: number;
      endedAtMs: number;
      elapsedSeconds: number;
      priceVnd: number;
      durationSeconds: number;
      amountBeforeRoundingVnd: number;
    }>;
    pricingConfig: PricingConfigSnapshot;
    tableSegments?: Array<{
      tableId: string;
      tableName: string;
      startedAtMs: number;
      endedAtMs: number | null;
      elapsedSeconds: number;
      amountBeforeRoundingVnd: number;
      amountAfterRoundingVnd: number;
      pricingConfig: PricingConfigSnapshot;
    }>;
  };
  subtotalVnd: number;
  discountTotalVnd: number;
  itemDiscountTotalVnd: number;
  promotionDiscountVnd: number;
  promotions: PosPromotionOption[];
  promotion: PosPromotionOption | null;
  promotionOptions: PosPromotionOption[];
  totalVnd: number;
  bankSettings?: {
    bankName: string | null;
    bankAccountNumber: string | null;
    bankAccountName: string | null;
  } | null;
  bankAccounts: BankAccountDto[];
}

interface OrderMutationSnapshot {
  clientMutationId: string;
  quote: OrderQuote;
  order: OrderQuote['order'];
  items: OrderQuote['items'];
  totals: {
    subtotalVnd: number;
    discountTotalVnd: number;
    totalVnd: number;
  };
  tableSummaries: PosTable[];
  orderVersion: number;
  serverNowMs: number;
  callBatch?: OrderCallBatchDto;
  paymentSnapshot?: PaymentSnapshotResult;
}

interface PaymentSnapshotResult {
  paymentSnapshotId: string;
  frozenAt: number;
  orderVersion: number;
  orderId: string;
  status: 'PAYMENT_PENDING';
  stoppedAt: number;
  quote: OrderQuote;
  tableSummary: PosTable | null;
}

interface PendingSavedItemEdit {
  variantId?: string | null;
  enteredUnitPriceVnd?: number;
  note?: string | null;
  discount?: null | {
    type: 'FIXED' | 'PERCENT';
    value: number;
    reason: string;
  };
  removalReason?: string;
}

const promotionTypeCopy: Record<PosPromotionOption['type'], string> = {
  FIXED_AMOUNT: 'Giảm theo số tiền',
  PERCENT: 'Giảm theo phần trăm',
  FLAT_PRICE: 'Đồng giá',
  GIFT: 'Tặng món',
};

function promotionBenefitCopy(promotion: PosPromotionOption) {
  if (promotion.type === 'GIFT') {
    return promotion.giftProductNames.length > 0
      ? `Tặng ${promotion.giftProductNames.join(', ')}`
      : 'Tặng món';
  }
  if (promotion.type === 'FLAT_PRICE') {
    const flatPrice = formatMoney(promotion.value ?? 0);
    return promotion.discountAmountVnd > 0
      ? `Đồng giá ${flatPrice} · -${formatMoney(promotion.discountAmountVnd)}`
      : `Đồng giá ${flatPrice}`;
  }
  return promotion.discountAmountVnd > 0 ? `-${formatMoney(promotion.discountAmountVnd)}` : '0đ';
}

function promotionTargetName(target: PosPromotionOption['configuredProductTargets'][number]) {
  return isCustomVariantName(target.variantName)
    ? `${target.productName} · ${target.variantName}`
    : target.productName;
}

function formatPromotionQuantity(quantityMilli: number) {
  return new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(quantityMilli / 1000);
}

function PromotionOptionDetails({ option }: { option: PosPromotionOption }) {
  const configuredTargets = option.configuredProductTargets;
  return (
    <div className="staff-promotion-option__details">
      {option.type === 'GIFT' ? (
        <>
          {configuredTargets.length > 0 ? (
            <div>
              <span>Điều kiện mua {option.giftBuyAny ? 'một trong các món' : 'đủ các món'}:</span>
              <ul>
                {configuredTargets.map((target) => (
                  <li key={`${target.productId}:${target.variantId ?? ''}`}>
                    {promotionTargetName(target)} × {target.requiredQuantity}
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <span>Điều kiện: Hóa đơn đủ điều kiện chương trình</span>
          )}
          <div>
            <span>Quà tặng:</span>{' '}
            <strong>{option.giftProductNames.join(', ') || 'Chưa xác định'}</strong>
            {option.maximumGiftQuantity ? ` · tối đa ${option.maximumGiftQuantity}` : ''}
          </div>
        </>
      ) : option.type === 'FLAT_PRICE' && option.flatPriceItems.length > 0 ? (
        <div>
          <span>Món được đồng giá trong đơn:</span>
          <ul>
            {option.flatPriceItems.map((item) => (
              <li key={`${item.productId}:${item.variantId ?? ''}`}>
                {item.productName}
                {isCustomVariantName(item.variantName) ? ` · ${item.variantName}` : ''} · SL:{' '}
                {formatPromotionQuantity(item.quantityMilli)} ·{' '}
                {formatMoney(item.originalUnitPriceVnd)}/món → {formatMoney(item.flatUnitPriceVnd)}
                /món
              </li>
            ))}
          </ul>
        </div>
      ) : option.scope === 'INVOICE' ? (
        <span>Phạm vi áp dụng: Toàn bộ hóa đơn</span>
      ) : option.scope === 'CATEGORY' ? (
        <div>
          <span>Danh mục áp dụng:</span>{' '}
          <strong>{option.categoryNames.join(', ') || 'Chưa xác định'}</strong>
        </div>
      ) : (
        <div>
          <span>Sản phẩm áp dụng:</span>
          <ul>
            {configuredTargets.map((target) => (
              <li key={`${target.productId}:${target.variantId ?? ''}`}>
                {promotionTargetName(target)}
              </li>
            ))}
          </ul>
        </div>
      )}
      {option.type === 'PERCENT' && option.maximumDiscountVnd ? (
        <span>Giảm tối đa: {formatMoney(option.maximumDiscountVnd)}</span>
      ) : null}
    </div>
  );
}

function PosPromotionModal({
  open,
  options,
  appliedIds,
  loading,
  onClose,
  onApply,
}: {
  open: boolean;
  options: PosPromotionOption[];
  appliedIds: string[];
  loading: boolean;
  onClose: () => void;
  onApply: (ids: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>(appliedIds);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) setSelected(appliedIds);
    wasOpenRef.current = open;
  }, [appliedIds, open]);

  const eligibleCount = useMemo(() => options.filter((o) => o.eligible).length, [options]);

  return (
    <Modal
      open={open}
      centered
      width={680}
      title={
        <div className="staff-promotion-modal-title">
          <GiftOutlined className="staff-promotion-modal-title__icon" />
          <span>Khuyến mại & Giảm giá</span>
        </div>
      }
      onCancel={onClose}
      className="staff-promotion-modal"
      footer={
        <div className="staff-promotion-modal-footer">
          <div className="staff-promotion-modal-footer__left">
            {appliedIds.length > 0 || selected.length > 0 ? (
              <Button
                danger
                type="text"
                disabled={loading}
                onClick={() => {
                  setSelected([]);
                  onApply([]);
                }}
                className="staff-promotion-clear-btn"
              >
                Bỏ tất cả khuyến mại
              </Button>
            ) : null}
          </div>
          <div className="staff-promotion-modal-footer__right">
            <Button disabled={loading} onClick={onClose} className="staff-promotion-cancel-btn">
              Đóng
            </Button>
            <Button
              type="primary"
              loading={loading}
              onClick={() => onApply(selected)}
              className="staff-promotion-apply-btn"
            >
              {selected.length > 0 ? `Áp dụng (${selected.length})` : 'Áp dụng'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="staff-promotion-modal__header-bar">
        <div className="staff-promotion-modal__stats">
          <strong>
            {options.length > 0
              ? `Khả dụng: ${eligibleCount}/${options.length} chương trình`
              : 'Chương trình khuyến mại'}
          </strong>
          <span>Đã chọn {selected.length} chương trình</span>
        </div>
        <small className="staff-promotion-modal__hint">
          Có thể chọn đồng thời nhiều chương trình đủ điều kiện
        </small>
      </div>

      <div className="staff-promotion-modal__list">
        {options.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Hiện không có chương trình khuyến mại nào"
            style={{ padding: '36px 0' }}
          />
        ) : (
          options.map((option) => {
            const isSelected = selected.includes(option.id);
            return (
              <div
                key={option.id}
                role="button"
                tabIndex={option.eligible ? 0 : -1}
                className={`staff-promotion-option ${isSelected ? 'is-selected' : ''} ${!option.eligible ? 'is-disabled' : ''}`}
                onClick={() => {
                  if (!option.eligible) return;
                  setSelected((current) =>
                    current.includes(option.id)
                      ? current.filter((id) => id !== option.id)
                      : [...current, option.id],
                  );
                }}
                onKeyDown={(e) => {
                  if ((e.key === 'Enter' || e.key === ' ') && option.eligible) {
                    e.preventDefault();
                    setSelected((current) =>
                      current.includes(option.id)
                        ? current.filter((id) => id !== option.id)
                        : [...current, option.id],
                    );
                  }
                }}
              >
                <div className="staff-promotion-option__check">
                  <Checkbox
                    checked={isSelected}
                    disabled={!option.eligible}
                    onChange={(e) => {
                      e.stopPropagation();
                      setSelected((current) =>
                        e.target.checked
                          ? [...current, option.id]
                          : current.filter((id) => id !== option.id),
                      );
                    }}
                  />
                </div>

                <div className="staff-promotion-option__main">
                  <div className="staff-promotion-option__title-row">
                    <strong className="staff-promotion-option__name">{option.name}</strong>
                    <span
                      className={`staff-promotion-option__type-tag staff-promotion-option__type-tag--${option.type.toLowerCase()}`}
                    >
                      {promotionTypeCopy[option.type]}
                    </span>
                  </div>

                  <div className="staff-promotion-option__conditions">
                    {option.minimumOrderVnd > 0 ? (
                      <span className="staff-promotion-condition-badge">
                        Đơn tối thiểu: {formatMoney(option.minimumOrderVnd)}
                      </span>
                    ) : null}
                    {option.type === 'GIFT' && option.giftProductNames.length > 0 ? (
                      <span className="staff-promotion-gift-badge">
                        Tặng: {option.giftProductNames.join(', ')}
                      </span>
                    ) : null}
                  </div>

                  <PromotionOptionDetails option={option} />

                  {!option.eligible ? (
                    <div className="staff-promotion-option__ineligible">
                      <CloseCircleFilled className="staff-promotion-ineligible-icon" />
                      <span>Chưa đủ điều kiện{option.reason ? `: ${option.reason}` : ''}</span>
                    </div>
                  ) : null}
                </div>

                <div className="staff-promotion-option__benefit">
                  <b>{promotionBenefitCopy(option)}</b>
                </div>
              </div>
            );
          })
        )}
      </div>
    </Modal>
  );
}

interface DraftLine {
  id: string;
  product: CatalogProduct;
  variant: CatalogVariant;
  quantityMilli: number;
  note: string | null;
  discountType: 'FIXED' | 'PERCENT' | null;
  discountInputValue: number | null;
  discountReason: string | null;
}

interface EditingOrderItem {
  source: 'DRAFT' | 'SAVED';
  id: string;
  productId: string;
  variantId: string | null;
  productType: 'QUANTITY' | 'WEIGHT';
  productName: string;
  variantName: string | null;
  unitName: string | null;
  unitPriceVnd: number;
  quantityMilli: number;
  note: string;
  grossLineTotalVnd: number;
  discountAmountVnd: number;
  discountType: 'FIXED' | 'PERCENT' | null;
  discountInputValue: number | null;
  discountReason: string | null;
  netLineTotalVnd: number;
  enteredUnitPriceVnd?: number;
  discardOnCancel?: boolean | undefined;
}

interface InvoiceDetail {
  invoice: {
    id: string;
    orderId: string;
    displayCode: string;
    subtotal: number;
    discountTotal: number;
    total: number;
    status: 'COMPLETED' | 'CANCELLED';
    issuedAt: number;
    snapshotJson: string;
    orderType: 'DINE_IN' | 'TAKEAWAY';
  };
  lines: Array<{
    id: string;
    lineType: 'PRODUCT' | 'TIME';
    description: string;
    quantityMilli: number;
    unitPrice: number;
    discountAmount: number;
    lineTotal: number;
    grossLineTotal: number;
    priceVariantCount: number;
    snapshotJson: string;
  }>;
  payment: {
    id: string;
    method: 'CASH' | 'BANK_TRANSFER';
    amount: number;
    cashReceived: number | null;
    cashChange: number | null;
    status: 'SUCCEEDED' | 'FAILED';
    createdAt: number;
  };
  allocations: Array<{
    id: string;
    method: 'CASH' | 'BANK_TRANSFER' | 'DEBT';
    amountVnd: number;
    tenderedVnd: number | null;
    bankAccountId: string | null;
    bankAccountSnapshotJson: string | null;
    createdAt: number;
  }>;
  snapshot: Record<string, unknown> | null;
}

function calculateLineTotal(unitPriceVnd: number, quantityMilli: number) {
  return Math.round((unitPriceVnd * quantityMilli) / 1000);
}

const MONEY_FORMATTER = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' });
const DECIMAL_FORMATTER = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });

function formatMoney(value: number) {
  return MONEY_FORMATTER.format(value);
}

function ItemDiscountDetail({
  amount,
  reason,
  promotionGift,
}: {
  amount: number;
  reason: string | null;
  promotionGift?: { promotionName: string; promotionId?: string } | undefined | null;
}) {
  if (amount <= 0) return null;
  if (promotionGift) {
    return (
      <span className="staff-item-discount-detail staff-item-discount-detail--promotion">
        <strong>Quà tặng khuyến mãi: -{formatMoney(amount)}</strong>
        <small>Chương trình: {promotionGift.promotionName}</small>
      </span>
    );
  }
  return (
    <span className="staff-item-discount-detail">
      <strong>Giảm thủ công: -{formatMoney(amount)}</strong>
      <small>Lý do: {reason || 'Chưa có lý do'}</small>
    </span>
  );
}

function calculateDiscountAmount(
  grossLineTotalVnd: number,
  type: 'FIXED' | 'PERCENT' | null | undefined,
  inputValue: number | null,
) {
  if (!type || inputValue === null) return 0;
  const amount =
    type === 'PERCENT' ? Math.floor((grossLineTotalVnd * inputValue + 50) / 100) : inputValue;
  return Math.min(grossLineTotalVnd, amount);
}

function formatDecimal(value: number) {
  return DECIMAL_FORMATTER.format(value);
}

function getWeightUnit(unitName: string | null | undefined): string {
  if (!unitName) return 'kg';
  const lower = unitName.trim().toLowerCase();
  if (['kg', 'g', 'lạng', 'gram', 'kilogram', 'kg.'].includes(lower)) {
    return unitName.trim();
  }
  return 'kg';
}

function getProductInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const p0 = parts[0];
  const p1 = parts[1];
  if (p0 && p1) {
    return (p0.slice(0, 1) + p1.slice(0, 1)).toUpperCase();
  }
  return name.trim().slice(0, 2).toUpperCase();
}

function formatItemQuantity(
  productType: 'QUANTITY' | 'WEIGHT',
  quantityMilli: number,
  unitName: string | null,
) {
  const value = formatDecimal(quantityMilli / 1000);
  if (productType === 'WEIGHT') {
    return `${value} ${getWeightUnit(unitName)}`;
  }
  return `${value}x`;
}

function formatMinuteOfDay(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
}

function formatWeekdays(mask: number) {
  if (mask === 127) return 'Tất cả các ngày';
  const labels = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
  return labels.filter((_, index) => (mask & (1 << index)) !== 0).join(', ');
}

function formatPriceRate(priceVnd: number, durationSeconds: number) {
  const duration = durationSeconds === 3600 ? 'giờ' : formatElapsed(durationSeconds);
  return `${formatMoney(priceVnd)}/${duration}`;
}

function formatElapsed(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remainder = seconds % 60;
  return [hours, minutes, remainder].map((value) => String(value).padStart(2, '0')).join(':');
}

function formatRequestAge(createdAt: number, now: number) {
  return formatElapsed(Math.max(0, Math.floor((now - createdAt) / 1000)));
}

function requestUrgency(createdAt: number, now: number) {
  const seconds = Math.max(0, Math.floor((now - createdAt) / 1000));
  if (seconds >= 300)
    return { className: 'is-critical', color: 'error' as const, label: 'Quá 5 phút' };
  if (seconds >= 120)
    return { className: 'is-warning', color: 'warning' as const, label: 'Cần xử lý' };
  return { className: 'is-fresh', color: 'processing' as const, label: 'Mới nhận' };
}

function formatPreciseTime(timestamp: number) {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(timestamp);
}

function useServerNow(serverTimeOffsetMs: number) {
  const [now, setNow] = useState(() => Date.now() + serverTimeOffsetMs);
  useEffect(() => {
    const update = () => setNow(Date.now() + serverTimeOffsetMs);
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [serverTimeOffsetMs]);
  return now;
}

function formatDurationVietnamese(seconds: number | null | undefined) {
  if (!seconds || seconds <= 0) return '0 giây';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts: string[] = [];
  if (h > 0) parts.push(`${h} giờ`);
  if (m > 0) parts.push(`${m} phút`);
  if (s > 0 || parts.length === 0) parts.push(`${s} giây`);
  return parts.join(' ');
}

/** Current time, refreshed every second only while `active`. */
function useTickingNow(active: boolean, offsetMs = 0): number {
  const [now, setNow] = useState(() => Date.now() + offsetMs);
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now() + offsetMs);
    const timer = window.setInterval(() => setNow(Date.now() + offsetMs), 1000);
    return () => window.clearInterval(timer);
  }, [active, offsetMs]);
  return now;
}

type LiveElapsedTextProps = {
  /** Seconds the server counted when the quote was fetched. */
  baseSeconds: number;
  /** Local time the quote was fetched, or null when the clock is not running. */
  runningSinceMs: number | null;
  format: (seconds: number) => string;
};

/**
 * Ticking time label. It owns the 1 s interval so only this text re-renders each second,
 * not the whole order editor.
 */
const LiveElapsedText = memo(function LiveElapsedText({
  baseSeconds,
  runningSinceMs,
  format,
}: LiveElapsedTextProps) {
  const now = useTickingNow(runningSinceMs !== null);
  const extra =
    runningSinceMs === null ? 0 : Math.max(0, Math.floor((now - runningSinceMs) / 1000));
  return <>{format(baseSeconds + extra)}</>;
});

type DraftElapsedTextProps = {
  startMs: number | null;
  endMs: number | null;
  serverTimeOffsetMs: number;
  live: Omit<LiveElapsedTextProps, 'format'>;
};

/** Billable time of an edited range; an open range counts up to the server's "now". */
const DraftElapsedText = memo(function DraftElapsedText({
  startMs,
  endMs,
  serverTimeOffsetMs,
  live,
}: DraftElapsedTextProps) {
  const now = useTickingNow(startMs !== null && endMs === null, serverTimeOffsetMs);
  if (startMs === null) return <LiveElapsedText {...live} format={formatElapsed} />;
  const effectiveEndMs = endMs ?? now;
  const seconds = effectiveEndMs <= startMs ? 0 : Math.floor((effectiveEndMs - startMs) / 1000);
  return <>{formatElapsed(seconds)}</>;
});

function formatClock(timestamp: number) {
  return new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).format(timestamp);
}

function formatDateTime(timestamp: number) {
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  return `${hours}:${minutes} ${day}/${month}/${year}`;
}

function errorText(error: unknown) {
  return posErrorText(error);
}

function mutationHeaders(csrfToken: string) {
  return { 'X-CSRF-Token': csrfToken, 'Idempotency-Key': crypto.randomUUID() };
}

/** POST through `runIdempotentAction`, so a re-tap after a lost response is not applied twice. */
function idempotentJsonRequest<T>(
  scope: string,
  csrfToken: string,
  path: string,
  body: unknown,
): Promise<T> {
  return runIdempotentAction(scope, `${csrfToken}\n${path}\n${JSON.stringify(body)}`, (key) =>
    jsonRequest<T>(path, body, {
      headers: { 'X-CSRF-Token': csrfToken, 'Idempotency-Key': key },
    }),
  );
}

/**
 * Returns a function with a stable identity that always calls the latest `fn`.
 * Lets memoized children (product rows/cards) skip re-rendering when the parent
 * re-renders for unrelated reasons (clock ticks, typing, other rows changing).
 */
function useStableCallback<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  const fnRef = useRef(fn);
  useLayoutEffect(() => {
    fnRef.current = fn;
  });
  return useCallback((...args: A) => fnRef.current(...args), []);
}

/**
 * Debounces by content, not identity: a value that is a new object with the same JSON is
 * ignored. Without this, an input rebuilt on every render restarts the timer, the timer's
 * setState renders again, and the editor re-renders every `delayMs` forever.
 */
function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = useState(value);
  const key = JSON.stringify(value);
  const debouncedKeyRef = useRef(key);
  useEffect(() => {
    if (key === debouncedKeyRef.current) return;
    const timer = window.setTimeout(() => {
      debouncedKeyRef.current = key;
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
    // `value` is read through `key`: same key means same content.
  }, [delayMs, key]);
  return debounced;
}

function QrOrderPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const messageApi = toast;
  const holder = null;
  const [modal, modalHolder] = Modal.useModal();
  const realtime = useRealtime();
  const notifications = usePosNotifications();
  const now = useServerNow(realtime.serverTimeOffsetMs);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [updatingServiceId, setUpdatingServiceId] = useState<string | null>(null);
  const [updatingTableOpenId, setUpdatingTableOpenId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<'ALL' | 'TABLE_OPEN' | 'SERVICE' | 'ORDERS'>('ALL');

  const auth = useQuery({
    queryKey: ['auth-context'],
    queryFn: () => apiRequest<AuthContextResponse>('/api/v1/auth/context'),
  });
  const requests = {
    data: notifications.data?.guestOrders,
    isLoading: notifications.isLoading,
    isError: notifications.isError,
    isFetching: notifications.isFetching,
  };
  const serviceRequests = {
    data: notifications.data?.serviceRequests,
    isLoading: notifications.isLoading,
    isError: notifications.isError,
    isFetching: notifications.isFetching,
  };
  const tableOpenRequests = {
    data: notifications.data?.tableOpenRequests,
    isLoading: notifications.isLoading,
    isError: notifications.isError,
    isFetching: notifications.isFetching,
  };

  const pendingRequests = useMemo(
    () => (requests.data ?? []).toSorted((a, b) => a.createdAt - b.createdAt),
    [requests.data],
  );
  const activeServiceRequests = useMemo(
    () =>
      (serviceRequests.data ?? []).toSorted((a, b) => {
        if (a.status !== b.status) return a.status === 'OPEN' ? -1 : 1;
        return a.createdAt - b.createdAt;
      }),
    [serviceRequests.data],
  );
  const tableOpenList = useMemo(
    () => (tableOpenRequests.data ?? []).toSorted((a, b) => a.createdAt - b.createdAt),
    [tableOpenRequests.data],
  );

  const pendingCount = pendingRequests.length;
  const serviceCount = activeServiceRequests.length;
  const tableOpenCount = tableOpenList.length;
  const totalActionableCount = pendingCount + serviceCount + tableOpenCount;
  const totalPendingValue = pendingRequests.reduce(
    (sum, request) => sum + request.items.reduce((itemSum, item) => itemSum + item.lineTotalVnd, 0),
    0,
  );

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['pos-notification-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['pos-overview'] }),
      queryClient.invalidateQueries({ queryKey: ['pos-staff-all-qr-orders'] }),
    ]);

  const refreshAreasAfterTableOpen = async () => {
    const overview = await queryClient.fetchQuery<PosOverviewSnapshot>({
      queryKey: ['pos-overview'],
      queryFn: ({ signal }) => apiRequest<PosOverviewSnapshot>('/api/v1/pos/overview', { signal }),
      staleTime: 0,
    });
    queryClient.setQueryData(['pos-tables'], overview.tables);
    queryClient.setQueryData(['pos-orders-list'], overview.orders);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['pos-notification-summary'] }),
      queryClient.invalidateQueries({ queryKey: ['pos-staff-all-qr-orders'] }),
    ]);
  };

  const accept = useMutation({
    mutationFn: (request: GuestOrderRequestDto) =>
      jsonRequest(
        `/api/v1/pos/qr-orders/${request.id}/accept`,
        { expectedOrderVersion: request.orderVersion },
        { headers: mutationHeaders(auth.data?.csrfToken ?? '') },
      ),
    onSuccess: async () => {
      messageApi.success('Đã xác nhận món vào hóa đơn.');
      await refresh();
    },
    onError: async (error) => {
      messageApi.error(errorText(error));
      await refresh();
    },
  });

  const rejectRequest = (request: GuestOrderRequestDto) => {
    let reason = '';
    modal.confirm({
      title: `Từ chối yêu cầu ${request.tableName}`,
      content: (
        <Input.TextArea
          autoFocus
          placeholder="Nhập lý do để khách biết"
          maxLength={300}
          onChange={(event) => {
            reason = event.target.value;
          }}
        />
      ),
      okText: 'Từ chối',
      okButtonProps: { danger: true },
      cancelText: 'Quay lại',
      onOk: async () => {
        if (!reason.trim()) throw new Error('Vui lòng nhập lý do.');
        setRejectingId(request.id);
        try {
          await jsonRequest(
            `/api/v1/pos/qr-orders/${request.id}/reject`,
            { reason: reason.trim() },
            { headers: mutationHeaders(auth.data?.csrfToken ?? '') },
          );
          messageApi.success('Đã từ chối yêu cầu.');
          await refresh();
        } finally {
          setRejectingId(null);
        }
      },
    });
  };

  const updateService = async (request: ServiceRequestDto, action: 'ACKNOWLEDGE' | 'COMPLETE') => {
    setUpdatingServiceId(request.id);
    try {
      await jsonRequest(
        `/api/v1/pos/qr-orders/service-requests/${request.id}/status`,
        { action },
        { headers: mutationHeaders(auth.data?.csrfToken ?? '') },
      );
      await refresh();
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setUpdatingServiceId(null);
    }
  };

  const acceptTableOpen = async (request: TableOpenRequestDto) => {
    setUpdatingTableOpenId(request.id);
    try {
      await jsonRequest(
        `/api/v1/pos/qr-orders/table-open-requests/${request.id}/accept`,
        {},
        { headers: mutationHeaders(auth.data?.csrfToken ?? '') },
      );
      await refreshAreasAfterTableOpen();
      messageApi.success(`Đã mở ${request.tableName}.`);
    } catch (error) {
      messageApi.error(errorText(error));
      await refresh();
    } finally {
      setUpdatingTableOpenId(null);
    }
  };

  const cancelTableOpen = (request: TableOpenRequestDto) => {
    let reason = '';
    modal.confirm({
      title: `Từ chối mở ${request.tableName}`,
      content: (
        <Input.TextArea
          autoFocus
          placeholder="Nhập lý do từ chối"
          maxLength={300}
          onChange={(event) => {
            reason = event.target.value;
          }}
        />
      ),
      okText: 'Từ chối',
      okButtonProps: { danger: true },
      cancelText: 'Quay lại',
      onOk: async () => {
        if (!reason.trim()) throw new Error('Vui lòng nhập lý do.');
        setUpdatingTableOpenId(request.id);
        try {
          await jsonRequest(
            `/api/v1/pos/qr-orders/table-open-requests/${request.id}/cancel`,
            { reason: reason.trim() },
            { headers: mutationHeaders(auth.data?.csrfToken ?? '') },
          );
          messageApi.success('Đã từ chối yêu cầu mở bàn.');
          await refresh();
        } finally {
          setUpdatingTableOpenId(null);
        }
      },
    });
  };

  const isRefreshing =
    requests.isFetching || serviceRequests.isFetching || tableOpenRequests.isFetching;
  const isLoading = requests.isLoading || serviceRequests.isLoading || tableOpenRequests.isLoading;

  const showTableOpen = filterTab === 'ALL' || filterTab === 'TABLE_OPEN';
  const showService = filterTab === 'ALL' || filterTab === 'SERVICE';
  const showOrders = filterTab === 'ALL' || filterTab === 'ORDERS';

  return (
    <main className="staff-qr-order-page">
      {holder}
      {modalHolder}

      {/* Top Banner & Control Bar */}
      <div className="staff-qr-hero-card" aria-label="Tổng quan QR Order">
        <div className="staff-qr-hero-card__main">
          <div className="staff-qr-hero-card__title-wrap">
            <div className="staff-qr-hero-card__icon-badge">
              <QrcodeOutlined />
            </div>
            <div>
              <div className="staff-qr-hero-card__heading">
                <h2>Yêu cầu QR Order</h2>
                <span className={`staff-qr-live-pill is-${realtime.status.toLowerCase()}`}>
                  <span className="staff-qr-live-dot" />
                  {realtime.status === 'CONNECTED' ? 'Trực tiếp' : 'Đang kết nối'}
                </span>
                {totalActionableCount > 0 ? (
                  <span className="staff-qr-badge-counter">{totalActionableCount} cần xử lý</span>
                ) : (
                  <span className="staff-qr-badge-counter is-clean">Đã xử lý hết</span>
                )}
              </div>
              <p className="staff-qr-hero-card__desc">
                Tự động nhận yêu cầu mở bàn, gọi phục vụ và đơn gọi món trực tiếp từ mã QR tại bàn.
              </p>
            </div>
          </div>

          <div className="staff-qr-hero-card__actions">
            <Button
              type="default"
              size="middle"
              className="staff-qr-refresh-btn"
              icon={<SyncOutlined spin={isRefreshing} />}
              disabled={isRefreshing}
              onClick={() => void refresh()}
            >
              Làm mới
            </Button>
          </div>
        </div>

        {/* Filter Navigation Tabs */}
        {totalActionableCount > 0 ? (
          <div className="staff-qr-tab-filter-bar">
            <button
              type="button"
              className={`staff-qr-tab-btn ${filterTab === 'ALL' ? 'is-active' : ''}`}
              onClick={() => setFilterTab('ALL')}
            >
              Tất cả
              <span className="staff-qr-tab-count">{totalActionableCount}</span>
            </button>

            {pendingCount > 0 ? (
              <button
                type="button"
                className={`staff-qr-tab-btn staff-qr-tab-btn--orders ${filterTab === 'ORDERS' ? 'is-active' : ''}`}
                onClick={() => setFilterTab('ORDERS')}
              >
                <ShoppingOutlined /> Đơn gọi món
                <span className="staff-qr-tab-count">{pendingCount}</span>
              </button>
            ) : null}

            {serviceCount > 0 ? (
              <button
                type="button"
                className={`staff-qr-tab-btn staff-qr-tab-btn--service ${filterTab === 'SERVICE' ? 'is-active' : ''}`}
                onClick={() => setFilterTab('SERVICE')}
              >
                <BellOutlined /> Gọi phục vụ
                <span className="staff-qr-tab-count">{serviceCount}</span>
              </button>
            ) : null}

            {tableOpenCount > 0 ? (
              <button
                type="button"
                className={`staff-qr-tab-btn staff-qr-tab-btn--table ${filterTab === 'TABLE_OPEN' ? 'is-active' : ''}`}
                onClick={() => setFilterTab('TABLE_OPEN')}
              >
                <UnlockOutlined /> Mở bàn
                <span className="staff-qr-tab-count">{tableOpenCount}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Errors alert if any */}
      {requests.isError || serviceRequests.isError || tableOpenRequests.isError ? (
        <Alert
          type="error"
          showIcon
          title="Không thể tải đầy đủ dữ liệu"
          description="Hệ thống vẫn đang tự kết nối lại. Bạn có thể bấm Làm mới để thử ngay."
          style={{ marginBottom: 16, borderRadius: 12 }}
        />
      ) : null}

      {/* Loading state */}
      {isLoading ? (
        <div style={{ padding: '36px 0' }}>
          <Skeleton active paragraph={{ rows: 6 }} />
        </div>
      ) : totalActionableCount === 0 ? (
        /* Empty State: Sleek & Clean */
        <div className="staff-qr-empty-hero">
          <div className="staff-qr-empty-hero__icon">
            <CheckCircleOutlined />
          </div>
          <h3>Không có yêu cầu chờ xử lý</h3>
          <p>
            Tất cả yêu cầu mở bàn, gọi món và gọi nhân viên từ khách qua mã QR đã được xử lý xong.
          </p>
          <div className="staff-qr-empty-hero__time">
            <span>Cập nhật gần nhất lúc {formatPreciseTime(now)}</span>
          </div>
        </div>
      ) : (
        /* Actionable Tickets Board */
        <div className="staff-qr-tickets-board">
          {/* Section 1: Table Open Requests */}
          {showTableOpen && tableOpenCount > 0 ? (
            <div className="staff-qr-tickets-section">
              <div className="staff-qr-tickets-section__heading">
                <h4>Yêu cầu mở bàn ({tableOpenCount})</h4>
              </div>

              <div className="staff-qr-tickets-grid">
                {tableOpenList.map((request) => {
                  const urgency = requestUrgency(request.createdAt, now);
                  const isUpdating = updatingTableOpenId === request.id;

                  return (
                    <article key={request.id} className="staff-qr-ticket-card">
                      <div className="staff-qr-ticket-header">
                        <div className="staff-qr-ticket-table-badge">
                          <div className="staff-qr-table-icon-wrap">
                            <UnlockOutlined />
                          </div>
                          <div>
                            <div className="staff-qr-table-title">{request.tableName}</div>
                            <div className="staff-qr-table-sub">{request.areaName}</div>
                          </div>
                        </div>

                        <div className="staff-qr-ticket-timing">
                          <span className="staff-qr-type-badge">Mở bàn</span>
                          <span className={`staff-qr-time-text ${urgency.className}`}>
                            <ClockCircleOutlined /> {formatRequestAge(request.createdAt, now)}
                          </span>
                        </div>
                      </div>

                      <div className="staff-qr-ticket-body">
                        <div className="staff-qr-callout-box">
                          <span className="staff-qr-callout-label">Trạng thái:</span>
                          <strong className="staff-qr-callout-value">
                            Khách đã quét QR và đang chọn món trong lúc chờ mở bàn
                          </strong>
                        </div>
                        <div className="staff-qr-ticket-subtime">
                          Gửi lúc {formatPreciseTime(request.createdAt)}
                        </div>
                      </div>

                      <div className="staff-qr-ticket-footer">
                        <Button
                          size="large"
                          danger
                          className="staff-qr-action-btn staff-qr-action-btn--reject"
                          disabled={updatingTableOpenId !== null}
                          onClick={() => cancelTableOpen(request)}
                        >
                          Từ chối
                        </Button>
                        <Button
                          type="primary"
                          size="large"
                          icon={<UnlockOutlined />}
                          className="staff-qr-action-btn staff-qr-action-btn--primary"
                          loading={isUpdating}
                          disabled={updatingTableOpenId !== null && !isUpdating}
                          onClick={() => void acceptTableOpen(request)}
                        >
                          Mở bàn ngay
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Section 2: Support & Checkout Requests */}
          {showService && serviceCount > 0 ? (
            <div className="staff-qr-tickets-section">
              <div className="staff-qr-tickets-section__heading">
                <h4>Yêu cầu phục vụ & thanh toán ({serviceCount})</h4>
              </div>

              <div className="staff-qr-tickets-grid">
                {activeServiceRequests.map((request) => {
                  const urgency = requestUrgency(request.createdAt, now);
                  const isUpdating = updatingServiceId === request.id;
                  const isCallStaff = request.type === 'CALL_STAFF';

                  return (
                    <article key={request.id} className="staff-qr-ticket-card">
                      <div className="staff-qr-ticket-header">
                        <div className="staff-qr-ticket-table-badge">
                          <div className="staff-qr-table-icon-wrap">
                            {isCallStaff ? <BellOutlined /> : <CreditCardOutlined />}
                          </div>
                          <div>
                            <div className="staff-qr-table-title">{request.tableName}</div>
                            <div className="staff-qr-table-sub">{request.areaName}</div>
                          </div>
                        </div>

                        <div className="staff-qr-ticket-timing">
                          <span className="staff-qr-type-badge">
                            {isCallStaff ? 'Gọi nhân viên' : 'Thanh toán'}
                          </span>
                          <span className={`staff-qr-time-text ${urgency.className}`}>
                            <ClockCircleOutlined /> {formatRequestAge(request.createdAt, now)}
                          </span>
                        </div>
                      </div>

                      <div className="staff-qr-ticket-body">
                        <div className="staff-qr-callout-box">
                          <span className="staff-qr-callout-label">
                            {isCallStaff ? 'Nội dung yêu cầu:' : 'Hình thức:'}
                          </span>
                          <strong className="staff-qr-callout-value">
                            {request.reason ||
                              (isCallStaff
                                ? 'Khách cần nhân viên hỗ trợ tại bàn'
                                : 'Khách yêu cầu thanh toán hóa đơn')}
                          </strong>
                        </div>
                        <div className="staff-qr-ticket-subtime">
                          Gửi lúc {formatPreciseTime(request.createdAt)}
                          {request.acknowledgedAt
                            ? ` · Tiếp nhận lúc ${formatPreciseTime(request.acknowledgedAt)}`
                            : ''}
                        </div>
                      </div>

                      <div className="staff-qr-ticket-footer">
                        <Button
                          size="large"
                          className="staff-qr-action-btn staff-qr-action-btn--secondary"
                          onClick={() => navigate(`/pos/orders/${request.orderId}`)}
                        >
                          Xem đơn
                        </Button>
                        {request.status === 'OPEN' ? (
                          <Button
                            type="primary"
                            size="large"
                            className="staff-qr-action-btn staff-qr-action-btn--primary"
                            loading={isUpdating}
                            disabled={updatingServiceId !== null && !isUpdating}
                            onClick={() => void updateService(request, 'ACKNOWLEDGE')}
                          >
                            Tiếp nhận ngay
                          </Button>
                        ) : (
                          <Button
                            type="primary"
                            size="large"
                            className="staff-qr-action-btn staff-qr-action-btn--primary"
                            loading={isUpdating}
                            disabled={updatingServiceId !== null && !isUpdating}
                            onClick={() => void updateService(request, 'COMPLETE')}
                          >
                            Đã hoàn tất
                          </Button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Section 3: Food Orders Requests */}
          {showOrders && pendingCount > 0 ? (
            <div className="staff-qr-tickets-section">
              <div className="staff-qr-tickets-section__heading">
                <h4>Đơn gọi món chờ xác nhận ({pendingCount})</h4>
                <span className="staff-qr-section-count">
                  Tổng: {formatMoney(totalPendingValue)}
                </span>
              </div>

              <div className="staff-qr-tickets-grid staff-qr-tickets-grid--orders">
                {pendingRequests.map((request) => {
                  const urgency = requestUrgency(request.createdAt, now);
                  const itemQuantity = request.items.reduce((sum, item) => sum + item.quantity, 0);
                  const requestTotal = request.items.reduce(
                    (sum, item) => sum + item.lineTotalVnd,
                    0,
                  );
                  const isAccepting = accept.isPending && accept.variables?.id === request.id;
                  const isRejecting = rejectingId === request.id;
                  const anotherActionPending =
                    (accept.isPending && !isAccepting) || (rejectingId !== null && !isRejecting);

                  return (
                    <article key={request.id} className="staff-qr-ticket-card">
                      <div className="staff-qr-ticket-header">
                        <div className="staff-qr-ticket-table-badge">
                          <div className="staff-qr-table-icon-wrap">
                            <ShopOutlined />
                          </div>
                          <div>
                            <div className="staff-qr-table-title">{request.tableName}</div>
                            <div className="staff-qr-table-sub">
                              {request.areaName} · #{request.id.slice(0, 8).toUpperCase()}
                            </div>
                          </div>
                        </div>

                        <div className="staff-qr-ticket-timing">
                          <span className="staff-qr-type-badge">Đơn mới</span>
                          <span className={`staff-qr-time-text ${urgency.className}`}>
                            <ClockCircleOutlined /> {formatRequestAge(request.createdAt, now)}
                          </span>
                        </div>
                      </div>

                      <div className="staff-qr-ticket-body">
                        {/* Food items list */}
                        <div className="staff-qr-ticket-items-list">
                          {request.items.map((item) => (
                            <div key={item.id} className="staff-qr-ticket-item-row">
                              <div className="staff-qr-ticket-item-left">
                                <span className="staff-qr-ticket-item-qty">{item.quantity}×</span>
                                <div className="staff-qr-ticket-item-info">
                                  <div className="staff-qr-ticket-item-name">
                                    {item.productName}
                                  </div>
                                  {isCustomVariantName(item.variantName) ? (
                                    <span className="staff-qr-ticket-item-variant">
                                      {item.variantName}
                                    </span>
                                  ) : null}
                                  {item.note ? (
                                    <span className="staff-qr-ticket-item-note">
                                      Ghi chú: {item.note}
                                    </span>
                                  ) : null}
                                </div>
                              </div>

                              <div className="staff-qr-ticket-item-price">
                                <strong>{formatMoney(item.lineTotalVnd)}</strong>
                                <small>{formatMoney(item.unitPriceVnd)}/món</small>
                              </div>
                            </div>
                          ))}
                        </div>

                        {request.note ? (
                          <div className="staff-qr-callout-box">
                            <span className="staff-qr-callout-label">Ghi chú đơn:</span>
                            <strong className="staff-qr-callout-value">{request.note}</strong>
                          </div>
                        ) : null}

                        <div className="staff-qr-ticket-total-bar">
                          <span>Tổng cộng ({formatDecimal(itemQuantity)} món):</span>
                          <strong>{formatMoney(requestTotal)}</strong>
                        </div>
                      </div>

                      <div className="staff-qr-ticket-footer staff-qr-ticket-footer--order">
                        <Button
                          size="large"
                          className="staff-qr-action-btn staff-qr-action-btn--secondary"
                          onClick={() => navigate(`/pos/orders/${request.orderId}`)}
                        >
                          Xem đơn
                        </Button>
                        <Button
                          size="large"
                          danger
                          className="staff-qr-action-btn staff-qr-action-btn--reject"
                          loading={isRejecting}
                          disabled={anotherActionPending || isAccepting}
                          onClick={() => rejectRequest(request)}
                        >
                          Từ chối
                        </Button>
                        <Button
                          type="primary"
                          size="large"
                          icon={<CheckCircleOutlined />}
                          className="staff-qr-action-btn staff-qr-action-btn--primary"
                          loading={isAccepting}
                          disabled={anotherActionPending || isRejecting}
                          onClick={() => accept.mutate(request)}
                        >
                          Xác nhận món
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </main>
  );
}

function MorePage({ auth }: { auth: AuthContextResponse }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const messageApi = toast;
  const holder = null;
  const context = useQuery({
    queryKey: ['pos-context'],
    queryFn: () => apiRequest<StaffContext>('/api/v1/pos/context'),
    staleTime: Infinity,
    refetchOnMount: false,
  });

  const versionQuery = useQuery({
    queryKey: ['api-version'],
    queryFn: () =>
      apiRequest<{
        version?: string;
        environment?: string;
        commit?: string;
        builtAt?: string;
      }>('/api/version'),
    staleTime: 60_000,
  });

  const permissions = context.data?.permissions ?? [];
  const isOwner = auth.actor?.kind === 'OWNER';
  const hasPermission = (key: string) => isOwner || permissions.includes(key);
  const hasAnyPermission = (...keys: string[]) => isOwner || keys.some(hasPermission);

  const logout = useMutation({
    mutationFn: () =>
      apiRequest<{ loggedOut: boolean; accessLogoutUrl: string | null }>('/api/v1/auth/logout', {
        method: 'POST',
        headers: { 'X-CSRF-Token': auth.csrfToken! },
      }),
    onSuccess: async (data) => {
      await queryClient.invalidateQueries({ queryKey: ['auth-context'] });
      queryClient.clear();
      if (data?.accessLogoutUrl) {
        window.location.assign(data.accessLogoutUrl);
      } else {
        navigate('/?tab=employee', { replace: true });
      }
    },
    onError: (error) => messageApi.error(errorText(error)),
  });

  return (
    <div className="staff-more-page">
      {holder}
      <section className="staff-profile-hero">
        <div className="staff-profile-avatar-wrap">
          <Avatar className="staff-profile-avatar" size={64} icon={<UserOutlined />} />
          <span
            className="owner-staff-online-dot"
            style={{ width: 16, height: 16, border: '3px solid #fff', bottom: 2, right: 2 }}
            title="Đang hoạt động"
          />
        </div>
        <div className="staff-profile-copy">
          <div className="staff-profile-name-row">
            <Typography.Title level={2} style={{ margin: 0 }}>
              {auth.actor!.displayName}
            </Typography.Title>
            <Tag
              color="success"
              style={{
                borderRadius: 12,
                padding: '1px 10px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 12,
              }}
            >
              <span className="owner-staff-online-pulse" />
              Đang hoạt động
            </Tag>
          </div>
          <Typography.Text style={{ marginTop: 4, display: 'block' }}>
            {isOwner ? 'Chủ cửa hàng (Quản trị viên)' : 'Nhân viên cửa hàng'}
          </Typography.Text>
        </div>
      </section>

      {/* ── Sales management ───────────────────────────────────────── */}
      <div style={{ marginBottom: 16, marginTop: 20 }}>
        <Typography.Title
          level={5}
          style={{
            margin: '0 0 10px 4px',
            color: '#475569',
            fontSize: 13,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}
        >
          Quản lý bán hàng
        </Typography.Title>

        <Card
          styles={{ body: { padding: 0 } }}
          style={{
            overflow: 'hidden',
            borderRadius: 12,
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
          }}
        >
          {hasAnyPermission(
            'catalog.manage',
            'catalog.products.view',
            'catalog.products.create',
            'catalog.products.edit',
            'catalog.products.delete',
            'catalog.products.import_export',
            'catalog.categories.view',
            'catalog.categories.create',
            'catalog.categories.edit',
            'catalog.categories.delete',
          ) ? (
            <div
              className="staff-more-nav-item"
              onClick={() => navigate('/pos/catalog')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 18px',
                cursor: 'pointer',
                borderBottom: '1px solid #f1f5f9',
                transition: 'background 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: '#fdf2f8',
                    color: '#db2777',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 22,
                  }}
                >
                  <TagsOutlined />
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                    Quản lý Mặt hàng & Danh mục
                  </div>
                  <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                    Thêm món mới, điều chỉnh giá bán, quản lý danh mục và bảng giá
                  </div>
                </div>
              </div>
              <RightOutlined style={{ color: '#94a3b8', fontSize: 14 }} />
            </div>
          ) : null}

          {hasAnyPermission(
            'report.revenue',
            'report.revenue.payment',
            'report.revenue.service',
            'report.revenue.cancelled',
            'report.revenue.staff',
          ) ? (
            <div
              className="staff-more-nav-item"
              onClick={() => navigate('/pos/reports/revenue')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 18px',
                cursor: 'pointer',
                borderBottom: '1px solid #f1f5f9',
                transition: 'background 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: 'var(--skin-50, #eff6ff)',
                    color: 'var(--pos-primary, #0975f7)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 22,
                  }}
                >
                  <BarChartOutlined />
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                    Báo cáo doanh thu
                  </div>
                  <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                    Xem, xuất Excel và in doanh thu theo thời gian
                  </div>
                </div>
              </div>
              <RightOutlined style={{ color: '#94a3b8', fontSize: 14 }} />
            </div>
          ) : null}

          {hasPermission('report.product') ? (
            <div
              className="staff-more-nav-item"
              onClick={() => navigate('/pos/reports/products')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 18px',
                cursor: 'pointer',
                borderBottom: '1px solid #f1f5f9',
                transition: 'background 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: '#fff7ed',
                    color: '#ea580c',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 22,
                  }}
                >
                  <BarChartOutlined />
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                    Báo cáo mặt hàng
                  </div>
                  <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                    Theo dõi số lượng bán, doanh thu và mặt hàng đã hủy
                  </div>
                </div>
              </div>
              <RightOutlined style={{ color: '#94a3b8', fontSize: 14 }} />
            </div>
          ) : null}

          {hasPermission('invoice.view') ? (
            <div
              className="staff-more-nav-item"
              onClick={() => navigate('/pos/invoices')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 18px',
                cursor: 'pointer',
                borderBottom: '1px solid #f1f5f9',
                transition: 'background 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: 'var(--skin-50, #eff6ff)',
                    color: 'var(--pos-primary, #0975f7)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 22,
                  }}
                >
                  <FileTextOutlined />
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                    Quản lý Hóa đơn & Biên lai
                  </div>
                  <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                    Xem lịch sử hóa đơn bán hàng, in lại bill, tra cứu đơn đã thanh toán
                  </div>
                </div>
              </div>
              <RightOutlined style={{ color: '#94a3b8', fontSize: 14 }} />
            </div>
          ) : null}

          {hasPermission('customer.list.view') || hasPermission('customer.groups.view') ? (
            <div
              className="staff-more-nav-item"
              onClick={() => navigate('/pos/customers')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 18px',
                cursor: 'pointer',
                borderBottom: '1px solid #f1f5f9',
                transition: 'background 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: '#f0fdf4',
                    color: '#16a34a',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 22,
                  }}
                >
                  <UserOutlined />
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                    Quản lý Khách hàng & Công nợ
                  </div>
                  <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                    Hồ sơ khách hàng, phân nhóm, lịch sử chi tiêu, tích điểm & thu nợ
                  </div>
                </div>
              </div>
              <RightOutlined style={{ color: '#94a3b8', fontSize: 14 }} />
            </div>
          ) : null}

          {hasPermission('staff.employees.view') ? (
            <div
              className="staff-more-nav-item"
              onClick={() => navigate('/pos/staff')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 18px',
                cursor: 'pointer',
                borderBottom: '1px solid #f1f5f9',
                transition: 'background 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: 'var(--skin-100, #e0e7ff)',
                    color: '#4338ca',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 22,
                  }}
                >
                  <TeamOutlined />
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                    Quản lý Nhân viên
                  </div>
                  <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                    Danh sách tài khoản nhân viên, đổi mã PIN, phân quyền vai trò
                  </div>
                </div>
              </div>
              <RightOutlined style={{ color: '#94a3b8', fontSize: 14 }} />
            </div>
          ) : null}
        </Card>
      </div>

      {/* ── Device & POS settings ───────────────────────────────────── */}
      <div style={{ marginBottom: 16 }}>
        <Typography.Title
          level={5}
          style={{
            margin: '0 0 10px 4px',
            color: '#475569',
            fontSize: 13,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}
        >
          Thiết lập
        </Typography.Title>

        <Card
          styles={{ body: { padding: 0 } }}
          style={{
            overflow: 'hidden',
            borderRadius: 12,
            border: '1px solid #e2e8f0',
            boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)',
          }}
        >
          {hasAnyPermission('order.proforma_print', 'invoice.print', 'order.manage') ? (
            <div
              className="staff-more-nav-item"
              onClick={() => navigate('/pos/printers')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '16px 18px',
                cursor: 'pointer',
                borderBottom: '1px solid #f1f5f9',
                transition: 'background 0.15s ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <div
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 10,
                    background: '#ecfdf5',
                    color: '#059669',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 22,
                  }}
                >
                  <PrinterOutlined />
                </div>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Máy in</div>
                  <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                    Dò tìm và thiết lập máy in hóa đơn trên thiết bị POS này
                  </div>
                </div>
              </div>
              <RightOutlined style={{ color: '#94a3b8', fontSize: 14 }} />
            </div>
          ) : null}

          {/* Weather Display Setting */}
          <PosWeatherSettingItem />

          {/* Push Notification Setup */}
          <div style={{ padding: '14px 18px' }}>
            <PushNotificationControl csrfToken={auth.csrfToken} showGuide />
          </div>
        </Card>
      </div>

      {/* ── Store Info Section ────────────────────────────────────────── */}
      <Card
        className="staff-store-card"
        loading={context.isLoading}
        style={{ borderRadius: 14, border: '1px solid #e2e8f0' }}
      >
        <div className="staff-store-card__header">
          <div className="staff-store-card__icon-wrap">
            <ShopOutlined />
          </div>
          <div className="staff-store-card__header-info">
            <strong className="staff-store-card__name">
              {context.data?.storeName ?? 'Cửa hàng'}
            </strong>
            {context.data?.storeId ? (
              <div className="staff-store-card__code-row">
                <Tooltip title="Bấm để sao chép mã cửa hàng">
                  <Tag
                    color="blue"
                    className="staff-store-card__code-tag"
                    onClick={() => {
                      if (context.data?.storeId) {
                        navigator.clipboard.writeText(context.data.storeId);
                        messageApi.success('Đã sao chép mã cửa hàng!');
                      }
                    }}
                  >
                    <CopyOutlined style={{ marginRight: 4 }} />
                    Mã: #{context.data.storeId.slice(0, 8).toUpperCase()}
                  </Tag>
                </Tooltip>
              </div>
            ) : null}
          </div>
        </div>

        {context.data?.storeAddress ||
        context.data?.storePhone ||
        context.data?.bankAccountNumber ? (
          <div className="staff-store-card__details">
            {context.data?.storeAddress ? (
              <div className="staff-store-card__detail-item">
                <EnvironmentOutlined className="staff-store-card__detail-icon" />
                <span className="staff-store-card__detail-text">
                  Địa chỉ: {context.data.storeAddress}
                </span>
              </div>
            ) : null}
            {context.data?.storePhone ? (
              <div className="staff-store-card__detail-item">
                <PhoneOutlined className="staff-store-card__detail-icon" />
                <span className="staff-store-card__detail-text">
                  Điện thoại: {context.data.storePhone}
                </span>
              </div>
            ) : null}
            {context.data?.bankAccountNumber && context.data?.bankName ? (
              <div className="staff-store-card__detail-item">
                <BankOutlined className="staff-store-card__detail-icon" />
                <span className="staff-store-card__detail-text">
                  Tài khoản: {context.data.bankName} · {context.data.bankAccountNumber}
                  {context.data.bankAccountName ? ` (${context.data.bankAccountName})` : ''}
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </Card>

      {/* ── Logout Section ───────────────────────────────────────────── */}
      <Card
        className="staff-more-actions"
        style={{ borderRadius: 12, border: '1px solid #e2e8f0' }}
      >
        <button type="button" onClick={() => logout.mutate()}>
          <LogoutOutlined />
          <span>Đăng xuất tài khoản</span>
        </button>
      </Card>

      <div style={{ textAlign: 'center', marginTop: 24, paddingBottom: 32 }}>
        <Typography.Text
          type="secondary"
          style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#475569' }}
        >
          Pro POS · Cổng nhân viên bán hàng
        </Typography.Text>
        {versionQuery.data ? (
          <div
            style={{
              marginTop: 6,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                flexWrap: 'wrap',
                justifyContent: 'center',
              }}
            >
              <Tag
                color={versionQuery.data.environment === 'production' ? 'green' : 'orange'}
                style={{
                  margin: 0,
                  borderRadius: 6,
                  fontSize: 11,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                }}
              >
                {versionQuery.data.environment || 'production'}
              </Tag>
              <Tag
                color="blue"
                style={{ margin: 0, borderRadius: 6, fontSize: 11, fontFamily: 'monospace' }}
              >
                v{versionQuery.data.version || '1.3.0'}
              </Tag>
              {versionQuery.data.commit &&
              versionQuery.data.commit !== 'unknown' &&
              versionQuery.data.commit !== 'set-by-release-workflow' ? (
                <Tag style={{ margin: 0, borderRadius: 6, fontSize: 11, fontFamily: 'monospace' }}>
                  #{versionQuery.data.commit.slice(0, 7)}
                </Tag>
              ) : null}
            </div>
            {versionQuery.data.builtAt &&
            versionQuery.data.builtAt !== 'set-by-release-workflow' ? (
              <Typography.Text type="secondary" style={{ fontSize: 11, color: '#94a3b8' }}>
                Build: {new Date(versionQuery.data.builtAt).toLocaleString('vi-VN')}
              </Typography.Text>
            ) : null}
          </div>
        ) : (
          <Typography.Text
            type="secondary"
            style={{ fontSize: 11, color: '#94a3b8', marginTop: 4, display: 'block' }}
          >
            Phiên bản v1.3.0
          </Typography.Text>
        )}
      </div>
    </div>
  );
}

interface StaffTablePickerModalProps {
  open: boolean;
  title?: string;
  initialTableId?: string | null;
  tables: PosTable[];
  confirmLoading?: boolean;
  onCancel: () => void;
  onConfirm: (table: PosTable) => void;
}

function formatTableElapsed(occupiedSince: number | null, now: number) {
  if (!occupiedSince) return '';
  const totalSecs = Math.max(0, Math.floor((now - occupiedSince) / 1000));
  const hours = Math.floor(totalSecs / 3600);
  const minutes = Math.floor((totalSecs % 3600) / 60);
  const seconds = totalSecs % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

function StaffTablePickerModal({
  open,
  title = 'Chọn khu vực',
  initialTableId,
  tables,
  confirmLoading = false,
  onCancel,
  onConfirm,
}: StaffTablePickerModalProps) {
  const [now, setNow] = useState(() => Date.now());
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [selectedTableId, setSelectedTableId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setSelectedTableId(initialTableId ?? null);
    if (initialTableId) {
      const match = tables.find((t) => t.id === initialTableId);
      if (match) {
        setSelectedAreaId(match.areaId);
      }
    }
    const timer = setInterval(() => {
      setNow(Date.now());
    }, 1000);
    return () => clearInterval(timer);
  }, [open, initialTableId, tables]);

  const areas = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; sortOrder: number; tables: PosTable[] }
    >();
    for (const table of tables) {
      const existing = map.get(table.areaId);
      if (existing) {
        existing.tables.push(table);
      } else {
        map.set(table.areaId, {
          id: table.areaId,
          name: table.areaName,
          sortOrder: table.areaSortOrder,
          tables: [table],
        });
      }
    }
    return [...map.values()].toSorted(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi'),
    );
  }, [tables]);

  const activeArea = areas.find((item) => item.id === selectedAreaId) ?? areas[0];

  const sortedTables = useMemo(() => {
    return (activeArea?.tables ?? []).toSorted(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi', { numeric: true }),
    );
  }, [activeArea]);

  const availableCount = sortedTables.filter((table) => table.status === 'AVAILABLE').length;
  const totalCount = sortedTables.length;
  const selectedTable = tables.find((table) => table.id === selectedTableId) ?? null;

  return (
    <Modal
      open={open}
      title={<div className="staff-area-modal__title">{title}</div>}
      footer={
        <div className="staff-area-modal__footer">
          <Button
            type="primary"
            size="large"
            block
            disabled={!selectedTable}
            loading={confirmLoading}
            onClick={() => {
              if (selectedTable) onConfirm(selectedTable);
            }}
            className="staff-area-modal__continue-btn"
          >
            Tiếp tục
          </Button>
        </div>
      }
      width={940}
      centered
      destroyOnHidden
      onCancel={onCancel}
      className="staff-area-picker-modal"
      styles={{
        body: { padding: 0 },
      }}
    >
      <div className="staff-area-modal__body">
        <aside className="staff-area-modal__sidebar">
          {areas.map((areaItem) => {
            const isActive = areaItem.id === activeArea?.id;
            return (
              <button
                key={areaItem.id}
                type="button"
                className={`staff-area-modal__tab ${isActive ? 'is-active' : ''}`}
                onClick={() => {
                  setSelectedAreaId(areaItem.id);
                  setSelectedTableId(null);
                }}
              >
                {areaItem.name}
              </button>
            );
          })}
        </aside>
        <main className="staff-area-modal__content">
          <div className="staff-area-modal__summary">
            Bàn trống: {availableCount}/{totalCount}
          </div>
          {sortedTables.length === 0 ? (
            <Empty description="Khu vực chưa có bàn" style={{ padding: '60px 0' }} />
          ) : (
            <div className="staff-area-modal__grid">
              {sortedTables.map((table) => {
                const isOccupied = table.status === 'OCCUPIED';
                const isAvailable = table.status === 'AVAILABLE';
                const isDisabled = table.status === 'DISABLED';
                const isSelected = selectedTableId === table.id;

                return (
                  <button
                    key={table.id}
                    type="button"
                    disabled={isDisabled}
                    className={[
                      'staff-area-modal__card',
                      isOccupied && 'staff-area-modal__card--occupied',
                      isAvailable && 'staff-area-modal__card--available',
                      isDisabled && 'staff-area-modal__card--disabled',
                      isSelected && 'is-selected',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    onClick={() => {
                      if (isAvailable) {
                        setSelectedTableId(isSelected ? null : table.id);
                      }
                    }}
                    onDoubleClick={() => {
                      if (isAvailable) {
                        onConfirm(table);
                      }
                    }}
                  >
                    <strong className="staff-area-modal__card-name">{table.name}</strong>
                    {isOccupied ? (
                      <span className="staff-area-modal__card-time">
                        <ClockCircleOutlined /> {formatTableElapsed(table.occupiedSince, now)}
                      </span>
                    ) : isAvailable ? (
                      <span className="staff-area-modal__card-state">
                        {isSelected ? 'Đang chọn' : ''}
                      </span>
                    ) : (
                      <span className="staff-area-modal__card-state">Tạm ngưng</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </main>
      </div>
    </Modal>
  );
}

interface StaffTableTransferModalProps {
  open: boolean;
  currentTable: PosTable | null;
  currentQuote: OrderQuote | null;
  tables: PosTable[];
  confirmLoading?: boolean;
  onCancel: () => void;
  onConfirm: (targetTable: PosTable) => Promise<void>;
}

function StaffTableTransferModal({
  open,
  currentTable,
  currentQuote,
  tables,
  confirmLoading = false,
  onCancel,
  onConfirm,
}: StaffTableTransferModalProps) {
  const [selectedAreaId, setSelectedAreaId] = useState<string | null>(null);
  const [confirmTargetTable, setConfirmTargetTable] = useState<PosTable | null>(null);
  const [isTransferring, setIsTransferring] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmTargetTable(null);
      setIsTransferring(false);
    }
  }, [open]);

  const areas = useMemo(() => {
    const map = new Map<
      string,
      { id: string; name: string; sortOrder: number; tables: PosTable[] }
    >();
    for (const table of tables) {
      const existing = map.get(table.areaId);
      if (existing) {
        existing.tables.push(table);
      } else {
        map.set(table.areaId, {
          id: table.areaId,
          name: table.areaName,
          sortOrder: table.areaSortOrder,
          tables: [table],
        });
      }
    }
    return [...map.values()].toSorted(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi'),
    );
  }, [tables]);

  const activeArea = areas.find((item) => item.id === selectedAreaId) ?? areas[0];

  const sortedTables = useMemo(() => {
    return (activeArea?.tables ?? []).toSorted(
      (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, 'vi', { numeric: true }),
    );
  }, [activeArea]);

  const availableCount = sortedTables.filter(
    (table) => table.status === 'AVAILABLE' && table.id !== currentTable?.id,
  ).length;
  const totalCount = sortedTables.length;

  const currentPriceText = useMemo(() => {
    if (!currentTable?.defaultPriceVnd) return 'Không tính tiền giờ';
    if (currentQuote?.time?.pricingConfig) {
      const cfg = currentQuote.time.pricingConfig;
      const productName = currentTable.timeProductName ? `${currentTable.timeProductName} · ` : '';
      return `${productName}${formatMoney(cfg.basePriceVnd)}/giờ`;
    }
    const productName = currentTable.timeProductName ? `${currentTable.timeProductName} · ` : '';
    return `${productName}${formatMoney(currentTable.defaultPriceVnd)}/giờ`;
  }, [currentQuote, currentTable]);

  const handleExecuteTransfer = async () => {
    if (!confirmTargetTable) return;
    setIsTransferring(true);
    try {
      await onConfirm(confirmTargetTable);
      setConfirmTargetTable(null);
    } finally {
      setIsTransferring(false);
    }
  };

  return (
    <>
      <Modal
        open={open && !confirmTargetTable}
        title={
          <div className="staff-transfer-modal__title">
            <SwapOutlined />
            <span>Chuyển bàn</span>
          </div>
        }
        footer={null}
        width={920}
        centered
        destroyOnHidden
        onCancel={onCancel}
        className="staff-transfer-picker-modal"
        styles={{
          body: { padding: 0 },
        }}
      >
        <div className="staff-transfer-modal__container">
          {/* Current Table Card */}
          {currentTable ? (
            <div className="staff-transfer-source-card">
              <div className="staff-transfer-source-card__left">
                <span className="staff-transfer-source-card__badge">Bàn hiện tại</span>
                <strong className="staff-transfer-source-card__name">{currentTable.name}</strong>
                <span className="staff-transfer-source-card__area">{currentTable.areaName}</span>
              </div>
              <div className="staff-transfer-source-card__right">
                <span className="staff-transfer-source-card__label">Giá hiện tại</span>
                <span className="staff-transfer-source-card__price">{currentPriceText}</span>
              </div>
            </div>
          ) : null}

          <div className="staff-transfer-modal__layout">
            <aside className="staff-transfer-modal__sidebar">
              {areas.map((areaItem) => {
                const isActive = areaItem.id === activeArea?.id;
                return (
                  <button
                    key={areaItem.id}
                    type="button"
                    className={`staff-transfer-modal__tab ${isActive ? 'is-active' : ''}`}
                    onClick={() => setSelectedAreaId(areaItem.id)}
                  >
                    {areaItem.name}
                  </button>
                );
              })}
            </aside>

            <main className="staff-transfer-modal__content">
              <div className="staff-transfer-modal__summary">
                <span>Chọn bàn đích:</span>
                <span className="staff-transfer-modal__count">
                  Bàn trống khả dụng:{' '}
                  <strong>
                    {availableCount}/{totalCount}
                  </strong>
                </span>
              </div>

              {sortedTables.length === 0 ? (
                <Empty description="Khu vực chưa có bàn" style={{ padding: '60px 0' }} />
              ) : (
                <div className="staff-transfer-modal__grid">
                  {sortedTables.map((table) => {
                    const isCurrent = table.id === currentTable?.id;
                    const isOccupied = table.status === 'OCCUPIED';
                    const isAvailable = table.status === 'AVAILABLE' && !isCurrent;
                    const isDisabled = table.status === 'DISABLED' || isCurrent || isOccupied;

                    const priceText = table.defaultPriceVnd
                      ? `${table.timeProductName ? `${table.timeProductName} · ` : ''}${formatMoney(table.defaultPriceVnd)}/giờ`
                      : 'Không tính tiền giờ';

                    return (
                      <button
                        key={table.id}
                        type="button"
                        disabled={isDisabled}
                        className={[
                          'staff-transfer-card',
                          isAvailable && 'staff-transfer-card--available',
                          isOccupied && 'staff-transfer-card--occupied',
                          isCurrent && 'staff-transfer-card--current',
                          isDisabled && 'staff-transfer-card--disabled',
                        ]
                          .filter(Boolean)
                          .join(' ')}
                        onClick={() => {
                          if (isAvailable) {
                            setConfirmTargetTable(table);
                          }
                        }}
                      >
                        <div className="staff-transfer-card__header">
                          <strong className="staff-transfer-card__name">{table.name}</strong>
                          <span
                            className={`staff-transfer-card__status-badge ${
                              isCurrent ? 'is-current' : isOccupied ? 'is-occupied' : 'is-available'
                            }`}
                          >
                            {isCurrent ? 'Bàn hiện tại' : isOccupied ? 'Đang chơi' : 'Bàn trống'}
                          </span>
                        </div>
                        <div className="staff-transfer-card__price">{priceText}</div>
                      </button>
                    );
                  })}
                </div>
              )}
            </main>
          </div>
        </div>
      </Modal>

      {/* Confirmation Modal */}
      <Modal
        open={Boolean(confirmTargetTable)}
        title={
          <div className="staff-transfer-confirm-title">
            <SwapOutlined />
            <span>
              Chuyển {currentTable?.name ?? 'Bàn'} → {confirmTargetTable?.name ?? 'Bàn mới'}?
            </span>
          </div>
        }
        okText="Xác nhận chuyển bàn"
        cancelText="Hủy"
        okButtonProps={{
          size: 'large',
          className: 'staff-transfer-confirm-ok-btn',
        }}
        cancelButtonProps={{
          size: 'large',
        }}
        confirmLoading={isTransferring || confirmLoading}
        onOk={() => void handleExecuteTransfer()}
        onCancel={() => {
          if (!isTransferring) setConfirmTargetTable(null);
        }}
        centered
        width={480}
        destroyOnHidden
      >
        {confirmTargetTable && currentTable ? (
          <div className="staff-transfer-confirm-body">
            <div className="staff-transfer-comparison">
              <div className="staff-transfer-comparison__item">
                <span className="staff-transfer-comparison__tag">Bàn hiện tại</span>
                <strong className="staff-transfer-comparison__name">{currentTable.name}</strong>
                <span className="staff-transfer-comparison__rate">{currentPriceText}</span>
              </div>

              <div className="staff-transfer-comparison__arrow">
                <SwapOutlined />
              </div>

              <div className="staff-transfer-comparison__item staff-transfer-comparison__item--target">
                <span className="staff-transfer-comparison__tag staff-transfer-comparison__tag--target">
                  Bàn mới
                </span>
                <strong className="staff-transfer-comparison__name">
                  {confirmTargetTable.name}
                </strong>
                <span className="staff-transfer-comparison__rate">
                  {confirmTargetTable.defaultPriceVnd
                    ? `${confirmTargetTable.timeProductName ? `${confirmTargetTable.timeProductName} · ` : ''}${formatMoney(confirmTargetTable.defaultPriceVnd)}/giờ`
                    : 'Không tính tiền giờ'}
                </span>
              </div>
            </div>

            <div className="staff-transfer-confirm-notes">
              <div className="staff-transfer-confirm-note-item">
                <span className="staff-transfer-dot">•</span>
                <span>Giá mới sẽ áp dụng từ thời điểm chuyển.</span>
              </div>
              <div className="staff-transfer-confirm-note-item">
                <span className="staff-transfer-dot">•</span>
                <span>Thời gian đã chơi, món đã gọi và hóa đơn hiện tại được giữ nguyên.</span>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>
    </>
  );
}

interface StaffPromptPriceModalProps {
  target: {
    product: CatalogProduct;
    variant: CatalogVariant;
  } | null;
  onCancel: () => void;
  onConfirm: (enteredPrice: number) => void;
}

function StaffPromptPriceModal({ target, onCancel, onConfirm }: StaffPromptPriceModalProps) {
  const [price, setPrice] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (target) {
      const initial = target.variant.salePriceVnd ?? null;
      setPrice(initial);
      setErrorMsg(null);
    }
  }, [target]);

  if (!target) return null;

  const MAX_PRICE = 1_000_000_000;

  const validatePrice = (
    val: number | null,
  ): { valid: boolean; error: string | null; cleanValue: number } => {
    if (val === null || val === undefined || isNaN(val)) {
      return { valid: false, error: 'Vui lòng nhập giá bán.', cleanValue: 0 };
    }
    if (val < 0) {
      return { valid: false, error: 'Giá bán không được nhỏ hơn 0đ.', cleanValue: 0 };
    }
    if (val > MAX_PRICE) {
      return { valid: false, error: 'Giá bán tối đa là 1.000.000.000đ.', cleanValue: MAX_PRICE };
    }
    return { valid: true, error: null, cleanValue: Math.floor(val) };
  };

  const handlePriceChange = (val: number | null) => {
    if (val === null || isNaN(Number(val))) {
      setPrice(null);
      setErrorMsg('Vui lòng nhập giá bán.');
      return;
    }
    const num = Math.floor(Number(val));
    setPrice(num);
    const { error } = validatePrice(num);
    setErrorMsg(error);
  };

  const handleConfirm = () => {
    const { valid, error, cleanValue } = validatePrice(price);
    if (!valid) {
      setErrorMsg(error);
      return;
    }
    onConfirm(cleanValue);
  };

  const handleAddAmount = (amount: number) => {
    const current = price ?? 0;
    const next = Math.min(MAX_PRICE, Math.max(0, current + amount));
    setPrice(next);
    setErrorMsg(null);
  };

  const handleSetAmount = (amount: number) => {
    setPrice(amount);
    setErrorMsg(null);
  };

  const isValid = price !== null && !isNaN(price) && price >= 0 && price <= MAX_PRICE;

  const hasCustomVariantName = isCustomVariantName(target.variant.name);

  return (
    <Modal
      open={Boolean(target)}
      title={
        <div className="staff-prompt-modal-title">
          <EditOutlined className="staff-prompt-modal-icon" />
          <span>Nhập giá bán · {target.product.productName}</span>
        </div>
      }
      okText="Thêm vào đơn"
      cancelText="Hủy"
      okButtonProps={{ disabled: !isValid }}
      onOk={handleConfirm}
      onCancel={onCancel}
      centered
      width={460}
      className="staff-prompt-price-dialog"
      destroyOnHidden
    >
      <div className="staff-prompt-modal-content">
        {hasCustomVariantName ? (
          <div className="staff-prompt-variant-tag">
            <span>Phiên bản:</span>
            <strong>{target.variant.name}</strong>
          </div>
        ) : null}

        <div className="staff-prompt-field">
          <label className="staff-prompt-label">Đơn giá bán (VNĐ):</label>
          <InputNumber
            ref={(node) => {
              if (node) {
                setTimeout(() => node.focus(), 50);
              }
            }}
            autoFocus
            min={0}
            max={MAX_PRICE}
            step={1000}
            value={price}
            status={errorMsg ? 'error' : ''}
            onFocus={(e) => e.target.select()}
            onPressEnter={handleConfirm}
            formatter={(value) =>
              value === null || value === undefined
                ? ''
                : `${value}`.replace(/\B(?=(\d{3})+(?!\d))/gu, '.')
            }
            parser={(value) => {
              const cleaned = (value ?? '').replace(/\D/g, '');
              return cleaned ? Number(cleaned) : 0;
            }}
            onChange={handlePriceChange}
            suffix="đ"
            placeholder="0"
            className="staff-prompt-input"
            style={{ width: '100%' }}
          />
          {errorMsg ? <div className="staff-prompt-error-msg">{errorMsg}</div> : null}
        </div>

        {/* Quick presets for rapid touch input */}
        <div className="staff-prompt-presets">
          <div className="staff-prompt-presets-label">Gợi ý nhanh:</div>
          <div className="staff-prompt-presets-grid">
            <button
              type="button"
              className="staff-prompt-preset-btn"
              onClick={() => handleAddAmount(10000)}
            >
              +10k
            </button>
            <button
              type="button"
              className="staff-prompt-preset-btn"
              onClick={() => handleAddAmount(20000)}
            >
              +20k
            </button>
            <button
              type="button"
              className="staff-prompt-preset-btn"
              onClick={() => handleAddAmount(50000)}
            >
              +50k
            </button>
            <button
              type="button"
              className="staff-prompt-preset-btn"
              onClick={() => handleAddAmount(100000)}
            >
              +100k
            </button>
            <button
              type="button"
              className="staff-prompt-preset-btn"
              onClick={() => handleAddAmount(200000)}
            >
              +200k
            </button>
            <button
              type="button"
              className="staff-prompt-preset-btn is-clear"
              onClick={() => handleSetAmount(0)}
            >
              0đ (Xóa)
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

interface StaffItemDetailModalProps {
  item: EditingOrderItem | null;
  catalog: CatalogProduct[];
  allowDiscount: boolean;
  allowDelete: boolean;
  onCancel: () => void;
  onSave: (updated: EditingOrderItem, selectedVariant?: CatalogVariant) => void;
  onDelete: () => void;
}

function StaffItemDetailModal({
  item,
  catalog,
  allowDiscount,
  allowDelete,
  onCancel,
  onSave,
  onDelete,
}: StaffItemDetailModalProps) {
  if (!item) return null;

  const product = catalog.find(
    (p) =>
      p.productId === item.productId ||
      p.productName === item.productName ||
      (item.variantId && p.variants.some((v) => v.id === item.variantId)),
  );

  const variants: CatalogVariant[] =
    product?.variants && product.variants.length > 0
      ? product.variants
      : [
          {
            id: item.variantId ?? 'default',
            name: item.variantName || 'Giá thường',
            salePriceVnd: item.unitPriceVnd,
            promptPrice: 0,
          },
        ];

  return (
    <OrderItemDetailModal
      key={item.id}
      item={item}
      product={product}
      variants={variants}
      allowDiscount={allowDiscount}
      allowDelete={allowDelete}
      onCancel={onCancel}
      onSave={onSave}
      onDelete={onDelete}
    />
  );
}

function SwipeableOrderItemRow({
  children,
  onClick,
  onDelete,
  locked = false,
  className = '',
  dataVariantId,
}: {
  children: React.ReactNode;
  onClick: () => void;
  onDelete: () => void;
  locked?: boolean;
  className?: string;
  dataVariantId?: string;
}) {
  const [offsetX, setOffsetX] = useState(0);
  const [isSwiping, setIsSwiping] = useState(false);
  const touchStartRef = useRef<{ x: number; y: number; startOffset: number } | null>(null);
  const isHorizontalSwipeRef = useRef<boolean | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (locked) return;
    const touch = e.touches[0];
    if (!touch) return;
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      startOffset: offsetX,
    };
    isHorizontalSwipeRef.current = null;
    setIsSwiping(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!touchStartRef.current) return;
    const touch = e.touches[0];
    if (!touch) return;
    const diffX = touch.clientX - touchStartRef.current.x;
    const diffY = touch.clientY - touchStartRef.current.y;

    if (isHorizontalSwipeRef.current === null) {
      if (Math.abs(diffX) > 8 || Math.abs(diffY) > 8) {
        isHorizontalSwipeRef.current = Math.abs(diffX) > Math.abs(diffY);
      }
    }

    if (isHorizontalSwipeRef.current) {
      const rawOffset = touchStartRef.current.startOffset + diffX;
      // Allow swiping left between -90px and 0px
      const clampedOffset = Math.min(0, Math.max(-90, rawOffset));
      setOffsetX(clampedOffset);
    }
  };

  const handleTouchEnd = () => {
    setIsSwiping(false);
    touchStartRef.current = null;
    if (isHorizontalSwipeRef.current) {
      if (offsetX < -35) {
        setOffsetX(-76);
      } else {
        setOffsetX(0);
      }
    }
    isHorizontalSwipeRef.current = null;
  };

  const handleClick = () => {
    if (locked) return;
    if (offsetX !== 0) {
      setOffsetX(0);
      return;
    }
    onClick();
  };

  const handleDeleteClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setOffsetX(0);
    onDelete();
  };

  return (
    <div
      className={`staff-swipeable-item-wrapper${locked ? ' is-locked' : ''}`}
      data-variant-id={dataVariantId}
    >
      {!locked ? (
        <div
          className="staff-swipeable-delete-action"
          style={{
            opacity: offsetX < 0 ? 1 : 0,
            visibility: offsetX < 0 ? 'visible' : 'hidden',
            pointerEvents: offsetX < -30 ? 'auto' : 'none',
          }}
        >
          <button
            type="button"
            className="staff-swipeable-delete-btn"
            onClick={handleDeleteClick}
            aria-label="Xóa món"
          >
            <DeleteOutlined />
            <span>Xóa</span>
          </button>
        </div>
      ) : null}
      <div
        role="button"
        tabIndex={0}
        data-variant-id={dataVariantId}
        className={`staff-compact-order-row staff-compact-order-row--editable ${className}`}
        style={{
          transform: offsetX !== 0 ? `translateX(${offsetX}px)` : undefined,
          transition: isSwiping ? 'none' : 'transform 0.22s cubic-bezier(0.2, 0.9, 0.4, 1)',
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            handleClick();
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

function WeightInputSection({
  unitName,
  unitPriceVnd,
  quantityMilli,
  onChangeQuantityMilli,
  grossTotal,
}: {
  unitName?: string | null;
  unitPriceVnd: number;
  quantityMilli: number;
  onChangeQuantityMilli: (milli: number) => void;
  grossTotal: number;
}) {
  const unit = getWeightUnit(unitName);
  const inputRef = useRef<HTMLInputElement>(null);

  // Buffer input as text so typing "0.", "1,", "0.5" works smoothly without premature clamping or jumping
  const [inputText, setInputText] = useState<string>(() => {
    const qty = quantityMilli / 1000;
    return qty > 0 ? qty.toString() : '';
  });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Auto focus & select text when mounted so user can immediately type without backspacing
  useEffect(() => {
    const timer = setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        inputRef.current.select();
      }
    }, 80);
    return () => clearTimeout(timer);
  }, []);

  const handleInputChange = (raw: string) => {
    // Only allow digits, comma, period
    const cleaned = raw.replace(/[^\d.,]/g, '');
    setInputText(cleaned);

    const normalized = cleaned.replace(',', '.');
    if (!normalized || normalized === '.') {
      setErrorMsg('Vui lòng nhập trọng lượng');
      onChangeQuantityMilli(0);
      return;
    }

    const val = parseFloat(normalized);
    if (isNaN(val) || val <= 0) {
      setErrorMsg('Trọng lượng phải lớn hơn 0');
      onChangeQuantityMilli(0);
    } else if (val > 9999.999) {
      setErrorMsg('Trọng lượng vượt quá giới hạn (tối đa 9.999)');
      onChangeQuantityMilli(0);
    } else {
      setErrorMsg(null);
      onChangeQuantityMilli(Math.round(val * 1000));
    }
  };

  const handleApplyPreset = (presetVal: number) => {
    setInputText(presetVal.toString());
    setErrorMsg(null);
    onChangeQuantityMilli(Math.round(presetVal * 1000));
    inputRef.current?.focus();
    inputRef.current?.select();
  };

  const handleAdjust = (delta: number) => {
    const currentVal = quantityMilli / 1000;
    const newVal = Math.max(0.001, Math.round((currentVal + delta) * 1000) / 1000);
    setInputText(newVal.toString());
    setErrorMsg(null);
    onChangeQuantityMilli(Math.round(newVal * 1000));
    inputRef.current?.focus();
    inputRef.current?.select();
  };

  const isKg = unit.toLowerCase() === 'kg';
  const presets = isKg ? [0.5, 1, 1.5, 2, 3, 5] : [50, 100, 200, 500];

  return (
    <div className="staff-weight-section">
      <div className="staff-weight-section__header">
        <div className="staff-item-modal__section-title">Trọng lượng ({unit})</div>
        <div className="staff-item-modal__section-subtitle">Nhập trọng lượng thực tế</div>
      </div>

      {/* Main Large Input */}
      <div className="staff-weight-input-wrapper">
        <div className={`staff-weight-input-box ${errorMsg ? 'has-error' : ''}`}>
          <input
            ref={inputRef}
            type="text"
            inputMode="decimal"
            className="staff-weight-input-field"
            value={inputText}
            placeholder="0.000"
            onChange={(e) => handleInputChange(e.target.value)}
            onFocus={(e) => e.target.select()}
          />
          <span className="staff-weight-input-unit-badge">{unit}</span>
          {inputText ? (
            <button
              type="button"
              className="staff-weight-input-clear-btn"
              onClick={() => {
                setInputText('');
                setErrorMsg('Vui lòng nhập trọng lượng');
                onChangeQuantityMilli(0);
                inputRef.current?.focus();
              }}
              title="Xóa nhập lại"
            >
              <CloseCircleFilled />
            </button>
          ) : null}
        </div>

        {/* Stepper adjustment buttons */}
        <div className="staff-weight-stepper-row">
          <button
            type="button"
            className="staff-weight-adjust-btn"
            onClick={() => handleAdjust(-0.1)}
            title="Giảm 0.1"
          >
            -0.1
          </button>
          <button
            type="button"
            className="staff-weight-adjust-btn staff-weight-adjust-btn--add"
            onClick={() => handleAdjust(0.1)}
            title="Tăng 0.1"
          >
            +0.1
          </button>
          <button
            type="button"
            className="staff-weight-adjust-btn staff-weight-adjust-btn--add"
            onClick={() => handleAdjust(0.5)}
            title="Tăng 0.5"
          >
            +0.5
          </button>
        </div>
      </div>

      {errorMsg ? <div className="staff-weight-error-alert">{errorMsg}</div> : null}

      {/* Quick Presets */}
      <div className="staff-weight-presets-wrap">
        <div className="staff-weight-presets-label">Mức cân nhanh:</div>
        <div className="staff-weight-presets-list">
          {presets.map((p) => {
            const isSelected = Math.abs(quantityMilli / 1000 - p) < 0.0001;
            return (
              <button
                key={p}
                type="button"
                className={`staff-weight-preset-chip ${isSelected ? 'is-active' : ''}`}
                onClick={() => handleApplyPreset(p)}
              >
                {p} {unit}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Calculation Preview Banner */}
      <div className="staff-weight-calc-summary">
        <div className="staff-weight-calc-formula">
          {quantityMilli > 0 ? (
            <>
              <span className="staff-weight-calc-qty">
                {(quantityMilli / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 3 })}{' '}
                {unit}
              </span>
              <span className="staff-weight-calc-cross">×</span>
              <span className="staff-weight-calc-rate">
                {formatMoney(unitPriceVnd)}/{unit}
              </span>
            </>
          ) : (
            <span className="staff-weight-calc-empty">Chưa có trọng lượng</span>
          )}
        </div>
        <div className="staff-weight-calc-result">
          <span className="staff-weight-calc-equals">=</span>
          <strong className="staff-weight-calc-total">{formatMoney(grossTotal)}</strong>
        </div>
      </div>
    </div>
  );
}

function OrderItemDetailModal({
  item,
  product,
  variants,
  allowDiscount,
  allowDelete,
  onCancel,
  onSave,
  onDelete,
}: {
  item: EditingOrderItem;
  product?: CatalogProduct | undefined;
  variants: CatalogVariant[];
  allowDiscount: boolean;
  allowDelete: boolean;
  onCancel: () => void;
  onSave: (updated: EditingOrderItem, selectedVariant?: CatalogVariant) => void;
  onDelete: () => void;
}) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>(() => {
    if (item.variantId && variants.some((v) => v.id === item.variantId)) {
      return item.variantId;
    }
    return variants[0]?.id ?? 'default';
  });
  const [itemNote, setItemNote] = useState<string>(item.note ?? '');
  const [itemQuantityMilli, setItemQuantityMilli] = useState<number>(item.quantityMilli);
  const [discountType, setDiscountType] = useState<'FIXED' | 'PERCENT' | null>(item.discountType);
  const [discountValue, setDiscountValue] = useState<number | null>(item.discountInputValue);
  const [discountReason, setDiscountReason] = useState(item.discountReason ?? '');
  const [showDiscountInput, setShowDiscountInput] = useState<boolean>(
    Boolean(item.discountType && item.discountInputValue),
  );

  const currentVariant = variants.find((v) => v.id === selectedVariantId) ?? variants[0];
  const isPromptPrice = Boolean(
    currentVariant?.promptPrice === 1 ||
    item.enteredUnitPriceVnd !== undefined ||
    (currentVariant && currentVariant.salePriceVnd === null),
  );
  const [promptUnitPrice, setPromptUnitPrice] = useState<number | null>(() => {
    return item.unitPriceVnd ?? currentVariant?.salePriceVnd ?? null;
  });

  const unitPriceVnd =
    isPromptPrice && promptUnitPrice !== null
      ? promptUnitPrice
      : (currentVariant?.salePriceVnd ?? item.unitPriceVnd);

  const grossTotal = calculateLineTotal(unitPriceVnd, itemQuantityMilli);
  const discountAmount = calculateDiscountAmount(grossTotal, discountType, discountValue);
  const netTotal = grossTotal - discountAmount;

  const handleSave = () => {
    if (
      isPromptPrice &&
      (promptUnitPrice === null ||
        promptUnitPrice < 0 ||
        isNaN(promptUnitPrice) ||
        promptUnitPrice > 1_000_000_000)
    ) {
      toast.warning('Vui lòng nhập đơn giá hợp lệ (từ 0đ đến 1.000.000.000đ)');
      return;
    }
    if (item.productType === 'WEIGHT' && itemQuantityMilli <= 0) {
      toast.warning('Vui lòng nhập trọng lượng lớn hơn 0');
      return;
    }
    if (discountAmount > 0 && !discountReason.trim()) {
      toast.warning('Vui lòng nhập lý do giảm giá');
      return;
    }

    const saveDiscountAmount = calculateDiscountAmount(grossTotal, discountType, discountValue);
    const saveNetTotal = grossTotal - saveDiscountAmount;

    onSave(
      {
        ...item,
        variantId:
          currentVariant?.id !== 'default'
            ? (currentVariant?.id ?? null)
            : (item.variantId ?? null),
        variantName:
          currentVariant?.id !== 'default' ? (currentVariant?.name ?? null) : item.variantName,
        unitPriceVnd,
        quantityMilli: itemQuantityMilli,
        note: itemNote.trim(),
        grossLineTotalVnd: grossTotal,
        discountAmountVnd: saveDiscountAmount,
        discountType,
        discountInputValue: discountValue,
        discountReason: discountAmount > 0 ? discountReason.trim() : null,
        netLineTotalVnd: saveNetTotal,
      },
      currentVariant,
    );
  };

  const isNewPick = Boolean(item.discardOnCancel);

  return (
    <Modal
      open
      title={<div className="staff-item-modal__header-title">{item.productName}</div>}
      width={540}
      centered
      destroyOnHidden
      onCancel={onCancel}
      footer={null}
      wrapClassName="staff-item-detail-modal-wrap"
      className="staff-item-detail-modal-v2"
    >
      <div className="staff-item-modal__body">
        <div className="staff-item-modal__scrollable-content">
          <div className="staff-item-modal__avatar-wrap">
            {(() => {
              const effectiveAvatarMediaId =
                currentVariant?.mediaId ||
                (product?.avatarType === 'IMAGE' ? product?.mediaId : null);
              return (
                <div
                  className={`staff-item-modal__avatar-box ${effectiveAvatarMediaId ? 'has-image' : 'has-color'}`}
                  style={{
                    background: effectiveAvatarMediaId
                      ? undefined
                      : product?.avatarColor || '#0975f7',
                  }}
                >
                  {effectiveAvatarMediaId ? (
                    <img
                      src={posThumbnailUrl(effectiveAvatarMediaId)}
                      alt={item.productName}
                      decoding="async"
                      className="staff-item-modal__avatar-img"
                    />
                  ) : (
                    <span className="staff-item-modal__avatar-letter">
                      {getProductInitials(item.productName)}
                    </span>
                  )}
                </div>
              );
            })()}
          </div>

          {variants.length > 1 ? (
            <div className="staff-item-modal__section">
              <div className="staff-item-modal__section-title">Phiên bản giá</div>
              <div className="staff-item-modal__section-subtitle">Chọn một phiên bản giá</div>
              <div className="staff-item-modal__variants">
                {variants.map((v) => {
                  const isChecked = v.id === selectedVariantId;
                  return (
                    <div
                      key={v.id}
                      className={`staff-item-modal__variant-row ${isChecked ? 'is-selected' : ''}`}
                      onClick={() => {
                        setSelectedVariantId(v.id);
                      }}
                    >
                      <div className="staff-item-modal__variant-left">
                        <div className={`staff-item-modal__radio ${isChecked ? 'is-checked' : ''}`}>
                          {isChecked ? <div className="staff-item-modal__radio-inner" /> : null}
                        </div>
                        {v.mediaId ? (
                          <img
                            src={posThumbnailUrl(v.mediaId)}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            style={{
                              width: 28,
                              height: 28,
                              borderRadius: 6,
                              objectFit: 'cover',
                              flexShrink: 0,
                              marginRight: 2,
                            }}
                          />
                        ) : null}
                        <span className="staff-item-modal__variant-name">{v.name}</span>
                      </div>
                      <strong className="staff-item-modal__variant-price">
                        {formatMoney(v.salePriceVnd ?? unitPriceVnd)}
                        {item.productType === 'WEIGHT' ? `/${getWeightUnit(item.unitName)}` : ''}
                      </strong>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* Custom Unit Price for Prompt-Price / Surcharge items */}
          {isPromptPrice ? (
            <div className="staff-item-modal__section">
              <div className="staff-item-modal__section-title">Đơn giá bán (Nhập giá khi bán)</div>
              <InputNumber
                min={0}
                max={1_000_000_000}
                step={1000}
                value={promptUnitPrice}
                onFocus={(e) => e.target.select()}
                formatter={(val) =>
                  val === null || val === undefined
                    ? ''
                    : `${val}`.replace(/\B(?=(\d{3})+(?!\d))/gu, '.')
                }
                parser={(val) => {
                  const cleaned = (val ?? '').replace(/\D/g, '');
                  return cleaned ? Number(cleaned) : 0;
                }}
                onChange={(val) =>
                  setPromptUnitPrice(
                    val === null || isNaN(Number(val)) ? null : Math.floor(Number(val)),
                  )
                }
                suffix="đ"
                placeholder="0"
                style={{ width: '100%' }}
              />
            </div>
          ) : null}

          {/* Dedicated Weight Input Section for WEIGHT items */}
          {item.productType === 'WEIGHT' ? (
            <WeightInputSection
              unitName={item.unitName}
              unitPriceVnd={unitPriceVnd}
              quantityMilli={itemQuantityMilli}
              onChangeQuantityMilli={setItemQuantityMilli}
              grossTotal={grossTotal}
            />
          ) : null}

          <div className="staff-item-modal__section">
            <div className="staff-item-modal__section-title">Ghi chú</div>
            <Input.TextArea
              rows={2}
              placeholder="Nhập ghi chú"
              value={itemNote}
              onChange={(e) => setItemNote(e.target.value)}
              className="staff-item-modal__note-input"
            />
          </div>

          {allowDiscount ? (
            <div className="staff-item-modal__section">
              <div className="staff-item-modal__section-title">Giảm giá sản phẩm</div>
              {!showDiscountInput && discountAmount === 0 ? (
                <button
                  type="button"
                  className="staff-item-modal__discount-toggle"
                  onClick={() => {
                    setShowDiscountInput(true);
                    setDiscountType('FIXED');
                  }}
                >
                  <span>Giảm giá thủ công</span>
                  <PlusCircleOutlined className="staff-item-modal__plus-icon" />
                </button>
              ) : (
                <div className="staff-item-modal__discount-box">
                  <div className="staff-item-modal__discount-row">
                    <Radio.Group
                      value={discountType}
                      onChange={(e) => setDiscountType(e.target.value as 'FIXED' | 'PERCENT')}
                      size="middle"
                      buttonStyle="solid"
                    >
                      <Radio.Button value="FIXED">VNĐ</Radio.Button>
                      <Radio.Button value="PERCENT">%</Radio.Button>
                    </Radio.Group>
                    <InputNumber
                      min={0}
                      max={discountType === 'PERCENT' ? 100 : grossTotal}
                      value={discountValue}
                      onChange={(val) => setDiscountValue(val === null ? null : Number(val))}
                      placeholder="0"
                      suffix={discountType === 'PERCENT' ? '%' : 'đ'}
                      formatter={(val) => `${val ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/gu, '.')}
                      parser={(val) => Number((val ?? '').replaceAll('.', ''))}
                      style={{ flex: 1 }}
                    />
                    <Button
                      type="text"
                      danger
                      icon={<DeleteOutlined />}
                      className="staff-item-modal__discount-delete-btn"
                      onClick={() => {
                        setDiscountType(null);
                        setDiscountValue(null);
                        setDiscountReason('');
                        setShowDiscountInput(false);
                      }}
                    />
                  </div>
                  {discountAmount > 0 ? (
                    <div className="staff-item-modal__discount-preview">
                      Giảm: -{formatMoney(discountAmount)} (Còn {formatMoney(netTotal)})
                    </div>
                  ) : null}
                  <Input.TextArea
                    rows={2}
                    maxLength={300}
                    showCount
                    value={discountReason}
                    status={discountAmount > 0 && !discountReason.trim() ? 'error' : ''}
                    placeholder="Nhập lý do giảm giá (*)"
                    onChange={(event) => setDiscountReason(event.target.value)}
                    className="staff-item-modal__discount-reason"
                  />
                </div>
              )}
            </div>
          ) : null}
        </div>

        <div className="staff-item-modal__footer">
          <div className="staff-item-modal__qty-row">
            <span className="staff-item-modal__qty-label">
              {item.productType === 'WEIGHT' ? `Tổng trọng lượng:` : 'Số lượng:'}
            </span>
            {item.productType === 'WEIGHT' ? (
              <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--pos-primary, #0877ee)' }}>
                {(itemQuantityMilli / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 3 })}{' '}
                {getWeightUnit(item.unitName)}
              </span>
            ) : (
              <div className="staff-item-modal__stepper">
                <button
                  type="button"
                  className="staff-item-modal__stepper-btn"
                  disabled={itemQuantityMilli <= 1000}
                  onClick={() => setItemQuantityMilli((prev) => Math.max(1000, prev - 1000))}
                >
                  <MinusOutlined />
                </button>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  className="staff-item-modal__stepper-val"
                  value={itemQuantityMilli / 1000}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, '');
                    if (raw === '') {
                      setItemQuantityMilli(0);
                      return;
                    }
                    const num = Math.min(999, Math.max(1, parseInt(raw, 10)));
                    setItemQuantityMilli(num * 1000);
                  }}
                  onBlur={() => {
                    if (itemQuantityMilli < 1000) {
                      setItemQuantityMilli(1000);
                    }
                  }}
                  onFocus={(e) => e.target.select()}
                />
                <button
                  type="button"
                  className="staff-item-modal__stepper-btn"
                  onClick={() => setItemQuantityMilli((prev) => prev + 1000)}
                >
                  <PlusOutlined />
                </button>
              </div>
            )}
          </div>

          <div className="staff-item-modal__actions">
            {isNewPick ? (
              <Button
                size="large"
                className="staff-item-modal__cancel-action-btn"
                onClick={onCancel}
              >
                Hủy
              </Button>
            ) : allowDelete ? (
              <Button
                danger
                size="large"
                icon={<DeleteOutlined />}
                className="staff-item-modal__delete-action-btn"
                onClick={onDelete}
              >
                {item.source === 'SAVED' ? 'Xóa món' : 'Xóa khỏi giỏ'}
              </Button>
            ) : null}
            <Button
              type="primary"
              size="large"
              className="staff-item-modal__save-btn"
              disabled={item.productType === 'WEIGHT' && itemQuantityMilli <= 0}
              onClick={handleSave}
            >
              {isNewPick ? 'Thêm vào đơn' : 'Lưu'}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
}

// ─── QuickAddProductModal ─────────────────────────────────────────────────────
// A compact popup to quickly create a QUANTITY or WEIGHT product from the POS
// screen. Only available to users with catalog.manage permission (or Owner).
// Does NOT support TIME products (those have complex pricing configuration).
// ─────────────────────────────────────────────────────────────────────────────

interface QuickVariantRow {
  name: string;
  salePriceVnd: number | null;
  promptPrice: boolean;
}

interface QuickProductForm {
  name: string;
  productType: 'QUANTITY' | 'WEIGHT';
  categoryId?: string;
  unitId?: string;
  variants: QuickVariantRow[];
}

const AVATAR_COLORS_QA = [
  '#f87171',
  '#fb923c',
  '#facc15',
  '#4ade80',
  '#34d399',
  '#38bdf8',
  '#818cf8',
  '#e879f9',
  '#94a3b8',
  '#f97316',
];

function QuickAddProductModal({
  open,
  auth,
  canCreateCatalogResources,
  onClose,
  onCreated,
}: {
  open: boolean;
  auth: AuthContextResponse;
  canCreateCatalogResources: boolean;
  onClose: () => void;
  onCreated: (productId: string, name: string) => void;
}) {
  const queryClient = useQueryClient();
  const [form] = Form.useForm<QuickProductForm>();
  const [saving, setSaving] = useState(false);
  const [productType, setProductType] = useState<'QUANTITY' | 'WEIGHT'>('QUANTITY');

  // Inline category creation states
  const [categorySearch, setCategorySearch] = useState('');
  const [inlineCategoryName, setInlineCategoryName] = useState('');
  const [creatingCategory, setCreatingCategory] = useState(false);
  const [categorySelectOpen, setCategorySelectOpen] = useState(false);

  // Inline unit creation states
  const [unitSearch, setUnitSearch] = useState('');
  const [inlineUnitName, setInlineUnitName] = useState('');
  const [creatingUnit, setCreatingUnit] = useState(false);
  const [unitSelectOpen, setUnitSelectOpen] = useState(false);

  const categories = useQuery({
    queryKey: ['owner-catalog-categories'],
    queryFn: () =>
      apiRequest<{ id: string; name: string; status?: string }[]>(
        '/api/v1/owner/catalog/categories',
      ),
    enabled: open,
    staleTime: 60_000,
  });

  const units = useQuery({
    queryKey: ['owner-units'],
    queryFn: () => apiRequest<{ id: string; name: string }[]>('/api/v1/owner/catalog/units'),
    enabled: open,
    staleTime: 60_000,
  });

  const createCategoryDirect = async (nameToCreate: string) => {
    const name = nameToCreate.trim();
    if (!name) return;
    const existing = (categories.data ?? []).find(
      (c) => c.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      form.setFieldsValue({ categoryId: existing.id });
      setCategorySearch('');
      setInlineCategoryName('');
      setCategorySelectOpen(false);
      return;
    }
    setCreatingCategory(true);
    try {
      const result = await jsonRequest<{ id: string }>(
        '/api/v1/owner/catalog/categories',
        { name },
        { headers: { 'X-CSRF-Token': auth.csrfToken ?? '' } },
      );
      queryClient.setQueryData<{ id: string; name: string; status?: string }[]>(
        ['owner-catalog-categories'],
        (old) => {
          const current = old ?? [];
          if (current.some((c) => c.id === result.id)) return current;
          return [...current, { id: result.id, name, status: 'ACTIVE' }];
        },
      );
      form.setFieldsValue({ categoryId: result.id });
      setCategorySearch('');
      setInlineCategoryName('');
      setCategorySelectOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['owner-catalog-categories'] });
      toast.success(`Đã thêm danh mục "${name}".`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể thêm danh mục.');
    } finally {
      setCreatingCategory(false);
    }
  };

  const createUnitDirect = async (nameToCreate: string) => {
    const name = nameToCreate.trim();
    if (!name) return;
    const existing = (units.data ?? []).find(
      (u) => u.name.trim().toLowerCase() === name.toLowerCase(),
    );
    if (existing) {
      form.setFieldsValue({ unitId: existing.id });
      setUnitSearch('');
      setInlineUnitName('');
      setUnitSelectOpen(false);
      return;
    }
    setCreatingUnit(true);
    try {
      const result = await jsonRequest<{ id: string }>(
        '/api/v1/owner/catalog/units',
        { name },
        { headers: { 'X-CSRF-Token': auth.csrfToken ?? '' } },
      );
      queryClient.setQueryData<{ id: string; name: string }[]>(['owner-units'], (old) => {
        const current = old ?? [];
        if (current.some((u) => u.id === result.id)) return current;
        return [...current, { id: result.id, name }];
      });
      form.setFieldsValue({ unitId: result.id });
      setUnitSearch('');
      setInlineUnitName('');
      setUnitSelectOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['owner-units'] });
      toast.success(`Đã thêm đơn vị tính "${name}".`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Không thể thêm đơn vị.');
    } finally {
      setCreatingUnit(false);
    }
  };

  const categoryDropdown = (menu: React.ReactNode) => {
    const trimmedSearch = categorySearch.trim();
    const existingMatches = (categories.data ?? []).some(
      (c) => c.name.toLowerCase() === trimmedSearch.toLowerCase(),
    );

    return (
      <div onMouseDown={(e) => e.stopPropagation()}>
        {menu}
        <Divider style={{ margin: '6px 0' }} />
        <div style={{ padding: '4px 8px 8px' }}>
          {trimmedSearch && !existingMatches ? (
            <div style={{ marginBottom: 6 }}>
              <Button
                type="link"
                size="small"
                icon={<PlusOutlined />}
                loading={creatingCategory}
                onClick={() => void createCategoryDirect(trimmedSearch)}
                style={{ padding: 0, fontWeight: 600, height: 'auto', textAlign: 'left' }}
              >
                Thêm danh mục &ldquo;{trimmedSearch}&rdquo;
              </Button>
            </div>
          ) : null}
          <Space.Compact style={{ width: '100%' }}>
            <Input
              size="middle"
              placeholder="Nhập tên danh mục mới..."
              value={inlineCategoryName}
              onChange={(e) => setInlineCategoryName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (inlineCategoryName.trim()) {
                    void createCategoryDirect(inlineCategoryName.trim());
                  }
                }
              }}
            />
            <Button
              type="primary"
              size="middle"
              icon={<PlusOutlined />}
              loading={creatingCategory}
              disabled={!inlineCategoryName.trim()}
              onClick={() => void createCategoryDirect(inlineCategoryName.trim())}
            >
              Thêm
            </Button>
          </Space.Compact>
        </div>
      </div>
    );
  };

  const unitDropdown = (menu: React.ReactNode) => {
    const trimmedSearch = unitSearch.trim();
    const existingMatches = (units.data ?? []).some(
      (u) => u.name.toLowerCase() === trimmedSearch.toLowerCase(),
    );

    return (
      <div onMouseDown={(e) => e.stopPropagation()}>
        {menu}
        <Divider style={{ margin: '6px 0' }} />
        <div style={{ padding: '4px 8px 8px' }}>
          {trimmedSearch && !existingMatches ? (
            <div style={{ marginBottom: 6 }}>
              <Button
                type="link"
                size="small"
                icon={<PlusOutlined />}
                loading={creatingUnit}
                onClick={() => void createUnitDirect(trimmedSearch)}
                style={{ padding: 0, fontWeight: 600, height: 'auto', textAlign: 'left' }}
              >
                Thêm đơn vị &ldquo;{trimmedSearch}&rdquo;
              </Button>
            </div>
          ) : null}
          <Space.Compact style={{ width: '100%' }}>
            <Input
              size="middle"
              placeholder="Nhập đơn vị mới..."
              value={inlineUnitName}
              onChange={(e) => setInlineUnitName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  e.stopPropagation();
                  if (inlineUnitName.trim()) {
                    void createUnitDirect(inlineUnitName.trim());
                  }
                }
              }}
            />
            <Button
              type="primary"
              size="middle"
              icon={<PlusOutlined />}
              loading={creatingUnit}
              disabled={!inlineUnitName.trim()}
              onClick={() => void createUnitDirect(inlineUnitName.trim())}
            >
              Thêm
            </Button>
          </Space.Compact>
        </div>
      </div>
    );
  };

  // Pick random avatar color
  const avatarColor =
    AVATAR_COLORS_QA[Math.floor(Math.random() * AVATAR_COLORS_QA.length)] ?? '#818cf8';

  const handleClose = () => {
    form.resetFields();
    setProductType('QUANTITY');
    setCategorySearch('');
    setInlineCategoryName('');
    setUnitSearch('');
    setInlineUnitName('');
    onClose();
  };

  const save = async (values: QuickProductForm) => {
    setSaving(true);
    try {
      const payload = {
        name: values.name.trim(),
        productType: values.productType,
        categoryId: values.categoryId || null,
        unitId: values.unitId || null,
        avatarType: 'COLOR' as const,
        avatarColor,
        mediaId: null,
        variants: (values.variants ?? []).map((v) => ({
          name: v.name?.trim() || 'Giá mặc định',
          salePriceVnd: v.promptPrice ? null : (v.salePriceVnd ?? 0),
          costPriceVnd: 0,
          promptPrice: Boolean(v.promptPrice),
        })),
      };
      const saved = await jsonRequest<{ id: string }>('/api/v1/owner/catalog/products', payload, {
        headers: { 'X-CSRF-Token': auth.csrfToken ?? '' },
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pos-catalog'] }),
        queryClient.invalidateQueries({ queryKey: ['owner-catalog-categories'] }),
      ]);
      onCreated(saved.id, values.name.trim());
      handleClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Không thể thêm mặt hàng.';
      Modal.error({ title: 'Lỗi', content: msg, centered: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={handleClose}
      title={<span style={{ fontWeight: 700, fontSize: 16 }}>➕ Thêm nhanh mặt hàng</span>}
      footer={null}
      centered
      width={540}
      styles={{ body: { paddingTop: 8 } }}
      destroyOnHidden
    >
      <Form
        form={form}
        layout="vertical"
        requiredMark={false}
        onFinish={(values) => void save(values)}
        initialValues={{
          productType: 'QUANTITY',
          variants: [{ name: 'Giá mặc định', salePriceVnd: 0, promptPrice: false }],
        }}
      >
        {/* Tên mặt hàng */}
        <Form.Item
          name="name"
          label="Tên mặt hàng"
          rules={[{ required: true, message: 'Vui lòng nhập tên mặt hàng.' }]}
        >
          <Input placeholder="Ví dụ: Nước suối, Bít tết, Trà đào..." maxLength={160} autoFocus />
        </Form.Item>

        {/* Loại / Danh mục / Đơn vị */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <Form.Item name="productType" label="Loại tính tiền" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'QUANTITY', label: '📦 Số lượng' },
                { value: 'WEIGHT', label: '⚖️ Trọng lượng' },
              ]}
              onChange={(v: 'QUANTITY' | 'WEIGHT') => setProductType(v)}
            />
          </Form.Item>
          <Form.Item name="categoryId" label="Danh mục">
            <Select
              allowClear
              showSearch
              open={categorySelectOpen}
              onDropdownVisibleChange={setCategorySelectOpen}
              optionFilterProp="label"
              placeholder={canCreateCatalogResources ? 'Chọn hoặc thêm danh mục' : 'Chọn danh mục'}
              loading={categories.isLoading}
              searchValue={categorySearch}
              onSearch={setCategorySearch}
              onChange={(val) => {
                form.setFieldValue('categoryId', val);
                setCategorySearch('');
              }}
              dropdownRender={canCreateCatalogResources ? categoryDropdown : undefined}
              options={(categories.data ?? [])
                .filter((c) => c.status !== 'DISABLED')
                .map((c) => ({ value: c.id, label: c.name }))}
            />
          </Form.Item>
        </div>

        <Form.Item
          name="unitId"
          label={productType === 'WEIGHT' ? 'Đơn vị trọng lượng' : 'Đơn vị tính'}
          rules={[{ required: true, message: 'Vui lòng chọn đơn vị.' }]}
        >
          <Select
            showSearch
            allowClear
            open={unitSelectOpen}
            onDropdownVisibleChange={setUnitSelectOpen}
            optionFilterProp="label"
            placeholder={
              canCreateCatalogResources
                ? 'Chọn hoặc thêm đơn vị (vd: cái, ly, kg...)'
                : 'Chọn đơn vị'
            }
            loading={units.isLoading}
            searchValue={unitSearch}
            onSearch={setUnitSearch}
            onChange={(val) => {
              form.setFieldValue('unitId', val);
              setUnitSearch('');
            }}
            dropdownRender={canCreateCatalogResources ? unitDropdown : undefined}
            options={(units.data ?? []).map((u) => ({ value: u.id, label: u.name }))}
          />
        </Form.Item>

        <Divider style={{ margin: '8px 0' }} />

        {/* Danh sách phiên bản giá */}
        <Form.List name="variants">
          {(fields, { add, remove }) => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#374151' }}>
                Phiên bản giá <span style={{ color: '#6b7280', fontWeight: 400 }}>(ít nhất 1)</span>
              </div>
              {fields.map((field, index) => (
                <div
                  key={field.key}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1fr auto auto',
                    gap: 8,
                    alignItems: 'flex-end',
                  }}
                >
                  <Form.Item
                    name={[field.name, 'name']}
                    label={index === 0 ? 'Tên giá' : undefined}
                    rules={[{ required: true, message: 'Nhập tên.' }]}
                    style={{ marginBottom: 0 }}
                  >
                    <Input placeholder={index === 0 ? 'Giá mặc định' : 'Size M, Size L...'} />
                  </Form.Item>

                  <Form.Item
                    noStyle
                    shouldUpdate={(prev, cur) =>
                      prev.variants?.[field.name]?.promptPrice !==
                      cur.variants?.[field.name]?.promptPrice
                    }
                  >
                    {({ getFieldValue }) => {
                      const isPrompt = Boolean(
                        getFieldValue(['variants', field.name, 'promptPrice']),
                      );
                      return (
                        <Form.Item
                          name={[field.name, 'salePriceVnd']}
                          label={index === 0 ? 'Giá bán' : undefined}
                          rules={isPrompt ? [] : [{ required: true, message: 'Nhập giá.' }]}
                          style={{ marginBottom: 0 }}
                        >
                          <InputNumber
                            min={0}
                            disabled={isPrompt}
                            className="owner-full-width"
                            addonAfter="đ"
                            style={{ width: '100%' }}
                          />
                        </Form.Item>
                      );
                    }}
                  </Form.Item>

                  <Form.Item
                    name={[field.name, 'promptPrice']}
                    valuePropName="checked"
                    label={index === 0 ? 'Nhập khi bán' : undefined}
                    style={{ marginBottom: 0 }}
                  >
                    <Checkbox />
                  </Form.Item>

                  {fields.length > 1 && (
                    <Button
                      type="text"
                      danger
                      size="small"
                      style={{ marginBottom: 0, alignSelf: 'flex-end' }}
                      onClick={() => remove(field.name)}
                    >
                      ✕
                    </Button>
                  )}
                </div>
              ))}
              <Button
                type="dashed"
                block
                size="small"
                icon={<PlusOutlined />}
                onClick={() =>
                  add({ name: `Giá ${fields.length + 1}`, salePriceVnd: 0, promptPrice: false })
                }
                style={{ marginTop: 4 }}
              >
                Thêm phiên bản giá
              </Button>
            </div>
          )}
        </Form.List>

        {/* Footer actions */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 8,
            marginTop: 20,
            paddingTop: 12,
            borderTop: '1px solid #f1f5f9',
          }}
        >
          <Button onClick={handleClose}>Hủy</Button>
          <Button type="primary" loading={saving} onClick={() => form.submit()}>
            Thêm mặt hàng
          </Button>
        </div>
      </Form>
    </Modal>
  );
}

interface PosProductCardProps {
  product: CatalogProduct;
  isPriority: boolean;
  onSelect: (product: CatalogProduct, event?: React.MouseEvent) => void;
}

const PosProductCard = memo(function PosProductCard({
  product,
  isPriority,
  onSelect,
}: PosProductCardProps) {
  const [failedMediaId, setFailedMediaId] = useState<string | null>(null);

  const prices = product.variants
    .map((variant) => variant.salePriceVnd)
    .filter((price): price is number => price !== null);
  const minPrice = prices.length > 0 ? Math.min(...prices) : null;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : null;

  const mediaId = product.avatarType === 'IMAGE' ? product.mediaId : null;
  const hasImage = mediaId && mediaId !== failedMediaId;

  return (
    <button
      type="button"
      className={`staff-product-card ${hasImage ? 'has-image-card' : 'has-color-card'}`}
      onClick={(e) => onSelect(product, e)}
    >
      <span
        className={`staff-product-card__visual ${hasImage ? 'has-image' : 'has-color'}`}
        style={{
          background: hasImage ? undefined : product.avatarColor || '#0975f7',
        }}
      >
        {product.isPopular ? (
          <span
            className="staff-product-card__hot-badge"
            title="Bán chạy gần đây"
            aria-label="Bán chạy gần đây"
          >
            <FireFilled aria-hidden="true" />
            <span>Bán chạy</span>
          </span>
        ) : null}
        {hasImage ? (
          <PickerProductImage
            key={mediaId}
            mediaId={mediaId}
            priority={isPriority}
            onError={() => setFailedMediaId(mediaId)}
          />
        ) : (
          getProductInitials(product.productName)
        )}
      </span>
      <div className="staff-product-card__info">
        <strong className="staff-product-card__name">{product.productName}</strong>
        <div className="staff-product-card__meta">
          {product.variants.length > 1 ? <small>{product.variants.length} phiên bản</small> : null}
        </div>
        <b className="staff-product-card__price">
          {minPrice === null
            ? 'Nhập giá'
            : minPrice === maxPrice
              ? `${formatMoney(minPrice)}${product.productType === 'WEIGHT' ? `/${getWeightUnit(product.unitName)}` : ''}`
              : `Từ ${formatMoney(minPrice)}${product.productType === 'WEIGHT' ? `/${getWeightUnit(product.unitName)}` : ''}`}
        </b>
      </div>
    </button>
  );
});

type MobilePickerProductItemProps = {
  product: CatalogProduct;
  isPriority: boolean;
  effectiveCount: number;
  committedCount: number;
  onChoose: (product: CatalogProduct, event?: React.MouseEvent) => void;
  onDecrement: (product: CatalogProduct, variant: CatalogVariant) => void;
};

// Memoized so a tap only re-renders the row whose quantity changed, not the whole menu.
const MobilePickerProductItem = memo(function MobilePickerProductItem({
  product,
  isPriority,
  effectiveCount,
  committedCount,
  onChoose,
  onDecrement,
}: MobilePickerProductItemProps) {
  const [failedMediaId, setFailedMediaId] = useState<string | null>(null);
  const mediaId = product.avatarType === 'IMAGE' ? product.mediaId : null;
  const hasImage = mediaId && mediaId !== failedMediaId;
  const prices = product.variants.map((v) => v.salePriceVnd).filter((p): p is number => p !== null);
  const minPrice = prices.length > 0 ? Math.min(...prices) : null;
  const maxPrice = prices.length > 0 ? Math.max(...prices) : null;

  return (
    <MobileProductRow
      quantity={effectiveCount}
      quantityLabel={formatDecimal(effectiveCount)}
      productName={product.productName}
    >
      <button
        type="button"
        className="staff-product-compact-row__main"
        onClick={(e) => onChoose(product, e)}
        aria-label={`Chọn ${product.productName}`}
      >
        <div
          className={`staff-product-compact-row__visual ${hasImage ? 'has-image' : 'has-color'}`}
          style={{
            background: hasImage ? undefined : product.avatarColor || '#0975f7',
          }}
        >
          {product.isPopular ? (
            <span
              className="staff-product-compact-row__hot-icon"
              title="Bán chạy gần đây"
              aria-label="Bán chạy gần đây"
            >
              <FireFilled aria-hidden="true" />
            </span>
          ) : null}
          {hasImage ? (
            <PickerProductImage
              key={mediaId}
              mediaId={mediaId}
              priority={isPriority}
              onError={() => setFailedMediaId(mediaId)}
            />
          ) : (
            getProductInitials(product.productName)
          )}
        </div>

        <div className="staff-product-compact-row__info">
          <strong className="staff-product-compact-row__name">{product.productName}</strong>
          <div className="staff-product-compact-row__meta">
            {committedCount === 0 && effectiveCount > 0 ? (
              <span className="staff-product-compact-row__new-badge">Mới thêm</span>
            ) : null}
            {product.variants.length > 1 ? (
              <span className="staff-product-compact-row__variant-badge">
                {product.variants.length} phiên bản
              </span>
            ) : product.unitName ? (
              <span className="staff-product-compact-row__unit">{product.unitName}</span>
            ) : null}
          </div>
          <b className="staff-product-compact-row__price">
            {minPrice === null
              ? 'Nhập giá'
              : minPrice === maxPrice
                ? `${formatMoney(minPrice)}${product.productType === 'WEIGHT' ? `/${getWeightUnit(product.unitName)}` : ''}`
                : `Từ ${formatMoney(minPrice)}${product.productType === 'WEIGHT' ? `/${getWeightUnit(product.unitName)}` : ''}`}
          </b>
        </div>
      </button>
      <div className="staff-product-compact-row__action">
        {effectiveCount > 0 &&
        product.productType === 'QUANTITY' &&
        product.variants.length === 1 ? (
          <div className="staff-product-compact-stepper" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="staff-product-compact-stepper__btn minus"
              onClick={(e) => {
                e.stopPropagation();
                const variant = product.variants[0];
                if (variant) onDecrement(product, variant);
              }}
              aria-label={`Giảm ${product.productName}`}
            >
              −
            </button>
            <span key={effectiveCount} className="staff-product-compact-stepper__count">
              {formatDecimal(effectiveCount)}
            </span>
            <button
              type="button"
              className="staff-product-compact-stepper__btn plus"
              onClick={(e) => {
                e.stopPropagation();
                onChoose(product, e);
              }}
              aria-label={`Tăng ${product.productName}`}
            >
              +
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="staff-product-compact-add-btn"
            onClick={(e) => {
              e.stopPropagation();
              onChoose(product, e);
            }}
            aria-label={`Thêm ${product.productName}`}
          >
            <PlusOutlined />
          </button>
        )}
      </div>
    </MobileProductRow>
  );
});

const getDefaultCartWidth = () => {
  if (typeof window === 'undefined') return 560;
  return Math.max(420, Math.min(window.innerWidth - 380, Math.round(window.innerWidth * 0.4)));
};

function OrderEditor({
  auth,
  orderIdOverride,
  suppressPaymentAutoResume = false,
}: {
  auth: AuthContextResponse;
  orderIdOverride?: string;
  suppressPaymentAutoResume?: boolean;
}) {
  const location = useLocation();
  const orderId = orderIdOverride ?? location.pathname.match(/^\/pos\/orders\/([^/]+)$/u)?.[1];
  const isNew = !orderId || orderId === 'new';
  useEffect(() => {
    finishPosInteraction('order-shell', 'TAP_TO_SHELL', 'ORDER');
  }, []);
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { serverTimeOffsetMs, status: realtimeStatus } = useRealtime();
  const messageApi = toast;
  const holder = null;
  const preselectedTableId = searchParams.get('tableId');
  const typeParam = searchParams.get('type');
  const navState = location.state as {
    transitionTableId?: string;
    transitionTableName?: string;
    transitionTableStatus?: string;
    transitionIsPaused?: boolean;
    transitionTotalVnd?: number;
    transitionAreaName?: string;
    transitionOccupiedSince?: string | null;
    transitionItemCount?: number;
    transitionGuestCount?: number;
  } | null;
  const activeTransitionId =
    navState?.transitionTableId ||
    preselectedTableId ||
    (typeParam === 'TAKEAWAY' ? 'takeaway-create' : null);
  const [orderType, setOrderType] = useState<'DINE_IN' | 'TAKEAWAY'>(() => {
    if (typeParam === 'TAKEAWAY') return 'TAKEAWAY';
    return 'DINE_IN';
  });
  const [draftLines, setDraftLines] = useState<DraftLine[]>([]);
  const [modifiedItemQuantities, setModifiedItemQuantities] = useState<Record<string, number>>({});
  const [modifiedItemDetails, setModifiedItemDetails] = useState<
    Record<string, PendingSavedItemEdit>
  >({});
  const [conflictingSavedItemIds, setConflictingSavedItemIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [tableModalOpen, setTableModalOpen] = useState(false);
  const [tableAction, setTableAction] = useState<'SELECT' | 'SAVE' | 'CHECKOUT'>('SELECT');
  const [saving, setSaving] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [variantProduct, setVariantProduct] = useState<CatalogProduct | null>(null);
  const [promptTarget, setPromptTarget] = useState<{
    product: CatalogProduct;
    variant: CatalogVariant;
  } | null>(null);
  const [orderNoteOpen, setOrderNoteOpen] = useState(false);
  const [orderNote, setOrderNote] = useState('');
  const [editingItem, setEditingItem] = useState<EditingOrderItem | null>(null);
  const [timeDetailOpen, setTimeDetailOpen] = useState(false);
  const [timeRangeDraft, setTimeRangeDraft] = useState<{
    startedAt: Dayjs | null;
    endedAt: Dayjs | null;
  }>({ startedAt: null, endedAt: null });
  const [transferOpen, setTransferOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [cancellingOrder, setCancellingOrder] = useState(false);
  const [deleteItemModalOpen, setDeleteItemModalOpen] = useState(false);
  const [deleteItemTarget, setDeleteItemTarget] = useState<{
    id: string;
    name: string;
    source: 'DRAFT' | 'SAVED';
  } | null>(null);
  const [deleteItemReason, setDeleteItemReason] = useState('');
  const deletingItem = false;
  const [deleteTimeModalOpen, setDeleteTimeModalOpen] = useState(false);
  const [deleteTimeReason, setDeleteTimeReason] = useState('');
  const [deletingTime, setDeletingTime] = useState(false);
  const [timeRestoringDraft, setTimeRestoringDraft] = useState(false);
  const [timeRemoved, setTimeRemoved] = useState(false);
  const [orderedItemsCollapsed, setOrderedItemsCollapsed] = useState(false);
  const [cartTab, setCartTab] = useState<'DETAILS' | 'CUSTOMER' | 'ACTIONS'>('DETAILS');
  const [discardModalOpen, setDiscardModalOpen] = useState(false);
  const [provisionalBillOpen, setProvisionalBillOpen] = useState(false);
  const [printingProvisional, setPrintingProvisional] = useState(false);
  const [resumeModalOpen, setResumeModalOpen] = useState(false);
  const [resuming, setResuming] = useState(false);
  const [autoResumeRetryToken, setAutoResumeRetryToken] = useState(0);
  const [stoppingTime, setStoppingTime] = useState(false);
  const [clockNow] = useState(() => Date.now());
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth <= 900 : false,
  );
  const [isPhone, setIsPhone] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );
  const [isDesktopPayment, setIsDesktopPayment] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1200 : false,
  );
  const isQuickOrderMode = useMemo(() => {
    return (
      searchParams.get('view') === 'products' ||
      searchParams.get('quick') === '1' ||
      searchParams.get('quickOrder') === '1' ||
      (location.state as { initialMobileView?: 'CART' | 'PRODUCTS' } | null)?.initialMobileView ===
        'PRODUCTS'
    );
  }, [location.state, searchParams]);

  const [mobileView, setMobileView] = useState<'CART' | 'PRODUCTS'>(() =>
    isQuickOrderMode ? 'PRODUCTS' : 'CART',
  );

  useEffect(() => {
    if (isQuickOrderMode) {
      setMobileView('PRODUCTS');
    }
  }, [isQuickOrderMode, orderId, location.key]);

  useEffect(() => {
    if (mobileView === 'PRODUCTS') {
      finishPosInteraction('product-picker', 'TAP_TO_SHELL', 'PRODUCT_PICKER');
    }
  }, [mobileView]);
  const cartIconRef = useRef<HTMLButtonElement>(null);
  const mobilePaymentActionRef = useRef<HTMLDivElement>(null);
  const mobilePaymentMorphArmedRef = useRef(false);
  const mobilePaymentMorphInFlightRef = useRef(false);
  const [mobilePaymentMorph, setMobilePaymentMorph] = useState<{
    targetOrderId: string;
    replace: boolean;
    source: { top: number; left: number; width: number; height: number };
    viewport: { width: number; height: number };
  } | null>(null);
  const mobileOrderViewRef = useRef<HTMLDivElement>(null);
  const mobilePullDistanceRef = useRef(0);
  const mobilePullRefreshingRef = useRef(false);
  const mobilePullRefreshActionRef = useRef<() => Promise<void>>(async () => undefined);
  const mobilePullIndicatorRef = useRef<HTMLDivElement | null>(null);
  // Only the phase is React state; the height follows the finger through the ref, so a pull
  // does not re-render the whole editor on every touchmove.
  const [mobilePullPhase, setMobilePullPhase] = useState<'IDLE' | 'PULLING' | 'ARMED'>('IDLE');
  const [mobilePullRefreshing, setMobilePullRefreshing] = useState(false);
  const autoResumePaymentInFlightRef = useRef(false);
  const restoredDraftOrderRef = useRef<string | null>(null);
  const draftRestoreModalRef = useRef<ReturnType<typeof Modal.confirm> | null>(null);
  const draftBaseVersionRef = useRef<number | null>(null);
  const committedQuantitiesRef = useRef<Record<string, number>>({});
  const committedOrderVersionRef = useRef<number | null>(null);
  const [recentlyAddedLineKey, setRecentlyAddedLineKey] = useState<string | null>(null);
  const [mobileActionsOpen, setMobileActionsOpen] = useState(false);
  const [guestCount, setGuestCount] = useState<number>(1);
  const [guestModalOpen, setGuestModalOpen] = useState(false);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [promotionModalOpen, setPromotionModalOpen] = useState(false);
  const [promotionSaving, setPromotionSaving] = useState(false);
  const [callHistoryOpen, setCallHistoryOpen] = useState(false);
  const [manualPromotionIds, setManualPromotionIds] = useState<string[] | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [tableQrModalOpen, setTableQrModalOpen] = useState(false);
  const [tableQrData, setTableQrData] = useState<{
    tableName: string;
    url: string;
    image: string;
    orderCode?: string;
  } | null>(null);
  const [tableQrLoading, setTableQrLoading] = useState(false);
  const [cartWidth, setCartWidth] = useState<number>(() => {
    try {
      const saved = localStorage.getItem('pos_cart_width');
      const isCustom = localStorage.getItem('pos_cart_width_custom');
      if (saved && isCustom === 'true') {
        const val = Number(saved);
        if (Number.isFinite(val) && val >= 360 && val <= window.innerWidth - 380) {
          return val;
        }
      }
      return getDefaultCartWidth();
    } catch {
      return getDefaultCartWidth();
    }
  });
  const [isResizing, setIsResizing] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const csrf = auth.csrfToken!;

  const draftItemsPayload = () =>
    draftLines.map((line) => ({
      productId: line.product.productId,
      variantId: line.variant.id,
      enteredUnitPriceVnd:
        line.variant.promptPrice === 1 ? (line.variant.salePriceVnd ?? undefined) : undefined,
      quantityMilli: line.quantityMilli,
      note: line.note,
      discount:
        line.discountType && line.discountInputValue !== null
          ? {
              type: line.discountType,
              value: line.discountInputValue,
              reason: line.discountReason ?? '',
            }
          : null,
    }));

  const updatedItemsPayload = () => {
    if (!quote.data) return [];
    const ids = new Set([
      ...Object.keys(modifiedItemQuantities),
      ...Object.keys(modifiedItemDetails),
    ]);
    return [...ids].flatMap((itemId) => {
      const item = quote.data?.items.find((candidate) => candidate.id === itemId);
      if (!item || item.promotionGift) return [];
      const quantityMilli = modifiedItemQuantities[itemId] ?? item.quantityMilli;
      const details = modifiedItemDetails[itemId];
      if (quantityMilli === item.quantityMilli && !details) return [];
      return [{ itemId, quantityMilli, ...details }];
    });
  };

  const hasPendingSavedItemChanges = () => updatedItemsPayload().length > 0;

  // A new order has no server ID yet. Isolate it to this tab, employee, store,
  // device and table. Never submit a recovered draft without confirmation.
  const draftKey = isNew
    ? `propos:new-draft:${JSON.stringify([auth.actor?.storeId, auth.actor?.id, auth.device?.id, orderType, preselectedTableId])}`
    : `propos:order-draft:${orderId}`;
  const draftRevision = useRef(0);
  const forgetDraft = () => {
    draftRevision.current++;
    try {
      (isNew ? sessionStorage : localStorage).removeItem(draftKey);
    } catch {
      /* Storage is optional. */
    }
  };

  const changeNewOrderType = (nextType: 'DINE_IN' | 'TAKEAWAY') => {
    if (nextType === orderType) return;
    forgetDraft();
    setOrderType(nextType);
    const next = new URLSearchParams(searchParams);
    next.set('type', nextType);
    if (nextType === 'TAKEAWAY') next.delete('tableId');
    setSearchParams(next, { replace: true });
  };

  const clearOrderDraft = () => {
    draftRestoreModalRef.current?.destroy();
    draftRestoreModalRef.current = null;
    setDraftLines([]);
    setModifiedItemQuantities({});
    setModifiedItemDetails({});
    setConflictingSavedItemIds(new Set());
    draftBaseVersionRef.current = null;
    forgetDraft();
  };

  const applyOrderMutationSnapshot = (snapshot: OrderMutationSnapshot) => {
    queryClient.setQueryData<OrderQuote>(['pos-order-quote', snapshot.order.id], snapshot.quote);
    const changedTables = new Map(snapshot.tableSummaries.map((table) => [table.id, table]));
    const itemCount = snapshot.quote.items.reduce(
      (sum, item) => sum + item.quantityMilli / 1000,
      0,
    );
    const overviewOrder: PosOverviewOrder = {
      id: snapshot.order.id,
      displayCode: snapshot.order.displayCode ?? '',
      orderType: snapshot.order.orderType,
      status: snapshot.order.status,
      version: snapshot.order.version,
      openedAt: snapshot.order.openedAt,
      itemCount,
      totalVnd: snapshot.quote.totalVnd,
      tableId: snapshot.order.tableId,
      tableName: snapshot.order.tableName,
      areaName: snapshot.order.areaName,
      timeStatus: snapshot.quote.time?.status ?? null,
    };
    queryClient.setQueryData<PosTable[]>(['pos-tables'], (cached) => {
      if (!cached || snapshot.tableSummaries.length === 0) return cached;
      return cached.map((table) => changedTables.get(table.id) ?? table);
    });
    queryClient.setQueryData<PosOverviewSnapshot>(['pos-overview'], (cached) => {
      if (!cached) return cached;
      const tables =
        snapshot.tableSummaries.length === 0
          ? cached.tables
          : cached.tables.map((table) => changedTables.get(table.id) ?? table);
      const orderIndex = cached.orders.findIndex((order) => order.id === overviewOrder.id);
      const orders =
        orderIndex < 0
          ? [...cached.orders, overviewOrder]
          : cached.orders.map((order, index) =>
              index === orderIndex ? { ...order, ...overviewOrder } : order,
            );
      return { ...cached, tables, orders, serverNowMs: snapshot.serverNowMs };
    });
    queryClient.setQueryData<PosOverviewOrder[]>(['pos-orders-list'], (cached) => {
      if (!cached) return cached;
      const orderIndex = cached.findIndex((order) => order.id === overviewOrder.id);
      return orderIndex < 0
        ? [...cached, overviewOrder]
        : cached.map((order, index) =>
            index === orderIndex ? { ...order, ...overviewOrder } : order,
          );
    });
    if (snapshot.callBatch) {
      queryClient.setQueryData<OrderCallBatchPageDto>(
        ['pos-order-call-batches', snapshot.order.id],
        (cached) => ({
          items: [
            snapshot.callBatch!,
            ...(cached?.items ?? []).filter((batch) => batch.id !== snapshot.callBatch!.id),
          ],
          nextBeforeSequence: cached?.nextBeforeSequence ?? null,
        }),
      );
    }
  };

  const navigateToPayment = (targetOrderId: string, replace = false) => {
    startPosInteraction('payment-shell');
    startPosInteraction('payment-verified');
    markPaymentNavigationStarted(targetOrderId);
    const canonicalOrderPath = `/pos/orders/${targetOrderId}`;
    const leavingNewOrder =
      isNew || orderId !== targetOrderId || location.pathname !== canonicalOrderPath;
    if (isDesktopPayment) {
      if (leavingNewOrder) {
        navigate(canonicalPaymentPath(targetOrderId, true), { replace: true });
        return;
      }
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          next.set('checkout', '1');
          return next;
        },
        { replace },
      );
      return;
    }
    const shouldReplace = leavingNewOrder || replace;
    const paymentActionRect = mobilePaymentActionRef.current?.getBoundingClientRect();
    if (
      isMobile &&
      mobilePaymentMorphArmedRef.current &&
      !mobilePaymentMorphInFlightRef.current &&
      !prefersReducedMotion() &&
      paymentActionRect &&
      paymentActionRect.width > 0 &&
      paymentActionRect.height > 0
    ) {
      mobilePaymentMorphArmedRef.current = false;
      mobilePaymentMorphInFlightRef.current = true;
      setMobilePaymentMorph({
        targetOrderId,
        replace: shouldReplace,
        source: {
          top: paymentActionRect.top,
          left: paymentActionRect.left,
          width: paymentActionRect.width,
          height: paymentActionRect.height,
        },
        viewport: {
          width: document.documentElement.clientWidth,
          height: window.innerHeight,
        },
      });
      return;
    }
    mobilePaymentMorphArmedRef.current = false;
    navigate(canonicalPaymentPath(targetOrderId, false), { replace: shouldReplace });
  };

  const finishMobilePaymentMorph = () => {
    if (!mobilePaymentMorph) return;
    const completedMorph = mobilePaymentMorph;
    window.requestAnimationFrame(() => {
      navigate(canonicalPaymentPath(completedMorph.targetOrderId, false), {
        replace: completedMorph.replace,
        state: { mobilePaymentMorph: true },
      });
    });
  };

  const openMobileProductPicker = () => {
    startPosInteraction('product-picker');
    setMobileView('PRODUCTS');
  };

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 900);
      setIsDesktopPayment(window.innerWidth >= 1200);
      setIsPhone(window.innerWidth < 640);
      try {
        const isCustom = localStorage.getItem('pos_cart_width_custom');
        if (isCustom !== 'true') {
          setCartWidth(getDefaultCartWidth());
        }
      } catch {
        // ignore
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleMouseDownResizer = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
    const startX = e.clientX;
    const startWidth = cartWidth;

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const deltaX = startX - moveEvent.clientX;
      const newWidth = Math.max(360, Math.min(window.innerWidth - 380, startWidth + deltaX));
      setCartWidth(newWidth);
    };

    const handleMouseUp = (upEvent: MouseEvent) => {
      setIsResizing(false);
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      const deltaX = startX - upEvent.clientX;
      const finalWidth = Math.max(360, Math.min(window.innerWidth - 380, startWidth + deltaX));
      try {
        localStorage.setItem('pos_cart_width', String(finalWidth));
        localStorage.setItem('pos_cart_width_custom', 'true');
      } catch {
        // ignore
      }
    };

    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  const handleExit = () => {
    if (draftLines.length > 0 || hasPendingSavedItemChanges()) {
      setDiscardModalOpen(true);
    } else if (orderType === 'TAKEAWAY' || quote.data?.order.orderType === 'TAKEAWAY') {
      navigate('/pos/areas?tab=takeaway', { state: { selectedArea: '__TAKEAWAY__' } });
    } else {
      navigate('/pos/areas');
    }
  };

  useEffect(() => {
    setModifiedItemQuantities({});
    setModifiedItemDetails({});
    setConflictingSavedItemIds(new Set());
    setDraftLines([]);
    restoredDraftOrderRef.current = null;
    draftBaseVersionRef.current = null;
    committedQuantitiesRef.current = {};
    committedOrderVersionRef.current = null;
  }, [orderId]);

  const catalog = useQuery(posCatalogQueryOptions);
  const quote = useQuery(
    orderQuoteQueryOptions<OrderQuote>({
      orderId: orderId ?? '',
      enabled: !isNew && Boolean(orderId),
      realtimeStatus,
      projection: 'editor',
    }),
  );
  const tables = useQuery({
    queryKey: ['pos-tables'],
    queryFn: ({ signal }) => apiRequest<PosTable[]>('/api/v1/pos/tables', { signal }),
    enabled:
      tableModalOpen ||
      transferOpen ||
      (isNew ? orderType === 'DINE_IN' : quote.data?.order.orderType === 'DINE_IN'),
    staleTime: 5 * 60_000,
    refetchOnMount: (query) => query.state.isInvalidated,
  });
  useClosedOrderExit({
    orderId: isNew ? undefined : orderId,
    order: quote.data?.order,
    onExit: clearOrderDraft,
  });
  const [verifiedQuoteOrderId, setVerifiedQuoteOrderId] = useState<string | null>(null);
  const verifiedNow =
    !isNew &&
    orderId &&
    quoteIsVerifiedForInteraction({
      orderId,
      quote: quote.data,
      isSuccess: quote.isSuccess,
      isFetching: quote.isFetching,
      isRefetchError: quote.isRefetchError,
      isFetchedAfterMount: quote.isFetchedAfterMount,
      isStale: quote.isStale,
      dataUpdatedAt: quote.dataUpdatedAt,
      realtimeStatus,
    });
  useEffect(() => {
    if (verifiedNow && orderId) setVerifiedQuoteOrderId(orderId);
  }, [verifiedNow, orderId]);
  const quoteReady = verifiedNow || isNew || (Boolean(orderId) && verifiedQuoteOrderId === orderId);
  useEffect(() => {
    if (quoteReady) finishPosInteraction('order-verified', 'TAP_TO_VERIFIED', 'ORDER');
  }, [quoteReady]);
  const callHistory = useQuery({
    queryKey: ['pos-order-call-batches', orderId],
    queryFn: ({ signal }) =>
      apiRequest<OrderCallBatchPageDto>(`/api/v1/pos/orders/${orderId}/call-batches?limit=20`, {
        signal,
      }),
    enabled: !isNew && Boolean(quote.data?.order.hasCallHistory) && callHistoryOpen,
    staleTime: 30_000,
    refetchOnMount: false,
  });
  const printSettings = useQuery({
    queryKey: ['pos-print-settings'],
    queryFn: () => apiRequest<StorePrintSettings>('/api/v1/pos/print-settings'),
    enabled: provisionalBillOpen,
    staleTime: Infinity,
    refetchOnMount: false,
  });
  const staffContext = useQuery({
    queryKey: ['pos-context'],
    queryFn: () => apiRequest<StaffContext>('/api/v1/pos/context'),
    staleTime: Infinity,
    refetchOnMount: false,
  });
  const staffPermissions = staffContext.data?.permissions ?? [];
  const isOwnerActor = auth.actor?.kind === 'OWNER';
  const hasStaffPermission = (permission: string) =>
    isOwnerActor || staffPermissions.includes(permission);
  const canManageCatalog = hasStaffPermission('catalog.manage');
  const canQuickCreateProduct =
    canManageCatalog ||
    hasStaffPermission('catalog.products.create') ||
    hasStaffPermission('product.quick_create');
  const canApplyItemDiscount = hasStaffPermission('discount.item');
  const canDeleteSavedItems =
    hasStaffPermission('order.discount_after_saved') || hasStaffPermission('order.manage');
  const canAdjustTime = hasStaffPermission('time.adjust');
  const canPauseTime = hasStaffPermission('time.pause');
  const canPrintProvisional =
    hasStaffPermission('order.proforma_print') || hasStaffPermission('order.manage');
  const canCancelOrder =
    hasStaffPermission('order.cancel_unpaid') || hasStaffPermission('order.manage');
  const canTransferTable = hasStaffPermission('table.transfer');
  const { canAttachCustomer, canCreateCustomer } = getPosCustomerAccess(
    staffPermissions,
    isOwnerActor,
  );
  const canApplyPromotion = hasStaffPermission('promotion.apply');

  useEffect(() => {
    if (!quote.data) return;
    const nextCommitted = Object.fromEntries(
      quote.data.items.map((item) => [item.id, item.quantityMilli]),
    );
    const previousVersion = committedOrderVersionRef.current;
    if (previousVersion !== null && previousVersion !== quote.data.order.version) {
      const changedIds = new Set(
        Object.keys(modifiedItemQuantities).filter((itemId) => {
          const previousBase = committedQuantitiesRef.current[itemId];
          const nextBase = nextCommitted[itemId];
          return previousBase !== undefined && nextBase !== undefined && previousBase !== nextBase;
        }),
      );
      if (changedIds.size > 0) {
        setModifiedItemQuantities((pending) => {
          const rebased = { ...pending };
          for (const itemId of changedIds) {
            const previousBase = committedQuantitiesRef.current[itemId]!;
            const nextBase = nextCommitted[itemId]!;
            rebased[itemId] = Math.max(
              0,
              nextBase + ((pending[itemId] ?? previousBase) - previousBase),
            );
          }
          return rebased;
        });
        setConflictingSavedItemIds((current) => new Set([...current, ...changedIds]));
      }
    }
    committedQuantitiesRef.current = nextCommitted;
    committedOrderVersionRef.current = quote.data.order.version;
  }, [modifiedItemQuantities, quote.data]);

  useEffect(() => {
    if (!isNew && (!orderId || !quote.data || closedOrderExit(orderId, quote.data.order))) return;
    if (restoredDraftOrderRef.current === draftKey) return;
    restoredDraftOrderRef.current = draftKey;
    if (isNew && draftLines.length) return;
    try {
      const raw = (isNew ? sessionStorage : localStorage).getItem(draftKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as {
        baseVersion?: number;
        draftLines?: DraftLine[];
        modifiedItemQuantities?: Record<string, number>;
        modifiedItemDetails?: Record<string, PendingSavedItemEdit>;
        savedAt: number;
        orderNote?: string;
        guestCount?: number;
        promotionIds?: string[] | null;
      };
      if (isNew && !(Date.now() - saved.savedAt < 12 * 60 * 60_000)) {
        forgetDraft();
        return;
      }
      if (
        !saved.draftLines?.length &&
        !Object.keys(saved.modifiedItemQuantities ?? {}).length &&
        !Object.keys(saved.modifiedItemDetails ?? {}).length
      )
        return;
      if (
        !Array.isArray(saved.draftLines) ||
        saved.draftLines.some(
          (line) =>
            !line?.product?.productId || !line.variant?.id || !Number.isFinite(line.quantityMilli),
        )
      ) {
        forgetDraft();
        return;
      }
      draftRestoreModalRef.current = Modal.confirm({
        title: 'Khôi phục thay đổi chưa lưu?',
        content: isNew
          ? 'Còn món chưa lưu trong đơn mới. Kiểm tra món và thông tin khách trước khi lưu.'
          : saved.baseVersion === quote.data?.order.version
            ? 'Thiết bị này còn một đợt gọi món chưa lưu.'
            : 'Đơn đã thay đổi từ thiết bị khác. Nháp sẽ được giữ để bạn đối chiếu lại trước khi lưu.',
        okText: 'Tiếp tục nháp',
        cancelText: 'Bỏ nháp',
        onOk: () => {
          draftRestoreModalRef.current = null;
          setDraftLines(saved.draftLines ?? []);
          if (isNew) {
            setOrderNote(saved.orderNote ?? '');
            setGuestCount(saved.guestCount ?? 1);
            setManualPromotionIds(saved.promotionIds ?? null);
          } else {
            setModifiedItemQuantities(saved.modifiedItemQuantities ?? {});
            setModifiedItemDetails(saved.modifiedItemDetails ?? {});
            draftBaseVersionRef.current = saved.baseVersion ?? quote.data!.order.version;
          }
        },
        onCancel: () => {
          draftRestoreModalRef.current = null;
          forgetDraft();
        },
      });
    } catch {
      forgetDraft();
    }
  }, [draftKey, orderId, isNew, quote.data, draftLines.length]);

  useEffect(
    () => () => {
      draftRestoreModalRef.current?.destroy();
      draftRestoreModalRef.current = null;
      restoredDraftOrderRef.current = null;
    },
    [draftKey],
  );

  useEffect(() => {
    if (!isNew && (!orderId || !quote.data || closedOrderExit(orderId, quote.data.order))) return;
    if (restoredDraftOrderRef.current !== draftKey || draftRestoreModalRef.current) return;
    const revision = draftRevision.current;
    const persistDraft = () => {
      if (revision !== draftRevision.current || draftRestoreModalRef.current) return;
      try {
        const storage = isNew ? sessionStorage : localStorage;
        if (
          !draftLines.length &&
          !Object.keys(modifiedItemQuantities).length &&
          !Object.keys(modifiedItemDetails).length
        ) {
          storage.removeItem(draftKey);
          draftBaseVersionRef.current = null;
          return;
        }
        if (!isNew) draftBaseVersionRef.current ??= quote.data!.order.version;
        storage.setItem(
          draftKey,
          JSON.stringify({
            draftLines,
            savedAt: Date.now(),
            ...(isNew
              ? { orderNote, guestCount, promotionIds: manualPromotionIds }
              : {
                  baseVersion: draftBaseVersionRef.current,
                  modifiedItemQuantities,
                  modifiedItemDetails,
                }),
          }),
        );
      } catch {
        /* A restricted browser must still be able to take orders. */
      }
    };
    const timer = window.setTimeout(persistDraft, 200);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') persistDraft();
    };
    window.addEventListener('pagehide', persistDraft);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', persistDraft);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    draftKey,
    draftLines,
    isNew,
    modifiedItemDetails,
    modifiedItemQuantities,
    orderId,
    quote.data,
    orderNote,
    guestCount,
    manualPromotionIds,
  ]);
  const paymentSnapshotV2Enabled = staffContext.data?.capabilities?.posPaymentSnapshotV2 !== false;

  const selectedTable = useMemo(
    () => tables.data?.find((item) => item.id === preselectedTableId),
    [tables.data, preselectedTableId],
  );

  const currentOrderTable = useMemo(() => {
    const targetTableId = isNew ? preselectedTableId : quote.data?.order.tableId;
    return tables.data?.find((item) => item.id === targetTableId) ?? selectedTable ?? null;
  }, [tables.data, isNew, preselectedTableId, quote.data?.order.tableId, selectedTable]);

  const hasConfiguredHourlyPrice = Boolean(currentOrderTable?.defaultPriceVnd);

  useEffect(() => {
    if (!isNew && quote.data && searchParams.get('checkout') === '1' && !isDesktopPayment) {
      navigateToPayment(quote.data.order.id, true);
    }
  }, [isDesktopPayment, isNew, quote.data, searchParams, navigate]);

  useEffect(() => {
    if (!isNew && quote.data) {
      setOrderNote(quote.data.order.note ?? '');
      if (quote.data.order.guestCount !== undefined) {
        setGuestCount(quote.data.order.guestCount);
      }
      if (quote.data.order.customerName !== undefined) {
        setCustomerName(quote.data.order.customerName ?? '');
      }
      if (quote.data.order.customerPhone !== undefined) {
        setCustomerPhone(quote.data.order.customerPhone ?? '');
      }
      if (quote.data.order.customerId !== undefined)
        setCustomerId(quote.data.order.customerId ?? null);
    }
  }, [isNew, quote.data]);

  const saveGuestCount = async (count: number) => {
    setGuestCount(count);
    if (!isNew && orderId && quote.data) {
      try {
        const snapshot = await jsonRequest<OrderMutationSnapshot>(
          `/api/v1/pos/orders/${orderId}/guest`,
          {
            expectedOrderVersion: quote.data.order.version,
            guestCount: Math.max(1, count),
            customerName: customerName.trim() || null,
            customerPhone: customerPhone.trim() || null,
            customerId,
          },
          { method: 'PATCH', headers: mutationHeaders(csrf) },
        );
        applyOrderMutationSnapshot(snapshot);
      } catch (err) {
        messageApi.error(errorText(err));
      }
    }
  };

  const saveCustomerInfo = async (customer: CustomerSummary | null) => {
    const name = customer?.name ?? '';
    const phone = customer?.phone ?? '';
    setCustomerId(customer?.id ?? null);
    setCustomerName(name);
    setCustomerPhone(phone);
    if (!isNew && orderId && quote.data) {
      try {
        const snapshot = await jsonRequest<OrderMutationSnapshot>(
          `/api/v1/pos/orders/${orderId}/guest`,
          {
            expectedOrderVersion: quote.data.order.version,
            guestCount: Math.max(1, guestCount),
            customerName: name.trim() || null,
            customerPhone: phone.trim() || null,
            customerId: customer?.id ?? null,
          },
          { method: 'PATCH', headers: mutationHeaders(csrf) },
        );
        applyOrderMutationSnapshot(snapshot);
        messageApi.success(customer ? 'Đã chọn khách hàng.' : 'Đã bỏ chọn khách hàng.');
      } catch (err) {
        messageApi.error(errorText(err));
      }
    }
  };

  const printProvisionalReceipt = async () => {
    if (printingProvisional || !quote.data) return;
    setPrintingProvisional(true);
    try {
      const [latestPrintSettings] = await Promise.all([
        queryClient.fetchQuery({
          queryKey: ['pos-print-settings'],
          queryFn: () => apiRequest<StorePrintSettings>('/api/v1/pos/print-settings'),
          staleTime: Infinity,
        }),
        import('@client/lib/pos-receipt-printer'),
      ]);
      const result = await printReceipt(
        {
          data: buildPrintDataFromQuote(quote.data, 'PROVISIONAL'),
          printSettings: latestPrintSettings,
          storeInfo: {
            storeName: staffContext.data?.storeName ?? null,
            phone: staffContext.data?.storePhone ?? null,
            address: staffContext.data?.storeAddress ?? null,
            bankName: staffContext.data?.bankName ?? null,
            bankAccountNumber: staffContext.data?.bankAccountNumber ?? null,
            bankAccountName: staffContext.data?.bankAccountName ?? null,
          },
        },
        provisionalPrintIdentity(quote.data.order.id),
      );
      if (result.success) messageApi.success('Đã gửi lệnh in phiếu tạm tính!');
      else messageApi.error(result.message ?? 'Không thể in phiếu tạm tính.');
    } finally {
      window.setTimeout(() => setPrintingProvisional(false), 1500);
    }
  };

  const categories = useMemo(() => {
    const map = new Map<string, { count: number; name: string }>();
    for (const product of catalog.data ?? []) {
      if (product.categoryId && product.categoryName) {
        const current = map.get(product.categoryId);
        map.set(product.categoryId, {
          count: (current?.count ?? 0) + 1,
          name: product.categoryName,
        });
      }
    }
    return [...map].map(([id, category]) => ({
      id,
      count: category.count,
      name: category.name,
      icon: categoryIcon(category.name),
    }));
  }, [catalog.data]);

  // Typing stays responsive: the input renders immediately, the (heavier) list filter follows.
  const deferredCatalogSearch = useDeferredValue(catalogSearch);
  const catalogById = useMemo(
    () => new Map(catalog.data?.map((product) => [product.productId, product])),
    [catalog.data],
  );
  // Build normalized names only once the cashier starts searching.
  const searching = Boolean(deferredCatalogSearch.trim());
  const catalogSearchIndex = useMemo(
    () =>
      searching
        ? catalog.data?.map((product) =>
            normalizeCategoryName(
              `${product.productName} ${product.variants.map((variant) => variant.name).join(' ')}`,
            ),
          )
        : undefined,
    [catalog.data, searching],
  );
  const visibleCatalog = useMemo(() => {
    const normalized = normalizeCategoryName(deferredCatalogSearch);
    const products = catalog.data ?? [];
    if (!normalized && selectedCategory === 'ALL') return products;
    return products.filter(
      (product, index) =>
        (selectedCategory === 'ALL' || product.categoryId === selectedCategory) &&
        (!normalized || catalogSearchIndex?.[index]?.includes(normalized)),
    );
  }, [catalog.data, catalogSearchIndex, deferredCatalogSearch, selectedCategory]);
  const visibleCatalogGroups = useMemo(() => {
    const groups: Array<{
      categoryId: string | null;
      categoryName: string;
      products: CatalogProduct[];
    }> = [];
    const groupMap = new Map<
      string,
      { categoryId: string | null; categoryName: string; products: CatalogProduct[] }
    >();

    if (isMobile || selectedCategory !== 'ALL') return groups;
    for (const product of visibleCatalog) {
      const key = product.categoryId ?? '__UNCATEGORIZED__';
      let group = groupMap.get(key);
      if (!group) {
        group = {
          categoryId: product.categoryId,
          categoryName: product.categoryName || 'Chưa phân loại',
          products: [],
        };
        groupMap.set(key, group);
        groups.push(group);
      }
      group.products.push(product);
    }
    return groups;
  }, [isMobile, selectedCategory, visibleCatalog]);
  /** Position of each group's first product in the whole list, for image priority. */
  const visibleCatalogGroupOffsets = useMemo(() => {
    let offset = 0;
    return visibleCatalogGroups.map((group) => {
      const start = offset;
      offset += group.products.length;
      return start;
    });
  }, [visibleCatalogGroups]);
  const isPaymentPending = !isNew && quote.data?.order.status === 'PAYMENT_PENDING';
  const desktopCheckoutOpen =
    !isNew && Boolean(orderId) && isDesktopPayment && searchParams.get('checkout') === '1';

  const addDraftVariant = (
    product: CatalogProduct,
    variant: CatalogVariant,
    enteredPrice?: number,
  ) => {
    if (isPaymentPending) {
      messageApi.warning(
        'Đơn hàng đang chờ thanh toán (đã dừng giờ). Bấm "Tiếp tục chơi" để thêm món.',
      );
      return;
    }
    const effectiveVariant =
      variant.promptPrice === 1 ? { ...variant, salePriceVnd: enteredPrice ?? null } : variant;
    if (effectiveVariant.salePriceVnd === null) return;
    if (product.productType === 'WEIGHT') {
      const id = crypto.randomUUID();
      const line: DraftLine = {
        id,
        product,
        variant: effectiveVariant,
        quantityMilli: 1000,
        note: null,
        discountType: null,
        discountInputValue: null,
        discountReason: null,
      };
      setDraftLines((lines) => [...lines, line]);
      setEditingItem({
        source: 'DRAFT',
        id,
        productId: product.productId,
        variantId: effectiveVariant.id,
        productType: product.productType,
        productName: product.productName,
        variantName: effectiveVariant.name,
        unitName: product.unitName,
        unitPriceVnd: effectiveVariant.salePriceVnd,
        quantityMilli: 1000,
        note: '',
        grossLineTotalVnd: effectiveVariant.salePriceVnd,
        discountAmountVnd: 0,
        discountType: null,
        discountInputValue: null,
        discountReason: null,
        netLineTotalVnd: effectiveVariant.salePriceVnd,
        discardOnCancel: true,
      });
      return;
    }
    if (!isNew && quote.data?.items) {
      const existingSaved = quote.data.items.find(
        (it) =>
          it.productId === product.productId &&
          (it.variantId ?? null) === (effectiveVariant.id ?? null) &&
          !it.promotionGift,
      );
      if (existingSaved) {
        setModifiedItemDetails((current) => {
          const existing = current[existingSaved.id];
          if (!existing?.removalReason) return current;
          const { removalReason: _removalReason, ...rest } = existing;
          return { ...current, [existingSaved.id]: rest };
        });
        setModifiedItemQuantities((prev) => {
          const current = prev[existingSaved.id] ?? existingSaved.quantityMilli;
          return { ...prev, [existingSaved.id]: current + 1000 };
        });
        return;
      }
    }
    setDraftLines((lines) => {
      const found = lines.find(
        (line) =>
          line.variant.id === effectiveVariant.id &&
          line.variant.salePriceVnd === effectiveVariant.salePriceVnd,
      );
      if (found) {
        return lines.map((line) =>
          line === found ? { ...line, quantityMilli: line.quantityMilli + 1000 } : line,
        );
      }
      return [
        ...lines,
        {
          id: crypto.randomUUID(),
          product,
          variant: effectiveVariant,
          quantityMilli: 1000,
          note: null,
          discountType: null,
          discountInputValue: null,
          discountReason: null,
        },
      ];
    });
  };

  const pickerQuantityIndex = useMemo(() => {
    const effectiveMilliByVariant = new Map<string, number>();
    const committedCountByProduct = new Map<string, number>();
    for (const item of quote.data?.items ?? []) {
      if (item.promotionGift) continue;
      const key = `${item.productId}\u0000${item.variantId}`;
      effectiveMilliByVariant.set(
        key,
        (effectiveMilliByVariant.get(key) ?? 0) +
          (modifiedItemQuantities[item.id] ?? item.quantityMilli),
      );
      committedCountByProduct.set(
        item.productId,
        (committedCountByProduct.get(item.productId) ?? 0) + item.quantityMilli / 1000,
      );
    }
    for (const line of draftLines) {
      const key = `${line.product.productId}\u0000${line.variant.id}`;
      effectiveMilliByVariant.set(
        key,
        (effectiveMilliByVariant.get(key) ?? 0) + line.quantityMilli,
      );
    }
    return { effectiveMilliByVariant, committedCountByProduct };
  }, [draftLines, modifiedItemQuantities, quote.data?.items]);

  const effectiveVariantQuantityMilli = (productId: string, variantId: string) =>
    pickerQuantityIndex.effectiveMilliByVariant.get(`${productId}\u0000${variantId}`) ?? 0;

  const decrementVariant = (product: CatalogProduct, variant: CatalogVariant) => {
    const draft = draftLines.findLast(
      (line) => line.product.productId === product.productId && line.variant.id === variant.id,
    );
    if (draft) {
      setDraftLines((lines) =>
        lines.flatMap((line) => {
          if (line.id !== draft.id) return [line];
          return line.quantityMilli > 1000
            ? [{ ...line, quantityMilli: line.quantityMilli - 1000 }]
            : [];
        }),
      );
      return;
    }
    const saved = quote.data?.items.find(
      (item) =>
        !item.promotionGift &&
        item.productId === product.productId &&
        item.variantId === variant.id,
    );
    if (!saved) return;
    const current = modifiedItemQuantities[saved.id] ?? saved.quantityMilli;
    if (current <= 1000) {
      setDeleteItemTarget({ id: saved.id, name: saved.productName, source: 'SAVED' });
      setDeleteItemReason('');
      setDeleteItemModalOpen(true);
      return;
    }
    setModifiedItemQuantities((quantities) => ({
      ...quantities,
      [saved.id]: current - 1000,
    }));
  };

  const incrementVariantFromPicker = (
    product: CatalogProduct,
    variant: CatalogVariant,
    event?: React.MouseEvent,
  ) => {
    if (
      variant.promptPrice === 1 ||
      variant.salePriceVnd === null ||
      product.productType === 'WEIGHT'
    ) {
      chooseVariant(product, variant, event);
      return;
    }
    if (event) triggerFlyAnimation(event, product, variant.id);
    addDraftVariant(product, variant);
  };

  const refreshOrder = useCallback(
    async (throwOnError = false) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['pos-order-quote', orderId] }, { throwOnError }),
        queryClient.invalidateQueries({ queryKey: ['pos-tables'] }, { throwOnError }),
      ]);
    },
    [orderId, queryClient],
  );

  const applyMobilePullDistance = useCallback((distance: number) => {
    mobilePullDistanceRef.current = distance;
    if (mobilePullIndicatorRef.current) {
      mobilePullIndicatorRef.current.style.height = `${distance}px`;
    }
    setMobilePullPhase(
      distance <= 0 ? 'IDLE' : distance >= MOBILE_PULL_REFRESH_THRESHOLD_PX ? 'ARMED' : 'PULLING',
    );
  }, []);

  const performMobilePullRefresh = useCallback(async () => {
    if (isNew || !orderId || mobilePullRefreshingRef.current) return;

    mobilePullRefreshingRef.current = true;
    applyMobilePullDistance(MOBILE_PULL_REFRESH_LOADING_PX);
    setMobilePullRefreshing(true);

    try {
      await refreshOrder(true);
      messageApi.success('Đã làm mới đơn hàng.');
    } catch (error) {
      messageApi.error(`Không thể làm mới đơn hàng. ${errorText(error)}`);
    } finally {
      mobilePullRefreshingRef.current = false;
      applyMobilePullDistance(0);
      setMobilePullRefreshing(false);
    }
  }, [applyMobilePullDistance, isNew, messageApi, orderId, refreshOrder]);

  useEffect(() => {
    mobilePullRefreshActionRef.current = performMobilePullRefresh;
  }, [performMobilePullRefresh]);

  useEffect(() => {
    const view = mobileOrderViewRef.current;
    if (!view || !isMobile || isNew || mobileView !== 'CART' || !orderId || !quoteReady) return;

    let touchStartX: number | null = null;
    let touchStartY: number | null = null;
    let isPullGesture = false;
    const previousOverscrollBehavior = document.documentElement.style.overscrollBehaviorY;
    document.documentElement.style.overscrollBehaviorY = 'none';

    const setPullDistance = applyMobilePullDistance;
    const resetGesture = () => {
      touchStartX = null;
      touchStartY = null;
      isPullGesture = false;
    };
    const isAtPageTop = () =>
      window.scrollY <= 0 &&
      document.documentElement.scrollTop <= 0 &&
      document.body.scrollTop <= 0;

    const handleTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1 || mobilePullRefreshingRef.current || !isAtPageTop()) {
        resetGesture();
        return;
      }
      const touch = event.touches[0];
      if (!touch) return;
      touchStartX = touch.clientX;
      touchStartY = touch.clientY;
      isPullGesture = false;
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (touchStartX === null || touchStartY === null || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!touch) return;
      const deltaX = touch.clientX - touchStartX;
      const deltaY = touch.clientY - touchStartY;

      if (!isAtPageTop() || deltaY <= 0 || Math.abs(deltaX) > Math.abs(deltaY)) {
        if (isPullGesture) setPullDistance(0);
        resetGesture();
        return;
      }
      if (deltaY < 6) return;

      isPullGesture = true;
      if (event.cancelable) event.preventDefault();
      setPullDistance(Math.min(MOBILE_PULL_REFRESH_MAX_PX, deltaY * 0.48));
    };

    const finishGesture = () => {
      const shouldRefresh =
        isPullGesture && mobilePullDistanceRef.current >= MOBILE_PULL_REFRESH_THRESHOLD_PX;
      resetGesture();
      if (shouldRefresh) {
        void mobilePullRefreshActionRef.current();
      } else if (!mobilePullRefreshingRef.current) {
        setPullDistance(0);
      }
    };
    const cancelGesture = () => {
      resetGesture();
      if (!mobilePullRefreshingRef.current) setPullDistance(0);
    };

    view.addEventListener('touchstart', handleTouchStart, { passive: true });
    view.addEventListener('touchmove', handleTouchMove, { passive: false });
    view.addEventListener('touchend', finishGesture, { passive: true });
    view.addEventListener('touchcancel', cancelGesture, { passive: true });

    return () => {
      view.removeEventListener('touchstart', handleTouchStart);
      view.removeEventListener('touchmove', handleTouchMove);
      view.removeEventListener('touchend', finishGesture);
      view.removeEventListener('touchcancel', cancelGesture);
      document.documentElement.style.overscrollBehaviorY = previousOverscrollBehavior;
    };
  }, [applyMobilePullDistance, isMobile, isNew, mobileView, orderId, quoteReady]);

  const applyClosureSnapshot = (snapshot: OrderClosureSnapshot) => {
    const changedTables = new Map(snapshot.tableSummaries.map((table) => [table.id, table]));
    queryClient.setQueryData<PosTable[]>(['pos-tables'], (cached) =>
      cached?.map((table) => changedTables.get(table.id) ?? table),
    );
    queryClient.setQueryData<PosOverviewSnapshot>(['pos-overview'], (cached) =>
      cached
        ? {
            ...cached,
            tables: cached.tables.map((table) => changedTables.get(table.id) ?? table),
            orders: cached.orders.filter((order) => order.id !== snapshot.orderId),
            serverNowMs: snapshot.serverNowMs,
          }
        : cached,
    );
    queryClient.setQueryData<PosOverviewOrder[]>(['pos-orders-list'], (cached) =>
      cached?.filter((order) => order.id !== snapshot.orderId),
    );
    queryClient.removeQueries({ queryKey: ['pos-order-quote', snapshot.orderId] });
    queryClient.removeQueries({ queryKey: ['pos-order-detail', snapshot.orderId] });
    queryClient.removeQueries({ queryKey: ['pos-payment-snapshot', snapshot.orderId] });
  };

  const chooseProduct = (product: CatalogProduct, event?: React.MouseEvent) => {
    if (event) {
      event.stopPropagation();
    }
    if (product.variants.length > 1) {
      setVariantProduct(product);
      return;
    }
    const variant = product.variants[0];
    if (!variant) return;
    if (event) {
      triggerFlyAnimation(event, product, variant.id);
    }
    chooseVariant(product, variant);
  };
  const stableChooseProduct = useStableCallback(chooseProduct);
  const stableDecrementVariant = useStableCallback(decrementVariant);

  const triggerFlyAnimation = (
    e: React.MouseEvent | HTMLElement,
    product: CatalogProduct,
    variantId?: string,
  ) => {
    // Only animate on desktop & tablet (skip on small mobile screens as requested)
    if (typeof window === 'undefined' || isMobile || prefersReducedMotion()) return;

    const target = ('currentTarget' in e ? e.currentTarget : e) as HTMLElement;
    if (!target || typeof target.getBoundingClientRect !== 'function') return;

    const startRect = target.getBoundingClientRect();
    if (startRect.width === 0 || startRect.height === 0) return;

    const targetKey = variantId || product.variants[0]?.id || product.productId;
    const existingRow = targetKey
      ? (document.querySelector(
          `.staff-cart-panel [data-variant-id="${targetKey}"]`,
        ) as HTMLElement | null)
      : null;
    const cartList = document.querySelector('.staff-compact-order-list') as HTMLElement | null;
    const cartPanel = document.querySelector('.staff-cart-panel') as HTMLElement | null;
    const destEl = existingRow || cartList || cartPanel;

    if (!destEl) return;
    const destRect = destEl.getBoundingClientRect();

    const startX = startRect.left + startRect.width / 2 - 22;
    const startY = startRect.top + startRect.height / 2 - 22;

    const endX = existingRow
      ? destRect.left + 24
      : destRect.left + Math.min(destRect.width / 2, 80) - 22;
    const endY = existingRow
      ? destRect.top + destRect.height / 2 - 22
      : destRect.top + Math.min(destRect.height / 2, 60);

    const flyer = document.createElement('div');
    flyer.className = 'staff-flying-item';

    if (product.avatarType === 'IMAGE' && product.mediaId) {
      const img = document.createElement('img');
      img.src = posThumbnailUrl(product.mediaId);
      img.alt = product.productName;
      img.decoding = 'async';
      flyer.appendChild(img);
    } else {
      flyer.style.backgroundColor = product.avatarColor || '#0975f7';
      flyer.textContent = getProductInitials(product.productName);
    }

    flyer.style.left = `${startX}px`;
    flyer.style.top = `${startY}px`;
    flyer.style.setProperty('--end-x', `${endX}px`);
    flyer.style.setProperty('--end-y', `${endY}px`);

    document.body.appendChild(flyer);

    // Card click pop animation
    target.classList.add('staff-product-card--clicked');
    setTimeout(() => target.classList.remove('staff-product-card--clicked'), 320);

    requestAnimationFrame(() => {
      flyer.classList.add('is-flying');
    });

    setTimeout(() => {
      flyer.remove();
      // Item row response in cart
      setRecentlyAddedLineKey(targetKey);
      setTimeout(() => {
        setRecentlyAddedLineKey((curr) => (curr === targetKey ? null : curr));
      }, 700);
    }, 440);
  };

  const chooseVariant = (
    product: CatalogProduct,
    variant: CatalogVariant,
    event?: React.MouseEvent,
  ) => {
    if (event) {
      triggerFlyAnimation(event, product, variant.id);
    }
    setVariantProduct(null);
    if (variant.promptPrice === 1 || variant.salePriceVnd === null) {
      setPromptTarget({ product, variant });
    } else {
      addDraftVariant(product, variant);
    }
  };

  const commandsV2Enabled = staffContext.data?.capabilities?.posCommandsV2 !== false;

  const persistLinesV1 = async (targetOrderId: string, startingVersion: number) => {
    let version = startingVersion;
    for (const line of draftLines) {
      // V1 advances the aggregate version after every item and must stay sequential.
      // eslint-disable-next-line no-await-in-loop
      await jsonRequest(
        `/api/v1/pos/orders/${targetOrderId}/items`,
        {
          productId: line.product.productId,
          variantId: line.variant.id,
          enteredUnitPriceVnd:
            line.variant.promptPrice === 1 ? line.variant.salePriceVnd : undefined,
          quantityMilli: line.quantityMilli,
          expectedOrderVersion: version,
          note: line.note,
          discount:
            line.discountType && line.discountInputValue !== null
              ? {
                  type: line.discountType,
                  value: line.discountInputValue,
                  reason: line.discountReason ?? '',
                }
              : null,
        },
        { headers: mutationHeaders(csrf) },
      );
      version += 1;
    }
    return version;
  };

  const persistModifiedItemsV1 = async (targetOrderId: string, startingVersion: number) => {
    let version = startingVersion;
    for (const update of updatedItemsPayload()) {
      const item = quote.data?.items.find((candidate) => candidate.id === update.itemId);
      if (!item) continue;
      if (update.quantityMilli === 0) {
        // V1 advances the aggregate version after every item and must stay sequential.
        // eslint-disable-next-line no-await-in-loop
        await jsonRequest(
          `/api/v1/pos/orders/${targetOrderId}/items/${update.itemId}`,
          {
            expectedOrderVersion: version,
            reason: update.removalReason ?? 'Khách đổi ý',
          },
          { method: 'DELETE', headers: mutationHeaders(csrf) },
        );
        version += 1;
        continue;
      }
      // V1 advances the aggregate version after every item and must stay sequential.
      // eslint-disable-next-line no-await-in-loop
      await jsonRequest(
        `/api/v1/pos/orders/${targetOrderId}/items/${update.itemId}`,
        {
          expectedOrderVersion: version,
          quantityMilli: update.quantityMilli,
          variantId: update.variantId === undefined ? item.variantId : update.variantId,
          discount:
            update.discount === undefined
              ? item.discountType && typeof item.discountInputValue === 'number'
                ? {
                    type: item.discountType,
                    value: item.discountInputValue,
                    reason: item.discountReason || '',
                  }
                : undefined
              : update.discount,
          note: update.note === undefined ? (item.note ?? null) : update.note,
        },
        { method: 'PATCH', headers: mutationHeaders(csrf) },
      );
      version += 1;
    }
    return version;
  };

  const persistExistingOrderV1 = async (startingVersion: number) => {
    if (!quote.data) throw new Error('Không tìm thấy đơn hàng.');
    let version = await persistModifiedItemsV1(quote.data.order.id, startingVersion);
    if (draftLines.length > 0) version = await persistLinesV1(quote.data.order.id, version);
    if (orderNote !== (quote.data.order.note ?? '')) {
      await jsonRequest(
        `/api/v1/pos/orders/${quote.data.order.id}/note`,
        { expectedOrderVersion: version, note: orderNote.trim() || null },
        { method: 'PATCH', headers: mutationHeaders(csrf) },
      );
      version += 1;
    }
    if (manualPromotionIds !== null) {
      await jsonRequest(
        `/api/v1/pos/orders/${quote.data.order.id}/promotion`,
        { promotionIds: manualPromotionIds, expectedOrderVersion: version },
        { method: 'PUT', headers: mutationHeaders(csrf) },
      );
      version += 1;
    }
    clearOrderDraft();
    setManualPromotionIds(null);
    return version;
  };

  const completeCreatedOrderV1 = async (createdOrderId: string, checkoutAfterSave: boolean) => {
    clearOrderDraft();
    void queryClient.invalidateQueries({ queryKey: ['pos-overview'] });
    void queryClient.invalidateQueries({ queryKey: ['pos-orders-list'] });
    void queryClient.invalidateQueries({ queryKey: ['pos-tables'] });
    if (checkoutAfterSave) {
      navigateToPayment(createdOrderId, true);
    } else {
      playOrderSaveSound();
      messageApi.success('Lưu đơn hàng thành công.');
      setMobileView('CART');
      navigate(`/pos/orders/${createdOrderId}`, { replace: true });
    }
  };

  const saveWithTableV1 = async (table: PosTable, checkoutAfterSave: boolean) => {
    const opened = await jsonRequest<{ orderId: string }>(
      '/api/v1/pos/tables/open',
      { tableId: table.id, expectedTableVersion: table.version },
      { headers: mutationHeaders(csrf) },
    );
    let version = await persistLinesV1(opened.orderId, 1);
    if (orderNote.trim()) {
      await jsonRequest(
        `/api/v1/pos/orders/${opened.orderId}/note`,
        { expectedOrderVersion: version, note: orderNote.trim() },
        { method: 'PATCH', headers: mutationHeaders(csrf) },
      );
      version += 1;
    }
    if (guestCount > 1 || customerName.trim() || customerPhone.trim() || customerId) {
      await jsonRequest(
        `/api/v1/pos/orders/${opened.orderId}/guest`,
        {
          expectedOrderVersion: version,
          guestCount: Math.max(1, guestCount),
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          customerId,
        },
        { method: 'PATCH', headers: mutationHeaders(csrf) },
      );
      version += 1;
    }
    if (manualPromotionIds !== null) {
      await jsonRequest(
        `/api/v1/pos/orders/${opened.orderId}/promotion`,
        { promotionIds: manualPromotionIds, expectedOrderVersion: version },
        { method: 'PUT', headers: mutationHeaders(csrf) },
      );
    }
    setManualPromotionIds(null);
    await completeCreatedOrderV1(opened.orderId, checkoutAfterSave);
  };

  const createTakeawayOrderV1 = async () => {
    const created = await jsonRequest<{ orderId: string }>(
      '/api/v1/pos/orders',
      { note: orderNote.trim() || null },
      { headers: mutationHeaders(csrf) },
    );
    let version = await persistLinesV1(created.orderId, 1);
    if (guestCount > 1 || customerName.trim() || customerPhone.trim() || customerId) {
      await jsonRequest(
        `/api/v1/pos/orders/${created.orderId}/guest`,
        {
          expectedOrderVersion: version,
          guestCount: Math.max(1, guestCount),
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          customerId,
        },
        { method: 'PATCH', headers: mutationHeaders(csrf) },
      );
      version += 1;
    }
    if (manualPromotionIds !== null) {
      await jsonRequest(
        `/api/v1/pos/orders/${created.orderId}/promotion`,
        { promotionIds: manualPromotionIds, expectedOrderVersion: version },
        { method: 'PUT', headers: mutationHeaders(csrf) },
      );
    }
    setManualPromotionIds(null);
    return created.orderId;
  };

  const completeCreatedOrder = (snapshot: OrderMutationSnapshot, checkoutAfterSave: boolean) => {
    applyOrderMutationSnapshot(snapshot);
    clearOrderDraft();
    setManualPromotionIds(null);
    if (checkoutAfterSave) {
      navigateToPayment(snapshot.order.id, true);
    } else {
      playOrderSaveSound();
      messageApi.success(
        snapshot.callBatch
          ? `Đã lưu Đợt ${snapshot.callBatch.sequenceNo}.`
          : 'Lưu đơn hàng thành công.',
      );
      setMobileView('CART');
      navigate(`/pos/orders/${snapshot.order.id}`, { replace: true });
    }
  };

  const saveWithTable = async (table: PosTable, checkoutAfterSave = false) => {
    setSaving(true);
    try {
      if (!commandsV2Enabled) {
        await saveWithTableV1(table, checkoutAfterSave);
        return;
      }
      const snapshot = await idempotentJsonRequest<OrderMutationSnapshot>(
        `open:${table.id}`,
        csrf,
        '/api/v1/pos/orders/open',
        {
          orderType: 'DINE_IN',
          tableId: table.id,
          expectedTableVersion: table.version,
          items: draftItemsPayload(),
          note: orderNote.trim() || null,
          guest: {
            guestCount: Math.max(1, guestCount),
            customerName: customerName.trim() || null,
            customerPhone: customerPhone.trim() || null,
            customerId,
          },
          ...(manualPromotionIds === null ? {} : { promotionIds: manualPromotionIds }),
        },
      );
      completeCreatedOrder(snapshot, checkoutAfterSave);
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setSaving(false);
      setTableModalOpen(false);
    }
  };

  const saveOrder = async () => {
    if (isNew && orderType === 'TAKEAWAY' && draftLines.length === 0) {
      messageApi.warning('Vui lòng chọn ít nhất một mặt hàng cho đơn mang về.');
      return;
    }
    if (orderType === 'DINE_IN') {
      const table = selectedTable ?? tables.data?.find((item) => item.id === preselectedTableId);
      if (table?.status === 'AVAILABLE') return saveWithTable(table, false);
      setTableAction('SAVE');
      setTableModalOpen(true);
      return;
    }
    setSaving(true);
    try {
      if (!commandsV2Enabled) {
        const createdOrderId = await createTakeawayOrderV1();
        await completeCreatedOrderV1(createdOrderId, false);
        return;
      }
      const created = await createTakeawayOrderFromDraft();
      completeCreatedOrder(created, false);
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const createTakeawayOrderFromDraft = async () => {
    return idempotentJsonRequest<OrderMutationSnapshot>(
      'open:takeaway',
      csrf,
      '/api/v1/pos/orders/open',
      {
        orderType: 'TAKEAWAY',
        items: draftItemsPayload(),
        note: orderNote.trim() || null,
        guest: {
          guestCount: Math.max(1, guestCount),
          customerName: customerName.trim() || null,
          customerPhone: customerPhone.trim() || null,
          customerId,
        },
        ...(manualPromotionIds === null ? {} : { promotionIds: manualPromotionIds }),
      },
    );
  };

  const saveAdditionalItems = async (openPaymentAfterSave = false, confirmedConflicts = false) => {
    if (!quote.data) return;
    if (conflictingSavedItemIds.size > 0 && !confirmedConflicts) {
      Modal.confirm({
        title: 'Xác nhận lưu sau khi đối chiếu',
        content:
          'Một số món đã được thiết bị khác cập nhật. Hệ thống đã giữ phần tăng/giảm của nháp hiện tại trên tổng mới nhất.',
        okText: 'Đã đối chiếu, tiếp tục lưu',
        cancelText: 'Kiểm tra lại',
        onOk: () => void saveAdditionalItems(openPaymentAfterSave, true),
      });
      return;
    }
    const hasSavedItemChanges = hasPendingSavedItemChanges();
    if (draftLines.length === 0 && !hasSavedItemChanges && manualPromotionIds === null) {
      if (openPaymentAfterSave) {
        navigateToPayment(quote.data.order.id);
      } else {
        playOrderSaveSound();
        messageApi.success('Lưu đơn hàng thành công.');
        setMobileView('CART');
      }
      return;
    }
    setSaving(true);
    try {
      if (!commandsV2Enabled) {
        await persistExistingOrderV1(quote.data.order.version);
        await refreshOrder();
        void queryClient.invalidateQueries({ queryKey: ['pos-overview'] });
        void queryClient.invalidateQueries({ queryKey: ['pos-orders-list'] });
        void queryClient.invalidateQueries({ queryKey: ['pos-tables'] });
        playOrderSaveSound();
        messageApi.success('Lưu đơn hàng thành công.');
        if (openPaymentAfterSave) {
          navigateToPayment(quote.data.order.id);
        } else {
          setMobileView('CART');
        }
        return;
      }
      const snapshot = await idempotentJsonRequest<OrderMutationSnapshot>(
        `save:${quote.data.order.id}`,
        csrf,
        `/api/v1/pos/orders/${quote.data.order.id}/save`,
        {
          expectedOrderVersion: quote.data.order.version,
          addedItems: draftItemsPayload(),
          updatedItems: updatedItemsPayload(),
          ...(orderNote !== (quote.data.order.note ?? '')
            ? { note: orderNote.trim() || null }
            : {}),
          ...(manualPromotionIds === null ? {} : { promotionIds: manualPromotionIds }),
        },
      );
      applyOrderMutationSnapshot(snapshot);
      clearOrderDraft();
      setManualPromotionIds(null);
      playOrderSaveSound();
      messageApi.success(
        snapshot.callBatch
          ? `Đã lưu Đợt ${snapshot.callBatch.sequenceNo}.`
          : 'Lưu đơn hàng thành công.',
      );
      if (openPaymentAfterSave) {
        navigateToPayment(snapshot.order.id);
      } else {
        setMobileView('CART');
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === 'ORDER_VERSION_CONFLICT') {
        const latestQuote = (error.details as { quote?: OrderQuote } | null)?.quote;
        if (latestQuote) {
          queryClient.setQueryData(['pos-order-quote', quote.data.order.id], latestQuote);
        } else {
          await quote.refetch();
        }
        messageApi.warning(
          `${errorText(error)} Nháp đã được giữ để bạn đối chiếu trước khi lưu lại.`,
        );
      } else {
        messageApi.error(errorText(error));
      }
    } finally {
      setSaving(false);
    }
  };

  const openPromotionPicker = () => {
    if (saving || promotionSaving) return;
    setPromotionModalOpen(true);
  };

  const handleResumeCheckout = async (automatic = false) => {
    if (!quote.data || resuming) return false;
    const frozenQuote = quote.data;
    setResuming(true);
    try {
      const sendResume = (expectedOrderVersion: number) =>
        jsonRequest<{
          orderId: string;
          status: 'OPEN';
          resumedAt: number;
          quote: OrderQuote;
        }>(
          `/api/v1/pos/orders/${frozenQuote.order.id}/resume-checkout`,
          { expectedOrderVersion },
          { headers: mutationHeaders(csrf) },
        );

      let result;
      try {
        result = await sendResume(frozenQuote.order.version);
      } catch (error) {
        const refreshed = await apiRequest<OrderQuote>(
          `/api/v1/pos/orders/${frozenQuote.order.id}/quote`,
        );
        if (!refreshed.time || refreshed.order.status === 'OPEN') {
          queryClient.setQueryData<OrderQuote>(['pos-order-quote', orderId], refreshed);
          queryClient.removeQueries({ queryKey: ['pos-payment-snapshot', frozenQuote.order.id] });
          clearPaymentPageActive(frozenQuote.order.id);
          await queryClient.invalidateQueries({ queryKey: ['pos-overview'] });
          await queryClient.invalidateQueries({ queryKey: ['pos-tables'] });
          if (!automatic) {
            if (refreshed.time?.status === 'RUNNING') {
              messageApi.success(`Đã tiếp tục tính giờ cho ${frozenQuote.order.tableName}.`);
            } else {
              messageApi.info('Đã quay lại đơn. Thời gian vẫn đang dừng.');
            }
          }
          setResumeModalOpen(false);
          return refreshed.order.status === 'OPEN';
        }
        if (
          refreshed.order.status !== 'PAYMENT_PENDING' ||
          refreshed.order.version === frozenQuote.order.version
        ) {
          throw error;
        }
        result = await sendResume(refreshed.order.version);
      }
      queryClient.setQueryData<OrderQuote>(['pos-order-quote', orderId], result.quote);
      queryClient.removeQueries({ queryKey: ['pos-payment-snapshot', frozenQuote.order.id] });
      const verifiedQuote = await apiRequest<OrderQuote>(
        `/api/v1/pos/orders/${frozenQuote.order.id}/quote`,
      );
      queryClient.setQueryData<OrderQuote>(['pos-order-quote', orderId], verifiedQuote);
      clearPaymentPageActive(frozenQuote.order.id);
      await queryClient.invalidateQueries({ queryKey: ['pos-overview'] });
      await queryClient.invalidateQueries({ queryKey: ['pos-tables'] });
      if (!automatic) {
        if (verifiedQuote.time?.status === 'RUNNING') {
          messageApi.success(`Đã tiếp tục tính giờ cho ${frozenQuote.order.tableName}.`);
        } else {
          messageApi.info('Đã quay lại đơn. Thời gian vẫn đang dừng.');
        }
      }
      setResumeModalOpen(false);
      return verifiedQuote.order.status === 'OPEN';
    } catch (error) {
      if (!automatic) messageApi.error(errorText(error));
      return false;
    } finally {
      setResuming(false);
    }
  };

  useEffect(() => {
    const currentQuote = quote.data;
    if (
      suppressPaymentAutoResume ||
      desktopCheckoutOpen ||
      !quoteReady ||
      !currentQuote?.time ||
      currentQuote.order.status !== 'PAYMENT_PENDING' ||
      !isReturningFromPayment(currentQuote.order.id, currentQuote.order.version) ||
      autoResumePaymentInFlightRef.current
    ) {
      return;
    }
    let retryTimer: number | null = null;
    autoResumePaymentInFlightRef.current = true;
    void handleResumeCheckout(true)
      .then((resumed) => {
        if (!resumed) {
          retryTimer = window.setTimeout(
            () => setAutoResumeRetryToken((token) => token + 1),
            1_000,
          );
        }
      })
      .finally(() => {
        autoResumePaymentInFlightRef.current = false;
      });
    return () => {
      if (retryTimer !== null) window.clearTimeout(retryTimer);
    };
  }, [
    autoResumeRetryToken,
    desktopCheckoutOpen,
    quote.data,
    quoteReady,
    suppressPaymentAutoResume,
  ]);

  const handleOpenTableQrModal = async () => {
    const tableId = quote.data?.order.tableId ?? selectedTable?.id ?? preselectedTableId;
    const tableName = quote.data?.order.tableName ?? selectedTable?.name ?? 'Bàn';
    if (!tableId) {
      messageApi.warning('Vui lòng chọn bàn/phòng để lấy mã QR Order.');
      return;
    }
    setTableQrLoading(true);
    try {
      const result = await apiRequest<{ path: string; version: number; enabled: boolean }>(
        `/api/v1/pos/tables/${tableId}/qr-code`,
      );
      const url = new URL(result.path, window.location.origin).toString();
      const { default: QRCode } = await import('qrcode');
      const qrImage = await QRCode.toDataURL(url, {
        width: 640,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      setTableQrData({
        tableName,
        url,
        image: qrImage,
        ...(quote.data?.order.displayCode || (orderId && orderId !== 'new')
          ? {
              orderCode: quote.data?.order.displayCode || `D-${orderId!.slice(0, 8).toUpperCase()}`,
            }
          : {}),
      });
      setTableQrModalOpen(true);
    } catch (error) {
      messageApi.error(errorText(error) || 'Không thể lấy mã QR Order của bàn.');
    } finally {
      setTableQrLoading(false);
    }
  };

  const beginCheckout = async () => {
    if (isNew && orderType === 'TAKEAWAY' && draftLines.length === 0) {
      messageApi.warning('Vui lòng chọn ít nhất một mặt hàng cho đơn Mang về.');
      return;
    }
    if (!isNew) {
      const hasPendingChanges =
        draftLines.length > 0 || hasPendingSavedItemChanges() || manualPromotionIds !== null;
      if (isPaymentPending) {
        navigateToPayment(quote.data!.order.id);
        return;
      }
      if (quote.data?.time) {
        setStoppingTime(true);
        try {
          let currentQuote = quote.data;
          if (hasPendingChanges) {
            if (commandsV2Enabled) {
              const saved = await idempotentJsonRequest<OrderMutationSnapshot>(
                `save:${quote.data.order.id}`,
                csrf,
                `/api/v1/pos/orders/${quote.data.order.id}/save`,
                {
                  expectedOrderVersion: quote.data.order.version,
                  nextAction: 'BEGIN_CHECKOUT',
                  addedItems: draftItemsPayload(),
                  updatedItems: updatedItemsPayload(),
                  ...(manualPromotionIds === null ? {} : { promotionIds: manualPromotionIds }),
                },
              );
              applyOrderMutationSnapshot(saved);
              currentQuote = saved.quote;
              clearOrderDraft();
              setManualPromotionIds(null);
              if (saved.paymentSnapshot) {
                queryClient.setQueryData(
                  ['pos-payment-snapshot', saved.order.id],
                  saved.paymentSnapshot,
                );
                navigateToPayment(saved.order.id);
                return;
              }
            } else {
              await persistExistingOrderV1(quote.data.order.version);
              currentQuote = await apiRequest<OrderQuote>(
                `/api/v1/pos/orders/${quote.data.order.id}/quote`,
              );
              queryClient.setQueryData(['pos-order-quote', quote.data.order.id], currentQuote);
            }
          }
          const result = await idempotentJsonRequest<PaymentSnapshotResult>(
            `stop:${currentQuote.order.id}`,
            csrf,
            `/api/v1/pos/orders/${currentQuote.order.id}/stop-time`,
            { expectedOrderVersion: currentQuote.order.version },
          );
          const pendingQuote: OrderQuote = {
            ...result.quote,
            order: {
              ...result.quote.order,
              status: 'PAYMENT_PENDING',
            },
          };
          queryClient.setQueryData<OrderQuote>(
            ['pos-order-quote', quote.data.order.id],
            (cached) =>
              !cached || pendingQuote.order.version >= cached.order.version ? pendingQuote : cached,
          );
          if (paymentSnapshotV2Enabled) {
            queryClient.setQueryData(['pos-payment-snapshot', currentQuote.order.id], result);
          }
          navigateToPayment(currentQuote.order.id);
        } catch (error) {
          messageApi.error(errorText(error));
        } finally {
          setStoppingTime(false);
        }
        return;
      }
      await saveAdditionalItems(true);
      return;
    }
    if (orderType === 'DINE_IN') {
      const table = selectedTable ?? tables.data?.find((item) => item.id === preselectedTableId);
      if (table?.status === 'AVAILABLE') {
        await saveWithTable(table, true);
        return;
      }
      setTableAction('CHECKOUT');
      setTableModalOpen(true);
      return;
    }
    setSaving(true);
    try {
      const created = await createTakeawayOrderFromDraft();
      completeCreatedOrder(created, true);
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const updateExistingItem = (input: {
    id: string;
    quantityMilli: number;
    variantId?: string | null | undefined;
    discount?: null | { type: 'FIXED' | 'PERCENT'; value: number; reason: string } | undefined;
    note: string | null;
  }) => {
    setModifiedItemQuantities((current) => ({
      ...current,
      [input.id]: input.quantityMilli,
    }));
    setModifiedItemDetails((current) => ({
      ...current,
      [input.id]: {
        variantId: input.variantId ?? null,
        note: input.note,
        discount: input.discount ?? null,
      },
    }));
    setEditingItem(null);
  };

  const handleDeleteItemConfirm = () => {
    if (!deleteItemTarget || !deleteItemReason.trim()) return;
    const targetId = deleteItemTarget.id;
    const isDraftItem =
      deleteItemTarget.source === 'DRAFT' ||
      isNew ||
      draftLines.some((line) => line.id === targetId);

    if (isDraftItem) {
      setDraftLines((lines) => lines.filter((line) => line.id !== targetId));
      messageApi.success('Đã bỏ món khỏi phần đang thay đổi.');
    } else {
      setModifiedItemQuantities((current) => ({ ...current, [targetId]: 0 }));
      setModifiedItemDetails((current) => ({
        ...current,
        [targetId]: {
          ...current[targetId],
          removalReason: deleteItemReason.trim(),
        },
      }));
      messageApi.success('Đã đưa thao tác xóa vào phần đang thay đổi.');
    }
    setDeleteItemModalOpen(false);
    setDeleteItemTarget(null);
    setDeleteItemReason('');
  };

  const handleDeleteTimeConfirm = async () => {
    if (!deleteTimeReason.trim()) return;
    if (isNew || !quote.data) {
      setDeleteTimeModalOpen(false);
      setDeleteTimeReason('');
      setTimeDetailOpen(false);
      setTimeRemoved(true);
      return;
    }
    try {
      setDeletingTime(true);
      await jsonRequest(
        `/api/v1/pos/orders/${quote.data.order.id}/time`,
        { expectedOrderVersion: quote.data.order.version, reason: deleteTimeReason.trim() },
        { method: 'DELETE', headers: mutationHeaders(csrf) },
      );
      setDeleteTimeModalOpen(false);
      setDeleteTimeReason('');
      setTimeDetailOpen(false);
      setTimeRestoringDraft(false);
      messageApi.success('Đã xóa tiền giờ mặc định của bàn.');
      await refreshOrder();
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setDeletingTime(false);
    }
  };

  const saveOrderNote = async () => {
    if (isNew || !quote.data) {
      setOrderNoteOpen(false);
      return;
    }
    try {
      const snapshot = await jsonRequest<OrderMutationSnapshot>(
        `/api/v1/pos/orders/${quote.data.order.id}/note`,
        { expectedOrderVersion: quote.data.order.version, note: orderNote.trim() || null },
        { method: 'PATCH', headers: mutationHeaders(csrf) },
      );
      applyOrderMutationSnapshot(snapshot);
      setOrderNoteOpen(false);
    } catch (error) {
      messageApi.error(errorText(error));
    }
  };

  const handlePauseTimeRealtime = async () => {
    if (!quote.data?.order.id || !quote.data?.time) return;
    const currentOrderId = quote.data.order.id;
    setSaving(true);
    try {
      await jsonRequest(
        `/api/v1/pos/orders/${currentOrderId}/time/pause`,
        { expectedOrderVersion: quote.data.order.version },
        { headers: mutationHeaders(csrf) },
      );
      messageApi.success('Đã tạm dừng tính giờ bàn.');
      setTimeDetailOpen(false);
      await refreshOrder();
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const handleResumeTimeRealtime = async () => {
    if (!quote.data?.order.id || !quote.data?.time) return;
    const currentOrderId = quote.data.order.id;
    setSaving(true);
    try {
      await jsonRequest(
        `/api/v1/pos/orders/${currentOrderId}/time/resume`,
        { expectedOrderVersion: quote.data.order.version },
        { headers: mutationHeaders(csrf) },
      );
      messageApi.success('Đã mở lại bàn / tiếp tục tính giờ.');
      setTimeDetailOpen(false);
      await refreshOrder();
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const handleContinueRunningTime = async () => {
    if (!quote.data?.order.id || !quote.data?.time) return;
    const currentOrderId = quote.data.order.id;
    setSaving(true);
    try {
      await jsonRequest(
        `/api/v1/pos/orders/${currentOrderId}/time/range`,
        {
          expectedOrderVersion: quote.data.order.version,
          startedAtMs: quote.data.time.startedAtMs,
          endedAtMs: null,
        },
        { method: 'PATCH', headers: mutationHeaders(csrf) },
      );
      messageApi.success('Đã tiếp tục tính giờ bàn.');
      setTimeDetailOpen(false);
      await refreshOrder();
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const openTimeDetails = () => {
    if (quote.data?.time) {
      const endedAtDefault = quote.data.time.endedAtMs
        ? dayjs(quote.data.time.endedAtMs)
        : quote.data.time.status === 'PAUSED' && quote.data.time.pausedAtMs
          ? dayjs(quote.data.time.pausedAtMs)
          : null;
      setTimeRangeDraft({
        startedAt: dayjs(quote.data.time.startedAtMs),
        endedAt: endedAtDefault,
      });
      setTimeDetailOpen(true);
    } else if (timeRestoringDraft) {
      setTimeRangeDraft({
        startedAt: dayjs(),
        endedAt: null,
      });
      setTimeDetailOpen(true);
    }
  };

  const saveTimeRange = async () => {
    if (!quote.data) return;
    const currentOrderId = quote.data.order.id;
    if (!timeRangeDraft.startedAt || !timeRangeDraft.startedAt.isValid()) {
      messageApi.warning('Vui lòng chọn giờ vào.');
      return;
    }
    const startedAtMs = timeRangeDraft.startedAt.valueOf();
    const rawEndedAtMs =
      timeRangeDraft.endedAt && timeRangeDraft.endedAt.isValid()
        ? timeRangeDraft.endedAt.valueOf()
        : null;
    if (
      !Number.isFinite(startedAtMs) ||
      (rawEndedAtMs !== null && (!Number.isFinite(rawEndedAtMs) || rawEndedAtMs <= startedAtMs))
    ) {
      messageApi.warning('Giờ ra phải sau giờ vào.');
      return;
    }
    // Clamp giờ ra về tối đa là now để tránh clock skew client/server
    const now = Date.now();
    const endedAtMs = rawEndedAtMs !== null ? Math.min(rawEndedAtMs, now) : null;
    setSaving(true);
    try {
      await jsonRequest(
        `/api/v1/pos/orders/${currentOrderId}/time/range`,
        {
          expectedOrderVersion: quote.data.order.version,
          startedAtMs,
          endedAtMs,
        },
        { method: 'PATCH', headers: mutationHeaders(csrf) },
      );
      await refreshOrder();
      setTimeDetailOpen(false);
      setTimeRestoringDraft(false);
      messageApi.success('Đã lưu thông tin tính giờ thành công.');
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const transferTo = async (table: PosTable) => {
    if (!quote.data?.order.tableId) return;
    const source = tables.data?.find((item) => item.id === quote.data!.order.tableId);
    if (!source) return;
    try {
      await jsonRequest(
        `/api/v1/pos/orders/${quote.data.order.id}/transfer`,
        {
          targetTableId: table.id,
          expectedOrderVersion: quote.data.order.version,
          expectedSourceTableVersion: source.version,
          expectedTargetTableVersion: table.version,
        },
        { headers: mutationHeaders(csrf) },
      );
      setTransferOpen(false);
      messageApi.success(`Đã chuyển ${source.name} → ${table.name}`);
      await refreshOrder();
    } catch (error) {
      messageApi.error(errorText(error));
      throw error;
    }
  };

  const cancelOrder = async () => {
    if (cancellingOrder || !quote.data || !cancelReason.trim()) return;
    try {
      setCancellingOrder(true);
      const snapshot = await jsonRequest<OrderClosureSnapshot>(
        `/api/v1/pos/orders/${quote.data.order.id}/cancel`,
        { expectedOrderVersion: quote.data.order.version, reason: cancelReason.trim() },
        { headers: mutationHeaders(csrf) },
      );
      setCancelOpen(false);
      setCancelReason('');
      playCancelOrderSound();
      messageApi.success('Đã hủy đơn hàng thành công.');
      applyClosureSnapshot(snapshot);
      if (orderType === 'TAKEAWAY' || quote.data.order.orderType === 'TAKEAWAY') {
        navigate('/pos/areas?tab=takeaway', {
          replace: true,
          state: { selectedArea: '__TAKEAWAY__' },
        });
      } else {
        navigate('/pos/areas', { replace: true });
      }
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setCancellingOrder(false);
    }
  };

  const draftDisplayItems = useMemo(
    () =>
      draftLines.map((line) => {
        const quantityMilli = line.quantityMilli;
        const unitPriceVnd = line.variant.salePriceVnd ?? 0;
        const gross = calculateLineTotal(unitPriceVnd, quantityMilli);
        const discount = calculateDiscountAmount(gross, line.discountType, line.discountInputValue);
        const net = gross - discount;
        return {
          id: line.id,
          productId: line.product.productId,
          variantId: line.variant.id,
          productType: line.product.productType,
          productName: line.product.productName,
          variantName: line.variant.name,
          unitName: line.product.unitName,
          unitPriceVnd,
          quantityMilli,
          grossLineTotalVnd: gross,
          discountAmountVnd: discount,
          discountType: line.discountType,
          discountInputValue: line.discountInputValue,
          discountReason: line.discountReason,
          netLineTotalVnd: net,
          note: line.note,
          promotionGift: undefined,
        };
      }),
    [draftLines],
  );
  const projectedSavedItems = useMemo(
    () =>
      (quote.data?.items ?? [])
        .filter((item) => !item.promotionGift)
        .map((item) => {
          const details = modifiedItemDetails[item.id];
          const variant = details?.variantId
            ? catalogById
                .get(item.productId)
                ?.variants.find((candidate) => candidate.id === details.variantId)
            : undefined;
          const quantityMilli = modifiedItemQuantities[item.id] ?? item.quantityMilli;
          const unitPriceVnd =
            details?.enteredUnitPriceVnd ?? variant?.salePriceVnd ?? item.unitPriceVnd;
          const discountType =
            details?.discount === undefined ? item.discountType : (details.discount?.type ?? null);
          const discountInputValue =
            details?.discount === undefined
              ? item.discountInputValue
              : (details.discount?.value ?? null);
          const discountReason =
            details?.discount === undefined
              ? item.discountReason
              : (details.discount?.reason ?? null);
          const grossLineTotalVnd = calculateLineTotal(unitPriceVnd, quantityMilli);
          const discountAmountVnd = calculateDiscountAmount(
            grossLineTotalVnd,
            discountType,
            discountInputValue,
          );
          return Object.assign({}, item, {
            variantId: details?.variantId === undefined ? item.variantId : details.variantId,
            variantName: variant?.name ?? item.variantName,
            unitPriceVnd,
            quantityMilli,
            note: details?.note === undefined ? item.note : details.note,
            discountType,
            discountInputValue,
            discountReason,
            grossLineTotalVnd,
            discountAmountVnd,
            netLineTotalVnd: grossLineTotalVnd - discountAmountVnd,
          });
        }),
    [catalogById, modifiedItemDetails, modifiedItemQuantities, quote.data?.items],
  );
  // Realtime promotion items combining saved items and draft items
  const combinedItemsForPromotion = useMemo(() => {
    const list: Array<{
      productId: string;
      variantId: string | null;
      productType: 'QUANTITY' | 'WEIGHT' | 'TIME' | 'SERVICE';
      productName: string;
      variantName: string | null;
      unitPriceVnd: number;
      quantityMilli: number;
      grossLineTotalVnd: number;
      netLineTotalVnd: number;
    }> = [];

    if (!isNew) {
      for (const item of projectedSavedItems) {
        if (item.quantityMilli === 0) continue;
        list.push({
          productId: item.productId,
          variantId: item.variantId ?? null,
          productType: item.productType,
          productName: item.productName,
          variantName: item.variantName ?? null,
          unitPriceVnd: item.unitPriceVnd,
          quantityMilli: item.quantityMilli,
          grossLineTotalVnd: item.grossLineTotalVnd,
          netLineTotalVnd: item.netLineTotalVnd,
        });
      }
    }

    for (const draft of draftDisplayItems) {
      list.push({
        productId: draft.productId,
        variantId: draft.variantId ?? null,
        productType: draft.productType,
        productName: draft.productName,
        variantName: draft.variantName ?? null,
        unitPriceVnd: draft.unitPriceVnd,
        quantityMilli: draft.quantityMilli,
        grossLineTotalVnd: draft.grossLineTotalVnd,
        netLineTotalVnd: draft.netLineTotalVnd,
      });
    }

    return list;
  }, [draftDisplayItems, isNew, projectedSavedItems]);

  // 2. Tiền giờ (phiên tính giờ của bàn)
  const totalTimeGross = quote.data?.time ? quote.data.time.amountAfterRoundingVnd : 0;

  const combinedProductGross = useMemo(() => {
    return combinedItemsForPromotion.reduce((sum, item) => sum + item.grossLineTotalVnd, 0);
  }, [combinedItemsForPromotion]);

  const combinedItemManualDiscountTotal = useMemo(() => {
    const draftDisc = draftDisplayItems.reduce((sum, it) => sum + (it.discountAmountVnd ?? 0), 0);
    const savedDisc = !isNew
      ? projectedSavedItems.reduce((sum, item) => sum + item.discountAmountVnd, 0)
      : 0;
    return draftDisc + savedDisc;
  }, [draftDisplayItems, isNew, projectedSavedItems]);

  const combinedSubtotal = Math.max(
    0,
    combinedProductGross + totalTimeGross - combinedItemManualDiscountTotal,
  );

  const promotionPreviewInput = useMemo(
    () => ({
      orderId: isNew ? undefined : orderId,
      customerId: customerId || null,
      subtotalVnd: combinedSubtotal,
      promotionIds: manualPromotionIds ?? undefined,
      items: combinedItemsForPromotion,
    }),
    [combinedItemsForPromotion, combinedSubtotal, customerId, isNew, manualPromotionIds, orderId],
  );
  const debouncedPromotionPreviewInput = useDebouncedValue(promotionPreviewInput, 300);
  const debouncedPromotionPreviewKey = useMemo(
    () => JSON.stringify(debouncedPromotionPreviewInput),
    [debouncedPromotionPreviewInput],
  );
  const promotionPreview = useQuery({
    queryKey: [
      'pos-promotion-preview',
      orderId,
      promotionModalOpen ? debouncedPromotionPreviewKey : 'closed',
    ],
    queryFn: ({ signal }) => {
      return jsonRequest<PromotionPreviewResult>(
        '/api/v1/pos/promotions/preview',
        debouncedPromotionPreviewInput,
        { skipMutationTracking: true, signal },
      );
    },
    enabled: promotionModalOpen && combinedItemsForPromotion.length > 0 && canApplyPromotion,
    staleTime: 5_000,
    retry: false,
  });

  const appliedPromotions: PosPromotionOption[] =
    promotionPreview.data?.applied ?? (!isNew ? (quote.data?.promotions ?? []) : []);
  const totalDiscount =
    promotionPreview.data?.promotionDiscountVnd ??
    (!isNew ? (quote.data?.promotionDiscountVnd ?? 0) : 0);
  const promotionOptions = promotionPreview.data?.options ?? quote.data?.promotionOptions ?? [];
  const appliedPromotionIds = useMemo(
    () => appliedPromotions.map((promotion) => promotion.id),
    [appliedPromotions],
  );

  const previewGiftDisplayItems = useMemo(() => {
    const gifts = promotionPreview.data
      ? (promotionPreview.data.giftItems ?? [])
      : (quote.data?.items ?? [])
          .filter((it) => it.promotionGift)
          .map((g) => ({
            productId: g.productId,
            variantId: g.variantId ?? null,
            productName: g.productName,
            variantName: g.variantName ?? null,
            unitName: g.unitName,
            unitPriceVnd: g.unitPriceVnd,
            quantityMilli: g.quantityMilli,
            grossAmountVnd: g.grossLineTotalVnd,
            promotionId: g.promotionGift?.promotionId ?? '',
            promotionName: g.promotionGift?.promotionName ?? '',
          }));
    return gifts.map((gift) => ({
      id: `preview-gift:${gift.promotionId}:${gift.productId}:${gift.variantId}`,
      productId: gift.productId,
      variantId: gift.variantId,
      productType: 'QUANTITY' as const,
      productName: gift.productName,
      variantName: gift.variantName,
      unitName: gift.unitName,
      unitPriceVnd: gift.unitPriceVnd,
      quantityMilli: gift.quantityMilli,
      grossLineTotalVnd: gift.grossAmountVnd,
      discountAmountVnd: gift.grossAmountVnd,
      discountType: 'PERCENT' as const,
      discountInputValue: 100,
      discountReason: `Quà tặng · ${gift.promotionName}`,
      netLineTotalVnd: 0,
      note: null,
      promotionGift: {
        promotionId: gift.promotionId,
        promotionName: gift.promotionName,
      },
    }));
  }, [promotionPreview.data, quote.data?.items]);

  const allCurrentItems = useMemo(() => {
    if (isNew) {
      return [...draftDisplayItems, ...previewGiftDisplayItems];
    }
    return [...projectedSavedItems, ...draftDisplayItems, ...previewGiftDisplayItems];
  }, [isNew, projectedSavedItems, draftDisplayItems, previewGiftDisplayItems]);

  const mobileHeaderTitle = useMemo(() => {
    const tName = quote.data?.order.tableName ?? selectedTable?.name;
    const aName = quote.data?.order.areaName ?? selectedTable?.areaName;
    if (tName) {
      return aName ? `${tName} / ${aName}` : tName;
    }
    if (orderType === 'TAKEAWAY') {
      return 'Đơn mang về';
    }
    return (
      quote.data?.order.displayCode || (orderId ? `Đơn ${orderId.slice(0, 6)}` : 'Chọn mặt hàng')
    );
  }, [
    quote.data?.order.tableName,
    quote.data?.order.areaName,
    quote.data?.order.displayCode,
    selectedTable,
    orderType,
    orderId,
  ]);

  const displayedItems = allCurrentItems;
  const committedDisplayItems = isNew ? [] : (quote.data?.items ?? []);
  const pendingChangeRows = useMemo(() => {
    const savedRows = updatedItemsPayload().flatMap((update) => {
      const item = quote.data?.items.find((candidate) => candidate.id === update.itemId);
      if (!item) return [];
      const projected = projectedSavedItems.find((candidate) => candidate.id === update.itemId);
      return [
        {
          key: `saved:${item.id}`,
          sourceId: item.id,
          source: 'SAVED' as const,
          productType: item.productType,
          productName: item.productName,
          variantName: projected?.variantName ?? item.variantName,
          unitName: item.unitName,
          deltaQuantityMilli: update.quantityMilli - item.quantityMilli,
          afterQuantityMilli: update.quantityMilli,
          amountDeltaVnd:
            (projected?.netLineTotalVnd ?? item.netLineTotalVnd) - item.netLineTotalVnd,
          isNew: false,
          removalReason: update.removalReason ?? null,
        },
      ];
    });
    const addedRows = draftDisplayItems.map((item) => ({
      key: `draft:${item.id}`,
      sourceId: item.id,
      source: 'DRAFT' as const,
      productType: item.productType,
      productName: item.productName,
      variantName: item.variantName,
      unitName: item.unitName,
      deltaQuantityMilli: item.quantityMilli,
      afterQuantityMilli: item.quantityMilli,
      amountDeltaVnd: item.netLineTotalVnd,
      isNew: true,
      removalReason: null,
    }));
    return [...savedRows, ...addedRows];
  }, [
    draftDisplayItems,
    modifiedItemDetails,
    modifiedItemQuantities,
    projectedSavedItems,
    quote.data,
  ]);

  const undoPendingChange = (source: 'DRAFT' | 'SAVED', sourceId: string) => {
    if (source === 'DRAFT') {
      setDraftLines((lines) => lines.filter((line) => line.id !== sourceId));
      return;
    }
    setModifiedItemQuantities((current) => {
      const next = { ...current };
      delete next[sourceId];
      return next;
    });
    setModifiedItemDetails((current) => {
      const next = { ...current };
      delete next[sourceId];
      return next;
    });
  };

  const pendingChangesPanel =
    pendingChangeRows.length > 0 ? (
      <section className="staff-pending-changes">
        <div className="staff-pending-changes__header">
          <strong>Đang thay đổi ({pendingChangeRows.length})</strong>
          <button type="button" onClick={clearOrderDraft}>
            Hoàn tác tất cả
          </button>
        </div>
        {conflictingSavedItemIds.size > 0 ? (
          <Alert
            type="warning"
            showIcon
            message="Đơn vừa thay đổi trên thiết bị khác"
            description="Số lượng nháp đã được giữ theo phần chênh lệch. Vui lòng đối chiếu lại trước khi lưu."
          />
        ) : null}
        <div className="staff-pending-changes__list">
          {pendingChangeRows.map((change) => (
            <div className="staff-pending-change-row" key={change.key}>
              <div className="staff-pending-change-row__quantity">
                {change.deltaQuantityMilli > 0 ? '+' : ''}
                {formatItemQuantity(change.productType, change.deltaQuantityMilli, change.unitName)}
              </div>
              <div className="staff-pending-change-row__content">
                <strong>{change.productName}</strong>
                <small>
                  {[
                    isCustomVariantName(change.variantName) ? change.variantName : null,
                    change.removalReason && `Lý do: ${change.removalReason}`,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </div>
              {change.isNew ? <span className="staff-pending-change-row__new">New</span> : null}
              <b className={change.amountDeltaVnd < 0 ? 'is-negative' : ''}>
                {change.amountDeltaVnd > 0 ? '+' : ''}
                {formatMoney(change.amountDeltaVnd)}
              </b>
              <button
                type="button"
                className="staff-pending-change-row__undo"
                aria-label="Hoàn tác thay đổi"
                onClick={() => undoPendingChange(change.source, change.sourceId)}
              >
                <CloseOutlined />
              </button>
            </div>
          ))}
        </div>
      </section>
    ) : null;

  const hasUnsavedChanges = useMemo(() => {
    if (isNew) {
      return draftLines.length > 0;
    }
    return draftLines.length > 0 || updatedItemsPayload().length > 0 || manualPromotionIds !== null;
  }, [
    isNew,
    draftLines.length,
    modifiedItemDetails,
    modifiedItemQuantities,
    quote.data,
    manualPromotionIds,
  ]);
  const emphasizeSaveButton =
    !saving && (isNew ? orderType === 'DINE_IN' || draftLines.length > 0 : hasUnsavedChanges);
  const canViewProvisionalBill = Boolean(quote.data);
  const canSaveOrder = isNew ? orderType === 'DINE_IN' || draftLines.length > 0 : hasUnsavedChanges;
  // Checkout eligibility is intentionally based on the order state/content, not its total.
  // A fully discounted or zero-priced order still needs to be completed through checkout.
  const canCheckoutOrder = isNew
    ? orderType === 'DINE_IN' || draftLines.length > 0
    : Boolean(quote.data);
  const showMobileSaveAction = canSaveOrder || saving;
  const showMobilePayAction = canCheckoutOrder || saving || stoppingTime;
  const mobileActionMotion = prefersReducedMotion()
    ? {
        initial: false as const,
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: 0 },
      }
    : {
        initial: { opacity: 0, y: 8, scale: 0.96 },
        animate: { opacity: 1, y: 0, scale: 1 },
        exit: { opacity: 0, y: 6, scale: 0.96 },
        transition: { type: 'spring' as const, stiffness: 440, damping: 34, mass: 0.7 },
      };

  // 1. Tiền hàng (mặt hàng số lượng và trọng lượng)
  const regularProductGross = allCurrentItems
    .filter((item) => !item.promotionGift)
    .reduce((sum, item) => sum + item.grossLineTotalVnd, 0);
  const regularProductCount = allCurrentItems.filter((item) => !item.promotionGift).length;

  const displayedTotal = Math.max(0, combinedSubtotal - totalDiscount);
  const isNewOrderTotalPending = isNew && regularProductCount === 0 && totalTimeGross === 0;
  // Both sides of the running delta are local clock readings, so no server offset here.
  const liveElapsed = useMemo(
    () => ({
      baseSeconds: quote.data?.time?.elapsedSeconds ?? 0,
      runningSinceMs:
        quote.data?.time?.status === 'RUNNING' && !quote.data.time.endedAtMs
          ? quote.dataUpdatedAt
          : null,
    }),
    [
      quote.data?.time?.elapsedSeconds,
      quote.data?.time?.status,
      quote.data?.time?.endedAtMs,
      quote.dataUpdatedAt,
    ],
  );
  const draftRangeStartMs =
    timeRangeDraft.startedAt && timeRangeDraft.startedAt.isValid()
      ? timeRangeDraft.startedAt.valueOf()
      : null;
  const draftRangeEndMs =
    timeRangeDraft.endedAt && timeRangeDraft.endedAt.isValid()
      ? timeRangeDraft.endedAt.valueOf()
      : null;
  const draftElapsedText = (
    <DraftElapsedText
      startMs={draftRangeStartMs}
      endMs={draftRangeEndMs}
      serverTimeOffsetMs={serverTimeOffsetMs}
      live={liveElapsed}
    />
  );

  const applyPromotion = async (promotionIds: string[]) => {
    setManualPromotionIds(promotionIds);
    if (!isNew && quote.data && draftLines.length === 0 && !hasPendingSavedItemChanges()) {
      setPromotionSaving(true);
      try {
        const snapshot = await jsonRequest<OrderMutationSnapshot>(
          `/api/v1/pos/orders/${quote.data.order.id}/promotion`,
          { promotionIds, expectedOrderVersion: quote.data.order.version },
          { method: 'PUT', headers: mutationHeaders(csrf) },
        );
        applyOrderMutationSnapshot(snapshot);
        messageApi.success(
          promotionIds.length > 0
            ? `Đã áp dụng ${promotionIds.length} chương trình khuyến mại.`
            : 'Đã bỏ tất cả khuyến mại.',
        );
      } catch (error) {
        messageApi.error(errorText(error));
      } finally {
        setPromotionSaving(false);
      }
    } else {
      messageApi.success(
        promotionIds.length > 0
          ? `Đã áp dụng ${promotionIds.length} chương trình khuyến mại.`
          : 'Đã bỏ tất cả khuyến mại.',
      );
    }
    setPromotionModalOpen(false);
  };

  if (!quoteReady) {
    const cachedItems =
      quote.data?.order.id === orderId &&
      quote.data?.order.status === 'OPEN' &&
      Date.now() - quote.dataUpdatedAt < 120000
        ? quote.data.items
        : undefined;
    const failed = !quote.isFetching && (quote.isError || quote.isRefetchError);
    return (
      <motion.div
        className={`staff-order-editor staff-order-editor--opening${activeTransitionId ? ' staff-order-editor--soft-enter' : ''}`}
      >
        {failed ? (
          <div className="staff-order-opening__error">
            <Alert
              type="error"
              showIcon
              title="Không thể xác minh dữ liệu đơn hàng"
              description={errorText(quote.error)}
              action={
                <Space>
                  <Button onClick={() => navigate('/pos/areas')}>Về khu vực</Button>
                  <Button type="primary" onClick={() => void quote.refetch()}>
                    Thử lại
                  </Button>
                </Space>
              }
            />
          </div>
        ) : (
          <div className="staff-order-opening" aria-busy="true" aria-live="polite">
            <header className="staff-order-opening__header">
              <Button
                type="text"
                icon={<LeftOutlined />}
                aria-label="Quay lại danh sách bàn"
                onClick={() => navigate('/pos/areas')}
              />
              <div className="staff-order-opening__title">
                <strong>
                  {navState?.transitionTableName ??
                    quote.data?.order.tableName ??
                    quote.data?.order.displayCode ??
                    'Đang mở đơn hàng'}
                </strong>
                <span>
                  <Spin size="small" /> Đang đồng bộ dữ liệu mới nhất...
                </span>
              </div>
              <Skeleton.Input active block size="large" />
            </header>
            <div className="staff-order-opening__body">
              {!isMobile && (
                <section className="staff-order-opening__catalog" aria-hidden="true">
                  {Array.from({ length: 8 }, (_, index) => (
                    <div className="staff-order-opening__product" key={index}>
                      <Skeleton.Image active />
                      <Skeleton active title={{ width: '72%' }} paragraph={{ rows: 1 }} />
                    </div>
                  ))}
                </section>
              )}
              <aside className="staff-order-opening__cart">
                {cachedItems?.length ? (
                  <div className="staff-order-opening__cached">
                    <strong>Món đã lưu lần trước</strong>
                    {cachedItems.slice(0, 6).map((item) => (
                      <div key={item.id}>
                        <span>
                          {item.productName}
                          {item.variantName && isCustomVariantName(item.variantName)
                            ? ` · ${item.variantName}`
                            : ''}
                        </span>
                        <b>× {formatDecimal(item.quantityMilli / 1000)}</b>
                      </div>
                    ))}
                    {cachedItems.length > 6 && <small>+{cachedItems.length - 6} dòng món</small>}
                  </div>
                ) : (
                  <Skeleton active title={{ width: '44%' }} paragraph={{ rows: 6 }} />
                )}
                <Skeleton.Button active block size="large" />
              </aside>
            </div>
          </div>
        )}
      </motion.div>
    );
  }

  return (
    <motion.div
      className={`staff-order-editor${activeTransitionId ? ' staff-order-editor--soft-enter' : ''}`}
    >
      {holder}
      <PosPromotionModal
        open={promotionModalOpen}
        options={promotionOptions}
        appliedIds={appliedPromotionIds}
        loading={promotionSaving}
        onClose={() => setPromotionModalOpen(false)}
        onApply={(ids) => void applyPromotion(ids)}
      />
      {desktopCheckoutOpen && orderId ? (
        <PaymentPage orderId={orderId} auth={auth} presentation="drawer" />
      ) : null}
      <Drawer
        open={callHistoryOpen}
        title={
          <div className="staff-call-history-header">
            <div className="staff-call-history-header__title">
              <HistoryOutlined className="staff-call-history-header__icon" />
              <span>Lịch sử gọi món</span>
            </div>
            {callHistory.data?.items.length ? (
              <span className="staff-call-history-header__count">
                {callHistory.data.items.length} đợt
              </span>
            ) : null}
          </div>
        }
        width={isPhone ? '100%' : 460}
        onClose={() => setCallHistoryOpen(false)}
        className="staff-call-history-drawer"
        styles={{
          body: {
            padding: isPhone ? '10px' : '14px',
            backgroundColor: '#f8fafc',
          },
          header: {
            padding: isPhone ? '12px 14px' : '14px 18px',
            borderBottom: '1px solid #e2e8f0',
          },
        }}
      >
        {callHistory.isLoading ? (
          <div style={{ padding: 12 }}>
            <Skeleton active paragraph={{ rows: 8 }} />
          </div>
        ) : callHistory.data?.items.length ? (
          <div className="staff-call-history">
            {callHistory.data.items.map((batch, batchIndex) => {
              const totalItemsInBatch = batch.entries.length;
              return (
                <section className="staff-call-history__batch" key={batch.id}>
                  <div className="staff-call-history__batch-header">
                    <div className="staff-call-history__batch-tag-wrap">
                      <span
                        className={`staff-call-history__batch-badge ${
                          batchIndex === 0 ? 'is-latest' : ''
                        }`}
                      >
                        Đợt {batch.sequenceNo}
                      </span>
                      {batchIndex === 0 ? (
                        <span className="staff-call-history__latest-pill">Mới nhất</span>
                      ) : null}
                    </div>
                    <span className="staff-call-history__batch-time">
                      {formatDateTime(batch.createdAt)}
                    </span>
                  </div>

                  <div className="staff-call-history__batch-meta">
                    <div className="staff-call-history__actor-info">
                      <UserOutlined className="staff-call-history__actor-icon" />
                      <span>{batch.actorName || 'Nhân viên'}</span>
                    </div>
                    {totalItemsInBatch > 0 ? (
                      <span className="staff-call-history__entry-count">
                        {totalItemsInBatch} món
                      </span>
                    ) : null}
                  </div>

                  {batch.entries.length > 0 ? (
                    <div className="staff-call-history__entries">
                      {batch.entries.map((entry) => {
                        const isNegative = entry.deltaQuantityMilli < 0;
                        const deltaFormatted = formatItemQuantity(
                          entry.productType === 'TIME' ? 'QUANTITY' : entry.productType,
                          Math.abs(entry.deltaQuantityMilli),
                          entry.unitName,
                        );
                        const hasCustomVariant = isCustomVariantName(entry.variantName);

                        return (
                          <div className="staff-call-history__entry" key={entry.id}>
                            <div className="staff-call-history__entry-left">
                              <div className="staff-call-history__product-name">
                                {entry.productName}
                              </div>
                              {hasCustomVariant ? (
                                <span className="staff-call-history__variant-tag">
                                  {entry.variantName}
                                </span>
                              ) : null}
                              {entry.afterNote ? (
                                <span className="staff-call-history__note-tag">
                                  Ghi chú: {entry.afterNote}
                                </span>
                              ) : null}
                              {entry.removalReason ? (
                                <span className="staff-call-history__reason-tag">
                                  Lý do huỷ: {entry.removalReason}
                                </span>
                              ) : null}
                            </div>

                            <div className="staff-call-history__entry-right">
                              <span
                                className={`staff-call-history__quantity-delta ${
                                  isNegative ? 'is-negative' : 'is-positive'
                                }`}
                              >
                                {isNegative ? '-' : '+'}
                                {deltaFormatted}
                              </span>
                              <span className="staff-call-history__quantity-transition">
                                {formatDecimal(entry.beforeQuantityMilli / 1000)} →{' '}
                                {formatDecimal(entry.afterQuantityMilli / 1000)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="staff-call-history__empty-notice">
                      Khởi tạo đơn bàn, chưa gọi thêm món.
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <Empty description="Đơn này không có lịch sử gọi món" style={{ marginTop: 40 }} />
        )}
      </Drawer>

      {isMobile ? (
        mobileView === 'PRODUCTS' ? (
          <div className="staff-product-picker-mobile">
            {/* Header with Close Button */}
            <header className="staff-product-picker-mobile__header">
              <button
                type="button"
                className="staff-product-picker-mobile__close-btn"
                onClick={() => {
                  if (isNew && draftLines.length === 0 && isQuickOrderMode) {
                    navigate('/pos/areas');
                    return;
                  }
                  setMobileView('CART');
                  if (searchParams.get('view') === 'products') {
                    const nextParams = new URLSearchParams(searchParams);
                    nextParams.delete('view');
                    setSearchParams(nextParams, { replace: true });
                  }
                }}
                aria-label={
                  isNew && draftLines.length === 0 && isQuickOrderMode
                    ? 'Quay lại danh sách bàn'
                    : 'Thoát chọn món'
                }
              >
                <CloseOutlined />
              </button>
              <div className="staff-product-picker-mobile__heading">
                <span className="staff-product-picker-mobile__eyebrow">
                  {isQuickOrderMode ? '⚡ Gọi món nhanh' : 'Thêm món'}
                </span>
                <div className="staff-product-picker-mobile__title">{mobileHeaderTitle}</div>
              </div>
              <div className="staff-product-picker-mobile__header-actions">
                {canQuickCreateProduct || canManageCatalog ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                    {canQuickCreateProduct ? (
                      <button
                        type="button"
                        className="staff-product-picker-mobile__action-btn"
                        onClick={() => setQuickAddOpen(true)}
                        title="Thêm nhanh món mới"
                      >
                        <PlusOutlined />
                      </button>
                    ) : null}
                    {canManageCatalog ? (
                      <button
                        type="button"
                        className="staff-product-picker-mobile__action-btn"
                        onClick={() => navigate('/pos/catalog')}
                        title="Quản lý món"
                      >
                        <TagsOutlined />
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <div className="staff-product-picker-mobile__header-space" />
                )}
              </div>
            </header>

            {/* Search Bar */}
            <div className="staff-product-picker-mobile__search">
              <Input
                size="middle"
                allowClear
                prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
                className="staff-product-picker-search-input"
                aria-label="Tìm món"
                placeholder="Tìm tên món..."
                value={catalogSearch}
                onChange={(e) => setCatalogSearch(e.target.value)}
              />
            </div>

            {/* Categories Horizontal Scroll Bar */}
            <div className="staff-product-picker-mobile__cat-bar">
              <button
                type="button"
                className={`staff-product-picker-cat-pill ${selectedCategory === 'ALL' ? 'is-active' : ''}`}
                onClick={() => setSelectedCategory('ALL')}
                aria-pressed={selectedCategory === 'ALL'}
              >
                <span className="staff-product-picker-cat-pill__icon">{ALL_CATEGORY_ICON}</span>
                <span className="staff-product-picker-cat-pill__content">
                  <span>Tất cả</span>
                  <small>{catalog.data?.length ?? 0} mặt hàng</small>
                </span>
              </button>
              {categories.map((cat) => (
                <button
                  type="button"
                  key={cat.id}
                  className={`staff-product-picker-cat-pill ${selectedCategory === cat.id ? 'is-active' : ''}`}
                  onClick={() => setSelectedCategory(cat.id)}
                  aria-pressed={selectedCategory === cat.id}
                >
                  <span className="staff-product-picker-cat-pill__icon">{cat.icon}</span>
                  <span className="staff-product-picker-cat-pill__content">
                    <span>{cat.name}</span>
                    <small>{cat.count} mặt hàng</small>
                  </span>
                </button>
              ))}
            </div>

            {/* Products Compact Row List */}
            <main className="staff-product-picker-mobile__products-list" data-pos-image-scroll>
              {catalog.isError && !catalog.data ? (
                <Alert
                  type="error"
                  showIcon
                  title="Không thể tải danh sách món"
                  action={
                    <Button loading={catalog.isFetching} onClick={() => void catalog.refetch()}>
                      Thử lại
                    </Button>
                  }
                />
              ) : catalog.isLoading ? (
                <div style={{ padding: '20px 16px' }}>
                  <Skeleton active paragraph={{ rows: 6 }} />
                </div>
              ) : visibleCatalog.length === 0 ? (
                <Empty description="Không tìm thấy sản phẩm" style={{ marginTop: 60 }}>
                  {canQuickCreateProduct && (
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => setQuickAddOpen(true)}
                    >
                      Thêm nhanh mặt hàng
                    </Button>
                  )}
                </Empty>
              ) : (
                <MobileCatalogList
                  key={JSON.stringify([selectedCategory, deferredCatalogSearch])}
                  products={visibleCatalog}
                >
                  {(product, index) => {
                    const effectiveCount = product.variants.reduce(
                      (sum, variant) =>
                        sum +
                        (pickerQuantityIndex.effectiveMilliByVariant.get(
                          `${product.productId}\u0000${variant.id}`,
                        ) ?? 0) /
                          1000,
                      0,
                    );
                    return (
                      <MobilePickerProductItem
                        key={product.productId}
                        product={product}
                        isPriority={index < MOBILE_PRIORITY_PRODUCT_IMAGES}
                        effectiveCount={effectiveCount}
                        committedCount={
                          pickerQuantityIndex.committedCountByProduct.get(product.productId) ?? 0
                        }
                        onChoose={stableChooseProduct}
                        onDecrement={stableDecrementVariant}
                      />
                    );
                  }}
                </MobileCatalogList>
              )}
            </main>

            {/* Bottom Bar: secondary cart review + primary direct save */}
            <div className="staff-product-picker-mobile__bottom-bar">
              <button
                type="button"
                className="staff-product-picker-mobile__cart-btn"
                ref={cartIconRef}
                onClick={() => {
                  setMobileView('CART');
                  if (searchParams.get('view') === 'products') {
                    const nextParams = new URLSearchParams(searchParams);
                    nextParams.delete('view');
                    setSearchParams(nextParams, { replace: true });
                  }
                }}
                aria-label="Xem đơn"
              >
                <ShoppingCartOutlined />
                <span className="staff-product-picker-mobile__cart-label">Xem đơn</span>
                <span
                  key={pendingChangeRows.reduce(
                    (sum, change) => sum + change.deltaQuantityMilli,
                    0,
                  )}
                  className="staff-product-picker-mobile__cart-count"
                >
                  {pendingChangeRows.length}
                </span>
              </button>
              <div className="staff-product-picker-mobile__bottom-actions">
                <b className="staff-product-picker-mobile__bottom-price">
                  {formatMoney(
                    pendingChangeRows.reduce((sum, change) => sum + change.amountDeltaVnd, 0),
                  )}
                </b>
                <Button
                  type="primary"
                  size="large"
                  disabled={
                    isNew ? orderType === 'TAKEAWAY' && draftLines.length === 0 : !hasUnsavedChanges
                  }
                  loading={saving}
                  onClick={isNew ? saveOrder : () => void saveAdditionalItems(false)}
                  className={`staff-product-picker-mobile__done-btn${
                    !saving && (isNew ? draftLines.length > 0 : hasUnsavedChanges)
                      ? ' is-attention'
                      : ''
                  }`}
                >
                  Lưu đơn
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="staff-order-mobile-view" ref={mobileOrderViewRef}>
            {!isNew ? (
              <div
                ref={(element) => {
                  mobilePullIndicatorRef.current = element;
                  if (element) element.style.height = `${mobilePullDistanceRef.current}px`;
                }}
                className={`staff-order-mobile-pull-refresh${mobilePullPhase !== 'IDLE' ? ' is-visible' : ''}${mobilePullRefreshing ? ' is-refreshing' : ''}`}
                role="status"
                aria-live="polite"
                aria-hidden={mobilePullPhase === 'IDLE'}
              >
                <div className="staff-order-mobile-pull-refresh__content">
                  {mobilePullRefreshing ? (
                    <SyncOutlined spin />
                  ) : mobilePullPhase === 'ARMED' ? (
                    <UpOutlined />
                  ) : (
                    <DownOutlined />
                  )}
                  <span>
                    {mobilePullRefreshing
                      ? 'Đang làm mới đơn hàng...'
                      : mobilePullPhase === 'ARMED'
                        ? 'Thả ra để làm mới'
                        : 'Kéo xuống để làm mới'}
                  </span>
                </div>
              </div>
            ) : null}
            {/* Sticky Top Bar: Header & Chips Bar */}
            <div className="staff-order-mobile-top-bar">
              {/* Mobile Header */}
              <header className="staff-order-mobile-header">
                <button
                  type="button"
                  className="staff-order-mobile-back-btn"
                  onClick={handleExit}
                  aria-label="Quay lại danh sách"
                >
                  <LeftOutlined />
                </button>
                <div className="staff-order-mobile-title-wrap">
                  <div className="staff-order-mobile-code">
                    {isNew
                      ? orderType === 'DINE_IN' && selectedTable
                        ? selectedTable.name
                        : navState?.transitionTableName || 'Tạo đơn mới'
                      : navState?.transitionTableName ||
                        quote.data?.order.tableName ||
                        quote.data?.order.displayCode ||
                        (orderId ? `D-${orderId.slice(0, 8).toUpperCase()}` : '—')}
                  </div>
                  <div className="staff-order-mobile-sub">
                    <span className="staff-order-mobile-type-icon">
                      <ShopOutlined />
                    </span>
                    <span>
                      {orderType === 'DINE_IN' ? 'Tại chỗ' : 'Mang về'} -{' '}
                      {formatDateTime(isNew ? clockNow : (quote.data?.order.openedAt ?? clockNow))}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="staff-order-mobile-dots-btn"
                  onClick={() => setMobileActionsOpen(true)}
                  aria-label="Thao tác khác"
                >
                  <EllipsisOutlined />
                </button>
              </header>

              {/* Mobile Chips Horizontal Scroll Bar: Khách hàng -> Ghi chú -> Loại đơn -> Khu vực -> Số khách */}
              <div className="staff-order-mobile-chips-bar">
                {/* 1. Khách hàng */}
                {canAttachCustomer ? (
                  <button
                    type="button"
                    className={`staff-order-chip ${customerName ? 'staff-order-chip--active' : ''}`}
                    onClick={() => setCustomerModalOpen(true)}
                  >
                    <UserOutlined className="staff-order-chip__icon" />
                    <span className="staff-order-chip__text">{customerName || 'Khách lẻ'}</span>
                  </button>
                ) : null}

                {/* 2. Ghi chú */}
                <button
                  type="button"
                  className={`staff-order-chip ${orderNote ? 'staff-order-chip--active' : ''}`}
                  onClick={() => setOrderNoteOpen(true)}
                >
                  <EditOutlined className="staff-order-chip__icon" />
                  <span className="staff-order-chip__text">{orderNote || 'Ghi chú'}</span>
                </button>

                {/* 3. Loại đơn */}
                <button
                  type="button"
                  className="staff-order-chip"
                  onClick={() => {
                    if (!isNew) {
                      messageApi.info('Không thể đổi loại đơn cho đơn hàng đã lưu.');
                      return;
                    }
                    const nextType = orderType === 'DINE_IN' ? 'TAKEAWAY' : 'DINE_IN';
                    changeNewOrderType(nextType);
                  }}
                >
                  <ShopOutlined className="staff-order-chip__icon" />
                  <span className="staff-order-chip__text">
                    {orderType === 'DINE_IN' ? 'Tại chỗ' : 'Mang về'}
                  </span>
                </button>

                {/* 4. Khu vực / Bàn (nếu Tại chỗ) */}
                {orderType === 'DINE_IN' && (
                  <button
                    type="button"
                    className="staff-order-chip"
                    onClick={() => {
                      if (isNew) {
                        setTableAction('SELECT');
                        setTableModalOpen(true);
                      }
                    }}
                  >
                    <AppstoreOutlined className="staff-order-chip__icon" />
                    <span className="staff-order-chip__text">
                      {quote.data?.order.tableName
                        ? `${quote.data.order.areaName ? `${quote.data.order.areaName} - ` : ''}${quote.data.order.tableName}`
                        : selectedTable
                          ? `${selectedTable.areaName ? `${selectedTable.areaName} - ` : ''}${selectedTable.name}`
                          : 'Chọn bàn'}
                    </span>
                  </button>
                )}

                {/* 5. Số khách */}
                <button
                  type="button"
                  className="staff-order-chip"
                  onClick={() => setGuestModalOpen(true)}
                >
                  <TeamOutlined className="staff-order-chip__icon" />
                  <span className="staff-order-chip__text">{guestCount}</span>
                </button>
              </div>
            </div>

            {/* Mobile Ordered Items Section with fade/slide entrance */}
            <motion.div
              initial={prefersReducedMotion() ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={
                prefersReducedMotion()
                  ? { duration: 0 }
                  : { delay: 0.08, duration: 0.22, ease: [0.16, 1, 0.3, 1] }
              }
              className="staff-order-mobile-content-fade"
            >
              <div className="staff-order-mobile-items-section">
                <div
                  className="staff-order-mobile-section-header"
                  onClick={() => setOrderedItemsCollapsed((prev) => !prev)}
                >
                  <span className="staff-order-mobile-section-title">
                    Mặt hàng đã gọi (
                    {committedDisplayItems.length +
                      (quote.data?.time ||
                      (isNew &&
                        orderType === 'DINE_IN' &&
                        selectedTable?.defaultPriceVnd &&
                        !timeRemoved) ||
                      timeRestoringDraft
                        ? 1
                        : 0)}
                    )
                  </span>
                  {!isNew && quote.data?.order.hasCallHistory ? (
                    <button
                      type="button"
                      className="staff-order-mobile-history-btn"
                      aria-label="Lịch sử gọi món"
                      onClick={(event) => {
                        event.stopPropagation();
                        setCallHistoryOpen(true);
                      }}
                    >
                      <HistoryOutlined />
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="staff-order-mobile-collapse-btn"
                    aria-label="Thu gọn/Mở rộng"
                  >
                    {orderedItemsCollapsed ? <DownOutlined /> : <UpOutlined />}
                  </button>
                </div>

                {!orderedItemsCollapsed && (
                  <div className="staff-order-mobile-items-list">
                    {/* Small restore button if default time was deleted (only for priced tables) */}
                    {hasConfiguredHourlyPrice &&
                    ((!isNew &&
                      quote.data?.order.orderType === 'DINE_IN' &&
                      !quote.data?.time &&
                      !timeRestoringDraft) ||
                      (isNew && orderType === 'DINE_IN' && timeRemoved)) ? (
                      <div style={{ padding: '8px 16px 4px' }}>
                        <Button
                          size="small"
                          type="dashed"
                          icon={<PlusOutlined />}
                          onClick={() => {
                            if (isNew) {
                              setTimeRemoved(false);
                            } else {
                              setTimeRestoringDraft(true);
                              setTimeRangeDraft({ startedAt: dayjs(), endedAt: null });
                              setTimeDetailOpen(true);
                            }
                          }}
                          style={{
                            fontSize: 12.5,
                            color: 'var(--pos-primary, #0975f7)',
                            borderColor: 'var(--skin-300, #91caff)',
                            borderRadius: 6,
                            fontWeight: 500,
                          }}
                        >
                          Khôi phục tính giờ
                        </Button>
                      </div>
                    ) : null}

                    {/* 1. Time line item (if present or new dine-in table with pricing configured or restoring) */}
                    {quote.data?.time ? (
                      <div
                        className={`staff-order-mobile-item staff-order-mobile-item--time${quote.data.time.status === 'PAUSED' ? ' staff-order-mobile-item--paused' : ''}`}
                        onClick={openTimeDetails}
                      >
                        <div className="staff-order-mobile-item__top">
                          <span className="staff-order-mobile-item__name">
                            <span>
                              {quote.data.time.tableSegments &&
                              quote.data.time.tableSegments.length > 1
                                ? 'Tiền giờ (Chuyển bàn)'
                                : 'Giờ'}
                            </span>
                            {quote.data.time.status === 'PAUSED' ? (
                              <Tag
                                color="warning"
                                icon={<PauseCircleOutlined />}
                                style={{ marginLeft: 6 }}
                              >
                                Tạm dừng
                              </Tag>
                            ) : quote.data.time.status === 'ENDED' || quote.data.time.endedAtMs ? (
                              <Tag
                                color="default"
                                icon={<ClockCircleOutlined />}
                                style={{ marginLeft: 6 }}
                              >
                                Đã dừng giờ
                              </Tag>
                            ) : null}
                          </span>
                          <span className="staff-order-mobile-item__price">
                            {formatMoney(quote.data.time.amountAfterRoundingVnd)}
                          </span>
                        </div>
                        <div className="staff-order-mobile-item__time-sub">
                          <div>Từ: {formatDateTime(quote.data.time.startedAtMs)}</div>
                          <div>
                            Tới:{' '}
                            {quote.data.time.endedAtMs
                              ? formatDateTime(quote.data.time.endedAtMs)
                              : quote.data.time.status === 'PAUSED' && quote.data.time.pausedAtMs
                                ? formatDateTime(quote.data.time.pausedAtMs)
                                : 'Hiện tại'}
                          </div>
                          <div>
                            Tổng thời gian tạm tính:{' '}
                            <LiveElapsedText {...liveElapsed} format={formatDurationVietnamese} />
                          </div>
                          {quote.data.time.tableSegments &&
                            quote.data.time.tableSegments.length > 1 && (
                              <div className="staff-order-mobile-item__chain">
                                Bàn:{' '}
                                {quote.data.time.tableSegments.map((s) => s.tableName).join(' → ')}
                              </div>
                            )}
                        </div>
                      </div>
                    ) : isNew &&
                      orderType === 'DINE_IN' &&
                      selectedTable?.defaultPriceVnd &&
                      !timeRemoved ? (
                      <div
                        className="staff-order-mobile-item staff-order-mobile-item--time"
                        onClick={() => {
                          setTableAction('SELECT');
                          setTableModalOpen(true);
                        }}
                      >
                        <div className="staff-order-mobile-item__top">
                          <span className="staff-order-mobile-item__name">
                            <span>Giờ</span>
                          </span>
                          <span className="staff-order-mobile-item__price">—</span>
                        </div>
                        <div className="staff-order-mobile-item__time-sub">
                          <div>Từ: --:--:--</div>
                          <div>Tới: --:--:--</div>
                          <div>Tổng thời gian tạm tính: --:--:--</div>
                        </div>
                      </div>
                    ) : timeRestoringDraft ? (
                      <div
                        className="staff-order-mobile-item staff-order-mobile-item--time"
                        onClick={openTimeDetails}
                      >
                        <div className="staff-order-mobile-item__top">
                          <span className="staff-order-mobile-item__name">
                            <span>Giờ</span>
                          </span>
                          <span className="staff-order-mobile-item__price">0 đ</span>
                        </div>
                        <div className="staff-order-mobile-item__time-sub">
                          <div>Từ: --:--:--</div>
                          <div>Tới: --:--:--</div>
                          <div>Tổng thời gian tạm tính: --:--:--</div>
                        </div>
                      </div>
                    ) : null}

                    {pendingChangesPanel}

                    {/* 2. Items already committed to the order */}
                    {committedDisplayItems.map((item) => {
                      const isDraftLine = draftLines.some((l) => l.id === item.id);
                      const catalogProd = catalogById.get(item.productId);
                      const catalogVariant = catalogProd?.variants.find(
                        (v) => v.id === item.variantId,
                      );
                      const effectiveMediaId =
                        catalogVariant?.mediaId ||
                        (item as any).mediaId ||
                        (catalogProd?.avatarType === 'IMAGE' ? catalogProd.mediaId : null);

                      const openItemEdit = () => {
                        if (item.promotionGift) return;
                        setEditingItem({
                          source: isDraftLine ? 'DRAFT' : 'SAVED',
                          id: item.id,
                          productId: item.productId,
                          variantId: item.variantId,
                          productType: item.productType,
                          productName: item.productName,
                          variantName: item.variantName,
                          unitName: item.unitName,
                          unitPriceVnd: item.unitPriceVnd,
                          quantityMilli: item.quantityMilli,
                          note: item.note ?? '',
                          grossLineTotalVnd: item.grossLineTotalVnd,
                          discountAmountVnd: item.discountAmountVnd,
                          discountType: item.discountType,
                          discountInputValue: item.discountInputValue,
                          discountReason: item.discountReason,
                          netLineTotalVnd: item.netLineTotalVnd,
                        });
                      };

                      return (
                        <SwipeableOrderItemRow
                          key={item.id}
                          locked={Boolean(item.promotionGift)}
                          onClick={openItemEdit}
                          onDelete={() => {
                            if (item.promotionGift) return;
                            if (isNew || isDraftLine) {
                              setDraftLines((lines) => lines.filter((line) => line.id !== item.id));
                              messageApi.success('Đã xóa món khỏi đơn.');
                            } else {
                              setDeleteItemTarget({
                                id: item.id,
                                name: item.productName,
                                source: 'SAVED',
                              });
                              setDeleteItemReason('Khách đổi ý');
                              setDeleteItemModalOpen(true);
                            }
                          }}
                          className="staff-order-mobile-swipe-card"
                        >
                          <div
                            className={`staff-order-mobile-card-row ${isDraftLine ? 'is-draft' : ''}`}
                          >
                            {/* Left: Thumbnail image */}
                            <div
                              className={`staff-order-mobile-card-row__visual ${effectiveMediaId ? 'has-image' : 'has-color'}`}
                              style={{
                                background: effectiveMediaId
                                  ? undefined
                                  : catalogProd?.avatarColor || '#0975f7',
                              }}
                            >
                              {effectiveMediaId ? (
                                <img
                                  src={posThumbnailUrl(effectiveMediaId)}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                />
                              ) : (
                                getProductInitials(item.productName)
                              )}
                              {isDraftLine && (
                                <div className="staff-order-mobile-draft-ribbon">
                                  <span>Mới</span>
                                </div>
                              )}
                            </div>

                            {/* Right: Content details */}
                            <div className="staff-order-mobile-card-row__content">
                              {/* Top row: Name + Ellipsis Dots */}
                              <div className="staff-order-mobile-card-row__top">
                                <span className="staff-order-mobile-card-row__name">
                                  <strong>{item.productName}</strong>
                                  {isCustomVariantName(item.variantName) && (
                                    <small className="staff-order-mobile-card-row__variant">
                                      {' '}
                                      · {item.variantName}
                                    </small>
                                  )}
                                  {item.promotionGift ? (
                                    <Tag color="success" style={{ marginLeft: 4 }}>
                                      Quà tặng
                                    </Tag>
                                  ) : null}
                                </span>

                                {!item.promotionGift && (
                                  <button
                                    type="button"
                                    className="staff-order-mobile-card-row__dots-btn"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openItemEdit();
                                    }}
                                    aria-label="Tùy chỉnh món"
                                  >
                                    <EllipsisOutlined />
                                  </button>
                                )}
                              </div>

                              {/* Optional: Note and Discount details */}
                              {item.note && (
                                <div className="staff-order-mobile-card-row__note">
                                  Ghi chú: {item.note}
                                </div>
                              )}
                              <ItemDiscountDetail
                                amount={item.discountAmountVnd}
                                reason={item.discountReason}
                                promotionGift={item.promotionGift}
                              />

                              {/* Bottom row: Price + Quantity */}
                              <div className="staff-order-mobile-card-row__bottom">
                                <div className="staff-order-mobile-card-row__pricing">
                                  <span className="staff-order-mobile-card-row__price">
                                    {formatMoney(item.netLineTotalVnd)}
                                  </span>
                                  {item.quantityMilli !== 1000 || item.discountAmountVnd > 0 ? (
                                    <span className="staff-order-mobile-card-row__unit-price">
                                      · {formatMoney(item.unitPriceVnd)}
                                      {item.unitName ? `/${item.unitName}` : ''}
                                    </span>
                                  ) : null}
                                </div>

                                {item.productType !== 'WEIGHT' && !item.promotionGift ? (
                                  <span
                                    className="staff-order-mobile-quantity-badge"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openItemEdit();
                                    }}
                                  >
                                    {formatItemQuantity(
                                      item.productType,
                                      item.quantityMilli,
                                      item.unitName,
                                    )}
                                  </span>
                                ) : item.productType === 'WEIGHT' ? (
                                  <span className="staff-order-mobile-quantity-badge is-weight">
                                    {formatItemQuantity(
                                      item.productType,
                                      item.quantityMilli,
                                      item.unitName,
                                    )}
                                  </span>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </SwipeableOrderItemRow>
                      );
                    })}

                    {committedDisplayItems.length === 0 &&
                      pendingChangeRows.length === 0 &&
                      !(
                        isNew &&
                        orderType === 'DINE_IN' &&
                        selectedTable?.defaultPriceVnd &&
                        !timeRemoved
                      ) &&
                      !quote.data?.time &&
                      !timeRestoringDraft && (
                        <div className="staff-order-mobile-empty">
                          <p>Chưa có mặt hàng nào trong đơn</p>
                          <Button
                            type="dashed"
                            icon={<PlusOutlined />}
                            onClick={() => {
                              startPosInteraction('product-picker');
                              setMobileView('PRODUCTS');
                            }}
                          >
                            Chọn món ngay
                          </Button>
                        </div>
                      )}
                  </div>
                )}
              </div>

              {/* Mobile Order Financial Summary Details (In-Flow / Non-Sticky) */}
              <div className="staff-order-mobile-summary-card">
                <div className="staff-order-mobile-summary__title">Tổng tiền</div>
                <div className="staff-order-mobile-summary__row">
                  <span>Tổng tiền hàng ({regularProductCount} món)</span>
                  <span>
                    {isNew && regularProductCount === 0 ? '—' : formatMoney(regularProductGross)}
                  </span>
                </div>
                {totalTimeGross > 0 && (
                  <div className="staff-order-mobile-summary__row">
                    <span>Tiền giờ</span>
                    <span>{formatMoney(totalTimeGross)}</span>
                  </div>
                )}
                {combinedItemManualDiscountTotal > 0 && (
                  <div className="staff-order-mobile-summary__row">
                    <span>Giảm giá món</span>
                    <span className="staff-cart-discount-amount">
                      -{formatMoney(combinedItemManualDiscountTotal)}
                    </span>
                  </div>
                )}
                <div
                  className="staff-order-mobile-summary__row staff-promotion-trigger"
                  onClick={() => void openPromotionPicker()}
                >
                  <span>
                    Khuyến mãi <EditOutlined />
                  </span>
                  <span className="staff-cart-discount-amount">
                    {totalDiscount > 0
                      ? `-${formatMoney(totalDiscount)}`
                      : isNew
                        ? 'Chưa áp dụng'
                        : '0đ'}
                  </span>
                </div>
                {appliedPromotions.length > 0 ? (
                  <div
                    className="staff-applied-promotions-box"
                    onClick={() => void openPromotionPicker()}
                  >
                    {appliedPromotions.map((promotion) => (
                      <div key={promotion.id} className="staff-applied-promotion-row-item">
                        <span className="staff-applied-promotion-name">{promotion.name}</span>
                        <span className="staff-applied-promotion-amount">
                          {promotionBenefitCopy(promotion)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : null}
                <div className="staff-order-mobile-divider" />
                <div className="staff-order-mobile-summary__total-row">
                  <strong>Tổng tiền</strong>
                  <strong>{isNewOrderTotalPending ? '—' : formatMoney(displayedTotal)}</strong>
                </div>
              </div>
            </motion.div>

            {/* Keep this fixed button outside transformed motion containers to prevent jumps. */}
            <MobileAddDishTab
              viewRef={mobileOrderViewRef}
              empty={regularProductCount === 0}
              disabled={saving || stoppingTime || Boolean(mobilePaymentMorph)}
              onClick={openMobileProductPicker}
            />

            {/* Sticky Bottom Billing Summary & Actions */}
            <div className="staff-order-mobile-footer">
              <div className="staff-order-mobile-summary-compact">
                <div className="staff-order-mobile-summary__total-row">
                  <strong>Tổng tiền</strong>
                  <strong>{formatMoney(displayedTotal)}</strong>
                </div>
              </div>

              <motion.div
                layout
                className="staff-order-mobile-actions"
                data-has-provisional={canViewProvisionalBill}
                data-has-secondary={isPaymentPending || showMobileSaveAction}
              >
                {isPaymentPending ? (
                  <AnimatePresence initial={false} mode="popLayout">
                    {canViewProvisionalBill ? (
                      <motion.div
                        key="provisional"
                        layout
                        className="staff-order-mobile-action-slot staff-order-mobile-action-slot--provisional"
                        {...mobileActionMotion}
                      >
                        <button
                          type="button"
                          className="staff-order-mobile-btn staff-order-mobile-btn--provisional"
                          onClick={() => setProvisionalBillOpen(true)}
                          title="Xem tạm tính"
                        >
                          <PrinterOutlined className="staff-order-mobile-btn__icon" />
                          <span className="staff-order-mobile-btn__label">Tạm tính</span>
                        </button>
                      </motion.div>
                    ) : null}
                    <motion.div
                      key="resume"
                      layout
                      className="staff-order-mobile-action-slot staff-order-mobile-action-slot--save"
                      {...mobileActionMotion}
                    >
                      <Button
                        size="large"
                        icon={<PlayCircleOutlined />}
                        loading={resuming}
                        onClick={() => setResumeModalOpen(true)}
                        className={`staff-order-mobile-btn staff-order-mobile-btn--save${emphasizeSaveButton ? ' is-attention' : ''}`}
                      >
                        Tiếp tục chơi
                      </Button>
                    </motion.div>
                    <motion.div
                      key="pay"
                      ref={mobilePaymentActionRef}
                      layout
                      className="staff-order-mobile-action-slot staff-order-mobile-action-slot--pay"
                      {...mobileActionMotion}
                    >
                      <Button
                        type="primary"
                        size="large"
                        onClick={() => {
                          mobilePaymentMorphArmedRef.current = true;
                          navigateToPayment(quote.data!.order.id);
                        }}
                        className="staff-order-mobile-btn staff-order-mobile-btn--pay"
                      >
                        Thanh toán
                      </Button>
                    </motion.div>
                  </AnimatePresence>
                ) : (
                  <AnimatePresence initial={false} mode="popLayout">
                    {canViewProvisionalBill ? (
                      <motion.div
                        key="provisional"
                        layout
                        className="staff-order-mobile-action-slot staff-order-mobile-action-slot--provisional"
                        {...mobileActionMotion}
                      >
                        <button
                          type="button"
                          className="staff-order-mobile-btn staff-order-mobile-btn--provisional"
                          onClick={() => setProvisionalBillOpen(true)}
                          title="Xem tạm tính"
                        >
                          <PrinterOutlined className="staff-order-mobile-btn__icon" />
                          <span className="staff-order-mobile-btn__label">Tạm tính</span>
                        </button>
                      </motion.div>
                    ) : null}
                    {showMobileSaveAction ? (
                      <motion.div
                        key="save"
                        layout
                        className="staff-order-mobile-action-slot staff-order-mobile-action-slot--save"
                        {...mobileActionMotion}
                      >
                        <Button
                          size="large"
                          loading={saving}
                          onClick={isNew ? saveOrder : () => void saveAdditionalItems(false)}
                          className={`staff-order-mobile-btn staff-order-mobile-btn--save${emphasizeSaveButton ? ' is-attention' : ''}`}
                        >
                          Lưu đơn
                        </Button>
                      </motion.div>
                    ) : null}
                    {showMobilePayAction ? (
                      <motion.div
                        key="pay"
                        ref={mobilePaymentActionRef}
                        layout
                        className="staff-order-mobile-action-slot staff-order-mobile-action-slot--pay"
                        {...mobileActionMotion}
                      >
                        <Button
                          type="primary"
                          size="large"
                          loading={saving || stoppingTime}
                          onClick={() => {
                            mobilePaymentMorphArmedRef.current = true;
                            void beginCheckout();
                          }}
                          className="staff-order-mobile-btn staff-order-mobile-btn--pay"
                        >
                          Thanh toán
                        </Button>
                      </motion.div>
                    ) : null}
                  </AnimatePresence>
                )}
              </motion.div>
            </div>
          </div>
        )
      ) : (
        <>
          <header className="staff-order-editor__header">
            <Button
              type="text"
              size="large"
              aria-label="Đóng trang tạo đơn"
              icon={<CloseOutlined />}
              onClick={handleExit}
            />
            <div className="staff-order-editor__heading">
              <Typography.Title level={3}>
                {isNew
                  ? navState?.transitionTableName || 'Tạo đơn mới'
                  : navState?.transitionTableName ||
                    quote.data?.order.tableName ||
                    'Chi tiết đơn hàng'}
              </Typography.Title>
              {!isNew && quote.data ? (
                <Typography.Text type="secondary">
                  {[
                    quote.data.order.orderType === 'DINE_IN'
                      ? [quote.data.order.areaName, quote.data.order.tableName]
                          .filter(Boolean)
                          .join(' - ')
                      : 'Mang về',
                    quote.data.order.displayCode ||
                      (orderId ? `D-${orderId.slice(0, 8).toUpperCase()}` : null),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </Typography.Text>
              ) : isNew && orderType === 'DINE_IN' && selectedTable ? (
                <Typography.Text type="secondary">
                  {[selectedTable.areaName, selectedTable.name].filter(Boolean).join(' - ')}
                </Typography.Text>
              ) : null}
            </div>
            <Input
              size="large"
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Tìm kiếm sản phẩm"
              value={catalogSearch}
              onChange={(event) => setCatalogSearch(event.target.value)}
            />
            <div className="staff-order-header-meta">
              <Select
                size="large"
                value={isNew ? orderType : quote.data?.order.orderType}
                options={[
                  { value: 'DINE_IN', label: 'Tại chỗ' },
                  { value: 'TAKEAWAY', label: 'Mang về' },
                ]}
                disabled={!isNew}
                onChange={(value) => {
                  const nextType = value as 'DINE_IN' | 'TAKEAWAY';
                  changeNewOrderType(nextType);
                }}
                aria-label="Loại đơn"
                title={
                  isNew
                    ? 'Chọn loại đơn'
                    : 'Chưa cho phép đổi loại khi đơn đã chạy để tránh sai tiền giờ'
                }
              />
              <div className="staff-order-code">
                <small>Mã đơn</small>
                <strong style={{ color: 'var(--pos-primary, #0975f7)', fontFamily: 'monospace' }}>
                  {isNew
                    ? 'Sinh khi lưu'
                    : quote.data?.order.displayCode ||
                      (orderId ? `D-${orderId.slice(0, 8).toUpperCase()}` : '—')}
                </strong>
              </div>
            </div>
          </header>
          <div
            className={`staff-order-editor__body ${isResizing ? 'is-resizing' : ''}`}
            style={{
              gridTemplateColumns: `120px minmax(0, 1fr) auto ${cartWidth}px`,
            }}
          >
            <aside className="staff-category-sidebar">
              <button
                type="button"
                className={selectedCategory === 'ALL' ? 'is-active' : ''}
                onClick={() => setSelectedCategory('ALL')}
                aria-pressed={selectedCategory === 'ALL'}
              >
                <span className="staff-category-sidebar__icon">{ALL_CATEGORY_ICON}</span>
                <span className="staff-category-sidebar__label">Tất cả</span>
                <small>{catalog.data?.length ?? 0}</small>
              </button>
              {categories.map((category) => (
                <button
                  type="button"
                  key={category.id}
                  className={selectedCategory === category.id ? 'is-active' : ''}
                  onClick={() => setSelectedCategory(category.id)}
                  aria-pressed={selectedCategory === category.id}
                >
                  <span className="staff-category-sidebar__icon">{category.icon}</span>
                  <span className="staff-category-sidebar__label">{category.name}</span>
                  <small>{category.count}</small>
                </button>
              ))}
            </aside>
            <section className="staff-product-picker" data-pos-image-scroll>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <Typography.Title level={3} style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>
                  {selectedCategory === 'ALL'
                    ? 'Tất cả sản phẩm'
                    : categories.find((category) => category.id === selectedCategory)?.name}
                </Typography.Title>
                {canQuickCreateProduct && (
                  <Button
                    size="small"
                    type="dashed"
                    icon={<PlusOutlined />}
                    onClick={() => setQuickAddOpen(true)}
                    style={{
                      borderColor: 'var(--pos-primary, #0975f7)',
                      color: 'var(--pos-primary, #0975f7)',
                      fontWeight: 600,
                    }}
                  >
                    Thêm nhanh
                  </Button>
                )}
              </div>
              {catalog.isError && !catalog.data ? (
                <Alert
                  type="error"
                  showIcon
                  title="Không thể tải danh sách món"
                  action={
                    <Button loading={catalog.isFetching} onClick={() => void catalog.refetch()}>
                      Thử lại
                    </Button>
                  }
                />
              ) : catalog.isLoading ? (
                <Skeleton active />
              ) : visibleCatalog.length === 0 ? (
                <Empty description="Không có sản phẩm phù hợp">
                  {canQuickCreateProduct && (
                    <Button
                      type="primary"
                      icon={<PlusOutlined />}
                      onClick={() => setQuickAddOpen(true)}
                    >
                      Thêm nhanh mặt hàng
                    </Button>
                  )}
                </Empty>
              ) : selectedCategory === 'ALL' ? (
                <div className="staff-product-picker__grouped-list">
                  {visibleCatalogGroups.map((group, groupIndex) => (
                    <section
                      key={group.categoryId ?? '__UNCATEGORIZED__'}
                      className="staff-product-category-section"
                    >
                      <div className="staff-product-category-section__header">
                        <span className="staff-product-category-section__title">
                          {group.categoryName}
                        </span>
                        <span className="staff-product-category-section__count">
                          {group.products.length}
                        </span>
                      </div>
                      <div className="staff-product-grid">
                        {group.products.map((product, index) => (
                          <PosProductCard
                            key={product.productId}
                            product={product}
                            // Only the first screenful overall; a per-group index made every
                            // category's first 12 images compete with the order data.
                            isPriority={
                              (visibleCatalogGroupOffsets[groupIndex] ?? 0) + index <
                              DESKTOP_PRIORITY_PRODUCT_IMAGES
                            }
                            onSelect={stableChooseProduct}
                          />
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="staff-product-grid">
                  {visibleCatalog.map((product, index) => (
                    <PosProductCard
                      key={product.productId}
                      product={product}
                      isPriority={index < DESKTOP_PRIORITY_PRODUCT_IMAGES}
                      onSelect={stableChooseProduct}
                    />
                  ))}
                </div>
              )}
            </section>
            <div
              className="staff-order-editor__resizer"
              onMouseDown={handleMouseDownResizer}
              title="Kéo thả để thay đổi độ rộng cột chi tiết đơn"
              role="separator"
              aria-orientation="vertical"
            >
              <div className="staff-order-editor__resizer-handle" />
            </div>
            <aside className="staff-cart-panel" style={{ width: cartWidth }}>
              {isPaymentPending ? (
                <div className="staff-order-pending-banner">
                  <div className="staff-order-pending-banner__badge">
                    <CheckCircleOutlined /> ĐÃ DỪNG TÍNH GIỜ
                  </div>
                  <div className="staff-order-pending-banner__text">
                    {quote.data?.time?.endedAtMs
                      ? `Đã dừng lúc ${formatClock(quote.data.time.endedAtMs)}`
                      : 'Đã dừng giờ'}{' '}
                    · Đang chờ thanh toán
                  </div>
                </div>
              ) : null}
              <div className="staff-cart-tabs">
                <button
                  type="button"
                  className={cartTab === 'DETAILS' ? 'is-active' : ''}
                  onClick={() => setCartTab('DETAILS')}
                >
                  Chi tiết đơn
                </button>
                {canAttachCustomer ? (
                  <button
                    type="button"
                    className={cartTab === 'CUSTOMER' ? 'is-active' : ''}
                    onClick={() => setCartTab('CUSTOMER')}
                  >
                    Khách hàng
                  </button>
                ) : null}
                <button
                  type="button"
                  className={cartTab === 'ACTIONS' ? 'is-active' : ''}
                  onClick={() => setCartTab('ACTIONS')}
                >
                  Thao tác khác
                </button>
              </div>
              <div className="staff-cart-scroll-region">
                {cartTab === 'DETAILS' ? (
                  <div className="staff-cart-tab-content">
                    {pendingChangesPanel}
                    <div className="staff-cart-section-header">
                      <Typography.Title level={4} style={{ margin: 0 }}>
                        Sản phẩm đã gọi (
                        {committedDisplayItems.length +
                          (quote.data?.time ||
                          (isNew &&
                            orderType === 'DINE_IN' &&
                            selectedTable?.defaultPriceVnd &&
                            !timeRemoved) ||
                          timeRestoringDraft
                            ? 1
                            : 0)}
                        )
                      </Typography.Title>
                      {!isNew && quote.data?.order.hasCallHistory ? (
                        <Button
                          type="text"
                          size="small"
                          icon={<HistoryOutlined />}
                          onClick={() => setCallHistoryOpen(true)}
                        >
                          Lịch sử
                        </Button>
                      ) : null}
                      <Button
                        type="text"
                        size="small"
                        className="staff-cart-collapse-btn"
                        icon={orderedItemsCollapsed ? <DownOutlined /> : <UpOutlined />}
                        aria-label={
                          orderedItemsCollapsed
                            ? 'Mở rộng sản phẩm đã gọi'
                            : 'Thu gọn sản phẩm đã gọi'
                        }
                        onClick={() => setOrderedItemsCollapsed((prev) => !prev)}
                      />
                    </div>
                    {!orderedItemsCollapsed ? (
                      <>
                        {/* Small restore button if default time was deleted (only for priced tables) */}
                        {hasConfiguredHourlyPrice &&
                        ((!isNew &&
                          quote.data?.order.orderType === 'DINE_IN' &&
                          !quote.data?.time &&
                          !timeRestoringDraft) ||
                          (isNew && orderType === 'DINE_IN' && timeRemoved)) ? (
                          <div style={{ margin: '0 0 14px' }}>
                            <Button
                              size="small"
                              type="dashed"
                              icon={<PlusOutlined />}
                              onClick={() => {
                                if (isNew) {
                                  setTimeRemoved(false);
                                } else {
                                  setTimeRestoringDraft(true);
                                  setTimeRangeDraft({ startedAt: dayjs(), endedAt: null });
                                  setTimeDetailOpen(true);
                                }
                              }}
                              style={{
                                fontSize: 12.5,
                                color: 'var(--pos-primary, #0975f7)',
                                borderColor: 'var(--skin-300, #91caff)',
                                borderRadius: 6,
                                fontWeight: 500,
                              }}
                            >
                              Khôi phục tính giờ
                            </Button>
                          </div>
                        ) : null}

                        {quote.data?.time ? (
                          quote.data.time.tableSegments &&
                          quote.data.time.tableSegments.length > 1 ? (
                            <button
                              type="button"
                              className="staff-time-line staff-time-line--editable staff-time-line--transfer"
                              onClick={openTimeDetails}
                            >
                              <div className="staff-time-line__heading">
                                <span className="staff-order-quantity">1x</span>
                                <span className="staff-order-item-name">
                                  <div className="staff-time-line__title-row">
                                    <strong>Tiền giờ</strong>
                                    <span className="staff-time-transfer-badge">
                                      <SwapOutlined /> Chuyển bàn
                                    </span>
                                  </div>
                                  <small className="staff-time-transfer-chain">
                                    {quote.data.time.tableSegments
                                      .map((s) => s.tableName)
                                      .join(' → ')}
                                  </small>
                                </span>
                                <b className="staff-time-line__price">
                                  {formatMoney(quote.data.time.amountAfterRoundingVnd)}
                                </b>
                              </div>

                              {/* Detailed transfer breakdown in Cart */}
                              <div className="staff-time-cart-breakdown">
                                {quote.data.time.tableSegments.map((tSeg, idx) => (
                                  <div
                                    key={`${tSeg.tableId}-${tSeg.startedAtMs}-${idx}`}
                                    className="staff-time-cart-row"
                                  >
                                    <div className="staff-time-cart-row__left">
                                      <span className="staff-time-cart-dot">•</span>
                                      <strong className="staff-time-cart-tbl-name">
                                        {tSeg.tableName}
                                      </strong>
                                      <span className="staff-time-cart-tbl-time">
                                        {formatClock(tSeg.startedAtMs)}–
                                        {tSeg.endedAtMs ? formatClock(tSeg.endedAtMs) : 'Hiện tại'}{' '}
                                        ({formatElapsed(tSeg.elapsedSeconds)})
                                      </span>
                                      <span className="staff-time-cart-tbl-rate">
                                        {formatMoney(tSeg.pricingConfig.basePriceVnd)}/h
                                      </span>
                                    </div>
                                    <b className="staff-time-cart-row__amount">
                                      {formatMoney(tSeg.amountAfterRoundingVnd)}
                                    </b>
                                  </div>
                                ))}
                              </div>

                              <div className="staff-time-line__summary">
                                <span>
                                  Tổng thời gian:{' '}
                                  <strong>
                                    <LiveElapsedText {...liveElapsed} format={formatElapsed} />
                                  </strong>
                                </span>
                              </div>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className={`staff-time-line staff-time-line--editable${quote.data.time.status === 'PAUSED' ? ' staff-time-line--paused' : ''}`}
                              onClick={openTimeDetails}
                            >
                              <div className="staff-time-line__heading">
                                <span className="staff-order-quantity">1x</span>
                                <span className="staff-order-item-name">
                                  <strong>Tiền giờ · {quote.data.order.tableName}</strong>
                                  {quote.data.time.status === 'PAUSED' ? (
                                    <Tag
                                      color="warning"
                                      icon={<PauseCircleOutlined />}
                                      style={{ marginLeft: 6 }}
                                    >
                                      Tạm dừng
                                    </Tag>
                                  ) : quote.data.time.status === 'ENDED' ||
                                    quote.data.time.endedAtMs ? (
                                    <Tag
                                      color="default"
                                      icon={<ClockCircleOutlined />}
                                      style={{ marginLeft: 6 }}
                                    >
                                      Đã dừng giờ
                                    </Tag>
                                  ) : null}
                                  <small>
                                    {quote.data.time.pricingConfig
                                      ? `${formatMoney(quote.data.time.pricingConfig.basePriceVnd)}/giờ`
                                      : ''}
                                  </small>
                                </span>
                                <b>{formatMoney(quote.data.time.amountAfterRoundingVnd)}</b>
                              </div>
                              <div className="staff-time-line__details">
                                <span>
                                  {formatClock(quote.data.time.startedAtMs)}–
                                  {quote.data.time.endedAtMs
                                    ? formatClock(quote.data.time.endedAtMs)
                                    : quote.data.time.status === 'PAUSED' &&
                                        quote.data.time.pausedAtMs
                                      ? formatClock(quote.data.time.pausedAtMs)
                                      : 'Hiện tại'}{' '}
                                  · Tổng:{' '}
                                  <strong>
                                    <LiveElapsedText {...liveElapsed} format={formatElapsed} />
                                  </strong>
                                </span>
                              </div>
                            </button>
                          )
                        ) : isNew &&
                          orderType === 'DINE_IN' &&
                          selectedTable?.defaultPriceVnd &&
                          !timeRemoved ? (
                          <button
                            type="button"
                            className="staff-time-line staff-time-line--editable"
                            onClick={() => {
                              setTableAction('SELECT');
                              setTableModalOpen(true);
                            }}
                          >
                            <div className="staff-time-line__heading">
                              <span className="staff-order-quantity">1x</span>
                              <span className="staff-order-item-name">
                                <strong>Tiền giờ · {selectedTable.name}</strong>
                                <small>
                                  {selectedTable.defaultPriceVnd
                                    ? `${formatMoney(selectedTable.defaultPriceVnd)}/giờ`
                                    : (selectedTable.timeProductName ?? '')}
                                </small>
                              </span>
                              <b>0 đ</b>
                            </div>
                            <div className="staff-time-line__details">
                              <span>
                                --:--:--–--:--:-- · Tổng: <strong>--:--:--</strong>
                              </span>
                            </div>
                          </button>
                        ) : timeRestoringDraft ? (
                          <button
                            type="button"
                            className="staff-time-line staff-time-line--editable"
                            onClick={openTimeDetails}
                          >
                            <div className="staff-time-line__heading">
                              <span className="staff-order-quantity">1x</span>
                              <span className="staff-order-item-name">
                                <strong>
                                  Tiền giờ ·{' '}
                                  {quote.data?.order.tableName ?? selectedTable?.name ?? 'Bàn'}
                                </strong>
                                <small>
                                  {selectedTable?.defaultPriceVnd
                                    ? `${formatMoney(selectedTable.defaultPriceVnd)}/giờ`
                                    : (selectedTable?.timeProductName ?? '')}
                                </small>
                              </span>
                              <b>0 đ</b>
                            </div>
                            <div className="staff-time-line__details">
                              <span>
                                --:--:--–--:--:-- · Tổng: <strong>--:--:--</strong>
                              </span>
                            </div>
                          </button>
                        ) : null}
                        {quote.isLoading && !isNew ? (
                          <Skeleton active />
                        ) : committedDisplayItems.length === 0 &&
                          pendingChangeRows.length === 0 &&
                          !(
                            isNew &&
                            orderType === 'DINE_IN' &&
                            selectedTable?.defaultPriceVnd &&
                            !timeRemoved
                          ) &&
                          !timeRestoringDraft ? (
                          <Empty
                            image={Empty.PRESENTED_IMAGE_SIMPLE}
                            description="Chưa có mặt hàng"
                          />
                        ) : (
                          <div className="staff-compact-order-list">
                            {committedDisplayItems.map((item) => {
                              const catalogProd = catalogById.get(item.productId);
                              const catalogVariant = catalogProd?.variants.find(
                                (v) => v.id === item.variantId,
                              );
                              const effectiveMediaId =
                                catalogVariant?.mediaId ||
                                (item as any).mediaId ||
                                (catalogProd?.avatarType === 'IMAGE' ? catalogProd.mediaId : null);

                              return (
                                <SwipeableOrderItemRow
                                  key={item.id}
                                  dataVariantId={item.variantId ?? item.productId}
                                  className={
                                    recentlyAddedLineKey === (item.variantId ?? item.productId)
                                      ? 'staff-order-line--just-added'
                                      : ''
                                  }
                                  locked={Boolean(item.promotionGift)}
                                  onClick={() => {
                                    if (item.promotionGift) return;
                                    const isDraftLine = draftLines.some((l) => l.id === item.id);
                                    setEditingItem({
                                      source: isDraftLine ? 'DRAFT' : 'SAVED',
                                      id: item.id,
                                      productId: item.productId,
                                      variantId: item.variantId,
                                      productType: item.productType,
                                      productName: item.productName,
                                      variantName: item.variantName,
                                      unitName: item.unitName,
                                      unitPriceVnd: item.unitPriceVnd,
                                      quantityMilli: item.quantityMilli,
                                      note: item.note ?? '',
                                      grossLineTotalVnd: item.grossLineTotalVnd,
                                      discountAmountVnd: item.discountAmountVnd,
                                      discountType: item.discountType,
                                      discountInputValue: item.discountInputValue,
                                      discountReason: item.discountReason,
                                      netLineTotalVnd: item.netLineTotalVnd,
                                    });
                                  }}
                                  onDelete={() => {
                                    if (item.promotionGift) return;
                                    const isDraftLine = draftLines.some((l) => l.id === item.id);
                                    if (isNew || isDraftLine) {
                                      setDraftLines((lines) =>
                                        lines.filter((line) => line.id !== item.id),
                                      );
                                    } else {
                                      setDeleteItemTarget({
                                        id: item.id,
                                        name: item.productName,
                                        source: 'SAVED',
                                      });
                                      setDeleteItemReason('');
                                      setDeleteItemModalOpen(true);
                                    }
                                  }}
                                >
                                  <div
                                    className={`staff-compact-order-thumb ${effectiveMediaId ? 'has-image' : 'has-color'}`}
                                    style={{
                                      background: effectiveMediaId
                                        ? undefined
                                        : catalogProd?.avatarColor || '#0975f7',
                                    }}
                                  >
                                    {effectiveMediaId ? (
                                      <img
                                        src={posThumbnailUrl(effectiveMediaId)}
                                        alt=""
                                        loading="lazy"
                                        decoding="async"
                                      />
                                    ) : (
                                      getProductInitials(item.productName)
                                    )}
                                  </div>
                                  <span className="staff-order-quantity">
                                    {formatItemQuantity(
                                      item.productType,
                                      item.quantityMilli,
                                      item.unitName,
                                    )}
                                  </span>
                                  <span className="staff-order-item-name">
                                    <strong>{item.productName}</strong>
                                    {isCustomVariantName(item.variantName) ? (
                                      <small>{item.variantName}</small>
                                    ) : null}
                                    {item.note ? <small>Ghi chú: {item.note}</small> : null}
                                    {item.promotionGift ? (
                                      <Tag color="success">Quà tặng</Tag>
                                    ) : null}
                                    <ItemDiscountDetail
                                      amount={item.discountAmountVnd}
                                      reason={item.discountReason}
                                      promotionGift={item.promotionGift}
                                    />
                                  </span>
                                  <div className="staff-order-item-price-col">
                                    <b>{formatMoney(item.netLineTotalVnd)}</b>
                                    {item.quantityMilli !== 1000 || item.discountAmountVnd > 0 ? (
                                      <small className="staff-order-item-unit-price">
                                        {formatMoney(item.unitPriceVnd)}
                                        {item.unitName ? `/${item.unitName}` : ''}
                                      </small>
                                    ) : null}
                                  </div>
                                </SwipeableOrderItemRow>
                              );
                            })}
                          </div>
                        )}
                      </>
                    ) : null}
                  </div>
                ) : cartTab === 'CUSTOMER' && canAttachCustomer ? (
                  <div className="staff-cart-tab-content staff-customer-tab">
                    <PosCustomerSelector
                      customerId={customerId}
                      csrfToken={csrf}
                      allowCreate={canCreateCustomer}
                      onSelect={saveCustomerInfo}
                    />
                  </div>
                ) : (
                  <div className="staff-cart-tab-content staff-actions-tab">
                    <div className="staff-order-info-section">
                      <Typography.Title level={5} style={{ marginBottom: 12 }}>
                        Thông tin đơn hàng
                      </Typography.Title>
                      <div className="staff-order-info-grid">
                        <div className="staff-order-info-item">
                          <span className="staff-order-info-label">
                            <ClockCircleOutlined /> Thời gian tạo đơn
                          </span>
                          <strong className="staff-order-info-value">
                            {isNew ? 'Chưa tạo' : formatDateTime(quote.data?.order.openedAt ?? 0)}
                          </strong>
                        </div>
                        <div className="staff-order-info-item">
                          <span className="staff-order-info-label">
                            <UserOutlined /> Người tạo đơn
                          </span>
                          <strong className="staff-order-info-value">
                            {isNew
                              ? (auth.actor?.displayName ?? 'Nhân viên')
                              : (quote.data?.order.openedByName ??
                                auth.actor?.displayName ??
                                'Nhân viên')}
                          </strong>
                        </div>
                        <div className="staff-order-info-item">
                          <span className="staff-order-info-label">
                            <ShopOutlined /> Loại đơn
                          </span>
                          <strong className="staff-order-info-value">
                            {orderType === 'DINE_IN'
                              ? `Tại chỗ · ${quote.data?.order.tableName ?? selectedTable?.name ?? 'Chưa chọn bàn'}`
                              : 'Mang về'}
                          </strong>
                        </div>
                        <div className="staff-order-info-item">
                          <span className="staff-order-info-label">
                            <FileTextOutlined /> Mã đơn
                          </span>
                          <strong
                            className="staff-order-info-value"
                            style={{
                              color: 'var(--pos-primary, #0975f7)',
                              fontFamily: 'monospace',
                            }}
                          >
                            {isNew
                              ? 'Sinh khi lưu'
                              : quote.data?.order.displayCode ||
                                (orderId ? `D-${orderId.slice(0, 8).toUpperCase()}` : '—')}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="staff-order-action-buttons">
                      <Typography.Title level={5} style={{ marginBottom: 12 }}>
                        Thao tác khác
                      </Typography.Title>
                      <div className="staff-action-buttons-group">
                        {(quote.data?.order.tableId || selectedTable?.id || preselectedTableId) && (
                          <Button
                            icon={<QrcodeOutlined />}
                            loading={tableQrLoading}
                            onClick={() => void handleOpenTableQrModal()}
                            className="staff-action-qr-btn"
                            style={{
                              borderColor: 'var(--pos-primary, #0975f7)',
                              color: 'var(--pos-primary, #0975f7)',
                              fontWeight: 600,
                            }}
                          >
                            Mã QR bàn
                          </Button>
                        )}
                        {!isNew ? (
                          <>
                            {canPrintProvisional ? (
                              <Button
                                icon={<PrinterOutlined />}
                                loading={printingProvisional}
                                disabled={
                                  printingProvisional ||
                                  printSettings.data?.allowProvisionalPrint === false
                                }
                                onClick={() => void printProvisionalReceipt()}
                                className="staff-action-provisional-btn"
                              >
                                In tạm tính
                              </Button>
                            ) : null}
                            {canPrintProvisional ? (
                              <Button
                                icon={<FileTextOutlined />}
                                disabled={printSettings.data?.allowProvisionalPrint === false}
                                onClick={() => setProvisionalBillOpen(true)}
                                className="staff-action-preview-btn"
                              >
                                Xem tạm tính
                              </Button>
                            ) : null}
                            {canTransferTable && quote.data?.order.orderType === 'DINE_IN' ? (
                              <Button
                                icon={<SwapOutlined />}
                                onClick={() => setTransferOpen(true)}
                                className="staff-action-transfer-btn"
                              >
                                Chuyển bàn
                              </Button>
                            ) : null}
                            {canCancelOrder ? (
                              <Button
                                danger
                                icon={<StopOutlined />}
                                onClick={() => {
                                  setCancelOpen(true);
                                }}
                                className="staff-action-cancel-btn"
                              >
                                Hủy đơn hàng
                              </Button>
                            ) : null}
                          </>
                        ) : (
                          <Alert
                            type="info"
                            showIcon
                            className="staff-action-alert"
                            description="In tạm tính, Chuyển bàn và Hủy đơn sẽ khả dụng sau khi lưu đơn."
                          />
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
              <div className="staff-cart-billing">
                {cartTab === 'DETAILS' ? (
                  <button
                    type="button"
                    className="staff-cart-note"
                    onClick={() => setOrderNoteOpen(true)}
                  >
                    <span>
                      <strong>Ghi chú đơn hàng</strong>
                      {orderNote ? <small>{orderNote}</small> : null}
                    </span>
                    <EditOutlined />
                  </button>
                ) : null}
                <div className="staff-cart-summary">
                  <Typography.Title level={4}>Tổng tiền</Typography.Title>
                  <div>
                    <span>Tổng tiền hàng ({regularProductCount} món)</span>
                    <b>{formatMoney(regularProductGross)}</b>
                  </div>
                  {totalTimeGross > 0 ? (
                    <div>
                      <span>Tiền giờ</span>
                      <b>{formatMoney(totalTimeGross)}</b>
                    </div>
                  ) : null}
                  {combinedItemManualDiscountTotal > 0 ? (
                    <div>
                      <span>Giảm giá món</span>
                      <b className="staff-cart-discount-amount">
                        -{formatMoney(combinedItemManualDiscountTotal)}
                      </b>
                    </div>
                  ) : null}
                  {canApplyPromotion ? (
                    <>
                      <div
                        className="staff-promotion-trigger"
                        onClick={() => void openPromotionPicker()}
                      >
                        <span>
                          Khuyến mãi <EditOutlined />
                        </span>
                        <span className="staff-cart-discount-amount">
                          {totalDiscount > 0 ? `-${formatMoney(totalDiscount)}` : '0đ'}
                        </span>
                      </div>
                      {appliedPromotions.length > 0 ? (
                        <div
                          className="staff-applied-promotions-box"
                          onClick={() => void openPromotionPicker()}
                        >
                          {appliedPromotions.map((promotion) => (
                            <div key={promotion.id} className="staff-applied-promotion-row-item">
                              <span className="staff-applied-promotion-name">{promotion.name}</span>
                              <span className="staff-applied-promotion-amount">
                                {promotionBenefitCopy(promotion)}
                              </span>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </>
                  ) : null}
                  <div className="staff-cart-total">
                    <span>Khách phải trả</span>
                    <b>{formatMoney(displayedTotal)}</b>
                  </div>
                </div>
              </div>
              <div className="staff-cart-actions">
                {isPaymentPending ? (
                  <>
                    <Button
                      size="large"
                      icon={<PlayCircleOutlined />}
                      loading={resuming}
                      onClick={() => setResumeModalOpen(true)}
                      className="staff-payment-resume-btn"
                    >
                      Tiếp tục chơi
                    </Button>
                    <Button
                      type="primary"
                      size="large"
                      onClick={() => {
                        navigateToPayment(quote.data!.order.id);
                      }}
                    >
                      Tiếp tục thanh toán
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="large"
                      disabled={
                        isNew
                          ? orderType === 'TAKEAWAY' && draftLines.length === 0
                          : !hasUnsavedChanges
                      }
                      loading={saving}
                      onClick={isNew ? saveOrder : () => void saveAdditionalItems(false)}
                      className={`staff-order-desktop-save-btn${emphasizeSaveButton ? ' is-attention' : ''}`}
                    >
                      Lưu đơn
                    </Button>
                    <Button
                      type="primary"
                      size="large"
                      disabled={
                        isNew
                          ? orderType === 'TAKEAWAY' && draftLines.length === 0
                          : displayedItems.length === 0 && !quote.data?.time
                      }
                      loading={saving || stoppingTime}
                      onClick={() => {
                        void beginCheckout();
                      }}
                    >
                      Thanh toán
                    </Button>
                  </>
                )}
              </div>
            </aside>
          </div>
        </>
      )}
      <Modal
        open={Boolean(variantProduct)}
        title={null}
        footer={null}
        closeIcon={null}
        centered
        width={420}
        wrapClassName="staff-variant-modal-wrap"
        className="staff-variant-modal"
        onCancel={() => setVariantProduct(null)}
      >
        {variantProduct
          ? (() => {
              const totalVariantCount = variantProduct.variants.reduce((sum, v) => {
                return sum + effectiveVariantQuantityMilli(variantProduct.productId, v.id) / 1000;
              }, 0);
              const totalVariantPrice = variantProduct.variants.reduce((sum, v) => {
                const qty = effectiveVariantQuantityMilli(variantProduct.productId, v.id) / 1000;
                return sum + (v.salePriceVnd ? qty * v.salePriceVnd : 0);
              }, 0);

              return (
                <div className="staff-variant-modal__content">
                  <div className="staff-variant-modal__header">
                    <div className="staff-variant-modal__product-header">
                      {!isMobile ? (
                        <div
                          className={`staff-variant-modal__product-visual ${variantProduct.avatarType === 'IMAGE' && variantProduct.mediaId ? 'has-image' : 'has-color'}`}
                          style={{
                            background:
                              variantProduct.avatarType === 'IMAGE' && variantProduct.mediaId
                                ? undefined
                                : variantProduct.avatarColor || '#0975f7',
                          }}
                        >
                          {variantProduct.isPopular ? (
                            <span
                              className="staff-product-compact-row__hot-icon"
                              title="Bán chạy gần đây"
                              aria-label="Bán chạy gần đây"
                            >
                              <FireFilled aria-hidden="true" />
                            </span>
                          ) : null}
                          {variantProduct.avatarType === 'IMAGE' && variantProduct.mediaId ? (
                            <img
                              src={posThumbnailUrl(variantProduct.mediaId)}
                              alt=""
                              loading="eager"
                              decoding="async"
                            />
                          ) : (
                            getProductInitials(variantProduct.productName)
                          )}
                        </div>
                      ) : null}

                      <div className="staff-variant-modal__title-group">
                        <h3 className="staff-variant-modal__product-name">
                          {variantProduct.productName}
                        </h3>
                        <div className="staff-variant-modal__eyebrow">
                          <span className="staff-variant-modal__eyebrow-tag">Chọn phiên bản</span>
                          <span className="staff-variant-modal__count-dot">·</span>
                          <span className="staff-variant-modal__count-tag">
                            {variantProduct.variants.length} phiên bản
                          </span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="staff-variant-modal__close-btn"
                      onClick={() => setVariantProduct(null)}
                      aria-label="Đóng popup chọn phiên bản"
                    >
                      <CloseOutlined />
                    </button>
                  </div>

                  <div className="staff-variant-modal__body">
                    {variantProduct.variants.map((variant) => {
                      const quantityMilli = effectiveVariantQuantityMilli(
                        variantProduct.productId,
                        variant.id,
                      );
                      const effectiveCount = quantityMilli / 1000;
                      const wasCommitted = (quote.data?.items ?? []).some(
                        (item) =>
                          !item.promotionGift &&
                          item.productId === variantProduct.productId &&
                          item.variantId === variant.id,
                      );
                      const isWeight = variantProduct.productType === 'WEIGHT';
                      const isPromptPrice =
                        variant.promptPrice === 1 || variant.salePriceVnd === null;
                      const effectiveVariantMediaId =
                        variant.mediaId ||
                        (!isMobile && variantProduct.avatarType === 'IMAGE'
                          ? variantProduct.mediaId
                          : null);

                      return (
                        <div
                          key={variant.id}
                          className={`staff-product-compact-row staff-variant-modal__row${effectiveCount > 0 ? ' is-selected' : ''}`}
                        >
                          <button
                            type="button"
                            className="staff-product-compact-row__main"
                            onClick={(event) =>
                              incrementVariantFromPicker(variantProduct, variant, event)
                            }
                            aria-label={`Chọn ${variant.name}`}
                          >
                            <div
                              className={`staff-product-compact-row__visual ${effectiveVariantMediaId ? 'has-image' : 'has-color'}`}
                              style={{
                                background: effectiveVariantMediaId
                                  ? undefined
                                  : variantProduct.avatarColor || '#0975f7',
                              }}
                            >
                              {effectiveVariantMediaId ? (
                                <img
                                  src={posThumbnailUrl(effectiveVariantMediaId)}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                />
                              ) : (
                                getProductInitials(variant.name)
                              )}
                            </div>

                            <div className="staff-product-compact-row__info">
                              <strong className="staff-product-compact-row__name">
                                {variant.name}
                              </strong>
                              <div className="staff-product-compact-row__meta">
                                {!wasCommitted && effectiveCount > 0 ? (
                                  <span className="staff-product-compact-row__new-badge">
                                    Mới thêm
                                  </span>
                                ) : wasCommitted && effectiveCount > 0 ? (
                                  <span className="staff-product-compact-row__variant-badge">
                                    Đã trong đơn
                                  </span>
                                ) : null}
                                {variantProduct.unitName ? (
                                  <span className="staff-product-compact-row__unit">
                                    {variantProduct.unitName}
                                  </span>
                                ) : null}
                              </div>
                              <b className="staff-product-compact-row__price">
                                {variant.salePriceVnd === null
                                  ? 'Nhập giá'
                                  : `${formatMoney(variant.salePriceVnd)}${isWeight ? `/${getWeightUnit(variantProduct.unitName)}` : ''}`}
                              </b>
                            </div>
                          </button>

                          <div className="staff-product-compact-row__action">
                            {!isWeight && !isPromptPrice ? (
                              effectiveCount > 0 ? (
                                <div
                                  className="staff-product-compact-stepper"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <button
                                    type="button"
                                    className="staff-product-compact-stepper__btn minus"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      decrementVariant(variantProduct, variant);
                                    }}
                                    aria-label={`Giảm ${variant.name}`}
                                  >
                                    −
                                  </button>
                                  <span
                                    key={effectiveCount}
                                    className="staff-product-compact-stepper__count"
                                  >
                                    {formatDecimal(effectiveCount)}
                                  </span>
                                  <button
                                    type="button"
                                    className="staff-product-compact-stepper__btn plus"
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      incrementVariantFromPicker(variantProduct, variant, event);
                                    }}
                                    aria-label={`Tăng ${variant.name}`}
                                  >
                                    +
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  className="staff-product-compact-add-btn"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    incrementVariantFromPicker(variantProduct, variant, event);
                                  }}
                                  aria-label={`Thêm ${variant.name}`}
                                >
                                  <PlusOutlined />
                                </button>
                              )
                            ) : (
                              <button
                                type="button"
                                className="staff-variant-modal__choose-btn"
                                onClick={(event) => {
                                  event.stopPropagation();
                                  chooseVariant(variantProduct, variant, event);
                                }}
                              >
                                {isPromptPrice ? 'Nhập giá' : 'Chọn'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="staff-variant-modal__footer">
                    <div className="staff-variant-modal__summary">
                      {totalVariantCount > 0 ? (
                        <>
                          <span className="staff-variant-modal__summary-label">Đã chọn</span>
                          <b className="staff-variant-modal__summary-value">
                            {formatDecimal(totalVariantCount)} món
                            {totalVariantPrice > 0 ? ` · ${formatMoney(totalVariantPrice)}` : ''}
                          </b>
                        </>
                      ) : (
                        <span className="staff-variant-modal__summary-hint">
                          Chạm món hoặc + để thêm
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="staff-variant-modal__done-btn"
                      onClick={() => setVariantProduct(null)}
                    >
                      {totalVariantCount > 0 ? 'Xong' : 'Đóng'}
                    </button>
                  </div>
                </div>
              );
            })()
          : null}
      </Modal>
      <StaffPromptPriceModal
        target={promptTarget}
        onCancel={() => setPromptTarget(null)}
        onConfirm={(enteredPrice) => {
          if (!promptTarget) return;
          addDraftVariant(promptTarget.product, promptTarget.variant, enteredPrice);
          setPromptTarget(null);
        }}
      />
      <StaffTablePickerModal
        open={tableModalOpen}
        initialTableId={preselectedTableId}
        tables={tables.data ?? []}
        confirmLoading={saving}
        onCancel={() => setTableModalOpen(false)}
        onConfirm={(table) => {
          if (tableAction === 'SAVE') {
            void saveWithTable(table, false);
          } else if (tableAction === 'CHECKOUT') {
            void saveWithTable(table, true);
          } else {
            setSearchParams(
              (prev) => {
                const next = new URLSearchParams(prev);
                next.set('tableId', table.id);
                next.set('type', 'DINE_IN');
                return next;
              },
              { replace: true },
            );
            forgetDraft();
            setOrderType('DINE_IN');
            setTableModalOpen(false);
          }
        }}
      />
      <Modal
        open={orderNoteOpen}
        title="Ghi chú đơn hàng"
        okText="Lưu ghi chú"
        cancelText="Hủy"
        onOk={saveOrderNote}
        onCancel={() => setOrderNoteOpen(false)}
      >
        <Input.TextArea
          rows={4}
          maxLength={500}
          showCount
          value={orderNote}
          onChange={(event) => setOrderNote(event.target.value)}
        />
      </Modal>
      <StaffItemDetailModal
        item={editingItem}
        catalog={catalog.data ?? []}
        allowDiscount={canApplyItemDiscount}
        allowDelete={
          Boolean(editingItem?.discardOnCancel) ||
          editingItem?.source === 'DRAFT' ||
          canDeleteSavedItems
        }
        onCancel={() => {
          if (editingItem?.discardOnCancel) {
            setDraftLines((lines) => lines.filter((line) => line.id !== editingItem.id));
          }
          setEditingItem(null);
        }}
        onSave={(updated, selectedVariant) => {
          if (!editingItem) return;
          if (editingItem.source === 'DRAFT') {
            setDraftLines((lines) =>
              lines.map((line) => {
                if (line.id !== editingItem.id) return line;
                return {
                  ...line,
                  variant:
                    selectedVariant && selectedVariant.id !== 'default'
                      ? selectedVariant
                      : line.variant,
                  quantityMilli: updated.quantityMilli,
                  note: updated.note.trim() || null,
                  discountType: updated.discountType,
                  discountInputValue: updated.discountInputValue,
                  discountReason: updated.discountReason,
                };
              }),
            );
            setEditingItem(null);
          } else {
            void updateExistingItem({
              id: editingItem.id,
              quantityMilli: updated.quantityMilli,
              variantId:
                selectedVariant && selectedVariant.id !== 'default'
                  ? selectedVariant.id
                  : (updated.variantId ?? null),
              ...(canApplyItemDiscount
                ? {
                    discount:
                      updated.discountType &&
                      updated.discountInputValue !== null &&
                      updated.discountInputValue !== undefined
                        ? {
                            type: updated.discountType,
                            value: updated.discountInputValue,
                            reason: updated.discountReason ?? '',
                          }
                        : null,
                  }
                : {}),
              note: updated.note.trim() || null,
            });
          }
        }}
        onDelete={() => {
          if (!editingItem) return;
          if (editingItem.discardOnCancel || editingItem.source === 'DRAFT') {
            setDraftLines((lines) => lines.filter((line) => line.id !== editingItem.id));
            setEditingItem(null);
            return;
          }
          setDeleteItemTarget({
            id: editingItem.id,
            name: editingItem.productName,
            source: editingItem.source,
          });
          setDeleteItemReason('');
          setDeleteItemModalOpen(true);
          setEditingItem(null);
        }}
      />
      <Modal
        open={timeDetailOpen && (Boolean(quote.data?.time) || timeRestoringDraft)}
        title={
          <div className="staff-time-modal-header">
            <ClockCircleOutlined />
            <span>
              {timeRestoringDraft && !quote.data?.time ? 'Khôi phục tính giờ' : 'Chi tiết tính giờ'}
            </span>
          </div>
        }
        width={640}
        centered
        destroyOnHidden
        className="staff-time-detail-dialog"
        onCancel={() => setTimeDetailOpen(false)}
        footer={
          quote.data?.time ? (
            <div className="staff-time-modal-footer">
              <div className="staff-time-modal-footer__left">
                {canPauseTime && hasConfiguredHourlyPrice ? (
                  quote.data.time.status === 'PAUSED' ? (
                    <Button
                      key="resume"
                      type="primary"
                      style={{ background: '#16a34a', borderColor: '#16a34a' }}
                      icon={<PlayCircleOutlined />}
                      loading={saving}
                      onClick={handleResumeTimeRealtime}
                      className="staff-time-footer-btn"
                    >
                      Mở lại bàn (Tiếp tục giờ)
                    </Button>
                  ) : quote.data.time.status === 'ENDED' || quote.data.time.endedAtMs ? (
                    <Button
                      key="continue"
                      type="primary"
                      style={{ background: '#16a34a', borderColor: '#16a34a' }}
                      icon={<PlayCircleOutlined />}
                      loading={saving}
                      onClick={handleContinueRunningTime}
                      className="staff-time-footer-btn"
                    >
                      Tiếp tục tính giờ (Bỏ dừng)
                    </Button>
                  ) : (
                    <Button
                      key="pause"
                      danger
                      icon={<PauseCircleOutlined />}
                      loading={saving}
                      onClick={handlePauseTimeRealtime}
                      className="staff-time-footer-btn"
                    >
                      Tạm dừng tính giờ
                    </Button>
                  )
                ) : null}
              </div>
              <div className="staff-time-modal-footer__right">
                {canAdjustTime ? (
                  <>
                    <Button
                      key="delete-time"
                      danger
                      icon={<DeleteOutlined />}
                      onClick={() => {
                        setDeleteTimeReason('');
                        setDeleteTimeModalOpen(true);
                      }}
                      className="staff-time-footer-btn staff-time-footer-btn--danger"
                    >
                      Xóa tiền giờ
                    </Button>
                    <Button
                      key="save"
                      type="primary"
                      loading={saving}
                      onClick={saveTimeRange}
                      className="staff-time-footer-btn staff-time-footer-btn--primary"
                    >
                      Lưu thay đổi
                    </Button>
                  </>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="staff-time-modal-footer">
              <div className="staff-time-modal-footer__left">
                <Button
                  key="cancel"
                  onClick={() => setTimeDetailOpen(false)}
                  className="staff-time-footer-btn"
                >
                  Đóng
                </Button>
              </div>
              <div className="staff-time-modal-footer__right">
                <Button
                  key="discard-restore"
                  danger
                  icon={<DeleteOutlined />}
                  onClick={() => {
                    setTimeRestoringDraft(false);
                    setTimeDetailOpen(false);
                  }}
                  className="staff-time-footer-btn staff-time-footer-btn--danger"
                >
                  Hủy khôi phục
                </Button>
                <Button
                  key="save"
                  type="primary"
                  loading={saving}
                  onClick={saveTimeRange}
                  className="staff-time-footer-btn staff-time-footer-btn--primary"
                >
                  Lưu thay đổi
                </Button>
              </div>
            </div>
          )
        }
      >
        {quote.data?.time ? (
          <div className="staff-time-detail-modal">
            {/* Phân đoạn chuyển bàn nếu có */}
            {quote.data.time.tableSegments && quote.data.time.tableSegments.length > 1 ? (
              <section className="staff-time-detail-card staff-time-detail-card--segments">
                <Typography.Title level={5} className="staff-time-card-title">
                  <SwapOutlined /> Lịch sử chuyển bàn
                </Typography.Title>
                <div className="staff-time-segments-list">
                  {quote.data.time.tableSegments.map((tSeg, index) => (
                    <div
                      key={`${tSeg.tableId}-${tSeg.startedAtMs}-${index}`}
                      className="staff-time-segment-row"
                    >
                      <div className="staff-time-segment-info">
                        <div className="staff-time-segment-name-wrap">
                          <strong className="staff-time-segment-name">{tSeg.tableName}</strong>
                          <span className="staff-time-segment-rate-pill">
                            {formatMoney(tSeg.pricingConfig.basePriceVnd)}/giờ
                          </span>
                        </div>
                        <div className="staff-time-segment-timing">
                          <span>
                            {formatClock(tSeg.startedAtMs)}–
                            {tSeg.endedAtMs ? formatClock(tSeg.endedAtMs) : 'Hiện tại'}
                          </span>
                          <span className="staff-time-segment-dot">•</span>
                          <span>{formatElapsed(tSeg.elapsedSeconds)}</span>
                        </div>
                      </div>
                      <b className="staff-time-segment-amount">
                        {formatMoney(tSeg.amountAfterRoundingVnd)}
                      </b>
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            {/* Thời gian sử dụng */}
            <section className="staff-time-detail-card">
              <Typography.Title level={5} className="staff-time-card-title">
                Thời gian sử dụng
              </Typography.Title>
              <div className="staff-time-range-fields">
                <div className="staff-time-field">
                  <div className="staff-time-field__header">
                    <span className="staff-time-field__label">Giờ vào</span>
                    <button
                      type="button"
                      className="staff-time-now-btn"
                      onClick={() =>
                        setTimeRangeDraft((prev) => ({
                          ...prev,
                          startedAt: dayjs(),
                        }))
                      }
                      disabled={!canAdjustTime}
                    >
                      Lấy giờ hiện tại
                    </button>
                  </div>
                  <StaffDateTimeInput
                    idPrefix="staff-time-started-at"
                    value={timeRangeDraft.startedAt}
                    onChange={(val) => setTimeRangeDraft((prev) => ({ ...prev, startedAt: val }))}
                    disabled={!canAdjustTime}
                  />
                </div>
                <div className="staff-time-field">
                  <div className="staff-time-field__header">
                    <span className="staff-time-field__label">Giờ ra</span>
                    <button
                      type="button"
                      className="staff-time-now-btn"
                      onClick={() =>
                        setTimeRangeDraft((prev) => ({
                          ...prev,
                          endedAt: dayjs(),
                        }))
                      }
                      disabled={!canAdjustTime}
                    >
                      Lấy giờ hiện tại
                    </button>
                  </div>
                  <StaffDateTimeInput
                    idPrefix="staff-time-ended-at"
                    value={timeRangeDraft.endedAt}
                    onChange={(val) => setTimeRangeDraft((prev) => ({ ...prev, endedAt: val }))}
                    disabled={!canAdjustTime}
                    allowClear
                    placeholderDate="Hiện tại"
                    placeholderTime="--:--"
                  />
                  {timeRangeDraft.startedAt &&
                  timeRangeDraft.endedAt &&
                  timeRangeDraft.endedAt.valueOf() <= timeRangeDraft.startedAt.valueOf() ? (
                    <small
                      className="staff-time-field__hint"
                      style={{ color: '#ef4444', fontWeight: 600 }}
                    >
                      ⚠️ Giờ ra phải sau giờ vào.
                    </small>
                  ) : (
                    <small className="staff-time-field__hint">
                      Điền giờ ra và bấm Lưu thay đổi để chốt/dừng giờ. Để trống để tính đến hiện
                      tại.
                    </small>
                  )}
                </div>
              </div>
              <div className="staff-time-detail-row staff-time-detail-row--highlight">
                <span>Tổng thời gian tính tiền</span>
                <b>{draftElapsedText}</b>
              </div>
            </section>

            {/* Bảng giá áp dụng */}
            <section className="staff-time-detail-card">
              <Typography.Title level={5} className="staff-time-card-title">
                Bảng giá áp dụng
              </Typography.Title>
              <div className="staff-time-rates-list">
                {quote.data.time.pricingConfig?.firstPeriod?.enabled ? (
                  <div className="staff-time-detail-row">
                    <span>
                      <strong>Giá đầu tiên</strong>
                      <small>
                        {formatElapsed(
                          quote.data.time.pricingConfig.firstPeriod.durationSeconds ?? 0,
                        )}{' '}
                        đầu
                      </small>
                    </span>
                    <b>
                      {formatPriceRate(
                        quote.data.time.pricingConfig.firstPeriod.priceVnd ?? 0,
                        quote.data.time.pricingConfig.firstPeriod.durationSeconds ?? 3600,
                      )}
                    </b>
                  </div>
                ) : null}
                {quote.data.time.pricingConfig?.specialWindows?.map((window) => (
                  <div key={window.id} className="staff-time-detail-row">
                    <span>
                      <strong>{window.name}</strong>
                      <small>
                        {formatMinuteOfDay(window.startMinute)}–
                        {formatMinuteOfDay(window.endMinute)} ·{' '}
                        {formatWeekdays(window.weekdaysMask)}
                      </small>
                    </span>
                    <b>
                      {formatPriceRate(
                        window.priceVnd,
                        quote.data?.time?.pricingConfig?.baseDurationSeconds ?? 3600,
                      )}
                    </b>
                  </div>
                ))}
                {quote.data.time.pricingConfig ? (
                  <div className="staff-time-detail-row">
                    <span>
                      <strong>Giá thường</strong>
                      <small>
                        {quote.data.time.pricingConfig.calculationMode === 'ACTUAL_TIME'
                          ? 'Tính theo thời gian thực'
                          : 'Tính tròn theo block'}
                      </small>
                    </span>
                    <b>
                      {formatPriceRate(
                        quote.data.time.pricingConfig.basePriceVnd,
                        quote.data.time.pricingConfig.baseDurationSeconds,
                      )}
                    </b>
                  </div>
                ) : null}
              </div>
            </section>

            {/* Thành tiền tạm tính */}
            <section className="staff-time-detail-card staff-time-detail-card--totals">
              <Typography.Title level={5} className="staff-time-card-title">
                Thành tiền tạm tính
              </Typography.Title>
              <div className="staff-time-rates-list">
                {(quote.data.time.segments ?? []).map((segment, index) => (
                  <div
                    key={`${segment.type}-${segment.startedAtMs}-${index}`}
                    className="staff-time-detail-row"
                  >
                    <span>
                      <strong>{segment.name}</strong>
                      <small>
                        {formatClock(segment.startedAtMs)}–{formatClock(segment.endedAtMs)} ·{' '}
                        {formatElapsed(segment.elapsedSeconds)}
                      </small>
                    </span>
                    <b>{formatMoney(segment.amountBeforeRoundingVnd)}</b>
                  </div>
                ))}
              </div>
              <div className="staff-time-detail-row staff-time-detail-row--total">
                <span>Tổng tiền giờ</span>
                <b>{formatMoney(quote.data.time.amountAfterRoundingVnd)}</b>
              </div>
            </section>
          </div>
        ) : timeRestoringDraft ? (
          <div className="staff-time-detail-modal">
            <section className="staff-time-detail-card">
              <Typography.Title level={5} className="staff-time-card-title">
                Thời gian sử dụng
              </Typography.Title>
              <div className="staff-time-range-fields">
                <div className="staff-time-field">
                  <div className="staff-time-field__header">
                    <span className="staff-time-field__label">Giờ vào</span>
                    <button
                      type="button"
                      className="staff-time-now-btn"
                      onClick={() =>
                        setTimeRangeDraft((prev) => ({
                          ...prev,
                          startedAt: dayjs(),
                        }))
                      }
                    >
                      Lấy giờ hiện tại
                    </button>
                  </div>
                  <StaffDateTimeInput
                    idPrefix="staff-time-restore-started-at"
                    value={timeRangeDraft.startedAt}
                    onChange={(val) => setTimeRangeDraft((prev) => ({ ...prev, startedAt: val }))}
                  />
                  <small className="staff-time-field__hint">
                    Chọn thời điểm bắt đầu tính giờ cho bàn/phòng.
                  </small>
                </div>
                <div className="staff-time-field">
                  <div className="staff-time-field__header">
                    <span className="staff-time-field__label">Giờ ra</span>
                    <button
                      type="button"
                      className="staff-time-now-btn"
                      onClick={() =>
                        setTimeRangeDraft((prev) => ({
                          ...prev,
                          endedAt: dayjs(),
                        }))
                      }
                    >
                      Lấy giờ hiện tại
                    </button>
                  </div>
                  <StaffDateTimeInput
                    idPrefix="staff-time-restore-ended-at"
                    value={timeRangeDraft.endedAt}
                    onChange={(val) => setTimeRangeDraft((prev) => ({ ...prev, endedAt: val }))}
                    allowClear
                    placeholderDate="Hiện tại"
                    placeholderTime="--:--"
                  />
                  {timeRangeDraft.startedAt &&
                  timeRangeDraft.endedAt &&
                  timeRangeDraft.endedAt.valueOf() <= timeRangeDraft.startedAt.valueOf() ? (
                    <small
                      className="staff-time-field__hint"
                      style={{ color: '#ef4444', fontWeight: 600 }}
                    >
                      ⚠️ Giờ ra phải sau giờ vào.
                    </small>
                  ) : (
                    <small className="staff-time-field__hint">
                      Điền giờ ra nếu khách đã kết thúc. Để trống nếu bàn vẫn đang tiếp tục chơi.
                    </small>
                  )}
                </div>
              </div>
              <div className="staff-time-detail-row staff-time-detail-row--highlight">
                <span>Tổng thời gian tính tiền (Dự kiến)</span>
                <b>{draftElapsedText}</b>
              </div>
            </section>
          </div>
        ) : null}
      </Modal>
      <StaffTableTransferModal
        open={transferOpen}
        currentTable={tables.data?.find((item) => item.id === quote.data?.order.tableId) ?? null}
        currentQuote={quote.data ?? null}
        tables={tables.data ?? []}
        confirmLoading={saving}
        onCancel={() => setTransferOpen(false)}
        onConfirm={(table) => transferTo(table)}
      />
      <Modal
        open={provisionalBillOpen && Boolean(quote.data)}
        title={
          <div className="staff-provisional-modal-header">
            <FileTextOutlined />
            <span>Xem trước phiếu tạm tính · {quote.data?.order.tableName || 'Đơn mang về'}</span>
          </div>
        }
        width={540}
        centered
        className="pos-receipt-preview-modal staff-provisional-modal"
        onCancel={() => setProvisionalBillOpen(false)}
        footer={[
          <Button
            key="print"
            icon={<PrinterOutlined />}
            loading={printingProvisional || printSettings.isLoading}
            disabled={
              printingProvisional ||
              printSettings.isLoading ||
              printSettings.data?.allowProvisionalPrint === false
            }
            onClick={() => void printProvisionalReceipt()}
          >
            In tạm tính
          </Button>,
          <Button key="close" type="primary" onClick={() => setProvisionalBillOpen(false)}>
            Đóng
          </Button>,
        ]}
      >
        {provisionalBillOpen && quote.data ? (
          <div className="staff-provisional-bill-content">
            <Suspense fallback={<Skeleton active title={false} paragraph={{ rows: 10 }} />}>
              <ReceiptPreviewPaper
                options={{
                  data: buildPrintDataFromQuote(quote.data, 'PROVISIONAL'),
                  printSettings: printSettings.data,
                  storeInfo: {
                    storeName: staffContext.data?.storeName ?? null,
                    phone: staffContext.data?.storePhone ?? null,
                    address: staffContext.data?.storeAddress ?? null,
                    bankName: staffContext.data?.bankName ?? null,
                    bankAccountNumber: staffContext.data?.bankAccountNumber ?? null,
                    bankAccountName: staffContext.data?.bankAccountName ?? null,
                  },
                }}
              />
            </Suspense>
          </div>
        ) : null}
      </Modal>
      <Modal
        open={deleteItemModalOpen && Boolean(deleteItemTarget)}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#ff4d4f' }}>
            <DeleteOutlined />
            <span>Xác nhận xóa mặt hàng</span>
          </div>
        }
        okText="Xác nhận xóa"
        okButtonProps={{ danger: true, disabled: !deleteItemReason.trim() }}
        confirmLoading={deletingItem}
        cancelText="Hủy"
        onOk={() => void handleDeleteItemConfirm()}
        onCancel={() => {
          if (deletingItem) return;
          setDeleteItemModalOpen(false);
          setDeleteItemTarget(null);
          setDeleteItemReason('');
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 6 }}>
          <div>
            Bạn có chắc chắn muốn xóa mặt hàng <strong>{deleteItemTarget?.name}</strong> khỏi đơn?
          </div>
          <div>
            <label
              htmlFor="delete-item-reason"
              style={{ fontWeight: 600, display: 'block', marginBottom: 6 }}
            >
              Lý do xóa <span style={{ color: '#ff4d4f' }}>(*)</span>
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {['Khách đổi ý', 'Nhập nhầm món', 'Hết hàng / Hỏng', 'Khác'].map((tag) => (
                <Button
                  key={tag}
                  size="small"
                  onClick={() => setDeleteItemReason(tag)}
                  style={{
                    borderRadius: 12,
                    fontSize: 12,
                    background: deleteItemReason === tag ? 'var(--skin-100, #e6f4ff)' : undefined,
                    borderColor:
                      deleteItemReason === tag ? 'var(--pos-primary, #1677ff)' : undefined,
                  }}
                >
                  {tag}
                </Button>
              ))}
            </div>
            <Input.TextArea
              id="delete-item-reason"
              rows={3}
              maxLength={500}
              placeholder="Nhập lý do xóa mặt hàng..."
              value={deleteItemReason}
              onChange={(e) => setDeleteItemReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={deleteTimeModalOpen}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#ff4d4f' }}>
            <DeleteOutlined />
            <span>Xác nhận xóa tiền giờ bàn</span>
          </div>
        }
        okText="Xác nhận xóa"
        okButtonProps={{ danger: true, disabled: !deleteTimeReason.trim() }}
        confirmLoading={deletingTime}
        cancelText="Hủy"
        onOk={() => void handleDeleteTimeConfirm()}
        onCancel={() => {
          if (deletingTime) return;
          setDeleteTimeModalOpen(false);
          setDeleteTimeReason('');
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 6 }}>
          <Alert
            type="warning"
            showIcon
            description="Sau khi xóa, đơn hàng này sẽ không bị tính tiền giờ mặc định của bàn nữa."
          />
          <div>
            <label
              htmlFor="delete-time-reason"
              style={{ fontWeight: 600, display: 'block', marginBottom: 6 }}
            >
              Lý do xóa tiền giờ <span style={{ color: '#ff4d4f' }}>(*)</span>
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {[
                'Miễn phí tiền giờ',
                'Bàn đặt trước không tính giờ',
                'Khách quen / Khuyến mãi',
                'Nhập nhầm bàn',
                'Khác',
              ].map((tag) => (
                <Button
                  key={tag}
                  size="small"
                  onClick={() => setDeleteTimeReason(tag)}
                  style={{
                    borderRadius: 12,
                    fontSize: 12,
                    background: deleteTimeReason === tag ? 'var(--skin-100, #e6f4ff)' : undefined,
                    borderColor:
                      deleteTimeReason === tag ? 'var(--pos-primary, #1677ff)' : undefined,
                  }}
                >
                  {tag}
                </Button>
              ))}
            </div>
            <Input.TextArea
              id="delete-time-reason"
              rows={3}
              maxLength={500}
              placeholder="Nhập lý do xóa tiền giờ của bàn..."
              value={deleteTimeReason}
              onChange={(e) => setDeleteTimeReason(e.target.value)}
            />
          </div>
        </div>
      </Modal>

      <Modal
        open={cancelOpen}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#ff4d4f' }}>
            <CloseCircleOutlined />
            <span>Hủy đơn hàng</span>
          </div>
        }
        okText="Xác nhận hủy"
        confirmLoading={cancellingOrder}
        okButtonProps={{
          danger: true,
          disabled: !cancelReason.trim() || cancellingOrder,
          loading: cancellingOrder,
        }}
        cancelButtonProps={{ disabled: cancellingOrder }}
        cancelText="Quay lại"
        onOk={() => void cancelOrder()}
        onCancel={() => {
          if (!cancellingOrder) {
            setCancelOpen(false);
          }
        }}
        closable={!cancellingOrder}
        maskClosable={!cancellingOrder}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 6 }}>
          <Alert
            type="error"
            showIcon
            description="Toàn bộ món đã chọn sẽ bị hủy và bàn sẽ được giải phóng."
          />
          <div>
            <label
              htmlFor="cancel-order-reason"
              style={{ fontWeight: 600, display: 'block', marginBottom: 6 }}
            >
              Lý do hủy đơn <span style={{ color: '#ff4d4f' }}>(*)</span>
            </label>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 8 }}>
              {['Khách không dùng nữa', 'Bàn mở nhầm', 'Khách đổi bàn', 'Khác'].map((tag) => (
                <Button
                  key={tag}
                  size="small"
                  disabled={cancellingOrder}
                  onClick={() => setCancelReason(tag)}
                  style={{
                    borderRadius: 12,
                    fontSize: 12,
                    background: cancelReason === tag ? 'var(--skin-100, #e6f4ff)' : undefined,
                    borderColor: cancelReason === tag ? 'var(--pos-primary, #1677ff)' : undefined,
                  }}
                >
                  {tag}
                </Button>
              ))}
            </div>
            <Input.TextArea
              id="cancel-order-reason"
              rows={3}
              maxLength={500}
              placeholder="Nhập lý do hủy đơn..."
              value={cancelReason}
              disabled={cancellingOrder}
              onChange={(event) => setCancelReason(event.target.value)}
            />
          </div>
        </div>
      </Modal>
      <Modal
        open={discardModalOpen}
        footer={null}
        closable={false}
        centered
        width={360}
        className="staff-confirm-discard-modal"
        onCancel={() => setDiscardModalOpen(false)}
      >
        <div className="staff-confirm-discard-content">
          <Typography.Title level={4} className="staff-confirm-discard-title">
            Dừng thêm sản phẩm
          </Typography.Title>
          <p className="staff-confirm-discard-desc">
            Hành động này sẽ xoá các sản phẩm bạn vừa chọn và không thể hoàn tác.
          </p>
          <div className="staff-confirm-discard-actions">
            <button
              type="button"
              className="staff-confirm-discard-btn staff-confirm-discard-btn--cancel"
              onClick={() => setDiscardModalOpen(false)}
            >
              Hủy
            </button>
            <button
              type="button"
              className="staff-confirm-discard-btn staff-confirm-discard-btn--confirm"
              onClick={() => {
                setDiscardModalOpen(false);
                clearOrderDraft();
                if (orderType === 'TAKEAWAY' || quote.data?.order.orderType === 'TAKEAWAY') {
                  navigate('/pos/areas?tab=takeaway', { state: { selectedArea: '__TAKEAWAY__' } });
                } else {
                  navigate('/pos/areas');
                }
              }}
            >
              Xác nhận
            </button>
          </div>
        </div>
      </Modal>
      <Modal
        open={resumeModalOpen}
        title="Tiếp tục tính giờ?"
        okText="Tiếp tục chơi"
        cancelText="Hủy"
        okButtonProps={{ loading: resuming }}
        onCancel={() => !resuming && setResumeModalOpen(false)}
        onOk={() => void handleResumeCheckout()}
      >
        <div
          className="staff-confirm-resume-body"
          style={{ display: 'grid', gap: 10, paddingTop: 6 }}
        >
          <p style={{ margin: 0 }}>
            Bàn đã dừng tính giờ lúc{' '}
            <strong>
              {quote.data?.time?.endedAtMs ? formatClock(quote.data.time.endedAtMs) : 'trước đó'}
            </strong>
            .
          </p>
        </div>
      </Modal>
      <Modal
        open={mobileActionsOpen}
        title="Thao tác khác"
        footer={null}
        onCancel={() => setMobileActionsOpen(false)}
        className="staff-mobile-actions-modal"
        width={420}
      >
        <div className="staff-mobile-actions-body">
          <div className="staff-mobile-actions-info-card">
            <div className="staff-mobile-actions-info-row">
              <span>Mã đơn hàng:</span>
              <strong style={{ color: 'var(--pos-primary, #0975f7)', fontFamily: 'monospace' }}>
                {isNew
                  ? 'Chưa tạo'
                  : quote.data?.order.displayCode ||
                    (orderId ? `D-${orderId.slice(0, 8).toUpperCase()}` : '—')}
              </strong>
            </div>
            <div className="staff-mobile-actions-info-row">
              <span>Thời gian tạo:</span>
              <strong>{isNew ? 'Bây giờ' : formatDateTime(quote.data?.order.openedAt ?? 0)}</strong>
            </div>
            <div className="staff-mobile-actions-info-row">
              <span>Thu ngân:</span>
              <strong>
                {isNew
                  ? (auth.actor?.displayName ?? 'Nhân viên')
                  : (quote.data?.order.openedByName ?? auth.actor?.displayName ?? 'Nhân viên')}
              </strong>
            </div>
            <div className="staff-mobile-actions-info-row">
              <span>Bàn / Khu vực:</span>
              <strong>
                {orderType === 'DINE_IN'
                  ? (quote.data?.order.tableName ?? selectedTable?.name ?? 'Chưa chọn bàn')
                  : 'Mang về'}
              </strong>
            </div>
          </div>

          <div className="staff-mobile-actions-buttons">
            {(quote.data?.order.tableId || selectedTable?.id || preselectedTableId) && (
              <Button
                size="large"
                block
                icon={<QrcodeOutlined />}
                loading={tableQrLoading}
                onClick={() => {
                  setMobileActionsOpen(false);
                  void handleOpenTableQrModal();
                }}
                style={{
                  borderColor: 'var(--pos-primary, #0975f7)',
                  color: 'var(--pos-primary, #0975f7)',
                  fontWeight: 600,
                }}
              >
                Mã QR bàn
              </Button>
            )}
            {!isNew && (
              <>
                {canPrintProvisional ? (
                  <Button
                    size="large"
                    block
                    icon={<PrinterOutlined />}
                    loading={printingProvisional}
                    disabled={
                      printingProvisional || printSettings.data?.allowProvisionalPrint === false
                    }
                    onClick={() => {
                      setMobileActionsOpen(false);
                      void printProvisionalReceipt();
                    }}
                  >
                    In tạm tính
                  </Button>
                ) : null}
                {canPrintProvisional ? (
                  <Button
                    size="large"
                    block
                    icon={<FileTextOutlined />}
                    disabled={printSettings.data?.allowProvisionalPrint === false}
                    onClick={() => {
                      setMobileActionsOpen(false);
                      setProvisionalBillOpen(true);
                    }}
                  >
                    Xem tạm tính
                  </Button>
                ) : null}

                {canTransferTable && quote.data?.order.orderType === 'DINE_IN' && (
                  <Button
                    size="large"
                    block
                    icon={<SwapOutlined />}
                    onClick={() => {
                      setMobileActionsOpen(false);
                      setTransferOpen(true);
                    }}
                  >
                    Chuyển bàn
                  </Button>
                )}

                {canAttachCustomer ? (
                  <Button
                    size="large"
                    block
                    icon={<UserOutlined />}
                    onClick={() => {
                      setMobileActionsOpen(false);
                      setCustomerModalOpen(true);
                    }}
                  >
                    {customerName ? customerName : 'Chọn khách'}
                  </Button>
                ) : null}

                {canCancelOrder ? (
                  <Button
                    danger
                    size="large"
                    block
                    icon={<StopOutlined />}
                    onClick={() => {
                      setMobileActionsOpen(false);
                      setCancelOpen(true);
                    }}
                  >
                    Hủy đơn
                  </Button>
                ) : null}
              </>
            )}

            {isNew && (
              <Button
                size="large"
                block
                icon={<CloseOutlined />}
                onClick={() => {
                  setMobileActionsOpen(false);
                  handleExit();
                }}
              >
                Thoát tạo đơn
              </Button>
            )}
          </div>
        </div>
      </Modal>
      <Modal
        open={guestModalOpen}
        title="Số lượng khách"
        okText="Xác nhận"
        cancelText="Đóng"
        onOk={() => {
          void saveGuestCount(guestCount);
          setGuestModalOpen(false);
        }}
        onCancel={() => setGuestModalOpen(false)}
        width={360}
      >
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 1fr)',
            gap: 8,
            margin: '16px 0',
          }}
        >
          {[1, 2, 3, 4, 5, 6, 8, 10].map((num) => (
            <Button
              key={num}
              type={guestCount === num ? 'primary' : 'default'}
              size="large"
              onClick={() => {
                void saveGuestCount(num);
                setGuestModalOpen(false);
              }}
            >
              {num}
            </Button>
          ))}
        </div>
        <div style={{ marginTop: 12 }}>
          <label style={{ display: 'block', marginBottom: 6, fontWeight: 500 }}>
            Nhập số khách khác:
          </label>
          <InputNumber
            min={1}
            max={999}
            value={guestCount}
            onChange={(val) => val && setGuestCount(val)}
            style={{ width: '100%' }}
            size="large"
          />
        </div>
      </Modal>
      <Modal
        open={canAttachCustomer && customerModalOpen}
        title="Khách hàng"
        footer={null}
        onCancel={() => setCustomerModalOpen(false)}
        width={680}
        className="pos-customer-selection-shell"
      >
        <PosCustomerSelector
          customerId={customerId}
          csrfToken={csrf}
          allowCreate={canCreateCustomer}
          reopenPickerOnDeselect={isMobile}
          onSelect={async (customer) => {
            await saveCustomerInfo(customer);
            if (customer) setCustomerModalOpen(false);
          }}
        />
      </Modal>

      {/* Modal hiển thị mã QR Order của bàn (Standee & Frame đẹp) */}
      {tableQrModalOpen && tableQrData ? (
        <Suspense
          fallback={
            <Modal
              open
              title={`Mã QR Order · ${tableQrData.tableName}`}
              footer={null}
              centered
              onCancel={() => setTableQrModalOpen(false)}
            >
              <div style={{ minHeight: 220, display: 'grid', placeItems: 'center' }}>
                <Spin tip="Đang chuẩn bị mã QR..." />
              </div>
            </Modal>
          }
        >
          <TableQrModal
            open
            onClose={() => setTableQrModalOpen(false)}
            tableName={tableQrData.tableName}
            url={tableQrData.url}
            qrImageSrc={tableQrData.image}
            storeName={staffContext.data?.storeName ?? 'PRO POS'}
            orderCode={tableQrData.orderCode}
          />
        </Suspense>
      ) : null}

      {canQuickCreateProduct && (
        <QuickAddProductModal
          open={quickAddOpen}
          auth={auth}
          canCreateCatalogResources={canManageCatalog}
          onClose={() => setQuickAddOpen(false)}
          onCreated={(_productId, name) => {
            messageApi.success(`Đã thêm mặt hàng "${name}" thành công.`);
          }}
        />
      )}
      <AnimatePresence>
        {mobilePaymentMorph ? (
          <motion.div
            key="mobile-payment-morph"
            className="staff-mobile-payment-morph-scene"
            role="status"
            aria-label="Đang mở trang thanh toán"
          >
            <motion.div
              className="staff-mobile-payment-morph"
              initial={{
                x: mobilePaymentMorph.source.left,
                y: mobilePaymentMorph.source.top,
                scaleX: mobilePaymentMorph.source.width / mobilePaymentMorph.viewport.width,
                scaleY: mobilePaymentMorph.source.height / mobilePaymentMorph.viewport.height,
              }}
              animate={{ x: 0, y: 0, scaleX: 1, scaleY: 1 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              onAnimationComplete={finishMobilePaymentMorph}
            >
              <motion.span
                className="staff-mobile-payment-morph__mark"
                initial={{ opacity: 0, scale: 0.55 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: 0.13, duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              >
                <CreditCardOutlined />
              </motion.span>
            </motion.div>
            <motion.span
              className="staff-mobile-payment-morph__origin-label"
              style={{
                top: mobilePaymentMorph.source.top,
                left: mobilePaymentMorph.source.left,
                width: mobilePaymentMorph.source.width,
                height: mobilePaymentMorph.source.height,
              }}
              initial={{ opacity: 1 }}
              animate={{ opacity: 0, scale: 0.98 }}
              transition={{ duration: 0.14, ease: 'easeOut' }}
            >
              Thanh toán
            </motion.span>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.div>
  );
}

function InvoicePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const messageApi = toast;
  const holder = null;
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [printing, setPrinting] = useState(false);
  const invoiceId = location.pathname.match(/^\/pos\/invoices\/([^/]+)$/u)?.[1];
  const invoice = useQuery({
    queryKey: ['pos-invoice', invoiceId],
    queryFn: () => apiRequest<InvoiceDetail>(`/api/v1/pos/invoices/${invoiceId}`),
    enabled: Boolean(invoiceId),
  });
  const printSettings = useQuery({
    queryKey: ['pos-print-settings'],
    queryFn: () => apiRequest<StorePrintSettings>('/api/v1/pos/print-settings'),
    staleTime: Infinity,
    refetchOnMount: false,
  });
  const staffContext = useQuery({
    queryKey: ['pos-context'],
    queryFn: () => apiRequest<StaffContext>('/api/v1/pos/context'),
    staleTime: Infinity,
    refetchOnMount: false,
  });
  if (invoice.isLoading) return <Spin fullscreen description="Đang tạo hóa đơn" />;
  if (invoice.isError || !invoice.data) {
    return (
      <Result
        status="error"
        title="Không tải được hóa đơn"
        extra={<Button onClick={() => navigate('/pos/areas')}>Về khu vực</Button>}
      />
    );
  }
  const data = invoice.data;
  const invoicePrintData = buildPrintDataFromInvoice(data);
  invoicePrintData.paymentAllocations = data.allocations.map((allocation) => ({
    method: allocation.method,
    amountVnd: allocation.amountVnd,
  }));
  invoicePrintData.paidAmountVnd = data.allocations
    .filter((allocation) => allocation.method !== 'DEBT')
    .reduce((sum, allocation) => sum + allocation.amountVnd, 0);
  invoicePrintData.debtAmountVnd = data.allocations
    .filter((allocation) => allocation.method === 'DEBT')
    .reduce((sum, allocation) => sum + allocation.amountVnd, 0);
  const invoicePrintOptions = {
    data: invoicePrintData,
    printSettings: printSettings.data,
    storeInfo: {
      storeName: staffContext.data?.storeName ?? null,
      phone: staffContext.data?.storePhone ?? null,
      address: staffContext.data?.storeAddress ?? null,
      bankName: staffContext.data?.bankName ?? null,
      bankAccountNumber: staffContext.data?.bankAccountNumber ?? null,
      bankAccountName: staffContext.data?.bankAccountName ?? null,
    },
  };
  return (
    <main className="staff-invoice-page">
      {holder}
      <Result
        status="success"
        title="Thanh toán thành công"
        subTitle={`Hóa đơn ${data.invoice.displayCode}`}
      />
      <section className="staff-invoice-sheet">
        <header>
          <div>
            <strong>Pro POS</strong>
            <span>{data.invoice.orderType === 'DINE_IN' ? 'Tại chỗ' : 'Mang về'}</span>
          </div>
          <div>
            <b>{data.invoice.displayCode}</b>
            <span>{formatDateTime(data.invoice.issuedAt)}</span>
          </div>
        </header>
        <div className="staff-invoice-lines">
          {data.lines.map((line) => {
            const printLine = invoicePrintData.lines.find((item) => item.id === line.id);
            const snapshot = JSON.parse(line.snapshotJson) as {
              productType?: 'QUANTITY' | 'WEIGHT' | 'TIME';
              unitName?: string | null;
              variantName?: string | null;
              note?: string | null;
              elapsedSeconds?: number;
              startedAtMs?: number;
              endedAtMs?: number | null;
              segments?: Array<{
                name: string;
                elapsedSeconds: number;
                amountBeforeRoundingVnd: number;
              }>;
              tableSegments?: Array<{
                tableName: string;
                startedAtMs: number;
                endedAtMs: number | null;
                elapsedSeconds: number;
                amountAfterRoundingVnd: number;
                pricingConfig?: { basePriceVnd: number };
              }>;
            };
            const isTimeLine = line.lineType === 'TIME' || snapshot.productType === 'TIME';
            const hasTableTransfer = Boolean(
              snapshot.tableSegments && snapshot.tableSegments.length > 1,
            );

            if (isTimeLine && hasTableTransfer) {
              return (
                <div key={line.id} className="is-time staff-invoice-transfer-block">
                  <div className="staff-invoice-transfer-header">
                    <div className="staff-invoice-transfer-title">
                      <strong>Tiền giờ (Chuyển bàn)</strong>
                      <small className="staff-invoice-transfer-subtitle">
                        {snapshot.tableSegments!.map((s) => s.tableName).join(' → ')}
                      </small>
                    </div>
                    <b className="staff-invoice-transfer-total">{formatMoney(line.lineTotal)}</b>
                  </div>

                  <div className="staff-invoice-transfer-segments-table">
                    {snapshot.tableSegments!.map((tSeg, idx) => (
                      <div key={idx} className="staff-invoice-transfer-row">
                        <div className="staff-invoice-transfer-row__left">
                          <span className="staff-invoice-transfer-row__dot">•</span>
                          <strong className="staff-invoice-transfer-row__name">
                            {tSeg.tableName}:
                          </strong>{' '}
                          <span className="staff-invoice-transfer-row__time">
                            {formatClock(tSeg.startedAtMs)}–
                            {tSeg.endedAtMs ? formatClock(tSeg.endedAtMs) : 'Hiện tại'} (
                            {formatElapsed(tSeg.elapsedSeconds)}
                            {tSeg.pricingConfig
                              ? ` @ ${formatMoney(tSeg.pricingConfig.basePriceVnd)}/h`
                              : ''}
                            )
                          </span>
                        </div>
                        <span className="staff-invoice-transfer-row__amount">
                          {formatMoney(tSeg.amountAfterRoundingVnd)}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="staff-invoice-transfer-summary-line">
                    <small>
                      Tổng thời gian: {formatElapsed(snapshot.elapsedSeconds ?? 0)} (
                      {formatDateTime(snapshot.startedAtMs!)} –{' '}
                      {formatDateTime(snapshot.endedAtMs ?? data.invoice.issuedAt)})
                    </small>
                  </div>
                </div>
              );
            }

            return (
              <div key={line.id} className={isTimeLine ? 'is-time' : ''}>
                <span>
                  <strong>{line.description}</strong>
                  {isTimeLine && snapshot.startedAtMs ? (
                    <small>
                      {formatClock(snapshot.startedAtMs)}–
                      {snapshot.endedAtMs ? formatClock(snapshot.endedAtMs) : 'hiện tại'} ·{' '}
                      {formatElapsed(snapshot.elapsedSeconds ?? 0)}
                    </small>
                  ) : (
                    <small>
                      {[snapshot.variantName, snapshot.note].filter(Boolean).join(' · ')}
                    </small>
                  )}
                  {snapshot.segments?.map((segment, index) => (
                    <small key={`${segment.name}-${index}`}>
                      {segment.name}: {formatElapsed(segment.elapsedSeconds)} ·{' '}
                      {formatMoney(segment.amountBeforeRoundingVnd)}
                    </small>
                  ))}
                  <ItemDiscountDetail
                    amount={printLine?.discountAmount ?? 0}
                    reason={printLine?.discountReason ?? null}
                  />
                </span>
                <span>
                  {line.lineType === 'PRODUCT' && snapshot.productType !== 'TIME'
                    ? formatItemQuantity(
                        snapshot.productType ?? 'QUANTITY',
                        line.quantityMilli,
                        snapshot.unitName ?? null,
                      )
                    : ''}
                </span>
                <b>{formatMoney(line.lineTotal)}</b>
              </div>
            );
          })}
        </div>
        <footer>
          <div>
            <span>Tạm tính trước khuyến mại</span>
            <b>{formatMoney(data.invoice.total + (invoicePrintData.promotionDiscount ?? 0))}</b>
          </div>
          {(invoicePrintData.promotions ?? []).map((promotion) => (
            <div key={promotion.name}>
              <span>Khuyến mại · {promotion.name}</span>
              <b>-{formatMoney(promotion.discountAmountVnd)}</b>
            </div>
          ))}
          <div className="staff-invoice-grand-total">
            <span>Khách đã trả</span>
            <b>{formatMoney(data.invoice.total)}</b>
          </div>
          <div>
            <span>Phương thức</span>
            <b>{data.payment.method === 'CASH' ? 'Tiền mặt' : 'Chuyển khoản'}</b>
          </div>
          {data.payment.method === 'CASH' ? (
            <>
              <div>
                <span>Tiền khách đưa</span>
                <b>{formatMoney(data.payment.cashReceived ?? 0)}</b>
              </div>
              <div>
                <span>Tiền thừa</span>
                <b>{formatMoney(data.payment.cashChange ?? 0)}</b>
              </div>
            </>
          ) : null}
          {data.allocations.length > 0 ? (
            <>
              {data.allocations.map((allocation) => (
                <div key={allocation.id}>
                  <span>
                    {allocation.method === 'CASH'
                      ? 'Tiền mặt'
                      : allocation.method === 'DEBT'
                        ? 'Ghi công nợ'
                        : 'Chuyển khoản'}
                  </span>
                  <b className={allocation.method === 'DEBT' ? 'text-danger' : ''}>
                    {formatMoney(allocation.amountVnd)}
                  </b>
                </div>
              ))}
              <div>
                <span>Đã thanh toán</span>
                <b>
                  {formatMoney(
                    data.allocations
                      .filter((allocation) => allocation.method !== 'DEBT')
                      .reduce((sum, allocation) => sum + allocation.amountVnd, 0),
                  )}
                </b>
              </div>
              <div>
                <span>Còn ghi nợ</span>
                <b className="text-danger">
                  {formatMoney(
                    data.allocations
                      .filter((allocation) => allocation.method === 'DEBT')
                      .reduce((sum, allocation) => sum + allocation.amountVnd, 0),
                  )}
                </b>
              </div>
            </>
          ) : null}
        </footer>
      </section>
      <div className="staff-invoice-actions">
        <Button size="large" onClick={() => navigate('/pos/areas')}>
          Về khu vực
        </Button>
        <Button size="large" icon={<FileTextOutlined />} onClick={() => setPrintPreviewOpen(true)}>
          Xem trước hóa đơn
        </Button>
        <Button
          type="primary"
          size="large"
          icon={<PrinterOutlined />}
          loading={printing}
          onClick={async () => {
            setPrinting(true);
            try {
              const result = await printReceipt(
                invoicePrintOptions,
                invoicePrintIdentity(data.invoice.id),
              );
              if (result.success) messageApi.success('Đã gửi lệnh in hóa đơn!');
              else messageApi.error(result.message ?? 'Không thể in hóa đơn.');
            } finally {
              setPrinting(false);
            }
          }}
        >
          In hóa đơn
        </Button>
      </div>
      {printPreviewOpen ? (
        <Suspense
          fallback={
            <ReceiptPreviewLoadingModal
              title={`Xem trước hóa đơn ${data.invoice.displayCode}`}
              onCancel={() => setPrintPreviewOpen(false)}
            />
          }
        >
          <ReceiptPreviewModal
            open
            title={`Xem trước hóa đơn ${data.invoice.displayCode}`}
            options={invoicePrintOptions}
            onCancel={() => setPrintPreviewOpen(false)}
            previewOnly
          />
        </Suspense>
      ) : null}
    </main>
  );
}

type PaymentMethodType = 'CASH' | 'BANK_TRANSFER' | 'DEBT';

interface PaymentMethodItem {
  key: PaymentMethodType;
  label: string;
  backendMethod: 'CASH' | 'BANK_TRANSFER';
  allocationMethod?: 'CASH' | 'BANK_TRANSFER';
  icon: React.ReactNode;
}

const PAYMENT_METHODS: PaymentMethodItem[] = [
  {
    key: 'CASH',
    label: 'Tiền mặt',
    backendMethod: 'CASH',
    allocationMethod: 'CASH',
    icon: (
      <div
        style={{
          width: 36,
          height: 24,
          background: '#10b981',
          borderRadius: 4,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          fontWeight: 800,
          fontSize: 13,
        }}
      >
        $
      </div>
    ),
  },
  {
    key: 'BANK_TRANSFER',
    label: 'Chuyển khoản',
    backendMethod: 'BANK_TRANSFER',
    allocationMethod: 'BANK_TRANSFER',
    icon: <CreditCardOutlined style={{ fontSize: 24, color: 'var(--pos-primary, #0877ee)' }} />,
  },
  {
    key: 'DEBT',
    label: 'Ghi nợ - Thanh toán sau',
    backendMethod: 'BANK_TRANSFER',
    icon: <HistoryOutlined style={{ fontSize: 26, color: 'var(--pos-primary, #0877ee)' }} />,
  },
];

function formatBankAccountOption(account: BankAccountDto): string {
  const bankTitle = account.bankName || account.bankCode || 'Ngân hàng';
  const holder = account.accountName ? ` · ${account.accountName}` : '';
  const num = account.accountNumber ? ` (${account.accountNumber})` : '';
  const def = account.isDefault ? ' · Mặc định' : '';
  return `${bankTitle}${holder}${num}${def}`;
}

function PaymentPage({
  orderId,
  auth,
  presentation = 'page',
}: {
  orderId: string;
  auth: AuthContextResponse;
  presentation?: 'page' | 'drawer';
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { status: realtimeStatus } = useRealtime();
  const messageApi = toast;
  const holder = null;
  const [showMobileMorphEntry, setShowMobileMorphEntry] = useState(
    () =>
      presentation === 'page' &&
      !prefersReducedMotion() &&
      Boolean((location.state as { mobilePaymentMorph?: boolean } | null)?.mobilePaymentMorph),
  );
  useEffect(() => {
    finishPosInteraction('payment-shell', 'TAP_TO_SHELL', 'PAYMENT');
  }, []);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodType>('CASH');
  const [isMultiMethod, setIsMultiMethod] = useState(false);
  const [cashReceived, setCashReceived] = useState<number | null>(null);
  const [cashApplied, setCashApplied] = useState(0);
  const [bankApplied, setBankApplied] = useState(0);
  const [debtAmount, setDebtAmount] = useState(0);
  const [selectedBankAccountId, setSelectedBankAccountId] = useState<string | null>(null);
  const [customerModalOpen, setCustomerModalOpen] = useState(false);
  const [customerSaving, setCustomerSaving] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [paymentPreviewOpen, setPaymentPreviewOpen] = useState(false);
  const [preparingCheckout, setPreparingCheckout] = useState(false);
  const [prepareCheckoutError, setPrepareCheckoutError] = useState<string | null>(null);
  const [returningToOrder, setReturningToOrder] = useState(false);
  const returningToOrderRef = useRef(false);
  const [submitting, setSubmitting] = useState(false);
  const [ownCheckoutCompleted, setOwnCheckoutCompleted] = useState(false);
  const [paymentSuccessData, setPaymentSuccessData] = useState<{
    orderId: string;
    invoiceId: string;
    orderType: 'DINE_IN' | 'TAKEAWAY';
    invoiceCode: string;
    tableName: string;
    totalVnd: number;
    method: 'CASH' | 'BANK_TRANSFER';
    printStatus: 'PRINTING' | 'SENT' | 'PRINTED' | 'FAILED' | 'SKIPPED';
    printError: string | null;
    receiptOptions: PosReceiptPrintOptions;
    shownAt: number;
  } | null>(null);
  const [paymentSnapshotId, setPaymentSnapshotId] = useState<string | null>(() => {
    const cached = queryClient.getQueryData<PaymentSnapshotResult>([
      'pos-payment-snapshot',
      orderId,
    ]);
    return cached?.paymentSnapshotId ?? null;
  });
  const checkoutPreparationStartedRef = useRef(false);
  const completionInFlightRef = useRef(false);
  const paymentSubmissionGuardRef = useRef(new PaymentSubmissionGuard());
  const csrf = auth.csrfToken!;

  const quote = useQuery(
    orderQuoteQueryOptions<OrderQuote>({
      orderId,
      enabled: true,
      realtimeStatus,
      projection: 'full',
      requireFreshMount: true,
    }),
  );
  const [verifiedQuoteOrderId, setVerifiedQuoteOrderId] = useState<string | null>(null);
  const verifiedNow = quoteIsVerifiedForInteraction({
    orderId,
    quote: quote.data,
    isSuccess: quote.isSuccess,
    isFetching: quote.isFetching,
    isRefetchError: quote.isRefetchError,
    isFetchedAfterMount: quote.isFetchedAfterMount,
    isStale: quote.isStale,
    dataUpdatedAt: quote.dataUpdatedAt,
    realtimeStatus,
  });
  useEffect(() => {
    if (verifiedNow && orderId) setVerifiedQuoteOrderId(orderId);
  }, [verifiedNow, orderId]);
  const quoteReady = verifiedNow || verifiedQuoteOrderId === orderId;
  useEffect(() => {
    if (quoteReady) finishPosInteraction('payment-verified', 'TAP_TO_VERIFIED', 'PAYMENT');
  }, [quoteReady]);

  // Another device paid or cancelled this order while it was open here (on desktop the order
  // editor hosting this drawer already does this). Our own checkout is excluded: its success
  // screen and receipt print own the exit.
  const ownCheckoutActive = submitting || ownCheckoutCompleted || paymentSuccessData !== null;
  useClosedOrderExit({
    orderId: presentation === 'page' && !ownCheckoutActive ? orderId : undefined,
    order: quote.data?.order,
    onExit: () => clearPaymentPageActive(orderId),
  });

  const printSettings = useQuery({
    queryKey: ['pos-print-settings'],
    queryFn: () => apiRequest<StorePrintSettings>('/api/v1/pos/print-settings'),
    staleTime: Infinity,
    refetchOnMount: false,
  });

  const staffContext = useQuery({
    queryKey: ['pos-context'],
    queryFn: () => apiRequest<StaffContext>('/api/v1/pos/context'),
    staleTime: Infinity,
    refetchOnMount: false,
  });
  const paymentSnapshotV2Enabled = staffContext.data?.capabilities?.posPaymentSnapshotV2 !== false;

  useEffect(() => {
    if (returningToOrderRef.current || !quoteReady || !quote.data || !paymentSnapshotId) return;
    const snapshot = queryClient.getQueryData<PaymentSnapshotResult>([
      'pos-payment-snapshot',
      orderId,
    ]);
    if (
      !snapshot ||
      snapshot.orderId !== orderId ||
      snapshot.orderVersion !== quote.data.order.version
    ) {
      queryClient.removeQueries({ queryKey: ['pos-payment-snapshot', orderId] });
      setPaymentSnapshotId(null);
      checkoutPreparationStartedRef.current = false;
    }
  }, [orderId, paymentSnapshotId, queryClient, quote.data, quoteReady]);

  const completePaidOrder = useCallback(
    (completedOrder: { id: string; orderType: 'DINE_IN' | 'TAKEAWAY' }) => {
      if (completionInFlightRef.current) return;
      completionInFlightRef.current = true;
      clearPaymentPageActive(completedOrder.id);
      // The outgoing editor stays mounted during its exit animation. Removing an
      // observed query here makes it fetch the paid order again before unmount.
      void queryClient.invalidateQueries({
        queryKey: ['pos-order-quote', completedOrder.id],
        refetchType: 'none',
      });
      queryClient.removeQueries({ queryKey: ['pos-payment-snapshot', completedOrder.id] });
      setPaymentSuccessData(null);
      completionInFlightRef.current = false;
      if (completedOrder.orderType === 'TAKEAWAY') {
        navigate('/pos/areas?tab=takeaway', {
          replace: true,
          state: { selectedArea: '__TAKEAWAY__' },
        });
      } else {
        navigate('/pos/areas', { replace: true });
      }
    },
    [navigate, queryClient],
  );

  const handleCelebrationComplete = useCallback(() => {
    if (completionInFlightRef.current) return;
    if (!paymentSuccessData) return;
    completePaidOrder({
      id: paymentSuccessData.orderId,
      orderType: paymentSuccessData.orderType,
    });
  }, [completePaidOrder, paymentSuccessData]);

  const handlePrintAfterPayment = useCallback(() => {
    if (!paymentSuccessData) return;
    const { receiptOptions } = paymentSuccessData;
    setPaymentSuccessData((current) =>
      current ? { ...current, printStatus: 'PRINTING', printError: null } : current,
    );
    void printReceipt(receiptOptions, invoicePrintIdentity(paymentSuccessData.invoiceId))
      .then((printResult) => {
        setPaymentSuccessData((current) =>
          current
            ? {
                ...current,
                printStatus: receiptPrintStatus(printResult),
                printError: printResult.success
                  ? null
                  : (printResult.message ?? 'Không thể in hóa đơn.'),
              }
            : current,
        );
        if (!printResult.success) {
          messageApi.warning(
            `Thanh toán thành công nhưng chưa in được hóa đơn: ${printResult.message ?? 'Không rõ lỗi'}`,
          );
        }
      })
      .catch((error: unknown) => {
        setPaymentSuccessData((current) =>
          current ? { ...current, printStatus: 'FAILED', printError: errorText(error) } : current,
        );
        messageApi.warning(`Thanh toán thành công nhưng chưa in được hóa đơn: ${errorText(error)}`);
      });
  }, [messageApi, paymentSuccessData]);

  const [celebrationCountdown, setCelebrationCountdown] = useState(5);

  useEffect(() => {
    if (!paymentSuccessData) {
      setCelebrationCountdown(5);
      return undefined;
    }
    const updateCountdown = () => {
      const elapsed = Date.now() - paymentSuccessData.shownAt;
      const remainingSec = Math.max(0, Math.ceil((PAYMENT_SUCCESS_AUTO_CLOSE_MS - elapsed) / 1000));
      setCelebrationCountdown(remainingSec);
    };
    updateCountdown();
    const interval = window.setInterval(updateCountdown, 200);
    const delayMs = Math.max(
      0,
      PAYMENT_SUCCESS_AUTO_CLOSE_MS - (Date.now() - paymentSuccessData.shownAt),
    );
    const timer = window.setTimeout(() => void handleCelebrationComplete(), delayMs);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timer);
    };
  }, [handleCelebrationComplete, paymentSuccessData?.orderId, paymentSuccessData?.shownAt]);

  const resumeFrozenCheckout = async (frozenQuote: OrderQuote, notify: boolean) => {
    const sendResume = (expectedOrderVersion: number) =>
      jsonRequest<{
        orderId: string;
        status: 'OPEN';
        resumedAt: number;
        quote: OrderQuote;
      }>(
        `/api/v1/pos/orders/${frozenQuote.order.id}/resume-checkout`,
        { expectedOrderVersion },
        { headers: mutationHeaders(csrf) },
      );

    let result;
    try {
      result = await sendResume(frozenQuote.order.version);
    } catch (error) {
      // Another tab may have updated customer/order metadata while checkout was
      // pending. Reload the authoritative version and retry the resume once.
      const refreshed = await apiRequest<OrderQuote>(
        `/api/v1/pos/orders/${frozenQuote.order.id}/quote`,
      );
      if (!refreshed.time || refreshed.order.status === 'OPEN') {
        queryClient.removeQueries({ queryKey: ['pos-payment-snapshot', orderId] });
        setPaymentSnapshotId(null);
        checkoutPreparationStartedRef.current = true;
        queryClient.setQueryData<OrderQuote>(['pos-order-quote', orderId], refreshed);
        clearPaymentPageActive(frozenQuote.order.id);
        await queryClient.invalidateQueries({ queryKey: ['pos-overview'] });
        await queryClient.invalidateQueries({ queryKey: ['pos-tables'] });
        if (notify) {
          if (refreshed.time?.status === 'RUNNING') {
            messageApi.success(`Đã tiếp tục tính giờ cho ${frozenQuote.order.tableName ?? 'bàn'}.`);
          } else {
            messageApi.info('Đã quay lại đơn. Thời gian vẫn đang dừng.');
          }
        }
        return refreshed.order.status === 'OPEN';
      }
      if (
        refreshed.order.status !== 'PAYMENT_PENDING' ||
        refreshed.order.version === frozenQuote.order.version
      ) {
        throw error;
      }
      result = await sendResume(refreshed.order.version);
    }

    queryClient.removeQueries({ queryKey: ['pos-payment-snapshot', orderId] });
    setPaymentSnapshotId(null);
    checkoutPreparationStartedRef.current = true;
    queryClient.setQueryData<OrderQuote>(['pos-order-quote', orderId], result.quote);
    const verifiedQuote = await apiRequest<OrderQuote>(
      `/api/v1/pos/orders/${frozenQuote.order.id}/quote`,
    );
    queryClient.setQueryData<OrderQuote>(['pos-order-quote', orderId], verifiedQuote);
    clearPaymentPageActive(frozenQuote.order.id);
    await queryClient.invalidateQueries({ queryKey: ['pos-overview'] });
    await queryClient.invalidateQueries({ queryKey: ['pos-tables'] });
    if (notify) {
      if (verifiedQuote.time?.status === 'RUNNING') {
        messageApi.success(`Đã tiếp tục tính giờ cho ${frozenQuote.order.tableName ?? 'bàn'}.`);
      } else {
        messageApi.info(
          `Đã quay lại đơn ${frozenQuote.order.tableName ?? ''}. Thời gian vẫn đang dừng.`,
        );
      }
    }
    return verifiedQuote.order.status === 'OPEN';
  };

  // Payment must always use a server-frozen quote. Several screens can navigate
  // directly to this route, so the payment page is the final safety boundary.
  useEffect(() => {
    const currentQuote = quote.data;
    if (returningToOrderRef.current || returningToOrder || !quoteReady || !staffContext.isSuccess) {
      return;
    }
    if (
      currentQuote?.order.status === 'PAYMENT_PENDING' &&
      (!paymentSnapshotV2Enabled || paymentSnapshotId)
    ) {
      checkoutPreparationStartedRef.current = true;
      return;
    }
    if (
      !currentQuote?.time ||
      (currentQuote.order.status !== 'OPEN' && currentQuote.order.status !== 'PAYMENT_PENDING') ||
      checkoutPreparationStartedRef.current
    ) {
      return;
    }
    // Nếu session đã ENDED thủ công (giờ ra được chốt) thì không cần stop-time nữa.
    // Trigger DB sẽ tôn trọng ended_at đã set, nhưng ta tránh gọi thừa để không
    // tạo state không nhất quán ở table_time_segments.
    if (currentQuote.time.status === 'ENDED') {
      checkoutPreparationStartedRef.current = true;
      // Vẫn cần chuyển order sang PAYMENT_PENDING - gọi stop-time an toàn vì trigger đã bảo vệ ended_at
    }

    checkoutPreparationStartedRef.current = true;
    setPreparingCheckout(true);
    setPrepareCheckoutError(null);

    void idempotentJsonRequest<PaymentSnapshotResult>(
      `stop:${currentQuote.order.id}`,
      csrf,
      `/api/v1/pos/orders/${currentQuote.order.id}/stop-time`,
      { expectedOrderVersion: currentQuote.order.version },
    )
      .then(async (result) => {
        if (returningToOrderRef.current) return;
        const cachedQuote = queryClient.getQueryData<OrderQuote>(['pos-order-quote', orderId]);
        if (!cachedQuote || result.quote.order.version >= cachedQuote.order.version) {
          queryClient.setQueryData(['pos-order-quote', orderId], result.quote);
        } else if (cachedQuote.order.status === 'OPEN') {
          clearPaymentPageActive(result.quote.order.id);
          navigate(`/pos/orders/${result.quote.order.id}`, { replace: true });
        }
        if (paymentSnapshotV2Enabled) {
          setPaymentSnapshotId(result.paymentSnapshotId);
          queryClient.setQueryData(['pos-payment-snapshot', orderId], result);
        }
        if (result.tableSummary) {
          queryClient.setQueryData<PosTable[]>(['pos-tables'], (cached) =>
            cached?.map((table) =>
              table.id === result.tableSummary!.id ? result.tableSummary! : table,
            ),
          );
        }
      })
      .catch(async (error) => {
        // A concurrent order update can make the version stale. Refetching lets
        // this effect retry with the authoritative version; other failures stay
        // visible and keep all payment controls blocked.
        const refreshed = await quote.refetch();
        if (refreshed.data?.order.version !== currentQuote.order.version) {
          checkoutPreparationStartedRef.current = false;
          return;
        }
        setPrepareCheckoutError(errorText(error));
      })
      .finally(() => setPreparingCheckout(false));
  }, [
    csrf,
    navigate,
    orderId,
    paymentSnapshotV2Enabled,
    paymentSnapshotId,
    prepareCheckoutError,
    preparingCheckout,
    queryClient,
    quote.data,
    quoteReady,
    returningToOrder,
    staffContext.isSuccess,
  ]);

  // Mặc định tiền khách đưa điền đúng giá tiền khách phải trả
  useEffect(() => {
    if (quoteReady && quote.data && cashReceived === null) {
      setCashReceived(quote.data.totalVnd);
    }
  }, [quote.data, quoteReady, cashReceived]);

  useEffect(() => {
    const bankAccounts = quote.data?.bankAccounts ?? [];
    if (
      selectedBankAccountId &&
      bankAccounts.some((account) => account.id === selectedBankAccountId)
    ) {
      return;
    }
    setSelectedBankAccountId(bankAccounts.find((account) => account.isDefault)?.id ?? null);
  }, [quote.data?.bankAccounts, selectedBankAccountId]);

  const totalVnd = quote.data?.totalVnd ?? 0;
  const bankAccounts = quote.data?.bankAccounts ?? [];
  const selectedBankAccount =
    bankAccounts.find((account) => account.id === selectedBankAccountId) ??
    bankAccounts.find((account) => account.isDefault) ??
    null;
  const currentMethodItem =
    PAYMENT_METHODS.find((m) => m.key === selectedMethod) ?? PAYMENT_METHODS[0]!;
  const isDebtMethod = selectedMethod === 'DEBT';

  const changeVnd = selectedMethod === 'CASH' ? Math.max(0, (cashReceived ?? 0) - totalVnd) : 0;
  const currentDebtAmount = isMultiMethod
    ? debtAmount
    : isDebtMethod
      ? Math.max(0, totalVnd - cashApplied)
      : 0;
  const currentReceiptAllocations: Array<{
    method: 'CASH' | 'BANK_TRANSFER' | 'DEBT';
    amountVnd: number;
  }> = isMultiMethod
    ? [
        ...(cashApplied > 0 ? [{ method: 'CASH' as const, amountVnd: cashApplied }] : []),
        ...(bankApplied > 0 ? [{ method: 'BANK_TRANSFER' as const, amountVnd: bankApplied }] : []),
        ...(debtAmount > 0 ? [{ method: 'DEBT' as const, amountVnd: debtAmount }] : []),
      ]
    : isDebtMethod
      ? [
          ...(cashApplied > 0 ? [{ method: 'CASH' as const, amountVnd: cashApplied }] : []),
          ...(currentDebtAmount > 0
            ? [{ method: 'DEBT' as const, amountVnd: currentDebtAmount }]
            : []),
        ]
      : [
          {
            method: selectedMethod === 'CASH' ? ('CASH' as const) : ('BANK_TRANSFER' as const),
            amountVnd: totalVnd,
          },
        ];
  const buildCurrentPaymentPrintData = () => {
    if (!quote.data) return null;
    const data = buildPrintDataFromQuote(
      quote.data,
      'PAYMENT',
      currentMethodItem.backendMethod,
      cashReceived,
    );
    data.paymentAllocations = currentReceiptAllocations;
    data.paidAmountVnd = Math.max(0, totalVnd - currentDebtAmount);
    data.debtAmountVnd = currentDebtAmount;
    return data;
  };
  const paymentPreviewOptions = quote.data
    ? {
        data: buildCurrentPaymentPrintData()!,
        printSettings: printSettings.data,
        storeInfo: {
          storeName: staffContext.data?.storeName ?? null,
          phone: staffContext.data?.storePhone ?? null,
          address: staffContext.data?.storeAddress ?? null,
          bankName: selectedBankAccount?.bankBin ?? staffContext.data?.bankName ?? null,
          bankAccountNumber:
            selectedBankAccount?.accountNumber ?? staffContext.data?.bankAccountNumber ?? null,
          bankAccountName:
            selectedBankAccount?.accountName ?? staffContext.data?.bankAccountName ?? null,
        },
      }
    : null;

  const resumeCheckoutForReturn = async () => {
    if (!quote.data?.time || quote.data.order.status !== 'PAYMENT_PENDING') return true;
    returningToOrderRef.current = true;
    checkoutPreparationStartedRef.current = true;
    setReturningToOrder(true);
    try {
      return await resumeFrozenCheckout(quote.data, true);
    } catch (error) {
      returningToOrderRef.current = false;
      messageApi.error(errorText(error));
      return false;
    } finally {
      setReturningToOrder(false);
    }
  };

  const handleBackToOrder = async () => {
    if (!quote.data || returningToOrder || preparingCheckout || submitting) return;
    const resumed = await resumeCheckoutForReturn();
    if (!resumed) return;
    navigate(`/pos/orders/${orderId}`, { replace: true });
  };

  const handleConfirmPayment = async (andPrint = false) => {
    if (!quote.data || submitting) return;
    if (quote.data.time && quote.data.order.status !== 'PAYMENT_PENDING') {
      messageApi.error('Chưa thể chốt số tiền. Vui lòng đợi hệ thống dừng giờ của bàn.');
      return;
    }
    if (
      !isMultiMethod &&
      selectedMethod === 'CASH' &&
      (cashReceived === null || cashReceived < totalVnd)
    ) {
      messageApi.warning('Số tiền khách đưa chưa đủ để thanh toán.');
      return;
    }
    if (isMultiMethod && cashApplied + bankApplied + debtAmount !== totalVnd) {
      messageApi.warning('Tổng tiền mặt, chuyển khoản và công nợ phải bằng giá trị hóa đơn.');
      return;
    }
    if (debtAmount > 0 && !quote.data.order.customerId) {
      messageApi.warning('Vui lòng chọn khách hàng trước khi ghi nợ.');
      return;
    }
    if (isDebtMethod && !quote.data.order.customerId) {
      messageApi.warning('Vui lòng chọn hoặc tạo khách hàng để ghi nợ.');
      return;
    }
    const requiresBankAccount = isMultiMethod
      ? bankApplied > 0
      : selectedMethod === 'BANK_TRANSFER';
    if (requiresBankAccount && !selectedBankAccount) {
      messageApi.warning('Cửa hàng chưa có tài khoản ngân hàng nhận chuyển khoản.');
      return;
    }
    if (!paymentSubmissionGuardRef.current.tryStart()) return;
    setSubmitting(true);
    let paymentCompleted = false;
    try {
      const result = await idempotentJsonRequest<{
        invoiceId: string;
        displayCode?: string;
        tableSummaries?: PosTable[];
      }>(
        `checkout:${quote.data.order.id}`,
        csrf,
        `/api/v1/pos/orders/${quote.data.order.id}/checkout`,
        {
          expectedOrderVersion: quote.data.order.version,
          ...(paymentSnapshotV2Enabled && paymentSnapshotId ? { paymentSnapshotId } : {}),
          ...(requiresBankAccount && selectedBankAccount
            ? { bankAccountId: selectedBankAccount.id }
            : {}),
          method: currentMethodItem.backendMethod,
          cashReceivedVnd: currentMethodItem.backendMethod === 'CASH' ? cashReceived : null,
          allocations: isMultiMethod
            ? [
                ...(cashApplied > 0
                  ? [
                      {
                        method: 'CASH',
                        amountVnd: cashApplied,
                        tenderedVnd: cashReceived ?? cashApplied,
                      },
                    ]
                  : []),
                ...(bankApplied > 0 ? [{ method: 'BANK_TRANSFER', amountVnd: bankApplied }] : []),
              ]
            : isDebtMethod
              ? cashApplied > 0
                ? [{ method: 'CASH', amountVnd: cashApplied, tenderedVnd: cashApplied }]
                : []
              : currentMethodItem.allocationMethod && selectedMethod !== 'CASH'
                ? [{ method: currentMethodItem.allocationMethod, amountVnd: totalVnd }]
                : undefined,
          debtAmountVnd: isMultiMethod ? debtAmount : isDebtMethod ? totalVnd - cashApplied : 0,
        },
      );
      const changedTables = new Map(
        (result.tableSummaries ?? []).map((table) => [table.id, table]),
      );
      paymentCompleted = true;
      setOwnCheckoutCompleted(true);
      const paymentPrintIdentity = printIdentityAfterCheckout(result, andPrint);
      if (changedTables.size > 0) {
        queryClient.setQueryData<PosTable[]>(['pos-tables'], (cached) => {
          if (!cached) return cached;
          return cached.map((table) => changedTables.get(table.id) ?? table);
        });
      }
      queryClient.setQueryData<PosOverviewSnapshot>(['pos-overview'], (cached) => {
        if (!cached) return cached;
        return {
          ...cached,
          tables: cached.tables.map((table) => changedTables.get(table.id) ?? table),
          orders: cached.orders.filter((order) => order.id !== quote.data!.order.id),
          serverNowMs: Date.now(),
        };
      });
      queryClient.setQueryData<PosOverviewOrder[]>(['pos-orders-list'], (cached) =>
        cached?.filter((order) => order.id !== quote.data!.order.id),
      );
      if (quote.data.order.tableId && !changedTables.has(quote.data.order.tableId)) {
        void queryClient.invalidateQueries({ queryKey: ['pos-overview'], refetchType: 'none' });
      }
      // The catalog response is popularity-ranked. Mark it stale after a completed
      // sale so the next order sees the latest ranking without refetching on the
      // payment screen.
      void queryClient.invalidateQueries({ queryKey: ['pos-catalog'], refetchType: 'none' });

      const resolvedCode =
        result.displayCode ||
        quote.data.order.displayCode ||
        (quote.data.order.id ? `HD-${quote.data.order.id.slice(0, 8).toUpperCase()}` : '—');
      const completedOrderId = quote.data.order.id;

      const printData = buildCurrentPaymentPrintData()!;
      printData.orderCode = resolvedCode;
      printData.invoiceCode = resolvedCode;
      const receiptOptions: PosReceiptPrintOptions = {
        data: printData,
        printSettings: printSettings.data,
        storeInfo: {
          storeName: staffContext.data?.storeName ?? null,
          phone: staffContext.data?.storePhone ?? null,
          address: staffContext.data?.storeAddress ?? null,
          bankName: selectedBankAccount?.bankBin ?? staffContext.data?.bankName ?? null,
          bankAccountNumber:
            selectedBankAccount?.accountNumber ?? staffContext.data?.bankAccountNumber ?? null,
          bankAccountName:
            selectedBankAccount?.accountName ?? staffContext.data?.bankAccountName ?? null,
        },
      };
      playPaymentSuccessSound({ dedupeKey: `payment:${completedOrderId}`, volume: 1.0 });
      const successData = {
        orderId: quote.data.order.id,
        invoiceId: result.invoiceId,
        orderType: quote.data.order.orderType,
        invoiceCode: resolvedCode,
        tableName:
          quote.data.order.tableName ||
          (quote.data.order.orderType === 'TAKEAWAY' ? 'Mang về' : 'Đơn hàng'),
        totalVnd: quote.data.totalVnd,
        method: currentMethodItem.backendMethod,
        printStatus: andPrint ? 'PRINTING' : 'SKIPPED',
        printError: null,
        receiptOptions,
        shownAt: Date.now(),
      } satisfies NonNullable<typeof paymentSuccessData>;
      if (!isDesktopOrTablet) setPaymentSuccessData(successData);
      if (paymentPrintIdentity) {
        void printReceipt(receiptOptions, paymentPrintIdentity)
          .then((printResult) => {
            setPaymentSuccessData((current) =>
              current?.orderId === completedOrderId
                ? {
                    ...current,
                    printStatus: receiptPrintStatus(printResult),
                    printError: printResult.success
                      ? null
                      : (printResult.message ?? 'Không thể in hóa đơn.'),
                  }
                : current,
            );
            if (!printResult.success) {
              messageApi.warning(
                `Thanh toán thành công nhưng chưa in được hóa đơn: ${printResult.message ?? 'Không rõ lỗi'}`,
              );
            }
          })
          .catch((error: unknown) => {
            setPaymentSuccessData((current) =>
              current?.orderId === completedOrderId
                ? {
                    ...current,
                    printStatus: 'FAILED',
                    printError: errorText(error),
                  }
                : current,
            );
            messageApi.warning(
              `Thanh toán thành công nhưng chưa in được hóa đơn: ${errorText(error)}`,
            );
          });
      }
      if (isDesktopOrTablet) {
        messageApi.success('Thanh toán thành công.');
        completePaidOrder({
          id: completedOrderId,
          orderType: quote.data.order.orderType,
        });
      }
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'ORDER_VERSION_CONFLICT' || error.code === 'PAYMENT_SNAPSHOT_INVALID')
      ) {
        queryClient.removeQueries({ queryKey: ['pos-payment-snapshot', orderId] });
        setPaymentSnapshotId(null);
        checkoutPreparationStartedRef.current = false;
        const refreshed = await quote.refetch();
        setPrepareCheckoutError(
          refreshed.data
            ? errorText(error)
            : `Không thể tải lại đơn hàng. ${errorText(refreshed.error)}`,
        );
      } else {
        messageApi.error(errorText(error));
      }
    } finally {
      // Keep the guard locked after a successful checkout. Printing/reprinting is a
      // separate action and must never re-enter checkout for the same order.
      paymentSubmissionGuardRef.current.finish(paymentCompleted);
      setSubmitting(false);
    }
  };

  const attachCustomerDuringCheckout = async (customer: CustomerSummary | null) => {
    if (!quote.data || customerSaving) return;
    setCustomerSaving(true);
    try {
      let currentQuote = quote.data;
      const shouldRefreeze = Boolean(
        currentQuote.time && currentQuote.order.status === 'PAYMENT_PENDING',
      );
      if (shouldRefreeze) {
        const resumed = await jsonRequest<{
          orderId: string;
          status: 'OPEN';
          resumedAt: number;
          quote: OrderQuote;
        }>(
          `/api/v1/pos/orders/${orderId}/resume-checkout`,
          { expectedOrderVersion: currentQuote.order.version },
          { headers: mutationHeaders(csrf) },
        );
        currentQuote = resumed.quote;
      }
      const updated = await jsonRequest<OrderMutationSnapshot>(
        `/api/v1/pos/orders/${orderId}/guest`,
        {
          expectedOrderVersion: currentQuote.order.version,
          guestCount: currentQuote.order.guestCount ?? 1,
          customerId: customer?.id ?? null,
        },
        { method: 'PATCH', headers: mutationHeaders(csrf) },
      );
      currentQuote = updated.quote;
      if (shouldRefreeze) {
        const stopped = await jsonRequest<PaymentSnapshotResult>(
          `/api/v1/pos/orders/${orderId}/stop-time`,
          { expectedOrderVersion: currentQuote.order.version },
          { headers: mutationHeaders(csrf) },
        );
        currentQuote = stopped.quote;
        setPaymentSnapshotId(stopped.paymentSnapshotId);
        queryClient.setQueryData(['pos-payment-snapshot', orderId], stopped);
      }
      queryClient.setQueryData(['pos-order-quote', orderId], currentQuote);
      setCustomerModalOpen(false);
      messageApi.success(customer ? 'Đã cập nhật khách hàng.' : 'Đã chuyển về khách lẻ.');
    } catch (error) {
      messageApi.error(errorText(error));
    } finally {
      setCustomerSaving(false);
    }
  };

  const selectPaymentMethod = (method: PaymentMethodType) => {
    if (method === 'BANK_TRANSFER' && bankAccounts.length === 0) {
      messageApi.warning('Cửa hàng chưa cấu hình tài khoản ngân hàng.');
      return;
    }
    setSelectedMethod(method);
    if (method === 'DEBT') {
      setCashApplied(0);
      setBankApplied(0);
      setDebtAmount(totalVnd);
    } else {
      setDebtAmount(0);
    }
    if (cashReceived === null || cashReceived === 0) setCashReceived(totalVnd);
  };

  const productItems = (quote.data?.items ?? []).filter((item) => !item.promotionGift);
  const productCount = productItems.reduce(
    (sum, item) => sum + (item.productType === 'WEIGHT' ? 1 : item.quantityMilli / 1000),
    0,
  );
  const productTotalVnd = productItems.reduce((sum, item) => sum + item.grossLineTotalVnd, 0);
  const timeTotalVnd = quote.data?.time?.amountAfterRoundingVnd ?? 0;
  const transferQrUrl = selectedBankAccount
    ? buildFixedVietQrImageUrl({
        bankIdentifier: selectedBankAccount.bankBin,
        accountNumber: selectedBankAccount.accountNumber,
        accountName: selectedBankAccount.accountName,
        template: 'compact2',
      })
    : null;
  const primaryActionDisabled =
    !quote.data ||
    preparingCheckout ||
    (selectedMethod === 'CASH' && (cashReceived ?? 0) < totalVnd) ||
    (selectedMethod === 'BANK_TRANSFER' && !selectedBankAccount) ||
    (selectedMethod === 'DEBT' && !quote.data?.order.customerId) ||
    (isMultiMethod && cashApplied + bankApplied + debtAmount !== totalVnd) ||
    (isMultiMethod && bankApplied > 0 && !selectedBankAccount);
  const advancedPaymentMenu: MenuProps = {
    items: [
      { key: 'preview', label: 'Xem trước hóa đơn', icon: <FileTextOutlined /> },
      { key: 'pay-only', label: 'Thanh toán không in', icon: <CheckCircleOutlined /> },
      {
        key: 'multi',
        label: isMultiMethod ? 'Tắt thanh toán kết hợp' : 'Thanh toán kết hợp',
        icon: <SwapOutlined />,
      },
    ],
    onClick: ({ key }) => {
      if (key === 'preview') setPaymentPreviewOpen(true);
      if (key === 'pay-only') void handleConfirmPayment(false);
      if (key === 'multi') {
        const enabled = !isMultiMethod;
        setIsMultiMethod(enabled);
        if (enabled) {
          setCashApplied(totalVnd);
          setBankApplied(0);
          setDebtAmount(0);
        }
      }
    },
  };
  const [isDesktopOrTablet, setIsDesktopOrTablet] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );

  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktopOrTablet(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  const methodDetail = isMultiMethod ? (
    <div className="payment-workspace__allocations">
      <label>
        Tiền mặt
        <InputNumber
          min={0}
          max={totalVnd}
          value={cashApplied}
          onChange={(value) => setCashApplied(Number(value ?? 0))}
          formatter={(value) => `${value ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/gu, ',')}
          parser={(value) => Number((value ?? '').replaceAll(',', ''))}
          addonAfter="đ"
        />
      </label>
      <label>
        Chuyển khoản
        <InputNumber
          min={0}
          max={totalVnd}
          value={bankApplied}
          onChange={(value) => setBankApplied(Number(value ?? 0))}
          formatter={(value) => `${value ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/gu, ',')}
          parser={(value) => Number((value ?? '').replaceAll(',', ''))}
          addonAfter="đ"
        />
      </label>
      <label>
        Ghi nợ
        <InputNumber
          min={0}
          max={totalVnd}
          value={debtAmount}
          onChange={(value) => setDebtAmount(Number(value ?? 0))}
          formatter={(value) => `${value ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/gu, ',')}
          parser={(value) => Number((value ?? '').replaceAll(',', ''))}
          addonAfter="đ"
        />
      </label>
      {bankApplied > 0 ? (
        <Select<string>
          className="payment-bank-picker-select"
          value={selectedBankAccount?.id ?? null}
          placeholder="Chọn tài khoản nhận tiền"
          options={bankAccounts.map((account) => ({
            value: account.id,
            label: formatBankAccountOption(account),
          }))}
          onChange={(value) => setSelectedBankAccountId(value)}
        />
      ) : null}
      <Typography.Text
        type={cashApplied + bankApplied + debtAmount === totalVnd ? 'success' : 'danger'}
      >
        Còn lại: {formatMoney(totalVnd - cashApplied - bankApplied - debtAmount)}
      </Typography.Text>
    </div>
  ) : selectedMethod === 'CASH' ? (
    <div className="payment-workspace__cash-detail">
      <div className="payment-workspace__amount-input">
        <span className="payment-workspace__currency">VND</span>
        <InputNumber
          min={0}
          value={cashReceived}
          onChange={(value) => setCashReceived(Number(value ?? 0))}
          formatter={(value) => `${value ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/gu, ',')}
          parser={(value) => Number((value ?? '').replaceAll(',', ''))}
          controls={false}
        />
      </div>
      <div className="payment-workspace__quick-cash">
        {quickCashAmounts(totalVnd).map((amount) => (
          <button type="button" key={amount} onClick={() => setCashReceived(amount)}>
            {formatMoney(amount)}
          </button>
        ))}
      </div>
      <div className="payment-workspace__change">
        <span>Tiền thừa trả khách</span>
        <strong>{formatMoney(changeVnd)}</strong>
      </div>
    </div>
  ) : selectedMethod === 'BANK_TRANSFER' ? (
    <div className="payment-workspace__bank-detail">
      {bankAccounts.length > 1 ? (
        <div className="payment-bank-picker-row">
          <span className="payment-bank-picker-label">Tài khoản nhận:</span>
          <Select<string>
            className="payment-bank-picker-select"
            value={selectedBankAccount?.id ?? null}
            placeholder="Chọn tài khoản nhận tiền"
            options={bankAccounts.map((account) => ({
              value: account.id,
              label: formatBankAccountOption(account),
            }))}
            onChange={(value) => setSelectedBankAccountId(value)}
            style={{ width: '100%' }}
          />
        </div>
      ) : null}

      {transferQrUrl && selectedBankAccount ? (
        <div className="payment-vietqr-card payment-vietqr-card--hero">
          <div className="payment-vietqr-bank-header">
            <span className="payment-vietqr-bank-tag">
              <BankOutlined style={{ color: 'var(--pos-primary, #0975f7)', fontSize: 16 }} />
              <span>
                {selectedBankAccount.bankName || selectedBankAccount.bankCode || 'Ngân hàng'}
                {selectedBankAccount.accountNumber ? ` · ${selectedBankAccount.accountNumber}` : ''}
                {selectedBankAccount.accountName ? ` · ${selectedBankAccount.accountName}` : ''}
              </span>
            </span>
            {selectedBankAccount.isDefault ? (
              <Tag color="blue" style={{ margin: 0 }}>
                Mặc định
              </Tag>
            ) : null}
          </div>

          <div className="payment-vietqr-hero-wrap">
            <button
              type="button"
              className="payment-workspace__qr payment-workspace__qr--hero"
              onClick={() => setQrModalOpen(true)}
              title="Nhấn để phóng to mã QR"
            >
              <img src={transferQrUrl} alt="VietQR thanh toán" />
              <span className="payment-workspace__qr-overlay">
                <QrcodeOutlined /> Phóng to QR
              </span>
            </button>
            <div className="payment-vietqr-hero-caption">
              <div className="payment-vietqr-hero-amount">
                {formatMoney(isMultiMethod ? bankApplied : totalVnd)}
              </div>
              <div className="payment-vietqr-hint">
                Quét mã bằng ứng dụng ngân hàng bất kỳ để thanh toán
              </div>
            </div>
          </div>
        </div>
      ) : (
        <Alert type="warning" showIcon message="Chưa có tài khoản ngân hàng nhận chuyển khoản." />
      )}
    </div>
  ) : (
    <div className="payment-workspace__debt-detail">
      <div>
        <span>Ghi công nợ</span>
        <strong>{formatMoney(totalVnd)}</strong>
      </div>
      {quote.data?.order.customerId ? (
        <Alert
          type="info"
          showIcon
          message={`Khoản nợ được ghi cho ${quote.data.order.customerName || 'khách hàng'}.`}
        />
      ) : (
        <Alert type="error" showIcon message="Vui lòng chọn khách hàng trước khi ghi nợ." />
      )}
    </div>
  );

  const paymentPage = (
    <div className="staff-payment-page">
      {holder}
      <AnimatePresence>
        {showMobileMorphEntry ? (
          <motion.div
            key="mobile-payment-morph-entry"
            className="staff-mobile-payment-morph staff-mobile-payment-morph--entry"
            aria-hidden="true"
            initial={{ opacity: 1 }}
            animate={{ opacity: quoteReady ? 0 : 1 }}
            transition={{
              delay: quoteReady ? 0.06 : 0,
              duration: quoteReady ? 0.34 : 0,
              ease: [0.16, 1, 0.3, 1],
            }}
            onAnimationComplete={() => {
              if (quoteReady) setShowMobileMorphEntry(false);
            }}
          >
            <motion.span
              className="staff-mobile-payment-morph__mark"
              initial={{ opacity: 1, scale: 1 }}
              animate={
                quoteReady
                  ? { opacity: 0, scale: 1.12 }
                  : { opacity: [0.82, 1, 0.82], scale: [0.96, 1.04, 0.96] }
              }
              transition={
                quoteReady
                  ? { duration: 0.28, ease: 'easeOut' }
                  : { duration: 1.25, ease: 'easeInOut', repeat: Infinity }
              }
            >
              <CreditCardOutlined />
            </motion.span>
          </motion.div>
        ) : null}
      </AnimatePresence>
      <header
        className={`staff-payment-page__header${presentation === 'drawer' ? ' is-drawer' : ''}`}
      >
        <Button
          type="text"
          icon={presentation === 'drawer' ? <CloseOutlined /> : <LeftOutlined />}
          loading={returningToOrder || preparingCheckout}
          disabled={returningToOrder || preparingCheckout || submitting}
          className="staff-payment-page__back-btn"
          aria-label="Quay lại đơn hàng"
          onClick={() => void handleBackToOrder()}
        />
        <div className="staff-payment-page__heading-copy">
          <Typography.Title level={4} className="staff-payment-page__title">
            {presentation === 'drawer' && quote.data
              ? `Thanh toán #${quote.data.order.displayCode || quote.data.order.id.slice(0, 6).toUpperCase()} · ${[quote.data.order.tableName, quote.data.order.areaName].filter(Boolean).join(' / ') || 'Đơn mang về'}`
              : 'Thanh toán'}
          </Typography.Title>
          {quote.data ? (
            <span>
              {presentation === 'drawer' ? (
                formatDateTime(Date.now())
              ) : (
                <>
                  #{quote.data.order.displayCode || quote.data.order.id.slice(0, 6).toUpperCase()}
                  {quote.data.order.tableName ? ` · ${quote.data.order.tableName}` : ''}
                  {quote.data.order.areaName ? ` / ${quote.data.order.areaName}` : ''}
                </>
              )}
            </span>
          ) : null}
        </div>
        {presentation === 'page' ? (
          <Button
            type="text"
            icon={<FileTextOutlined />}
            className="staff-payment-page__preview-btn"
            aria-label="Xem trước hóa đơn"
            onClick={() => setPaymentPreviewOpen(true)}
          />
        ) : (
          <div className="staff-payment-page__header-spacer" />
        )}
      </header>

      {!quoteReady ? (
        <div style={{ padding: 40, textAlign: 'center' }}>
          {!quote.isFetching && (quote.isError || quote.isRefetchError) ? (
            <Alert
              type="error"
              showIcon
              title="Không thể xác minh dữ liệu thanh toán"
              description={errorText(quote.error)}
              action={
                <Space>
                  <Button onClick={() => navigate('/pos/areas')}>Về khu vực</Button>
                  <Button type="primary" onClick={() => void quote.refetch()}>
                    Thử lại
                  </Button>
                </Space>
              }
            />
          ) : (
            <Spin size="large" description="Đang xác minh số tiền mới nhất..." />
          )}
        </div>
      ) : quote.isError || !quote.data ? (
        <div style={{ padding: 40 }}>
          <Alert
            type="error"
            showIcon
            title="Không thể tải thông tin đơn hàng"
            description="Đơn hàng không tồn tại hoặc đã kết thúc."
            action={
              <Button type="primary" onClick={() => navigate('/pos/areas')}>
                Về khu vực
              </Button>
            }
          />
        </div>
      ) : prepareCheckoutError ? (
        <div style={{ padding: 40 }}>
          <Alert
            type="error"
            showIcon
            title="Chưa thể chốt số tiền thanh toán"
            description={prepareCheckoutError}
            action={
              <Button
                type="primary"
                onClick={() => {
                  checkoutPreparationStartedRef.current = false;
                  setPrepareCheckoutError(null);
                  void quote.refetch();
                }}
              >
                Thử lại
              </Button>
            }
          />
        </div>
      ) : preparingCheckout || (quote.data.time && quote.data.order.status === 'OPEN') ? (
        <div style={{ padding: 40, textAlign: 'center' }}>
          <Spin size="large" description="Đang dừng giờ và chốt số tiền trên máy chủ..." />
        </div>
      ) : (
        <>
          {presentation === 'drawer' || isDesktopOrTablet ? (
            <div className="payment-workspace payment-workspace--desktop">
              <section className="payment-workspace__order-column">
                <button
                  type="button"
                  className="payment-workspace__customer"
                  onClick={() => setCustomerModalOpen(true)}
                >
                  <UserOutlined />
                  <span>
                    <strong>{quote.data.order.customerName || 'Khách lẻ'}</strong>
                    {quote.data.order.customerPhone ? (
                      <small>{quote.data.order.customerPhone}</small>
                    ) : null}
                  </span>
                  <RightOutlined />
                </button>
                <div className="payment-workspace__items">
                  <div className="payment-workspace__items-heading">
                    <span>Mặt hàng</span>
                    <span>SL</span>
                    <span>Thành tiền</span>
                  </div>
                  {productItems.map((item) => (
                    <div className="payment-workspace__item" key={item.id}>
                      <span>
                        <strong>{item.productName}</strong>
                        {isCustomVariantName(item.variantName) ? (
                          <small>{item.variantName}</small>
                        ) : null}
                      </span>
                      <span>{formatDecimal(item.quantityMilli / 1000)}</span>
                      <b>{formatMoney(item.netLineTotalVnd)}</b>
                    </div>
                  ))}
                  {quote.data.time ? (
                    <div className="payment-workspace__time-row">
                      <ClockCircleOutlined />
                      <span>
                        <strong>Tiền giờ</strong>
                        <small>{formatElapsed(quote.data.time.elapsedSeconds)}</small>
                      </span>
                      <b>{formatMoney(timeTotalVnd)}</b>
                    </div>
                  ) : null}
                </div>
                <div className="payment-workspace__order-total">
                  <span>Tổng cộng</span>
                  <strong>{formatMoney(totalVnd)}</strong>
                </div>
              </section>

              <section className="payment-workspace__transaction-column">
                <div className="payment-workspace__section-heading">
                  <strong>Chi tiết giao dịch</strong>
                  <Dropdown menu={advancedPaymentMenu} trigger={['click']}>
                    <Button icon={<EllipsisOutlined />} aria-label="Tùy chọn thanh toán">
                      Tùy chọn
                    </Button>
                  </Dropdown>
                </div>
                <div className="payment-workspace__summary">
                  <div>
                    <span>Tổng tiền hàng</span>
                    <b>{formatMoney(productTotalVnd)}</b>
                  </div>
                  {timeTotalVnd > 0 ? (
                    <div>
                      <span>Tiền giờ</span>
                      <b>{formatMoney(timeTotalVnd)}</b>
                    </div>
                  ) : null}
                  <div>
                    <span>Giảm giá</span>
                    <b>-{formatMoney(quote.data.discountTotalVnd)}</b>
                  </div>
                  <div className="is-total">
                    <span>Khách cần trả</span>
                    <b>{formatMoney(totalVnd)}</b>
                  </div>
                </div>
                <div className="payment-workspace__method-radios is-horizontal">
                  {PAYMENT_METHODS.map((method) => {
                    const disabled = method.key === 'BANK_TRANSFER' && bankAccounts.length === 0;
                    return (
                      <button
                        type="button"
                        key={method.key}
                        disabled={disabled}
                        className={
                          selectedMethod === method.key && !isMultiMethod ? 'is-active' : ''
                        }
                        onClick={() => {
                          setIsMultiMethod(false);
                          selectPaymentMethod(method.key);
                        }}
                      >
                        <span className="payment-workspace__method-icon">{method.icon}</span>
                        <span className="payment-workspace__method-text">
                          <strong>{method.label}</strong>
                        </span>
                        <span className="payment-workspace__radio" />
                      </button>
                    );
                  })}
                </div>
                <div className="payment-workspace__method-detail">{methodDetail}</div>
                <div className="payment-workspace__submit">
                  <Button
                    type="primary"
                    size="large"
                    loading={submitting}
                    disabled={primaryActionDisabled}
                    icon={<PrinterOutlined />}
                    onClick={() => void handleConfirmPayment(true)}
                  >
                    {selectedMethod === 'DEBT' ? 'Ghi nợ & in' : 'Thanh toán & in'}:{' '}
                    {formatMoney(totalVnd)}
                  </Button>
                </div>
              </section>
            </div>
          ) : (
            <div className="payment-workspace payment-workspace--mobile">
              <main className="payment-mobile__content">
                <button
                  type="button"
                  className="payment-workspace__customer"
                  onClick={() => setCustomerModalOpen(true)}
                >
                  <span className="payment-mobile__customer-icon">
                    <UserOutlined />
                  </span>
                  <span>
                    <strong>{quote.data.order.customerName || 'Khách lẻ'}</strong>
                    {quote.data.order.customerPhone ? (
                      <small>{quote.data.order.customerPhone}</small>
                    ) : null}
                  </span>
                  <RightOutlined />
                </button>
                <div className="payment-mobile__summary">
                  <div>
                    <span>
                      Tổng tiền hàng <em>{formatDecimal(productCount)}</em>
                    </span>
                    <b>{formatMoney(productTotalVnd)}</b>
                  </div>
                  {timeTotalVnd > 0 ? (
                    <div>
                      <span>Tiền giờ</span>
                      <b>{formatMoney(timeTotalVnd)}</b>
                    </div>
                  ) : null}
                  <div>
                    <span>Giảm giá</span>
                    <b>{formatMoney(quote.data.discountTotalVnd)}</b>
                  </div>
                  <div className="is-total">
                    <span>Khách cần trả</span>
                    <b>{formatMoney(totalVnd)}</b>
                  </div>
                </div>
                <div className="payment-mobile__methods-title">
                  <strong>PHƯƠNG THỨC THANH TOÁN</strong>
                  <Dropdown menu={advancedPaymentMenu} trigger={['click']}>
                    <Button
                      size="small"
                      icon={<EllipsisOutlined />}
                      aria-label="Tùy chọn thanh toán"
                    >
                      Tùy chọn
                    </Button>
                  </Dropdown>
                </div>
                <div className="payment-workspace__method-radios is-vertical">
                  {PAYMENT_METHODS.map((method) => {
                    const active = selectedMethod === method.key && !isMultiMethod;
                    const disabled = method.key === 'BANK_TRANSFER' && bankAccounts.length === 0;
                    return (
                      <div
                        className={`payment-mobile__method${active ? ' is-active' : ''}`}
                        key={method.key}
                      >
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setIsMultiMethod(false);
                            selectPaymentMethod(method.key);
                          }}
                        >
                          <span className="payment-workspace__radio" />
                          <strong>{method.label}</strong>
                        </button>
                        {active ? (
                          <div className="payment-mobile__method-detail">{methodDetail}</div>
                        ) : null}
                      </div>
                    );
                  })}
                  {isMultiMethod ? (
                    <div className="payment-mobile__method is-active">
                      <button type="button">
                        <span className="payment-workspace__radio" />
                        <strong>Kết hợp</strong>
                      </button>
                      <div className="payment-mobile__method-detail">{methodDetail}</div>
                    </div>
                  ) : null}
                </div>
              </main>
              <footer className="payment-mobile__footer">
                <Button
                  type="primary"
                  size="large"
                  loading={submitting}
                  disabled={primaryActionDisabled}
                  onClick={() => void handleConfirmPayment(false)}
                >
                  {selectedMethod === 'DEBT' && !isMultiMethod ? 'Ghi nợ' : 'Thanh toán'}:{' '}
                  {formatMoney(totalVnd)}
                </Button>
              </footer>
            </div>
          )}
        </>
      )}

      <Modal
        open={qrModalOpen}
        title={
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <QrcodeOutlined style={{ color: 'var(--pos-primary, #0877ee)', fontSize: 18 }} />
            <span>Mã QR Chuyển khoản - {quote.data?.order.tableName || 'Đơn hàng'}</span>
          </div>
        }
        footer={[
          <Button key="close" type="primary" size="large" onClick={() => setQrModalOpen(false)}>
            Đóng
          </Button>,
        ]}
        onCancel={() => setQrModalOpen(false)}
        centered
        width={420}
      >
        {(() => {
          if (!transferQrUrl) return null;
          return (
            <div style={{ textAlign: 'center', padding: '8px 0' }}>
              <img
                src={transferQrUrl}
                alt="VietQR Full"
                style={{
                  maxWidth: '100%',
                  width: '100%',
                  borderRadius: 12,
                  boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
                  border: '1px solid #e2e8f0',
                }}
              />
              <div
                style={{
                  marginTop: 14,
                  fontSize: 18,
                  fontWeight: 800,
                  color: 'var(--pos-primary, #0877ee)',
                }}
              >
                {formatMoney(totalVnd)}
              </div>
              <div style={{ marginTop: 4, color: '#64748b', fontSize: 13 }}>
                QR tài khoản cố định · nhập số tiền trong ứng dụng ngân hàng
              </div>
            </div>
          );
        })()}
      </Modal>
      {paymentPreviewOpen ? (
        <Suspense
          fallback={
            <ReceiptPreviewLoadingModal
              title="Xem trước hóa đơn thanh toán"
              onCancel={() => setPaymentPreviewOpen(false)}
            />
          }
        >
          <ReceiptPreviewModal
            open
            title="Xem trước hóa đơn thanh toán"
            options={paymentPreviewOptions}
            onCancel={() => setPaymentPreviewOpen(false)}
            previewOnly
          />
        </Suspense>
      ) : null}

      <Modal
        open={customerModalOpen}
        title="Chọn khách hàng"
        footer={null}
        onCancel={() => !customerSaving && setCustomerModalOpen(false)}
        width={680}
        className="pos-customer-selection-shell"
      >
        <PosCustomerSelector
          customerId={quote.data?.order.customerId ?? null}
          csrfToken={csrf}
          allowCreate
          reopenPickerOnDeselect
          onSelect={(customer) => attachCustomerDuringCheckout(customer)}
        />
      </Modal>

      {paymentSuccessData ? (
        <div className="pos-payment-celebration" role="alert" aria-live="assertive">
          <div className="pos-payment-celebration__card">
            <div className="pos-payment-celebration__icon-wrap">
              <div className="pos-payment-celebration__ring" />
              <svg className="pos-payment-celebration__checkmark" viewBox="0 0 52 52">
                <circle
                  className="pos-payment-celebration__circle"
                  cx="26"
                  cy="26"
                  r="24"
                  fill="none"
                />
                <path
                  className="pos-payment-celebration__check"
                  fill="none"
                  d="M14.1 27.2l7.1 7.2 16.7-16.8"
                />
              </svg>
            </div>

            <h3 className="pos-payment-celebration__title">Thanh toán thành công!</h3>
            <div className="pos-payment-celebration__amount">
              {formatMoney(paymentSuccessData.totalVnd)}
            </div>

            <div className="pos-payment-celebration__details">
              <div className="pos-payment-celebration__row">
                <span>Bàn / Đơn</span>
                <strong>{paymentSuccessData.tableName}</strong>
              </div>
              <div className="pos-payment-celebration__row">
                <span>Mã hóa đơn</span>
                <strong>{paymentSuccessData.invoiceCode}</strong>
              </div>
              <div className="pos-payment-celebration__row">
                <span>Phương thức</span>
                <strong>
                  {paymentSuccessData.method === 'BANK_TRANSFER' ? 'Chuyển khoản' : 'Tiền mặt'}
                </strong>
              </div>
              <div className="pos-payment-celebration__row">
                <span>Hóa đơn</span>
                <span
                  className={`pos-payment-celebration__print-badge is-${paymentSuccessData.printStatus === 'SENT' ? 'printed' : paymentSuccessData.printStatus.toLowerCase()}`}
                  title={paymentSuccessData.printError ?? undefined}
                >
                  {paymentSuccessData.printStatus === 'PRINTING'
                    ? 'Đang in tự động...'
                    : paymentSuccessData.printStatus === 'SENT'
                      ? 'Đã gửi lệnh in'
                      : paymentSuccessData.printStatus === 'PRINTED'
                        ? 'Đã in'
                        : paymentSuccessData.printStatus === 'FAILED'
                          ? 'Chưa in được'
                          : 'Chưa in'}
                </span>
              </div>
            </div>

            <div className="pos-payment-celebration__actions">
              <Button
                size="large"
                className="pos-payment-celebration__btn pos-payment-celebration__btn--complete"
                onClick={() => void handleCelebrationComplete()}
              >
                Hoàn tất
              </Button>
              <Button
                type="primary"
                size="large"
                icon={<PrinterOutlined />}
                loading={paymentSuccessData.printStatus === 'PRINTING'}
                className="pos-payment-celebration__btn pos-payment-celebration__btn--print"
                onClick={() => void handlePrintAfterPayment()}
              >
                In
              </Button>
            </div>
            <div className="pos-payment-celebration__countdown">
              Tự động đóng sau {celebrationCountdown}s
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
  return presentation === 'drawer' ? (
    <Drawer
      open
      placement="right"
      width={isDesktopOrTablet ? 'clamp(820px, 70vw, 1160px)' : '100%'}
      closable={false}
      maskClosable={!returningToOrder && !preparingCheckout && !submitting}
      styles={{ body: { padding: 0, overflow: 'hidden' } }}
      className="staff-payment-drawer"
      onClose={() => void handleBackToOrder()}
    >
      {paymentPage}
    </Drawer>
  ) : (
    paymentPage
  );
}

function StaffPosPortalReady({ bootstrap }: { bootstrap: AppBootstrapResponse }) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [notificationCenterOpen, setNotificationCenterOpen] = useState(false);
  const [desktopPayment, setDesktopPayment] = useState(() =>
    typeof window === 'undefined' ? false : window.innerWidth >= 1200,
  );
  const auth = { data: bootstrap.auth };
  const posContext = { data: bootstrap.pos?.context };
  const posTheme = usePosTheme(posContext.data);
  // Stable object: a new one each render makes antd rebuild its config context.
  const antdTheme = useMemo(
    () => ({ token: { colorPrimary: posThemePrimaryColor(posTheme, BRAND), borderRadius: 8 } }),
    [posTheme],
  );
  useEffect(() => {
    setPosPerformanceCsrfToken(auth.data?.csrfToken);
    return () => setPosPerformanceCsrfToken(null);
  }, [auth.data?.csrfToken]);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1200px)');
    const sync = () => setDesktopPayment(media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  const routePaymentOrderId =
    location.pathname.startsWith('/pos/orders/') && location.pathname.endsWith('/payment')
      ? location.pathname.split('/')[3]
      : undefined;
  const routeDesktopCheckoutOrderId =
    desktopPayment &&
    /^\/pos\/orders\/[^/]+$/u.test(location.pathname) &&
    new URLSearchParams(location.search).get('checkout') === '1'
      ? location.pathname.split('/')[3]
      : undefined;
  const checkoutActive = Boolean(routePaymentOrderId || routeDesktopCheckoutOrderId);
  const checkoutActiveOrderId = routePaymentOrderId ?? routeDesktopCheckoutOrderId;
  const previousCheckoutRef = useRef<{
    active: boolean;
    orderId: string | undefined;
  }>({ active: false, orderId: undefined });

  useEffect(() => {
    const previous = previousCheckoutRef.current;
    if (
      previous.active &&
      previous.orderId &&
      (!checkoutActive || previous.orderId !== checkoutActiveOrderId)
    ) {
      const currentQuote = queryClient.getQueryData<OrderQuote>([
        'pos-order-quote',
        previous.orderId,
      ]);
      if (currentQuote?.time && currentQuote.order.status === 'PAYMENT_PENDING') {
        armPaymentReturn(previous.orderId, currentQuote.order.version);
      }
    }
    previousCheckoutRef.current = { active: checkoutActive, orderId: checkoutActiveOrderId };
  }, [checkoutActive, checkoutActiveOrderId, queryClient]);
  if (auth.data.actor?.kind !== 'EMPLOYEE') {
    return <Navigate to="/?tab=employee&authError=SESSION_EXPIRED" replace />;
  }
  const grantedPermissions = posContext.data?.permissions ?? [];
  const canHandleQr =
    grantedPermissions.includes('qr_order.handle') || grantedPermissions.includes('order.manage');
  const canViewAreas = ['table.view', 'order.create', 'order.manage'].some((permission) =>
    grantedPermissions.includes(permission),
  );
  const canViewProductReport = grantedPermissions.includes('report.product');
  const canViewRevenueReport = [
    'report.revenue',
    'report.revenue.payment',
    'report.revenue.service',
    'report.revenue.cancelled',
    'report.revenue.staff',
  ].some((permission) => grantedPermissions.includes(permission));

  const isInvoiceDetail = location.pathname.startsWith('/pos/invoices/');
  const isInvoicesList =
    location.pathname === '/pos/invoices' || location.pathname.startsWith('/pos/invoices?');
  const isCatalogNewProduct = location.pathname === '/pos/catalog/products/new';
  const isCatalogEditProduct =
    location.pathname.startsWith('/pos/catalog/products/') && !isCatalogNewProduct;
  const isCatalogCategoryDetail =
    location.pathname.startsWith('/pos/catalog/categories/') &&
    location.pathname !== '/pos/catalog/categories';
  const isCatalogCategories = location.pathname === '/pos/catalog/categories';
  const isCatalogList =
    location.pathname === '/pos/catalog' ||
    location.pathname === '/pos/catalog/' ||
    location.pathname === '/pos/catalog/products' ||
    location.pathname.startsWith('/pos/catalog/products?');
  const isCatalog =
    isCatalogNewProduct ||
    isCatalogEditProduct ||
    isCatalogCategoryDetail ||
    isCatalogCategories ||
    isCatalogList;
  const isPrinterSettings = location.pathname === '/pos/printers';
  const isProductReport = location.pathname === '/pos/reports/products';
  const isRevenueReport = location.pathname === '/pos/reports/revenue';

  // Customer routes
  const isCustomerNew = location.pathname === '/pos/customers/new';
  const isCustomerEdit =
    location.pathname.startsWith('/pos/customers/') &&
    location.pathname.endsWith('/edit') &&
    !location.pathname.includes('/groups');
  const isCustomerGroupNew = location.pathname === '/pos/customers/groups/new';
  const isCustomerGroupEdit =
    location.pathname.startsWith('/pos/customers/groups/') &&
    location.pathname !== '/pos/customers/groups' &&
    !isCustomerGroupNew;
  const isCustomerGroups = location.pathname === '/pos/customers/groups';
  const isCustomerDetail =
    location.pathname.startsWith('/pos/customers/') &&
    !isCustomerNew &&
    !isCustomerEdit &&
    !location.pathname.includes('/groups');
  const isCustomerList =
    location.pathname === '/pos/customers' ||
    location.pathname === '/pos/customers/' ||
    location.pathname.startsWith('/pos/customers?');
  const isCustomer =
    isCustomerNew ||
    isCustomerEdit ||
    isCustomerGroupNew ||
    isCustomerGroupEdit ||
    isCustomerGroups ||
    isCustomerDetail ||
    isCustomerList;

  // Staff routes
  const isStaffNew = location.pathname === '/pos/staff/new';
  const isStaffEdit = location.pathname.startsWith('/pos/staff/') && !isStaffNew;
  const isStaffList =
    location.pathname === '/pos/staff' ||
    location.pathname === '/pos/staff/' ||
    location.pathname.startsWith('/pos/staff?');
  const isStaff = isStaffNew || isStaffEdit || isStaffList;

  const isDetail =
    location.pathname.startsWith('/pos/orders/') && location.pathname.endsWith('/detail');
  const isPayment =
    location.pathname.startsWith('/pos/orders/') && location.pathname.endsWith('/payment');
  const isEditor = location.pathname.startsWith('/pos/orders/') && !isPayment && !isDetail;
  const isFullScreen =
    isInvoiceDetail ||
    isPayment ||
    isEditor ||
    isDetail ||
    isCatalog ||
    isRevenueReport ||
    isProductReport ||
    isPrinterSettings ||
    isCustomer ||
    isStaff;
  const active = location.pathname.startsWith('/pos/qr-order')
    ? 'qr'
    : location.pathname.startsWith('/pos/more') ||
        isInvoicesList ||
        isCatalog ||
        isRevenueReport ||
        isProductReport ||
        isPrinterSettings ||
        isCustomer ||
        isStaff
      ? 'more'
      : 'areas';

  const detailOrderId = isDetail ? location.pathname.split('/')[3] : undefined;
  const paymentOrderId = isPayment ? location.pathname.split('/')[3] : undefined;

  return (
    <ConfigProvider theme={antdTheme}>
      <RealtimeProvider>
        <PosNotificationsProvider>
          <div
            className={`staff-pos-shell${isFullScreen ? ' staff-pos-shell--editor' : ''}${posThemeShellClass(posTheme)}`}
          >
            <PosThemeOverlay theme={posTheme} ground={!isFullScreen} />
            <PushNotificationControl csrfToken={auth.data.csrfToken} autoPrompt />
            {!isFullScreen ? (
              <StaffHeader
                context={auth.data}
                onOpenNotifications={() => setNotificationCenterOpen(true)}
              />
            ) : null}
            <div className="staff-pos-main">
              {isPrinterSettings ? (
                renderLazyPosRoute(
                  <StaffPrinterSettingsPage
                    csrfToken={auth.data.csrfToken}
                    storeName={posContext.data?.storeName ?? 'PRO POS'}
                    onBack={() => navigate('/pos/more')}
                  />,
                )
              ) : isRevenueReport ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {canViewRevenueReport ? (
                      renderLazyPosRoute(
                        <OwnerRevenueReportPage
                          apiPrefix="/api/v1/owner/analytics"
                          userPermissions={grantedPermissions}
                          onBack={() => navigate('/pos/more')}
                        />,
                      )
                    ) : (
                      <Alert
                        type="warning"
                        showIcon
                        title="Không có quyền xem báo cáo doanh thu"
                        description="Vai trò hiện tại chưa được cấp quyền báo cáo doanh thu."
                      />
                    )}
                  </div>
                </div>
              ) : isProductReport ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {canViewProductReport ? (
                      renderLazyPosRoute(
                        <OwnerProductReportPage
                          apiPrefix="/api/v1/owner/analytics"
                          onBack={() => navigate('/pos/more')}
                        />,
                      )
                    ) : (
                      <Alert
                        type="warning"
                        showIcon
                        title="Không có quyền xem báo cáo mặt hàng"
                        description="Vai trò hiện tại chưa được cấp quyền báo cáo mặt hàng."
                      />
                    )}
                  </div>
                </div>
              ) : isInvoiceDetail ? (
                <InvoicePage />
              ) : isInvoicesList ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerInvoicesPage
                        apiPrefix="/api/v1/pos/invoices"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/more')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCustomerNew ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerCustomerFormPage
                        baseRoute="/pos/customers"
                        apiPrefix="/api/v1/pos/customers"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/customers')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCustomerEdit ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerCustomerFormPage
                        customerId={location.pathname.split('/')[3]!}
                        baseRoute="/pos/customers"
                        apiPrefix="/api/v1/pos/customers"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() =>
                          navigate(`/pos/customers/${location.pathname.split('/')[3]!}`)
                        }
                      />,
                    )}
                  </div>
                </div>
              ) : isCustomerGroupNew ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerCustomerGroupFormPage
                        baseRoute="/pos/customers/groups"
                        apiPrefix="/api/v1/pos/customers"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/customers/groups')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCustomerGroupEdit ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerCustomerGroupFormPage
                        groupId={location.pathname.split('/')[4]!}
                        baseRoute="/pos/customers/groups"
                        apiPrefix="/api/v1/pos/customers"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/customers/groups')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCustomerGroups ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerCustomerGroupListPage
                        baseRoute="/pos/customers/groups"
                        apiPrefix="/api/v1/pos/customers"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/customers')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCustomerDetail ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerCustomerDetailPage
                        customerId={location.pathname.split('/')[3]!}
                        baseRoute="/pos/customers"
                        apiPrefix="/api/v1/pos/customers"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/customers')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCustomerList ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerCustomerListPage
                        baseRoute="/pos/customers"
                        apiPrefix="/api/v1/pos/customers"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/more')}
                      />,
                    )}
                  </div>
                </div>
              ) : isStaffNew ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerEmployeeFormPage
                        baseRoute="/pos/staff"
                        apiPrefix="/api/v1/pos/staff"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/staff')}
                      />,
                    )}
                  </div>
                </div>
              ) : isStaffEdit ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerEmployeeFormPage
                        userId={location.pathname.split('/').at(-1)!}
                        baseRoute="/pos/staff"
                        apiPrefix="/api/v1/pos/staff"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/staff')}
                      />,
                    )}
                  </div>
                </div>
              ) : isStaffList ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerStaffListPage
                        baseRoute="/pos/staff"
                        apiPrefix="/api/v1/pos/staff"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/more')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCatalogNewProduct ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerProductFormPage
                        baseRoute="/pos/catalog"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/catalog/products')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCatalogEditProduct ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerProductFormPage
                        productId={location.pathname.split('/').at(-1)!}
                        baseRoute="/pos/catalog"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/catalog/products')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCatalogCategoryDetail ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerCategoryDetailPage
                        categoryId={location.pathname.split('/').at(-1)!}
                        baseRoute="/pos/catalog"
                        userPermissions={posContext.data?.permissions}
                        onBack={() => navigate('/pos/catalog/categories')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCatalogCategories ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerCategoryListPage
                        baseRoute="/pos/catalog"
                        userPermissions={posContext.data?.permissions}
                        onBack={() => navigate('/pos/catalog/products')}
                      />,
                    )}
                  </div>
                </div>
              ) : isCatalogList ? (
                <div className="staff-invoices-shell">
                  <div className="staff-invoices-container">
                    {renderLazyPosRoute(
                      <OwnerProductListPage
                        baseRoute="/pos/catalog"
                        userPermissions={posContext.data?.permissions}
                        isOwner={false}
                        onBack={() => navigate('/pos/more')}
                      />,
                    )}
                  </div>
                </div>
              ) : isDetail && detailOrderId ? (
                renderLazyPosRoute(<OrderDetailPage orderId={detailOrderId} />)
              ) : isPayment && paymentOrderId ? (
                desktopPayment ? (
                  <>
                    <OrderEditor
                      auth={auth.data}
                      orderIdOverride={paymentOrderId}
                      suppressPaymentAutoResume
                    />
                    <PaymentPage orderId={paymentOrderId} auth={auth.data} presentation="drawer" />
                  </>
                ) : (
                  <PaymentPage orderId={paymentOrderId} auth={auth.data} presentation="page" />
                )
              ) : isEditor ? (
                <OrderEditor auth={auth.data} />
              ) : active === 'qr' ? (
                canHandleQr ? (
                  <QrOrderPage />
                ) : (
                  <div style={{ padding: 24 }}>
                    <Alert
                      type="warning"
                      showIcon
                      title="Không có quyền xử lý QR Order"
                      description="Vai trò hiện tại chưa được cấp quyền xử lý yêu cầu từ QR Order."
                    />
                  </div>
                )
              ) : active === 'more' ? (
                <MorePage auth={auth.data} />
              ) : canViewAreas ? (
                <Navigate to="/pos/areas" replace />
              ) : (
                <div style={{ padding: 24 }}>
                  <Alert
                    type="warning"
                    showIcon
                    title="Không có quyền xem khu vực"
                    description="Vai trò hiện tại chưa được cấp quyền xem bàn hoặc quản lý đơn hàng."
                  />
                </div>
              )}
            </div>
            {!isFullScreen ? <StaffBottomNav active={active} /> : null}
            <StaffNotificationCenter
              open={notificationCenterOpen}
              onClose={() => setNotificationCenterOpen(false)}
            />
          </div>
        </PosNotificationsProvider>
      </RealtimeProvider>
    </ConfigProvider>
  );
}

export function StaffPosPortalPage({
  bootstrap,
  bootstrapError,
  bootstrapLoading = false,
  retryBootstrap,
}: {
  bootstrap?: AppBootstrapResponse;
  bootstrapError?: Error | null;
  bootstrapLoading?: boolean;
  retryBootstrap?: () => void;
}) {
  if (bootstrapLoading || !bootstrap) {
    return bootstrapError ? (
      <div className="pos-app-splash" role="alert">
        <div className="pos-app-splash__content">
          <strong>Chưa thể tải dữ liệu POS</strong>
          <div className="pos-app-splash__message">{errorText(bootstrapError)}</div>
          <Button type="primary" onClick={retryBootstrap}>
            Thử lại
          </Button>
        </div>
      </div>
    ) : (
      <PosAppSplash message="Đang nạp dữ liệu POS..." />
    );
  }
  return <StaffPosPortalReady bootstrap={bootstrap} />;
}
