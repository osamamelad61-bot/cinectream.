import { useId } from 'react';
import { cn } from '@/lib/utils';

interface LionLogoProps {
  size?: number;
  className?: string;
  glow?: boolean;
  decorative?: boolean;
}

export default function LionLogo({
  size,
  className,
  glow = false,
  decorative = true,
}: LionLogoProps) {
  const rawId = useId().replace(/:/g, '');
  const brightGradId = `lion-bright-${rawId}`;
  const primaryGradId = `lion-primary-${rawId}`;
  const deepGradId = `lion-deep-${rawId}`;
  const eyeGradId = `lion-eye-${rawId}`;

  return (
    <span className={cn('relative inline-flex items-center justify-center shrink-0', className)}>
      {glow && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full bg-gradient-to-tr from-[#E50914] to-[#FF416C] blur-[10px] opacity-35 transition-opacity duration-200 group-hover:opacity-75"
        />
      )}
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="relative z-10 h-full w-full drop-shadow-[0_2px_6px_rgba(229,9,20,0.35)]"
        aria-hidden={decorative ? true : undefined}
        role={decorative ? undefined : 'img'}
        aria-label={decorative ? undefined : 'LionStream'}
      >
        <defs>
          <linearGradient id={brightGradId} x1="48" y1="6" x2="20" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF416C" />
            <stop offset="55%" stopColor="#E50914" />
            <stop offset="100%" stopColor="#B91C1C" />
          </linearGradient>
          <linearGradient id={primaryGradId} x1="56" y1="14" x2="12" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF2A54" />
            <stop offset="100%" stopColor="#B80711" />
          </linearGradient>
          <linearGradient id={deepGradId} x1="8" y1="16" x2="36" y2="60" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C80815" />
            <stop offset="100%" stopColor="#7F040B" />
          </linearGradient>
          <linearGradient id={eyeGradId} x1="20" y1="21" x2="44" y2="26" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#FF416C" />
            <stop offset="50%" stopColor="#FF94A8" />
            <stop offset="100%" stopColor="#FF416C" />
          </linearGradient>
        </defs>

        {/* Base Mane Silhouette (prevents sub-pixel gaps between facets) */}
        <path
          d="M32 3 L39 10 L48 7 L52 17 L59 22 L54 29 L58 37 L51 42 L52 50 L43 55 L32 61 L21 55 L12 50 L13 42 L6 37 L10 29 L5 22 L12 17 L16 7 L25 10 Z"
          fill="#8A040C"
        />

        {/* Polygonal Mane & Crown Facets */}
        {/* Top Crown Peak */}
        <path d="M32 3 L39 10 L32 16 L25 10 Z" fill={`url(#${brightGradId})`} />
        <path d="M39 10 L43 18.5 L32 16 Z" fill="#D90814" />
        <path d="M25 10 L32 16 L21 18.5 Z" fill="#A60610" />

        {/* Pointed Ears */}
        <path d="M48 7 L52 17 L43 18.5 L39 10 Z" fill={`url(#${brightGradId})`} />
        <path d="M16 7 L25 10 L21 18.5 L12 17 Z" fill={`url(#${primaryGradId})`} />
        <path d="M46.6 10.6 L49 15.6 L43.6 16 Z" fill="#6E030A" />
        <path d="M17.4 10.6 L20.4 16 L15 15.6 Z" fill="#6E030A" />

        {/* Upper Mane Spikes */}
        <path d="M52 17 L59 22 L54 29 L46.5 24.5 L43 18.5 Z" fill={`url(#${brightGradId})`} />
        <path d="M12 17 L21 18.5 L17.5 24.5 L10 29 L5 22 Z" fill={`url(#${deepGradId})`} />

        {/* Mid Mane Spikes */}
        <path d="M54 29 L58 37 L51 42 L47.5 36 L46.5 24.5 Z" fill={`url(#${primaryGradId})`} />
        <path d="M10 29 L17.5 24.5 L16.5 36 L13 42 L6 37 Z" fill="#99050D" />

        {/* Lower Mane Spikes */}
        <path d="M51 42 L52 50 L43 55 L42.5 47 L47.5 36 Z" fill="#C90814" />
        <path d="M13 42 L16.5 36 L21.5 47 L21 55 L12 50 Z" fill="#7D040B" />

        {/* Sculpted Chin / Mane Beard */}
        <path d="M43 55 L32 61 L32 52 L42.5 47 Z" fill={`url(#${brightGradId})`} />
        <path d="M21 55 L21.5 47 L32 52 L32 61 Z" fill={`url(#${deepGradId})`} />

        {/* Inner Dark Geometric Lion Face Chamber */}
        <path
          d="M32 16 L43 18.5 L46.5 24.5 L47.5 36 L42.5 47 L32 52 L21.5 47 L16.5 36 L17.5 24.5 L21 18.5 Z"
          fill="#140508"
          stroke="#FF416C"
          strokeOpacity="0.35"
          strokeWidth="0.75"
          strokeLinejoin="miter"
        />

        {/* Fierce Geometric Brow Ridge */}
        <path d="M21 18.5 L32 22.8 L43 18.5 L32 16 Z" fill="#2A060D" />

        {/* Sharp Geometric Lion Eyes */}
        <path d="M20.2 21.8 L28 24.1 L23.4 25.8 Z" fill={`url(#${eyeGradId})`} />
        <path d="M43.8 21.8 L40.6 25.8 L36 24.1 Z" fill={`url(#${eyeGradId})`} />

        {/* Integrated Faceted Play Triangle (▶) */}
        <path d="M26.2 27.6 L43.4 36.5 L26.2 36.5 Z" fill="#FFFFFF" />
        <path d="M26.2 36.5 L43.4 36.5 L26.2 45.4 Z" fill="#F4D4DA" />
        <path
          d="M26.2 27.6 L43.4 36.5 L26.2 45.4 Z"
          stroke="#FFFFFF"
          strokeWidth="0.6"
          strokeLinejoin="miter"
        />
      </svg>
    </span>
  );
}
