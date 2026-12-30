import React, { useEffect, useState } from 'react';
import { Paperclip } from 'lucide-react';
import { getCoverTitleMetrics } from '../lib/libraryUtils';

interface BookCoverProps {
  title: string;
  author: string;
  gradient: string;
  coverUrl?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  hasFile?: boolean;
  fileName?: string | null;
  footerLabel?: string;
  className?: string;
  titleLines?: 2 | 3 | 4;
}

const SIZE_CLASSES: Record<NonNullable<BookCoverProps['size']>, string> = {
  xs: 'w-8 h-11',
  sm: 'w-[82px] h-[116px] p-[9px_6px_8px_11px]',
  md: 'w-[114px] h-[158px] p-[13px_11px_11px_16px]',
  lg: 'w-[96px] h-[138px] p-[11px_9px_11px_14px]',
};

export const BookCover: React.FC<BookCoverProps> = ({
  title,
  author,
  gradient,
  coverUrl,
  size = 'md',
  hasFile = false,
  fileName,
  footerLabel,
  className = '',
  titleLines = 3,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [coverUrl]);

  const showImg = Boolean(coverUrl) && !imgFailed;
  const metrics = getCoverTitleMetrics(title, size, titleLines);
  const lineClampClass =
    metrics.lineClamp === 2
      ? 'line-clamp-2'
      : metrics.lineClamp === 4
        ? 'line-clamp-4'
        : 'line-clamp-3';

  return (
    <div
      className={`book-cover-3d ${showImg ? 'has-cover-img' : ''} ${SIZE_CLASSES[size]} relative flex flex-col justify-between items-center text-center text-white shrink-0 select-none overflow-hidden ${className}`}
      style={{ background: gradient }}
    >
      {showImg && (
        <img
          src={coverUrl!}
          alt={`Обложка «${title}»`}
          referrerPolicy="no-referrer"
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover z-0"
        />
      )}

      {hasFile && size !== 'xs' && (
        <span
          className="absolute top-1.5 right-1.5 z-10 w-4 h-4 rounded-full bg-black/45 flex items-center justify-center"
          title={fileName ? `Файл: ${fileName}` : 'Прикреплён файл'}
        >
          <Paperclip className="w-2.5 h-2.5 text-white" />
        </span>
      )}

      {!showImg && size !== 'xs' && (
        <>
          <div className="relative z-10 flex flex-col items-center justify-center flex-1 min-h-0 w-full min-w-0 overflow-hidden px-0.5">
            <div
              lang="ru"
              className={`font-serif-book font-bold leading-[1.2] tracking-[-0.01em] drop-shadow-xs w-full max-w-full overflow-hidden text-ellipsis hyphens-auto ${
                metrics.breakAll ? 'break-all' : 'break-words'
              } ${lineClampClass}`}
              style={{ fontSize: `${metrics.fontSizePx}px`, overflowWrap: 'anywhere' }}
            >
              {title}
            </div>
          </div>

          <div className="relative z-10 w-full min-w-0 flex flex-col items-center gap-1 pt-1 shrink-0 overflow-hidden">
            <div className="w-5 h-px bg-white/30" aria-hidden="true" />
            <div
              className={`text-white/85 w-full max-w-full leading-tight break-words ${
                size === 'sm' ? 'text-[7px] line-clamp-2' : 'text-[8.5px] line-clamp-1'
              }`}
              style={{ overflowWrap: 'anywhere' }}
            >
              {author}
            </div>
            {footerLabel && (
              <div className="text-[7.5px] text-white/65 truncate max-w-full leading-none mt-0.5">
                {footerLabel}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
