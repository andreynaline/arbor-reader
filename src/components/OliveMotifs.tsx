import React from 'react';

/**
 * Compact olive branch emblem paired with the "Arbor" wordmark.
 * Sways gently only on hover/active — zero idle CPU or battery usage.
 */
export const OliveBrandMark: React.FC<{ className?: string }> = React.memo(({ className = 'w-6 h-6' }) => (
  <svg
    viewBox="0 0 32 32"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`olive-brand-mark shrink-0 ${className}`}
    aria-hidden="true"
  >
    {/* Main slender twig */}
    <path
      d="M6 27C10.5 21 17 13.5 26 5.5"
      stroke="var(--olive-twig)"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    {/* Upper left leaf */}
    <path
      d="M15.5 14.5C11.2 14.3 9.2 11.4 9.7 7.6C13.3 8.1 15.7 10.6 15.5 14.5Z"
      fill="var(--olive-leaf-soft)"
    />
    {/* Top leaf */}
    <path
      d="M21 9.8C19.8 6.4 21 3.7 24.4 2.8C25.3 5.9 24.1 8.8 21 9.8Z"
      fill="var(--olive-leaf)"
    />
    {/* Lower right leaf */}
    <path
      d="M14.2 18.2C18 17.8 21.1 19.3 22.8 22.3C19.2 23.1 16 21.8 14.2 18.2Z"
      fill="var(--olive-leaf)"
    />
    {/* Mid right leaf */}
    <path
      d="M19.8 12.6C23.1 12.4 25.8 13.7 27.1 16.4C23.8 17 21.1 15.7 19.8 12.6Z"
      fill="var(--olive-leaf-soft)"
    />
    {/* Lower left leaf */}
    <path
      d="M10.8 21.3C7.2 21.4 4.8 19.4 4.5 16.2C7.8 16.4 10.3 18.2 10.8 21.3Z"
      fill="var(--olive-leaf)"
    />
    {/* Two small ripe golden-olive berries */}
    <ellipse cx="18.2" cy="17.2" rx="1.9" ry="2.4" transform="rotate(24 18.2 17.2)" fill="var(--olive-fruit)" />
    <ellipse cx="13.8" cy="19.9" rx="1.5" ry="1.95" transform="rotate(-18 13.8 19.9)" fill="var(--olive-fruit)" opacity="0.88" />
  </svg>
));

/**
 * Editorial botanical hairline divider with a centered olive sprig
 * for separating quotes & ideas cleanly without visual clutter.
 */
export const OliveDivider: React.FC<{ className?: string }> = React.memo(({ className = '' }) => (
  <div className={`flex items-center gap-3 my-1 ${className}`} aria-hidden="true">
    <div className="h-px flex-1 bg-[var(--border-strong)] opacity-75" />
    <svg viewBox="0 0 36 16" fill="none" className="w-7 h-3 shrink-0 opacity-85">
      <path
        d="M5 13C11.5 10.2 20 7.6 31 4"
        stroke="var(--olive-twig)"
        strokeWidth="1.2"
        strokeLinecap="round"
        opacity="0.7"
      />
      <path
        d="M14.5 9.6C12 6.8 12.8 4.2 15.8 3C16.8 5.6 16.2 8.2 14.5 9.6Z"
        fill="var(--olive-leaf-soft)"
      />
      <path
        d="M21 7.2C23.5 8.5 25.2 10.5 25.4 13.2C22.7 12.7 21 10.6 21 7.2Z"
        fill="var(--olive-leaf)"
      />
      <path
        d="M22.2 6.6C21.2 4 22.3 2 25 1.4C25.8 3.6 24.7 5.7 22.2 6.6Z"
        fill="var(--olive-leaf)"
        opacity="0.85"
      />
      <circle cx="18.2" cy="10.2" r="1.5" fill="var(--olive-fruit)" />
    </svg>
    <div className="h-px flex-1 bg-[var(--border-strong)] opacity-75" />
  </div>
));

/**
 * Quiet minimal olive sprig for empty shelves and lists.
 */
