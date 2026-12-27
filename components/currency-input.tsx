"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const CURRENCY_RE = /^[\d]*[,.]?[\d]{0,2}$/u;
const WHITESPACE_RE = /\s/gu;

interface CurrencyInputProps {
  "aria-label"?: string;
  className?: string;
  /** Shown inside the field; null where a column heading already names it. */
  currency?: string | null;
  id?: string;
  onChange: (value: number) => void;
  placeholder?: string;
  ref?: React.Ref<HTMLInputElement>;
  value: number;
}

export function CurrencyInput({
  "aria-label": ariaLabel,
  value,
  onChange,
  currency = "EUR",
  id,
  placeholder = "0,00",
  className,
  ref,
}: CurrencyInputProps) {
  const [inputValue, setInputValue] = useState("");
  const [isFocused, setIsFocused] = useState(false);

  const formatDisplay = (num: number): string =>
    num
      ? new Intl.NumberFormat("sk-SK", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(num)
      : "";

  const parseValue = (str: string): number => {
    const normalized = str.replace(WHITESPACE_RE, "").replace(",", ".");
    const parsed = Number.parseFloat(normalized);
    return Number.isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100;
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    if (CURRENCY_RE.test(raw.replace(WHITESPACE_RE, ""))) {
      setInputValue(raw);
      onChange(parseValue(raw));
    }
  };

  const handleFocus = () => {
    setIsFocused(true);
    // The same text as before the focus: a different one would drop the
    // browser's select-all, and typing after Tab would mix into the old amount.
    setInputValue(formatDisplay(value));
  };

  const handleBlur = () => {
    setIsFocused(false);
    setInputValue("");
  };

  return (
    <div className="relative">
      <Input
        aria-label={ariaLabel}
        className={cn(currency === null ? null : "pr-12", className)}
        id={id}
        inputMode="decimal"
        onBlur={handleBlur}
        onChange={handleChange}
        onFocus={handleFocus}
        placeholder={placeholder}
        ref={ref}
        type="text"
        value={isFocused ? inputValue : formatDisplay(value)}
      />
      {currency === null ? null : (
        <span className="text-muted-foreground pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-xs">
          {currency}
        </span>
      )}
    </div>
  );
}
