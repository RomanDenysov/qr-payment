"use client";

import { IconDownload, IconUpload } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  customizerStore,
  sameConfig,
  useCustomizerReady,
} from "@/features/customizer/store";
import { DEFAULT_CUSTOMIZER_CONFIG } from "@/features/customizer/types";
import { profileStore } from "@/features/invoice/profile-store";
import { paymentStore, useHistoryReady } from "@/features/payment/store";
import { requestPersistentStorage } from "@/features/storage/persist";
import type { BackupState } from "../backup";
import {
  createBackup,
  MAX_BACKUP_BYTES,
  mergeBackup,
  NotABackupError,
  parseBackup,
} from "../backup";

const LAST_BACKUP_KEY = "qrPlatby.lastBackup.v1";

function currentState(): BackupState {
  const { config, templates } = customizerStore.getState();
  const { lastIssued, supplier } = profileStore.getState();
  return {
    designs: { config, templates },
    history: paymentStore.getState().history,
    invoiceProfile: { lastIssued, supplier },
  };
}

function applyState(state: BackupState): void {
  paymentStore.setState({ history: state.history });
  customizerStore.setState({
    config: state.designs.config,
    templates: state.designs.templates,
  });
  profileStore.setState({
    lastIssued: state.invoiceProfile.lastIssued,
    supplier: state.invoiceProfile.supplier,
  });
}

/**
 * Saves everything this browser keeps (history with invoices, designs, the
 * invoice supplier) to a file, and merges such a file back: on a new device,
 * or after the browser cleared its storage.
 */
export function BackupActions() {
  const t = useTranslations("Backup");
  const format = useFormatter();
  const historyReady = useHistoryReady();
  const designsReady = useCustomizerReady();
  const profileReady = profileStore((state) => state.ready);
  const ready = historyReady && designsReady && profileReady;
  const hasData = paymentStore((state) => state.history.length > 0);
  const hasDesigns = customizerStore(
    (state) =>
      state.templates.length > 0 ||
      !sameConfig(state.config, DEFAULT_CUSTOMIZER_CONFIG)
  );
  const hasProfile = profileStore(
    (state) => state.supplier !== null || state.lastIssued !== null
  );
  // An empty file would only overwrite the date of a real backup.
  const empty = !(hasData || hasDesigns || hasProfile);
  const [lastBackup, setLastBackup] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setLastBackup(window.localStorage.getItem(LAST_BACKUP_KEY));
  }, []);

  const save = () => {
    try {
      const now = new Date();
      const state = currentState();
      const backup = createBackup(state, now);
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(backup, null, 2)], {
          type: "application/json",
        })
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = `qr-platby-${t("fileName")}-${now.toISOString().slice(0, 10)}.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      window.localStorage.setItem(LAST_BACKUP_KEY, now.toISOString());
      setLastBackup(now.toISOString());
      track("backup_saved", {
        entries: state.history.length,
        invoices: state.history.filter((entry) => entry.invoice).length,
        templates: state.designs.templates.length,
      });
      toast.success(t("saved"));
      requestPersistentStorage();
    } catch (error) {
      console.error("[Backup] Failed to save:", error);
      toast.error(t("saveFailed"));
    }
  };

  const restore = async (file: File) => {
    setBusy(true);
    try {
      if (file.size > MAX_BACKUP_BYTES) {
        track("backup_restore_failed", { reason: "too_large" });
        toast.error(t("tooLarge"));
        return;
      }
      const backup = parseBackup(await file.text());
      const nothingValid =
        backup.skipped > 0 &&
        backup.history.length === 0 &&
        backup.designs.templates.length === 0 &&
        backup.designs.config === null &&
        backup.invoiceProfile.supplier === null &&
        backup.invoiceProfile.lastIssued === null;
      if (nothingValid) {
        track("backup_restore_failed", { reason: "nothing_valid" });
        toast.error(t("nothingValid"), {
          description: t("skipped", { count: backup.skipped }),
        });
        return;
      }
      const { counts, state } = mergeBackup(currentState(), backup);
      applyState(state);
      track("backup_restored", { ...counts });
      const added = counts.payments + counts.invoices + counts.designs;
      const notes = [
        counts.settings > 0 && t("settings"),
        counts.overLimit > 0 && t("overLimit", { count: counts.overLimit }),
        counts.designsOverLimit > 0 &&
          t("designsOverLimit", { count: counts.designsOverLimit }),
        counts.skipped > 0 && t("skipped", { count: counts.skipped }),
      ].filter(Boolean);
      const changed =
        added + counts.settings + counts.overLimit + counts.designsOverLimit >
        0;
      toast.success(
        changed ? t("restored", { ...counts }) : t("restoredNothing"),
        notes.length > 0 ? { description: notes.join(" ") } : undefined
      );
      requestPersistentStorage();
    } catch (error) {
      if (error instanceof NotABackupError) {
        track("backup_restore_failed", { reason: "not_a_backup" });
        toast.error(t("notABackup"));
      } else {
        console.error("[Backup] Failed to restore:", error);
        track("backup_restore_failed", { reason: "error" });
        toast.error(t("restoreFailed"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <p className="text-muted-foreground min-h-4 text-xs">
        {t("lastBackup", {
          date: lastBackup
            ? format.dateTime(new Date(lastBackup), { dateStyle: "medium" })
            : t("never"),
        })}
      </p>
      <div className="flex gap-2">
        <Button
          className="h-10"
          disabled={!ready || empty}
          onClick={save}
          variant="outline"
        >
          <IconDownload />
          {t("save")}
        </Button>
        <Button
          className="h-10"
          disabled={!ready || busy}
          onClick={() => fileInput.current?.click()}
          variant="outline"
        >
          <IconUpload />
          {t("restore")}
        </Button>
        <input
          accept="application/json,.json"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // The same file can be chosen again after a failed attempt.
            event.target.value = "";
            if (file) {
              restore(file);
            }
          }}
          ref={fileInput}
          tabIndex={-1}
          type="file"
        />
      </div>
    </div>
  );
}
