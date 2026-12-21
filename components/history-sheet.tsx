"use client";

import { IconHistory } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

type ContentModule = typeof import("./history-sheet-content");

let contentPromise: Promise<ContentModule> | null = null;

/** The list and its stores, fetched once: on idle after load, or when the pointer heads for the button. */
function loadContent(): Promise<ContentModule> {
  contentPromise ??= import("./history-sheet-content");
  return contentPromise;
}

function useContent(): ContentModule | null {
  const [content, setContent] = useState<ContentModule | null>(null);
  useEffect(() => {
    let active = true;
    const load = () => {
      loadContent().then((module) => {
        if (active) {
          setContent(module);
        }
      }, console.error);
    };
    const idle = window.requestIdleCallback
      ? window.requestIdleCallback(load, { timeout: 2000 })
      : window.setTimeout(load, 200);
    return () => {
      active = false;
      if (window.cancelIdleCallback) {
        window.cancelIdleCallback(idle);
      } else {
        window.clearTimeout(idle);
      }
    };
  }, []);
  return content;
}

/**
 * Quick access from the header: pick a payment to fill the form, pin it or
 * remove it. Search, export and selection live on the full history page.
 */
export function HistorySheet() {
  const [open, setOpen] = useState(false);
  const content = useContent();
  const t = useTranslations("History");
  const preload = () => {
    loadContent().catch(console.error);
  };

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger
        className={cn(buttonVariants({ variant: "outline", size: "default" }))}
        onFocus={preload}
        onPointerEnter={preload}
      >
        <IconHistory aria-hidden />
        <span className="sr-only sm:not-sr-only">{t("title")}</span>
        {content ? <content.HistoryCount /> : null}
      </SheetTrigger>
      <SheetContent className="w-full gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        {content ? (
          <content.HistorySheetBody onClose={() => setOpen(false)} />
        ) : (
          <div aria-hidden className="flex-1" />
        )}
      </SheetContent>
    </Sheet>
  );
}
