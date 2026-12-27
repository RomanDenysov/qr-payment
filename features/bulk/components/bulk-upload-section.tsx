"use client";

import { IconDownload } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { useCallback, useMemo } from "react";
import { createPaymentFormSchema } from "@/features/payment/schema";
import type { CsvErrorCode } from "../csv-parser";
import { CsvValidationError, parseCsv } from "../csv-parser";
import { useBulkActions } from "../store";
import { CsvDropzone } from "./csv-dropzone";
import { downloadSampleCsv } from "./sample-csv";

function rowBucket(count: number): string {
  if (count <= 5) {
    return "1-5";
  }
  if (count <= 20) {
    return "6-20";
  }
  if (count <= 50) {
    return "21-50";
  }
  return "51-100";
}

const CSV_ERROR_KEYS = {
  empty: "csvEmpty",
  tooManyRows: "csvTooManyRows",
  readError: "csvReadError",
} as const satisfies Record<CsvErrorCode, string>;

export function BulkUploadSection() {
  const { setRows, setDetectedFormat, setError, setResults } = useBulkActions();
  const t = useTranslations("Bulk");
  const tv = useTranslations("Validation");
  const schema = useMemo(() => createPaymentFormSchema(tv), [tv]);

  const handleFile = useCallback(
    async (file: File) => {
      setError(null);
      setResults(null);
      try {
        const parsed = await parseCsv(file, schema, tv);
        setRows(parsed);
        if (parsed.length > 0) {
          setDetectedFormat(parsed[0].row.format);
          track("bulk_csv_uploaded", {
            count: parsed.length,
            format: parsed[0].row.format,
            row_bucket: rowBucket(parsed.length),
          });
        }
      } catch (err) {
        if (err instanceof CsvValidationError) {
          setError(t(CSV_ERROR_KEYS[err.code], err.params));
        } else {
          setError(err instanceof Error ? err.message : t("fileReadError"));
        }
      }
    },
    [setRows, setDetectedFormat, setError, setResults, t, tv, schema]
  );

  return (
    <>
      <CsvDropzone onError={setError} onFile={handleFile} />
      <div className="text-muted-foreground flex items-center gap-2 text-xs">
        <IconDownload className="size-3.5" />
        <span>{t("downloadSample")}</span>
        <button
          className="hover:text-foreground underline underline-offset-2"
          onClick={() => {
            downloadSampleCsv("bysquare");
            track("bulk_sample_csv_downloaded", { format: "bysquare" });
          }}
          type="button"
        >
          PAY by square
        </button>
        <span>/</span>
        <button
          className="hover:text-foreground underline underline-offset-2"
          onClick={() => {
            downloadSampleCsv("spayd");
            track("bulk_sample_csv_downloaded", { format: "spayd" });
          }}
          type="button"
        >
          SPAYD
        </button>
        <span>/</span>
        <button
          className="hover:text-foreground underline underline-offset-2"
          onClick={() => {
            downloadSampleCsv("epc");
            track("bulk_sample_csv_downloaded", { format: "epc" });
          }}
          type="button"
        >
          EPC QR
        </button>
      </div>
    </>
  );
}
