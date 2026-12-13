import React, { useState } from 'react';
import type { IconName } from '../../types/finance';
import { AppIcon } from './Icons';

interface CategoryGlyphProps {
  icon: IconName;
  imageUrl?: string;
  size: number;
}

/**
 * Category icon content: the custom image when one is set, otherwise the built-in icon.
 * Drop it inside the existing colored tile; the image fills the tile and keeps its rounding.
 */
export const CategoryGlyph: React.FC<CategoryGlyphProps> = ({ icon, imageUrl, size }) => {
  const [failed, setFailed] = useState(false);
  if (imageUrl && !failed) {
    return (
      <img
        src={imageUrl}
        alt=""
        loading="lazy"
        onError={() => setFailed(true)}
        className="h-full w-full bg-white object-cover"
        style={{ borderRadius: 'inherit' }}
      />
    );
  }
  return <AppIcon name={icon} size={size} />;
};
