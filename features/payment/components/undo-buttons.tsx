"use client";

import { IconArrowBackUp, IconArrowForwardUp } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useUndo } from "../undo";

/** Undo and redo for the payment, the invoice and the design; `children` sit in the same row, before them. */
export function UndoButtons({ children }: { children?: ReactNode }) {
  const { canRedo, canUndo, redo, undo } = useUndo();
  const tUndo = useTranslations("Undo");
  return (
    <div className="flex items-center gap-1">
      {children}
      <Button
        aria-label={tUndo("undo")}
        disabled={!canUndo}
        onClick={undo}
        size="icon"
        title={tUndo("undoTitle")}
        type="button"
        variant="ghost"
      >
        <IconArrowBackUp />
      </Button>
      <Button
        aria-label={tUndo("redo")}
        disabled={!canRedo}
        onClick={redo}
        size="icon"
        title={tUndo("redoTitle")}
        type="button"
        variant="ghost"
      >
        <IconArrowForwardUp />
      </Button>
    </div>
  );
}
