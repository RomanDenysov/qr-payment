"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const QUANTITY_RE = /^\d*[,.]?\d{0,3}$/u;

function parse(text: string): number {
  const value = Number.parseFloat(text.replace(",", "."));
  return Number.isNaN(value) ? 0 : value;
}

function show(value: number): string {
  return value ? String(value).replace(".", ",") : "";
}

/** A quantity such as 1,5 hours: typed freely while focused, shown tidy otherwise. */
export function QuantityInput({
  "aria-label": label,
  className,
  onChange,
  value,
}: {
  "aria-label": string;
  className?: string;
  onChange: (value: number) => void;
  value: number;
}) {
  const [text, setText] = useState<string | null>(null);
  return (
    <Input
      aria-label={label}
      className={cn("px-2 text-right font-mono", className)}
      inputMode="decimal"
      onBlur={() => setText(null)}
      onChange={(event) => {
        const next = event.target.value.trim();
        if (QUANTITY_RE.test(next)) {
          setText(next);
          onChange(parse(next));
        }
      }}
      onFocus={() => setText(show(value))}
      value={text ?? show(value)}
    />
  );
}