export const OliveEmptySprig: React.FC<{ className?: string }> = React.memo(({ className = 'w-12 h-8' }) => (
  <svg viewBox="0 0 56 36" fill="none" className={`${className} opacity-65`} aria-hidden="true">
    <path
      d="M7 29C17 22 31 14 49 7"
      stroke="var(--olive-twig)"
      strokeWidth="1.4"
      strokeLinecap="round"
      opacity="0.65"
    />
    <path d="M18 22.2C14.5 20.5 13 17 14 13C17.6 14.2 19.2 17.8 18 22.2Z" fill="var(--olive-leaf-soft)" />
    <path d="M27.5 16.8C24.8 13.6 25.2 9.8 28.4 7.2C30.8 10.2 30.3 14 27.5 16.8Z" fill="var(--olive-leaf)" opacity="0.88" />
    <path d="M36 12.6C35 8.8 36.8 5.4 40.6 4.4C41.8 7.8 39.8 11.2 36 12.6Z" fill="var(--olive-leaf-soft)" />
    <path d="M23.5 19.5C27.5 19.2 30.8 20.8 32.5 24C28.4 25 25.1 23.2 23.5 19.5Z" fill="var(--olive-leaf)" opacity="0.82" />
    <path d="M34.8 13.4C38.6 13.3 41.8 15 43.2 18.2C39.2 19 36.1 17.2 34.8 13.4Z" fill="var(--olive-leaf)" opacity="0.72" />
    <ellipse cx="30.2" cy="18.2" rx="2.1" ry="2.6" transform="rotate(24 30.2 18.2)" fill="var(--olive-fruit)" opacity="0.85" />
  </svg>
));

interface OliveGrowingBranchProps {
  /** Daily goal progress (0–100) */
  dailyPct: number;
  /** Yearly book goal progress (0–100) */
  yearlyPct?: number;
  className?: string;
}

/**
 * Living olive branch for "Время и цели":
 * Leaves smoothly unfurl as you read toward your daily goal, and golden olives
 * ripen as you near or complete your daily & yearly goals.
 * Pure SVG + GPU compositor opacity/transform transitions (zero idle CPU).
 */
