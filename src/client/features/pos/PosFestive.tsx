import { useId, type CSSProperties } from 'react';
import { posThemeOccasion, type PosTheme } from '@contracts/pos-theme';
import { ApricotPot, BanhChungLiXi, Fireworks, HangingLanterns } from './PosTetDecor';
import './pos-theme.css';
import './pos-theme-tet.css';

/*
 * Christmas decorations for the staff POS, drawn with inline SVG and animated with CSS only
 * (transform / opacity), so they stay on the compositor and cost almost nothing on tablets.
 * The same pieces render the live previews in the owner's theme picker.
 */

type Flake = {
  x: number;
  size: number;
  duration: number;
  delay: number;
  sway: number;
  swayDuration: number;
  opacity: number;
  crystal: boolean;
};

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FLAKES: Flake[] = (() => {
  const random = seededRandom(1225);
  return Array.from({ length: 28 }, (_, index) => {
    const crystal = index % 4 === 1;
    return {
      // Spread evenly across the width, then jitter so columns never line up.
      x: ((index + random() * 0.8) / 28) * 100,
      size: crystal ? 11 + random() * 6 : 4 + random() * 5,
      duration: 11 + random() * 8,
      delay: -random() * 19,
      sway: 10 + random() * 22,
      swayDuration: 3.2 + random() * 2.6,
      opacity: 0.55 + random() * 0.4,
      crystal,
    };
  });
})();

const BLOSSOM_KINDS = ['pos-petal--mai', 'pos-petal--dao', 'pos-petal--mai-petal'] as const;

function flakeLook(flake: Flake, index: number, variant: 'snow' | 'blossom') {
  if (variant === 'snow') {
    return { className: flake.crystal ? 'pos-snow__crystal' : 'pos-snow__dot', size: flake.size };
  }
  const kind = BLOSSOM_KINDS[index % BLOSSOM_KINDS.length]!;
  return {
    className: `pos-petal ${kind}`,
    size: kind === 'pos-petal--mai' ? 10 + (flake.size % 4) : 7 + (flake.size % 4),
  };
}

export function Snowfall({
  count,
  contained = false,
  variant = 'snow',
}: {
  count: number;
  contained?: boolean;
  /** `blossom`: apricot flowers and peach petals tumbling down instead of snow. */
  variant?: 'snow' | 'blossom';
}) {
  const scale = contained ? 0.55 : 1;
  return (
    <div className={`pos-snow pos-snow--${variant}`}>
      {FLAKES.slice(0, count).map((flake, index) => {
        const look = flakeLook(flake, index, variant);
        return (
          <span
            key={index}
            className={`pos-snow__column${index >= count * 0.6 ? ' pos-snow__column--extra' : ''}`}
            style={
              {
                left: `${flake.x}%`,
                '--fall': `${flake.duration * (contained ? 0.55 : 1)}s`,
                '--fall-delay': `${flake.delay * (contained ? 0.55 : 1)}s`,
                '--flake-o': flake.opacity,
              } as CSSProperties
            }
          >
            <span
              className="pos-snow__sway"
              style={
                {
                  '--sway': `${flake.sway * scale}px`,
                  '--sway-time': `${flake.swayDuration}s`,
                } as CSSProperties
              }
            >
              <i
                className={look.className}
                style={{ width: look.size * scale, height: look.size * scale }}
              />
            </span>
          </span>
        );
      })}
    </div>
  );
}

const BULB_COLORS = ['red', 'gold', 'green', 'blue'] as const;

export function StringLights() {
  return (
    <div className="pos-lights">
      <span className="pos-lights__wire" />
      {BULB_COLORS.map((color) => (
        <span key={color} className={`pos-lights__bulbs pos-lights__bulbs--${color}`} />
      ))}
    </div>
  );
}

export const PINE_TREE_SRC = '/image/christmas/pine-tree.webp';

export function ChristmasTree({ className = '' }: { className?: string }) {
  return (
    <span className={`pos-tree ${className}`} aria-hidden="true">
      <img src={PINE_TREE_SRC} alt="" width={150} height={253} decoding="async" draggable={false} />
      <i className="pos-tree__sparkle" />
      <i className="pos-tree__sparkle pos-tree__sparkle--2" />
      <i className="pos-tree__sparkle pos-tree__sparkle--3" />
    </span>
  );
}

export const REINDEER_SLEIGH_SRC = '/image/christmas/reindeer-sleigh.webp';

/** A reindeer and its sleigh that glide across, right to left, every so often. */
export function ReindeerSleigh() {
  return (
    <span className="pos-sleigh">
      <span className="pos-sleigh__rider">
        <span className="pos-sleigh__float">
          <img
            src={REINDEER_SLEIGH_SRC}
            alt=""
            width={260}
            height={155}
            decoding="async"
            draggable={false}
          />
          <span className="pos-sleigh__trail">
            <i />
            <i />
            <i />
            <i />
          </span>
        </span>
      </span>
    </span>
  );
}

