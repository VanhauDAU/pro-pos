import { useId, type CSSProperties } from 'react';

/*
 * Lunar New Year (Tết) decorations for the staff POS: hanging lanterns, an apricot-blossom pot,
 * bánh chưng with a lì xì envelope, and small occasional fireworks. Inline SVG + CSS animations
 * (transform / opacity only), like the Christmas pieces in PosFestive.
 */

const LANTERN_COUNT = 18;

export function HangingLanterns() {
  const id = useId();
  return (
    <div className="pos-lanterns">
      <span className="pos-lanterns__rope" />
      {Array.from({ length: LANTERN_COUNT }, (_, index) => (
        <svg
          key={index}
          className="pos-lantern"
          viewBox="0 0 16 26"
          style={
            {
              left: `${60 + index * 120}px`,
              animationDelay: `${-(index * 0.55) % 3.2}s`,
            } as CSSProperties
          }
          aria-hidden="true"
        >
          {index === 0 ? (
            <defs>
              <radialGradient id={`${id}-body`} cx="40%" cy="35%" r="70%">
                <stop offset="0" stopColor="#ff6a4d" />
                <stop offset="1" stopColor="#c4231d" />
              </radialGradient>
            </defs>
          ) : null}
          <path d="M8 0V3.4" stroke="#b8862a" strokeWidth="0.9" />
          <circle className="pos-lantern__glow" cx="8" cy="11.6" r="8" fill="#ff8a3d" />
          <rect x="4.6" y="3.2" width="6.8" height="2" rx="0.6" fill="#e9b43b" />
          <ellipse cx="8" cy="11.6" rx="6.4" ry="6.6" fill={`url(#${id}-body)`} />
          <g fill="none" stroke="#f8cf5a" strokeWidth="0.55" opacity="0.7">
            <ellipse cx="8" cy="11.6" rx="3.1" ry="6.5" />
            <path d="M8 5.1V18.1" />
          </g>
          <rect x="4.6" y="17.9" width="6.8" height="2" rx="0.6" fill="#e9b43b" />
          <circle cx="8" cy="20.8" r="0.9" fill="#e9b43b" />
          <path d="M8 21.4V25.6" stroke="#e0352b" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      ))}
    </div>
  );
}

/* Five-petal apricot blossom drawn from one petal rotated around the centre. */
function Blossom({
  x,
  y,
  r,
  className,
}: {
  x: number;
  y: number;
  r: number;
  className?: string | undefined;
}) {
  return (
    <g className={className} transform={`translate(${x} ${y}) scale(${r / 2.6})`}>
      {[0, 72, 144, 216, 288].map((angle) => (
        <ellipse
          key={angle}
          cy="-1.45"
          rx="1.05"
          ry="1.5"
          fill="#ffd23f"
          transform={`rotate(${angle})`}
        />
      ))}
      <circle r="0.62" fill="#e58a1c" />
    </g>
  );
}

const MAI_BLOSSOMS: Array<[number, number, number]> = [
  [14, 14.5, 2.6],
  [19.5, 21, 2.4],
  [12, 23.5, 2.1],
  [24, 27.5, 2.3],
  [29.5, 13, 2.5],
  [34, 18.5, 2.6],
  [38.5, 23.5, 2.2],
  [42, 15, 2.5],
  [47.5, 11, 2.3],
  [49.5, 20.5, 2.1],
  [33.5, 8.5, 2.2],
  [21.5, 9.5, 2],
  [27, 20.5, 1.9],
  [44.5, 27, 2],
];

