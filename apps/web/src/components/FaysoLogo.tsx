interface FaysoLogoProps {
  class?: string;
}

export function FaysoLogo({ class: className = 'h-8 w-auto' }: FaysoLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 168 48"
      role="img"
      aria-label="FaySo Labs"
      class={className}
    >
      <defs>
        <linearGradient id="faysoOrbA" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#22d3ee" />
          <stop offset="50%" stop-color="#6366f1" />
          <stop offset="100%" stop-color="#ec4899" />
        </linearGradient>
        <linearGradient id="faysoOrbB" x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stop-color="#67e8f9" />
          <stop offset="100%" stop-color="#a855f7" />
        </linearGradient>
      </defs>

      <g transform="translate(0,0)">
        <circle cx="24" cy="24" r="17" fill="none" stroke="url(#faysoOrbA)" stroke-width="4" opacity="0.95" />
        <path d="M10 26c5 8 18 9 26 1" fill="none" stroke="url(#faysoOrbB)" stroke-width="4" stroke-linecap="round" />
        <circle cx="34" cy="14" r="3.2" fill="#67e8f9" />
        <path d="M16 15c2-3 6-5 10-5" fill="none" stroke="#67e8f9" stroke-width="2.5" stroke-linecap="round" opacity="0.9" />
      </g>

      <g transform="translate(56,0)">
        <text
          x="0"
          y="31"
          font-family="Segoe UI, Inter, sans-serif"
          font-size="28"
          font-weight="800"
          letter-spacing="0.2"
          class="fill-base-content"
        >
          FaySo
        </text>
        <rect x="2" y="35" width="62" height="3" rx="2" fill="url(#faysoOrbA)" opacity="0.9" />
      </g>
    </svg>
  );
}
