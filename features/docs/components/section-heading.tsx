import type { ReactNode } from "react";

interface SectionHeadingProps {
  as?: "h2" | "h3";
  children: ReactNode;
  id: string;
}

export function SectionHeading({
  id,
  children,
  as: Tag = "h2",
}: SectionHeadingProps) {
  const className =
    Tag === "h2"
      ? "group scroll-mt-20 text-xl font-semibold"
      : "group scroll-mt-20 text-base font-semibold";

  return (
    <Tag className={className} id={id}>
      <a className="no-underline" href={`#${id}`}>
        {children}
        <span className="text-muted-foreground/0 group-hover:text-muted-foreground ml-2 transition-colors">
          #
        </span>
      </a>
    </Tag>
  );
}