export function ApricotPot({ className = '' }: { className?: string }) {
  return (
    <svg className={`pos-mai ${className}`} viewBox="0 0 60 64" aria-hidden="true">
      <ellipse cx="30" cy="62" rx="18" ry="2" fill="#4a2a1a" opacity="0.14" />
      <g className="pos-mai__branches">
        <g fill="none" stroke="#6b4630" strokeLinecap="round">
          <path d="M30 45 C29.5 38 27 34 22.5 28.5 C19.5 24.5 17.5 20 14 14.5" strokeWidth="2.6" />
          <path
            d="M28 35 C32 30.5 36.5 25.5 41 20.5 C43.5 17.5 45.5 14 47.5 11"
            strokeWidth="2.2"
          />
          <path d="M24.5 31 C22 27 18.5 24.5 12 23.5" strokeWidth="1.5" />
          <path d="M34.5 28.5 C35 23 33.5 15 33.5 8.5" strokeWidth="1.6" />
          <path d="M41 21 C44 22 47 21.5 49.5 20.5" strokeWidth="1.3" />
          <path d="M20.5 24.5 C21 18 21.5 13 21.5 9.5" strokeWidth="1.2" />
          <path d="M38.5 24 C41 25 43 26 44.5 27" strokeWidth="1.1" />
        </g>
        <path d="M40.5 21.5V25.2" stroke="#d9a23a" strokeWidth="0.5" />
        <rect
          className="pos-mai__envelope"
          x="38.6"
          y="25"
          width="3.8"
          height="5.4"
          rx="0.6"
          fill="#e0352b"
        />
        <path d="M18.5 25V28.6" stroke="#d9a23a" strokeWidth="0.5" />
        <rect
          className="pos-mai__envelope pos-mai__envelope--2"
          x="16.6"
          y="28.4"
          width="3.8"
          height="5.4"
          rx="0.6"
          fill="#e0352b"
        />
        <circle cx="40.5" cy="27.2" r="0.8" fill="#f6c445" />
        <circle cx="18.5" cy="30.6" r="0.8" fill="#f6c445" />
        {MAI_BLOSSOMS.map(([x, y, r], index) => (
          <Blossom
            key={index}
            x={x}
            y={y}
            r={r}
            className={index % 4 === 0 ? 'pos-mai__bloom' : undefined}
          />
        ))}
        <circle cx="26" cy="12" r="1.1" fill="#ffe27a" />
        <circle cx="39" cy="12.5" r="1" fill="#ffe27a" />
        <circle cx="16" cy="19" r="1" fill="#ffe27a" />
      </g>
      <rect x="15" y="44" width="30" height="4.2" rx="2" fill="#a92c24" />
      <path d="M17 47.6 H43 L40.2 60.6 Q30 63 19.8 60.6 Z" fill="#c8372d" />
      <rect x="17.6" y="50.4" width="24.8" height="2.4" fill="#f2c14e" opacity="0.9" />
      <circle cx="30" cy="56.2" r="2.3" fill="none" stroke="#f2c14e" strokeWidth="0.9" />
    </svg>
  );
}

export function BanhChungLiXi({ className = '' }: { className?: string }) {
  return (
    <svg className={`pos-tet-gifts ${className}`} viewBox="0 0 54 50" aria-hidden="true">
      <ellipse cx="29" cy="48.2" rx="21" ry="1.8" fill="#4a2a1a" opacity="0.14" />
      <g className="pos-tet-gifts__envelope">
        <g transform="rotate(-12 16 30)">
          <rect x="7" y="10" width="19" height="27" rx="2.2" fill="#e0352b" />
          <path d="M7 15 L16.5 21 L26 15" fill="none" stroke="#b9241d" strokeWidth="1" />
          <circle cx="16.5" cy="26.5" r="4.4" fill="#f6c445" />
          <rect x="14.9" y="24.9" width="3.2" height="3.2" fill="#e0352b" />
          <path d="M9.5 33.5 H23.5" stroke="#f6c445" strokeWidth="0.8" strokeDasharray="1.4 1.2" />
        </g>
      </g>
      <rect x="21" y="23" width="27" height="24" rx="2.6" fill="#2f7d36" />
      <rect x="23" y="25" width="23" height="20" rx="1.6" fill="#4b9a3f" />
      <g stroke="#efdca6" strokeWidth="1.5">
        <path d="M30.5 23V47" />
        <path d="M38.5 23V47" />
        <path d="M21 30.5H48" />
        <path d="M21 38.5H48" />
      </g>
      <path
        d="M34.5 23 C32 19.5 30 19 29.5 20.5 C29 22 32 23 34.5 23 C37 23 40 22 39.5 20.5 C39 19 37 19.5 34.5 23 Z"
        fill="#d93a2f"
      />
      <ellipse
        cx="13"
        cy="45.4"
        rx="5"
        ry="2.4"
        fill="#f6c445"
        stroke="#d8981e"
        strokeWidth="0.7"
      />
      <ellipse cx="13" cy="43" rx="5" ry="2.4" fill="#f9d35e" stroke="#d8981e" strokeWidth="0.7" />
      <rect x="11.6" y="42.2" width="2.8" height="1.6" fill="#d8981e" opacity="0.8" />
    </svg>
  );
}

const FIREWORK_RAYS = Array.from({ length: 12 }, (_, index) => index * 30);

export function Fireworks() {
  return (
    <div className="pos-fireworks">
      {[0, 1].map((burst) => (
        <span key={burst} className={`pos-firework pos-firework--${burst + 1}`}>
          {FIREWORK_RAYS.map((angle) => (
            <i key={angle} style={{ '--a': `${angle}deg` } as CSSProperties} />
          ))}
        </span>
      ))}
    </div>
  );
}
