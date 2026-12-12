import React, { useState } from 'react';
import { ImageOff } from 'lucide-react';

interface SafeImageProps extends React.ImgHTMLAttributes<HTMLImageElement> {
  fallback?: React.ReactNode;
  fallbackLabel?: string;
}

export function SafeImage({ fallback, fallbackLabel, className = '', alt, ...rest }: SafeImageProps) {
  const [errored, setErrored] = useState(false);

  if (errored || !rest.src) {
    if (fallback) return <>{fallback}</>;
    return (
      <div
        role="img"
        aria-label={alt || fallbackLabel || 'Image placeholder'}
        className={`flex items-center justify-center bg-[var(--ws-surface-muted)] text-[var(--ws-text-muted)] ${className}`}
      >
        <ImageOff className="w-4 h-4 opacity-70" />
      </div>
    );
  }

  return (
    <img
      {...rest}
      alt={alt}
      className={className}
      onError={(e) => {
        setErrored(true);
        rest.onError?.(e);
      }}
    />
  );
}
