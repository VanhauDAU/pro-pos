import { CheckCircleFilled } from '@ant-design/icons';
import { isChristmasSeason, type PosTheme } from '@contracts/pos-theme';
import { FestiveScene } from '@client/features/pos/PosFestive';
import './pos-theme-picker.css';

const OPTIONS: Array<{
  value: PosTheme;
  title: string;
  description: string;
  features: string[];
}> = [
  {
    value: 'default',
    title: 'Giao diện thường',
    description: 'Gọn gàng, không hiệu ứng.',
    features: [],
  },
  {
    value: 'christmas_lite',
    title: 'Noel nhẹ nhàng',
    description: 'Dây đèn lấp lánh và tuyết rơi thưa.',
    features: ['Dây đèn', 'Tuyết rơi'],
  },
  {
    value: 'christmas',
    title: 'Noel đầy đủ',
    description: 'Thêm cây thông, ông già Noel và tuần lộc kéo xe lướt qua thanh dưới.',
    features: ['Dây đèn', 'Tuyết rơi', 'Cây thông', 'Ông già Noel', 'Tuần lộc'],
  },
];

function MiniPos({ theme }: { theme: PosTheme }) {
  return (
    <div className={`pos-theme-preview${theme === 'default' ? '' : ' pos-theme-preview--festive'}`}>
      <div className="pos-theme-preview__header">
        <span className="pos-theme-preview__logo" />
        <span className="pos-theme-preview__search" />
        <span className="pos-theme-preview__avatar" />
      </div>
      <div className="pos-theme-preview__tables">
        {Array.from({ length: 6 }, (_, index) => (
          <span key={index} className={index === 1 || index === 4 ? 'is-busy' : undefined} />
        ))}
      </div>
      <div className="pos-theme-preview__nav">
        <span className="is-active" />
        <span />
        <span />
      </div>
      <FestiveScene theme={theme} ground contained />
    </div>
  );
}

export function PosThemePicker({
  value = 'default',
  onChange,
  activeTheme,
}: {
  value?: PosTheme;
  onChange?: (value: PosTheme) => void;
  /** The theme the POS is showing right now, to label it. */
  activeTheme?: PosTheme;
}) {
  const inSeason = isChristmasSeason(Date.now());
  return (
    <div className="pos-theme-picker">
      <div className="pos-theme-picker__grid" role="radiogroup" aria-label="Hiệu ứng giao diện POS">
        {OPTIONS.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              className={`pos-theme-option${selected ? ' is-selected' : ''}`}
              onClick={() => onChange?.(option.value)}
            >
              <MiniPos theme={option.value} />
              <span className="pos-theme-option__body">
                <span className="pos-theme-option__title">
                  {option.title}
                  {activeTheme === option.value ? (
                    <span className="pos-theme-option__live">Đang dùng</span>
                  ) : null}
                </span>
                <span className="pos-theme-option__desc">{option.description}</span>
                {option.features.length ? (
                  <span className="pos-theme-option__chips">
                    {option.features.map((feature) => (
                      <span key={feature}>{feature}</span>
                    ))}
                  </span>
                ) : null}
              </span>
              <CheckCircleFilled className="pos-theme-option__check" />
            </button>
          );
        })}
      </div>
      <p className="pos-theme-picker__note">
        {inSeason
          ? 'Hiệu ứng Noel áp dụng cho mọi máy POS ngay sau khi bấm Lưu, và tự tắt lúc 00:00 ngày 26/12 (giờ Việt Nam).'
          : 'Hiện chưa tới mùa Noel: mẫu đã chọn sẽ tự hiển thị từ 01/12 và tự tắt lúc 00:00 ngày 26/12 (giờ Việt Nam).'}
      </p>
    </div>
  );
}
