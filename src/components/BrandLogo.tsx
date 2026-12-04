import React from 'react';

interface BrandLogoProps {
  className?: string;
  size?: number;
  cutout?: string; // kept for old call sites; the image logo does not use it
}

/** Ice Diamonds logo (gold crown and diamond on black), served from /public/brand. */
export default function BrandLogo({ className = '', size = 40 }: BrandLogoProps) {
  return (
    <img
      src="/brand/logo-256.png"
      srcSet="/brand/logo-256.png 1x, /brand/logo-512.png 2x"
      width={size}
      height={size}
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`ice-logo-img shrink-0 ${className}`}
    />
  );
}
