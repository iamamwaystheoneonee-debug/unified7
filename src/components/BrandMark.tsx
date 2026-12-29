import React from 'react';

interface BrandMarkProps {
  size?: 'small' | 'large';
}

export default function BrandMark({ size = 'small' }: BrandMarkProps) {
  return (
    <span className={`u7-brand-mark ${size === 'large' ? 'u7-brand-mark--large' : ''}`} aria-hidden="true">
      <span>U7</span>
    </span>
  );
}
