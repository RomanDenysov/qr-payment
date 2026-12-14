import { cn } from "@/lib/utils";

export const AppLogo = ({ className }: { className?: string }) => (
  <div
    className={cn(
      "inline-flex items-center gap-1 text-xl leading-none font-bold",
      className
    )}
  >
    <span className="bg-primary font-pixel text-primary-foreground rounded-none p-1">
      QR
    </span>
    <span>Platby</span>
  </div>
);
