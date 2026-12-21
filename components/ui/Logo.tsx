/** Símbolo ZM con corte diagonal (marcador provisorio hasta tener el logo definitivo del cliente). */
export function Logo({ className = "h-9 w-auto" }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 60" role="img" aria-label="Zapatillas Munro" className={className}>
      <defs>
        <clipPath id="zm-corte-a"><polygon points="0,0 120,0 120,22 0,38" /></clipPath>
        <clipPath id="zm-corte-b"><polygon points="0,42 120,26 120,60 0,60" /></clipPath>
      </defs>
      {["zm-corte-a", "zm-corte-b"].map((c) => (
        <g key={c} clipPath={`url(#${c})`} fill="currentColor">
          <path d="M4 6h46v10L22 44h28v10H4V44l28-28H4z" />
          <path d="M58 6h14l12 24 12-24h14v48H98V26L88 46h-8L70 26v28H58z" />
        </g>
      ))}
    </svg>
  );
}
