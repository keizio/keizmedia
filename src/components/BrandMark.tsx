/**
 * keizmedia mark: an amber photo frame with a sun and a mountain ridge, with a
 * second frame behind it for the batch queue. Geometry matches
 * public/brand/keizmedia-icon.svg.
 */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 1024 1024"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <rect x="64" y="64" width="896" height="896" rx="204" fill="#11151b" />
      <rect
        x="70"
        y="70"
        width="884"
        height="884"
        rx="198"
        fill="none"
        stroke="#2d3540"
        strokeWidth="8"
      />

      <rect
        x="316"
        y="222"
        width="508"
        height="468"
        rx="76"
        fill="none"
        stroke="#8a6420"
        strokeWidth="30"
      />
      <rect x="258" y="278" width="508" height="468" rx="76" fill="#e8a33d" />
      <rect x="300" y="320" width="424" height="384" rx="50" fill="#0f1318" />

      <circle cx="402" cy="418" r="42" fill="#f2b45a" />
      <path
        d="M300 646 L424 518 L512 606 L594 512 L724 646 L724 654 A50 50 0 0 1 674 704 L350 704 A50 50 0 0 1 300 654 Z"
        fill="#dce1e8"
      />
    </svg>
  );
}
