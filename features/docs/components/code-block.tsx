import { CopyButton } from "./copy-button";

interface CodeBlockProps {
  code: string;
  language?: string;
}

export function CodeBlock({ code, language }: CodeBlockProps) {
  return (
    <div className="group/code relative">
      {language ? (
        <span className="text-muted-foreground absolute top-2 left-3 text-[10px] font-medium uppercase select-none">
          {language}
        </span>
      ) : null}
      <pre className="bg-foreground/[0.04] ring-foreground/5 dark:bg-foreground/[0.06] overflow-x-auto p-3 pt-7 ring-1">
        <code className="text-xs leading-relaxed">{code}</code>
      </pre>
      <CopyButton text={code} />
    </div>
  );
}