export const OliveGrowingBranch: React.FC<OliveGrowingBranchProps> = React.memo(({
  dailyPct,
  yearlyPct = 0,
  className = '',
}) => {
  const pct = Math.max(0, Math.min(100, dailyPct));
  const yPct = Math.max(0, Math.min(100, yearlyPct));
  // Combined botanical maturity keeps the branch gently alive even before today's session starts
  const vitality = Math.max(pct, Math.round(yPct * 0.45));

  const leafState = (threshold: number) => {
    const active = vitality >= threshold;
    return {
      opacity: active ? 1 : 0.34,
      transform: active ? 'scale(1)' : 'scale(0.9)',
      transition: 'opacity 380ms cubic-bezier(0.22, 1, 0.36, 1), transform 420ms cubic-bezier(0.22, 1, 0.36, 1)',
      transformBox: 'fill-box' as const,
      transformOrigin: 'bottom left',
    };
  };

  const fruitState = (threshold: number) => {
    const ripe = pct >= threshold || yPct >= Math.min(100, threshold + 15);
    return {
      opacity: ripe ? 1 : 0.22,
      transform: ripe ? 'scale(1)' : 'scale(0.75)',
      transition: 'opacity 420ms ease, transform 480ms cubic-bezier(0.34, 1.56, 0.64, 1)',
      transformBox: 'fill-box' as const,
      transformOrigin: 'center',
    };
  };

  return (
    <div
      className={`shrink-0 flex flex-col items-center justify-center ${className}`}
      title={`Оливковая ветвь: сегодня ${pct}% цели · год ${yPct}%`}
      aria-hidden="true"
    >
      <svg viewBox="0 0 92 78" fill="none" className="w-[92px] h-[76px] sm:w-[104px] sm:h-[86px]">
        {/* Main organic arching stem */}
        <path
          d="M12 70C24 55 41 40 60 27C68 21.5 75 16.5 82 10"
          stroke="var(--olive-twig)"
          strokeWidth="2"
          strokeLinecap="round"
        />
        {/* Side twig */}
        <path
          d="M36 47C41 37 44 26 42 15"
          stroke="var(--olive-twig)"
          strokeWidth="1.4"
          strokeLinecap="round"
        />

        {/* Leaf 1 — lowest left (always gently budded) */}
        <path
          d="M24 56C15.5 55.8 10.5 50.8 10.2 43.2C17.8 43.6 23.2 48.2 24 56Z"
          fill="var(--olive-leaf)"
          style={leafState(0)}
        />
        {/* Leaf 2 — lowest right */}
        <path
          d="M28 54C36 53.6 42.2 57.2 45.4 64C37.4 65 31.2 61.4 28 54Z"
          fill="var(--olive-leaf-soft)"
          style={leafState(10)}
        />
        {/* Leaf 3 — side twig left */}
        <path
          d="M41.5 31C33.5 29.2 29.2 23.8 29.8 16.5C36.8 18.2 41.2 23.5 41.5 31Z"
          fill="var(--olive-leaf-soft)"
          style={leafState(25)}
        />
        {/* Leaf 4 — side twig tip */}
        <path
          d="M42.2 19.5C40.5 11.8 43.6 6.2 50.6 4.4C52.6 11.2 49.4 17 42.2 19.5Z"
          fill="var(--olive-leaf)"
          style={leafState(40)}
        />
        {/* Leaf 5 — mid main right */}
        <path
          d="M46.5 38.5C54.6 38.2 60.8 41.6 64 48.2C56.2 49.2 50 45.8 46.5 38.5Z"
          fill="var(--olive-leaf)"
          style={leafState(55)}
        />
        {/* Leaf 6 — upper main left */}
        <path
          d="M57.5 28.5C52 22.8 51.5 15.8 55.8 10.6C61.2 15.6 61.8 22.4 57.5 28.5Z"
          fill="var(--olive-leaf-soft)"
          style={leafState(70)}
        />
        {/* Leaf 7 — upper right */}
        <path
          d="M64.5 23.8C71.8 23.5 77.6 26.2 80.8 31.8C73.8 32.8 68 29.8 64.5 23.8Z"
          fill="var(--olive-leaf-soft)"
          style={leafState(82)}
        />
        {/* Leaf 8 — crown leaf */}
        <path
          d="M74 16.5C74.5 9.8 78.6 5.5 85.4 5C85 11.4 81 15.6 74 16.5Z"
          fill="var(--olive-leaf)"
          style={leafState(95)}
        />

        {/* Delicate veins for refined editorial depth */}
        <path
          d="M15.5 48C18.5 50.8 21.2 53.2 23 55"
          stroke="var(--surface)"
          strokeWidth="0.7"
          strokeLinecap="round"
          opacity="0.32"
        />
        <path
          d="M50.5 41.2C54.5 43.2 57.8 45.2 60.5 47"
          stroke="var(--surface)"
          strokeWidth="0.7"
          strokeLinecap="round"
          opacity="0.28"
        />

        {/* Ripe golden olives (appear as you approach & complete your goals) */}
        <g style={fruitState(35)}>
          <path d="M35 46L34 51.5" stroke="var(--olive-twig)" strokeWidth="1" strokeLinecap="round" />
          <ellipse cx="33.5" cy="54.2" rx="3.4" ry="4.4" transform="rotate(-14 33.5 54.2)" fill="var(--olive-fruit)" />
          <ellipse cx="32.4" cy="52.9" rx="0.9" ry="1.6" transform="rotate(-14 32.4 52.9)" fill="#fff" opacity="0.35" />
        </g>

        <g style={fruitState(68)}>
          <path d="M51 35L51.8 40.5" stroke="var(--olive-twig)" strokeWidth="1" strokeLinecap="round" />
          <ellipse cx="52.2" cy="43.8" rx="3.6" ry="4.6" transform="rotate(18 52.2 43.8)" fill="var(--olive-fruit)" />
          <ellipse cx="51" cy="42.2" rx="1" ry="1.7" transform="rotate(18 51 42.2)" fill="#fff" opacity="0.35" />
        </g>

        <g style={fruitState(100)}>
          <path d="M68 21.5L69.4 26.8" stroke="var(--olive-twig)" strokeWidth="1" strokeLinecap="round" />
          <ellipse cx="70" cy="29.6" rx="3.1" ry="4.1" transform="rotate(24 70 29.6)" fill="var(--olive-fruit)" />
          <ellipse cx="69" cy="28.3" rx="0.85" ry="1.4" transform="rotate(24 69 28.3)" fill="#fff" opacity="0.38" />
        </g>
      </svg>
    </div>
  );
});
