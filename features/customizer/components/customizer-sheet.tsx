"use client";

import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconArrowRight,
  IconPalette,
  IconRefresh,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { useUndo } from "@/features/payment/undo";
import { Link } from "@/i18n/navigation";
import { customizerStore, useCustomizerActions } from "../store";
import type { CustomizerConfig } from "../types";
import { CustomizerControls } from "./customizer-controls";
import { PresetButtons } from "./preset-buttons";
import { TemplateSelector } from "./template-selector";

interface CustomizerSheetProps {
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  triggerClassName?: string;
}

const FOOTER_BUTTON_CLASS =
  "h-12 flex-1 sm:px-4 sm:text-sm sm:[&_svg:not([class*='size-'])]:size-4";

/**
 * The design applies to the QR preview as it changes, so closing the sheet in
 * any way keeps it; Done only closes. Undo takes back design and payment
 * steps alike.
 */
export function CustomizerSheet({
  open: controlledOpen,
  onOpenChange,
  triggerClassName,
}: CustomizerSheetProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  // Watches `open` itself: the QR card also opens the sheet from outside
  // (the logo nudge, the "hard to scan" link).
  const openedWith = useRef<CustomizerConfig | null>(null);
  useEffect(() => {
    const { config } = customizerStore.getState();
    if (open) {
      openedWith.current = config;
      return;
    }
    if (openedWith.current && config !== openedWith.current) {
      track("qr_customizer_applied");
    }
    openedWith.current = null;
  }, [open]);
  // The card unmounts the sheet once it is closed and no QR is shown, which
  // can come before the effect above sees it close.
  useEffect(
    () => () => {
      const opened = openedWith.current;
      if (opened && customizerStore.getState().config !== opened) {
        track("qr_customizer_applied");
      }
    },
    []
  );
  const setOpen = (next: boolean) => {
    if (!isControlled) {
      setInternalOpen(next);
    }
    onOpenChange?.(next);
  };
  const actions = useCustomizerActions();
  const { canRedo, canUndo, redo, undo } = useUndo();
  const t = useTranslations("Branding");
  const tUndo = useTranslations("Undo");

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger
        render={
          <Button className={triggerClassName ?? "h-10"} variant="outline" />
        }
      >
        <IconPalette />
        {t("edit")}
      </SheetTrigger>
      <SheetContent
        className="w-full data-[side=left]:w-full data-[side=left]:sm:max-w-lg"
        // The QR beside the sheet follows every change, so it stays visible.
        overlayClassName="bg-transparent supports-backdrop-filter:backdrop-blur-none"
        side="left"
      >
        <SheetHeader className="h-12 flex-row items-center gap-0 border-b py-0 pr-12 pl-4">
          <SheetTitle className="grow">{t("dialogTitle")}</SheetTitle>
          <Button
            aria-label={tUndo("undo")}
            className="size-9"
            disabled={!canUndo}
            onClick={undo}
            title={tUndo("undoTitle")}
            type="button"
            variant="ghost"
          >
            <IconArrowBackUp />
          </Button>
          <Button
            aria-label={tUndo("redo")}
            className="size-9"
            disabled={!canRedo}
            onClick={redo}
            title={tUndo("redoTitle")}
            type="button"
            variant="ghost"
          >
            <IconArrowForwardUp />
          </Button>
        </SheetHeader>

        <div className="flex flex-1 flex-col overflow-auto">
          <div className="bg-card border-b px-4 py-3">
            <PresetButtons source="sheet" />
          </div>
          <CustomizerControls />
          <div className="bg-card mt-auto border-b px-4 py-3">
            <TemplateSelector />
          </div>
        </div>

        <SheetFooter className="gap-0 border-t p-0">
          <output
            aria-live="polite"
            className="text-muted-foreground flex items-start gap-2 px-4 py-3 text-xs sm:text-sm/relaxed"
          >
            <IconAlertTriangle className="size-4 shrink-0 translate-y-0.5" />
            <span>{t("warning")}</span>
          </output>
          <div className="divide-border flex flex-row divide-x border-t">
            <Button
              className={FOOTER_BUTTON_CLASS}
              onClick={() => {
                actions.reset();
                track("customizer_reset");
              }}
              type="button"
              variant="ghost"
            >
              <IconRefresh />
              {t("reset")}
            </Button>
            <Button
              className={FOOTER_BUTTON_CLASS}
              onClick={() => setOpen(false)}
              type="button"
            >
              {t("done")}
            </Button>
          </div>
          <Link
            className="bg-secondary text-secondary-foreground hover:bg-secondary/80 focus-visible:ring-ring flex h-12 items-center justify-center gap-2 border-t px-4 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
            href="/studio"
          >
            {t("openInStudio")}
            <IconArrowRight className="size-4" />
          </Link>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
