"use client";

import {
  IconChevronDown,
  IconFileTypePdf,
  IconFileTypeSvg,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { PaymentFormData } from "@/features/payment/schema";
import type { CustomizerConfig } from "../types";

type ExportFormat = "svg" | "pdf";

interface ExportTarget {
  config: CustomizerConfig;
  payment: PaymentFormData;
}

interface ExportFormatMenuProps<T extends ExportTarget> {
  className?: string;
  config: CustomizerConfig;
  disabled?: boolean;
  filePrefix: string;
  /** After a file was saved, with what `resolve` picked (null without it). */
  onExported?: (resolved: T | null) => void;
  payment: PaymentFormData | null;
  /**
   * Picks what to export at the click, when the props can lag behind the
   * data (a preview that redraws after a typing pause). Null cancels.
   */
  resolve?: () => Promise<T | null>;
  source: "home" | "studio";
  variant?: "default" | "ghost" | "outline";
}

export function ExportFormatMenu<T extends ExportTarget>({
  className,
  config,
  disabled,
  filePrefix,
  onExported,
  payment,
  resolve,
  source,
  variant = "ghost",
}: ExportFormatMenuProps<T>) {
  const t = useTranslations("QRPreview.export");
  const [pending, startExport] = useTransition();

  const handleExport = (format: ExportFormat) => {
    if (!payment) {
      return;
    }
    startExport(async () => {
      try {
        const resolved = resolve ? await resolve() : null;
        if (resolve && !resolved) {
          return;
        }
        const { downloadQrPdf, downloadQrSvg } = await import(
          "../export-vector"
        );
        const run = format === "svg" ? downloadQrSvg : downloadQrPdf;
        await run(
          resolved?.payment ?? payment,
          resolved?.config ?? config,
          filePrefix
        );
        onExported?.(resolved);
        track("qr_exported", { format, source });
        toast.success(t("done"));
      } catch (error) {
        console.error(`[ExportFormatMenu] Failed to export ${format}:`, error);
        toast.error(t("failed"));
      }
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("menuAria")}
        disabled={disabled || !payment}
        render={
          <Button className={className} isPending={pending} variant={variant}>
            {pending ? null : <IconChevronDown />}
          </Button>
        }
      />
      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuItem onClick={() => handleExport("svg")}>
          <IconFileTypeSvg />
          <div className="flex flex-col">
            <span>{t("svg")}</span>
            <span className="text-muted-foreground">{t("svgHint")}</span>
          </div>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => handleExport("pdf")}>
          <IconFileTypePdf />
          <div className="flex flex-col">
            <span>{t("pdf")}</span>
            <span className="text-muted-foreground">{t("pdfHint")}</span>
          </div>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
