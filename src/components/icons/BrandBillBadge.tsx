import React, { useState } from 'react';
import type { IconName } from '../../types/finance';
import { AppIcon } from './Icons';

interface BrandBillBadgeProps {
  title: string;
  icon: IconName;
  brandKey?: string;
  customLogoDataUrl?: string;
  size?: number;
}

// Displays either a real official App Store icon / user-uploaded custom logo in a clean squircle,
// or falls back to the crisp monochrome category AppIcon. Zero fake hand-drawn brand SVGs.
export const BrandBillBadge: React.FC<BrandBillBadgeProps> = ({
  title,
  icon,
  customLogoDataUrl,
  size = 44,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const radius = Math.round(size * 0.27);

  if (customLogoDataUrl && !imgFailed) {
    return (
      <div
        className="shrink-0 overflow-hidden bg-white shadow-sm"
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          border: '1px solid rgba(255,255,255,0.28)',
        }}
      >
        <img
          src={customLogoDataUrl}
          alt={title}
          loading="lazy"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover"
        />
      </div>
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        borderRadius: radius,
      }}
      className="flex shrink-0 items-center justify-center border border-white/22 bg-white/16 text-white"
    >
      <AppIcon name={icon} size={Math.round(size * 0.48)} />
    </div>
  );
};
