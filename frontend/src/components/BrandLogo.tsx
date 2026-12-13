interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * Architectural ticket-and-seat geometric mark aligned with the Wayfind theme.
 */
export function BrandLogo({ size = 28, className = '' }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      data-testid="brand-logo"
      className={`shrink-0 ${className}`.trim()}
    >
      <path
        d="M2 6H30V13H27.5V19H30V26H2V19H4.5V13H2V6Z"
        fill="var(--color-accent, #4448E5)"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinejoin="miter"
      />
      <rect x="8" y="10" width="4" height="5" fill="var(--color-paper-3, #FCFDFD)" />
      <rect x="14" y="10" width="4" height="5" fill="var(--color-paper-3, #FCFDFD)" />
      <rect x="8" y="17" width="4" height="5" fill="var(--color-paper-3, #FCFDFD)" />
      <rect x="14" y="17" width="4" height="5" fill="var(--color-accent-2, #F1BE3D)" />
      <rect x="20.5" y="9" width="2" height="2" fill="var(--color-paper-3, #FCFDFD)" />
      <rect x="20.5" y="15" width="2" height="2" fill="var(--color-paper-3, #FCFDFD)" />
      <rect x="20.5" y="21" width="2" height="2" fill="var(--color-paper-3, #FCFDFD)" />
    </svg>
  );
}
