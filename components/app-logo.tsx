import { cn } from "@/lib/utils";

/** A QR finder pattern drawn in squares, with the name beside it. */
export const AppLogo = ({ className }: { className?: string }) => (
  <span
    className={cn(
      "inline-flex items-center gap-2 text-base leading-none font-semibold",
      className
    )}
  >
    <svg aria-hidden="true" className="size-5" viewBox="0 0 20 20">
      <rect
        fill="none"
        height="7"
        stroke="currentColor"
        strokeWidth="2"
        width="7"
        x="1"
        y="1"
      />
      <rect
        fill="none"
        height="7"
        stroke="currentColor"
        strokeWidth="2"
        width="7"
        x="12"
        y="1"
      />
      <rect
        fill="none"
        height="7"
        stroke="currentColor"
        strokeWidth="2"
        width="7"
        x="1"
        y="12"
      />
      <rect fill="currentColor" height="3" width="3" x="12" y="12" />
      <rect fill="currentColor" height="3" width="3" x="16" y="16" />
    </svg>
    QR Platby
  </span>
);
