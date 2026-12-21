import React from 'react';

export const SaksiaMark: React.FC<{
  className?: string;
  keepLight?: boolean;
  keepDark?: boolean;
}> = ({ className = 'w-7 h-7', keepLight = false, keepDark = false }) => {
  const folioClass = keepLight
    ? 'fill-white stroke-[#171717]'
    : keepDark
      ? 'fill-[#111111] stroke-[#e5e5e5]'
      : 'fill-white stroke-[#171717] dark:fill-[#111111] dark:stroke-[#e5e5e5]';

  const foldClass = keepLight
    ? 'stroke-[#171717]'
    : keepDark
      ? 'stroke-[#e5e5e5]'
      : 'stroke-[#171717] dark:stroke-[#e5e5e5]';

  const sealClass = keepLight
    ? 'fill-[#00a663]'
    : keepDark
      ? 'fill-[#00dc82]'
      : 'fill-[#00a663] dark:fill-[#00dc82]';

  const checkStroke = keepLight ? '#FFFFFF' : '#171717';

  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M8 5.5C8 4.39543 8.89543 3.5 10 3.5H24.5L32.5 11.5V34.5C32.5 35.6046 31.6046 36.5 30.5 36.5H10C8.89543 36.5 8 35.6046 8 34.5V5.5Z"
        className={folioClass}
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M24.5 3.5V11.5H32.5"
        className={foldClass}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="20" cy="22" r="7.5" className={sealClass} />
      <path
        d="M16.75 22.1L19.05 24.4L23.5 19.6"
        className={keepLight || keepDark ? undefined : 'stroke-white dark:stroke-[#171717]'}
        stroke={keepLight || keepDark ? checkStroke : undefined}
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export const SaksiaLogo: React.FC<{ markClassName?: string; textClassName?: string }> = ({
  markClassName = 'w-7 h-7',
  textClassName = 'font-display text-xl font-medium tracking-[-0.025em] text-neutral-950 dark:text-white',
}) => (
  <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
    <SaksiaMark className={markClassName} />
    <span className={textClassName}>Saksia</span>
  </span>
);
