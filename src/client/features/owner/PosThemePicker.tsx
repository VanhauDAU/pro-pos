import { CheckCircleFilled } from '@ant-design/icons';
import {
  currentOrNextSeason,
  isThemeSeason,
  posThemeOccasion,
  posThemeSkin,
  type PosTheme,
  type PosThemeOccasion,
} from '@contracts/pos-theme';
import { FestiveScene } from '@client/features/pos/PosFestive';
import './pos-theme-picker.css';

type Option = {
  value: PosTheme;
  title: string;
  description: string;
  features: string[];
};

const BASIC: Option = {
  value: 'default',
  title: 'Giao diện thường',
  description: 'Gọn gàng, không hiệu ứng.',
  features: [],
};

const OCCASIONS: Record<PosThemeOccasion, { name: string; options: Option[] }> = {
  christmas: {
    name: 'Noel',
    options: [
      {
        value: 'christmas_lite',
        title: 'Noel nhẹ nhàng',
        description: 'Giữ màu cửa hàng, thêm dây đèn lấp lánh, tuyết rơi thưa và tiếng bấm nhẹ.',
        features: ['Dây đèn', 'Tuyết rơi', 'Tiếng bấm'],
      },
      {
        value: 'christmas',
        title: 'Noel đầy đủ',
        description:
          'Đổi màu chủ đạo sang đỏ Noel, nút và thẻ bàn theo phong cách Noel; thêm cây thông, ông già Noel, tuần lộc.',
        features: [
          'Màu Noel',
          'Dây đèn',
          'Tuyết rơi',
          'Cây thông',
          'Ông già Noel',
          'Tuần lộc',
          'Tiếng bấm',
        ],
      },
    ],
  },
  tet: {
    name: 'Tết',
    options: [
      {
        value: 'tet_lite',
        title: 'Tết nhẹ nhàng',
        description: 'Giữ màu cửa hàng, thêm đèn lồng đỏ đung đưa và hoa mai, hoa đào rơi.',
        features: ['Đèn lồng', 'Hoa mai', 'Hoa đào', 'Tiếng bấm'],
      },
      {
        value: 'tet',
        title: 'Tết đầy đủ',
        description:
          'Đổi màu chủ đạo sang đỏ son – vàng kim, nút và thẻ bàn kiểu Tết; thêm chậu mai, bánh chưng – lì xì, pháo hoa.',
        features: [
          'Màu Tết',
          'Đèn lồng',
          'Hoa rơi',
          'Chậu mai',
          'Bánh chưng',
          'Pháo hoa',
          'Tiếng bấm',
        ],
      },
    ],
  },
};

const STEMS = ['Canh', 'Tân', 'Nhâm', 'Quý', 'Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ'];
const BRANCHES = [
  'Thân',
  'Dậu',
  'Tuất',
  'Hợi',
  'Tý',
  'Sửu',
  'Dần',
  'Mão',
  'Thìn',
  'Tỵ',
  'Ngọ',
  'Mùi',
];

const dayMonth = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
});
const dayMonthYear = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

function seasonLabel(occasion: PosThemeOccasion, now: number) {
  const window = currentOrNextSeason(occasion, now);
  if (!window) return { title: OCCASIONS[occasion].name, range: '', start: 0 };
  const lastDay = window.end - 1;
  const range = `${dayMonth.format(window.start)} – ${dayMonthYear.format(lastDay)}`;
  if (occasion === 'christmas') return { title: 'Noel', range, start: window.start };
  // Mùng 1 is 15 days after the window opens; the lunar year is named after its Gregorian year.
  const year = new Date(window.start + 20 * 86_400_000).getUTCFullYear();
  return {
    title: `Tết ${STEMS[year % 10]} ${BRANCHES[year % 12]}`,
    range,
    start: window.start,
  };
}

function MiniPos({ theme }: { theme: PosTheme }) {
  const occasion = posThemeOccasion(theme);
  const skin = posThemeSkin(theme);
  return (
    <div
      className={`pos-theme-preview${occasion ? ` pos-theme-preview--${occasion}` : ''}${skin ? ` pos-theme-preview--skin-${skin}` : ''}`}
    >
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
  const now = Date.now();
  // The occasion that comes next is listed first.
  const occasions = (Object.keys(OCCASIONS) as PosThemeOccasion[])
    .map((occasion) => ({ occasion, ...seasonLabel(occasion, now) }))
    .toSorted((a, b) => a.start - b.start);
  const selectedOccasion = posThemeOccasion(value);
  const selectedSeason = occasions.find((item) => item.occasion === selectedOccasion);

  const renderOption = (option: Option) => {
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
  };

  return (
    <div className="pos-theme-picker" role="radiogroup" aria-label="Hiệu ứng giao diện POS">
      <div className="pos-theme-picker__grid">{renderOption(BASIC)}</div>
      {occasions.map(({ occasion, title, range }) => (
        <section key={occasion} className="pos-theme-picker__group">
          <header className="pos-theme-picker__group-head">
            <strong>{title}</strong>
            {range ? <span>{range}</span> : null}
            {isThemeSeason(occasion, now) ? (
              <em className="pos-theme-picker__in-season">Đang trong mùa</em>
            ) : null}
          </header>
          <div className="pos-theme-picker__grid">
            {OCCASIONS[occasion].options.map(renderOption)}
          </div>
        </section>
      ))}
      <p className="pos-theme-picker__note">
        {!selectedOccasion || !selectedSeason
          ? 'POS dùng giao diện thường, không có hiệu ứng.'
          : isThemeSeason(selectedOccasion, now)
            ? `Hiệu ứng ${selectedSeason.title} áp dụng cho mọi máy POS ngay sau khi bấm Lưu và tự tắt sau ${selectedSeason.range.split(' – ')[1]} (giờ Việt Nam).`
            : `Chưa tới mùa: hiệu ứng ${selectedSeason.title} sẽ tự hiển thị trong ${selectedSeason.range} và tự tắt khi hết mùa (giờ Việt Nam).`}
      </p>
    </div>
  );
}
