"use client";

import { cn } from "@/lib/utils";

interface Choice<T extends string> {
  label: string;
  value: T;
}

/**
 * Two to four exclusive choices in one bordered row, the selected one
 * underlined in the link colour: radios, so arrow keys move between them.
 */
export function ChoiceGroup<T extends string>({
  className,
  id,
  label,
  name,
  onChange,
  options,
  value,
}: {
  className?: string;
  /** Given to the first radio, so a "fix this" link can focus the group. */
  id?: string;
  label: string;
  name: string;
  onChange: (value: T) => void;
  options: Choice<T>[];
  value: T | null;
}) {
  return (
    <fieldset
      className={cn(
        "border-input bg-card grid auto-cols-fr grid-flow-col border",
        className
      )}
    >
      <legend className="sr-only">{label}</legend>
      {options.map((option, index) => {
        const on = option.value === value;
        return (
          <label
            className={cn(
              "has-focus-visible:outline-ring flex min-h-10 cursor-pointer items-center justify-center px-2 py-1 text-center text-sm transition-[box-shadow,color] duration-200 ease-out has-focus-visible:outline-2 has-focus-visible:-outline-offset-2",
              index > 0 && "border-input border-l",
              on &&
                "text-link font-semibold shadow-[inset_0_-2px_0_var(--link)]"
            )}
            key={option.value}
          >
            <input
              checked={on}
              className="sr-only"
              id={index === 0 ? id : undefined}
              name={name}
              onChange={() => onChange(option.value)}
              type="radio"
              value={option.value}
            />
            {option.label}
          </label>
        );
      })}
    </fieldset>
  );
}
