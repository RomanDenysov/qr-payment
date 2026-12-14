import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(
        "border-input placeholder:text-muted-foreground hover:not-disabled:not-focus-visible:border-foreground/60 focus-visible:border-foreground disabled:bg-input/50 aria-invalid:animate-shake aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 dark:disabled:bg-input/80 bg-card flex field-sizing-content min-h-16 w-full rounded-none border px-3 py-2 text-base transition-colors duration-150 ease-out outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--foreground)] disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:ring-1",
        className
      )}
      data-slot="textarea"
      {...props}
    />
  );
}

export { Textarea };
