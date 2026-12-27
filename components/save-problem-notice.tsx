"use client";

import { IconAlertTriangle } from "@tabler/icons-react";
import { useTranslations } from "next-intl";
import { useSaveProblem } from "@/features/storage/save-status";
import { Link } from "@/i18n/navigation";
import { Alert, AlertDescription, AlertTitle } from "./ui/alert";

/** Says that this browser is not saving the user's data, for as long as it is not. */
export function SaveProblemNotice() {
  const problem = useSaveProblem();
  const t = useTranslations("SaveProblem");
  if (!problem) {
    return null;
  }
  return (
    <Alert className="mt-6 text-sm" variant="destructive">
      <IconAlertTriangle />
      <AlertTitle>{t(`${problem}.title`)}</AlertTitle>
      <AlertDescription className="text-sm">
        {t.rich(`${problem}.text`, {
          backup: (chunks) => <Link href="/historia">{chunks}</Link>,
        })}
      </AlertDescription>
    </Alert>
  );
}
