'use client';

import type { ReactNode } from 'react';
import { hostOf, pathPreview } from '@/lib/text';

export interface LinkCardProps {
  url: string | null;
  title: string;
  description: string;
  image: string | null;
  caption?: string;
  color: string;
  className?: string;
  children?: ReactNode;
}

export function fallbackTitle(url: string): string {
  const slug = pathPreview(url, 90).split('/').filter(Boolean).pop()?.replace(/[-_]+/g, ' ');
  return slug || hostOf(url);
}

export function LinkPreviewCard({ url, title, description, image, caption, color, className = '', children }: LinkCardProps) {
  const host = url ? hostOf(url) : '';
  const heading = title.trim() || (url ? fallbackTitle(url) : '');
  const letter = (host || heading).charAt(0);
  const body = (
    <>
      {image ? (
        <img src={image} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="lpv-pic" />
      ) : (
        <span aria-hidden="true" className="lpv-pic lpv-ph tint ink">
          {letter}
        </span>
      )}
      <span className="lpv-tx">
        <span className="line-clamp-2 text-[15px] leading-snug font-bold break-words">{heading}</span>
        {description.trim() && <span className="line-clamp-3 text-[14px] leading-snug break-words text-muted">{description.trim()}</span>}
        <span className="truncate text-[12px] text-faint">{[host, caption].filter(Boolean).join(' · ')}</span>
        {children}
      </span>
    </>
  );
  const style = { ['--a' as string]: color };
  if (!url) {
    return (
      <div className={`lpv ${className}`} style={style}>
        {body}
      </div>
    );
  }
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className={`lpv ${className}`} style={style} data-testid="link-card">
      {body}
    </a>
  );
}
