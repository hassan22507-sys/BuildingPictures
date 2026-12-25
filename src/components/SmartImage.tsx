import { useState, useEffect } from 'react';
import { ImageOff, Image as ImageIcon } from 'lucide-react';
import { getDisplayImageUrl } from '../lib/workspaceApi';

interface SmartImageProps {
  src: string;
  alt: string;
  className?: string;
  emptyLabel?: string;
  onClick?: () => void;
}

export function SmartImage({
  src,
  alt,
  className = '',
  emptyLabel = 'No image',
  onClick,
}: SmartImageProps) {
  const displayUrl = getDisplayImageUrl(src);
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [displayUrl]);

  if (!displayUrl) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-400 ${className}`}
      >
        <ImageIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="text-[11px] font-medium">{emptyLabel}</span>
      </div>
    );
  }

  if (hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 bg-slate-100 text-slate-500 px-2 text-center ${className}`}
        title={src}
      >
        <ImageOff className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        <span className="text-[11px] font-medium leading-tight">Preview unavailable</span>
      </div>
    );
  }

  return (
    <img
      src={displayUrl}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setHasError(true)}
      onClick={onClick}
      className={`object-cover bg-slate-100 ${onClick ? 'cursor-pointer' : ''} ${className}`}
    />
  );
}