export function SantaClaus({ className = '' }: { className?: string }) {
  const id = useId();
  return (
    <svg className={`pos-santa ${className}`} viewBox="0 0 48 58" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}-coat`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#d9534a" />
          <stop offset="1" stopColor="#b13a35" />
        </linearGradient>
      </defs>
      <ellipse cx="24" cy="56" rx="14" ry="2" fill="#1f3b33" opacity="0.14" />
      <g className="pos-santa__body">
        <ellipse cx="19" cy="52" rx="4.6" ry="2.6" fill="#3a3230" />
        <ellipse cx="29" cy="52" rx="4.6" ry="2.6" fill="#3a3230" />
        <path d="M11.5 50 Q10.5 33.5 24 31 Q37.5 33.5 36.5 50 Z" fill={`url(#${id}-coat)`} />
        <path d="M11.5 47 Q24 51 36.5 47 L36.6 50.2 Q24 54.6 11.4 50.2 Z" fill="#f7f0e1" />
        <rect x="22.6" y="32" width="2.8" height="16" fill="#f7f0e1" opacity="0.95" />
        <rect x="12" y="40.6" width="24" height="3.6" rx="0.8" fill="#3a3230" />
        <rect
          x="21.3"
          y="39.9"
          width="5.4"
          height="5"
          rx="0.8"
          fill="none"
          stroke="#f5c542"
          strokeWidth="1.3"
        />
        <path
          d="M14 36 Q9.5 39.5 12.5 44"
          fill="none"
          stroke="#c9473f"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <circle cx="12.8" cy="44.4" r="2.6" fill="#2f6b3a" />
        <g className="pos-santa__arm">
          <path
            d="M33.5 36 Q40 33 41 26.5"
            fill="none"
            stroke="#c9473f"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <circle cx="40.8" cy="27.4" r="2.5" fill="#f7f0e1" />
          <circle cx="41.3" cy="24" r="2.7" fill="#2f6b3a" />
        </g>
        <circle cx="24" cy="22" r="8" fill="#f8cdb0" />
        <path
          d="M15.6 21.5 Q15 33.5 24 35.5 Q33 33.5 32.4 21.5 Q28.5 27 24 26.2 Q19.5 27 15.6 21.5 Z"
          fill="#f7f0e1"
          stroke="#e6dcc6"
          strokeWidth="0.6"
        />
        <ellipse
          cx="21.4"
          cy="25.4"
          rx="3.1"
          ry="1.6"
          fill="#f7f0e1"
          stroke="#e6dcc6"
          strokeWidth="0.5"
        />
        <ellipse
          cx="26.6"
          cy="25.4"
          rx="3.1"
          ry="1.6"
          fill="#f7f0e1"
          stroke="#e6dcc6"
          strokeWidth="0.5"
        />
        <circle cx="24" cy="23.4" r="1.45" fill="#ee8c78" />
        <circle cx="19.2" cy="22.6" r="1.6" fill="#f59a9a" opacity="0.55" />
        <circle cx="28.8" cy="22.6" r="1.6" fill="#f59a9a" opacity="0.55" />
        <g className="pos-santa__eyes" fill="#3a3230">
          <circle cx="21" cy="20.2" r="1.05" />
          <circle cx="27" cy="20.2" r="1.05" />
        </g>
        <g className="pos-santa__hat">
          <path
            d="M15.2 17 Q16.8 5.8 27 6.3 Q35.2 7 38.6 14.2 L35.4 15.6 Q32.4 11.2 28.4 11.8 Q32 14.2 32.9 17 Z"
            fill={`url(#${id}-coat)`}
          />
          <circle className="pos-santa__pom" cx="37.8" cy="15.2" r="2.7" fill="#f7f0e1" />
        </g>
        <rect x="14.3" y="15.4" width="19.4" height="4.2" rx="2.1" fill="#f7f0e1" />
      </g>
    </svg>
  );
}

export function FestiveScene({
  theme,
  ground,
  contained = false,
}: {
  theme: PosTheme;
  /** Put the ground pieces (tree & Santa / apricot pot & bánh chưng) on the bottom bar. */
  ground: boolean;
  contained?: boolean;
}) {
  const occasion = posThemeOccasion(theme);
  if (!occasion) return null;
  const full = theme === 'christmas' || theme === 'tet';
  const tet = occasion === 'tet';
  const modifiers = `pos-festive--${occasion} pos-festive--${full ? 'full' : 'lite'}${contained ? ' pos-festive--contained' : ''}`;
  const flakeCount = tet
    ? contained
      ? full
        ? 10
        : 6
      : full
        ? 18
        : 11
    : contained
      ? full
        ? 16
        : 9
      : full
        ? 28
        : 16;
  return (
    <>
      {/* Falling layer sits behind page content, so flakes never cover table cards or text. */}
      <div className={`pos-festive-fall ${modifiers}`} aria-hidden="true">
        <Snowfall count={flakeCount} contained={contained} variant={tet ? 'blossom' : 'snow'} />
        {tet && full && ground ? <Fireworks /> : null}
      </div>
      <div className={`pos-festive ${modifiers}`} aria-hidden="true">
        {tet ? <HangingLanterns /> : <StringLights />}
        {full && ground ? (
          <div className="pos-festive__ground">
            {tet ? (
              <>
                <ApricotPot />
                <BanhChungLiXi />
              </>
            ) : (
              <>
                <ReindeerSleigh />
                <ChristmasTree />
                <SantaClaus />
              </>
            )}
          </div>
        ) : null}
      </div>
    </>
  );
}
