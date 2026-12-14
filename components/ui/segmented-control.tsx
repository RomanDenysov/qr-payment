"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SegmentedControlOption<T extends string> {
  label: ReactNode;
  value: T;
}

interface SegmentedControlProps<T extends string> {
  className?: string;
  onChange: (value: T) => void;
  options: SegmentedControlOption<T>[];
  value: T;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      className={cn(
        "divide-border bg-muted inline-flex h-9 items-stretch divide-x border-b",
        className
      )}
    >
      {options.map((option) => (
        <button
          aria-pressed={value === option.value}
          className={cn(
            "focus-visible:ring-ring/50 h-full w-full px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-[background-color,color,transform] duration-150 ease-out outline-none focus-visible:ring-1 active:translate-y-px",
            className,
            value === option.value
              ? "bg-background text-foreground shadow-xs"
              : "text-foreground/70 hover:text-foreground"
          )}
          key={option.value}
          onClick={() => onChange(option.value)}
          type="button"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
