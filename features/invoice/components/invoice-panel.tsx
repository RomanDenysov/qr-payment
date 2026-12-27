"use client";

import {
  IconAlertTriangle,
  IconArrowUpRight,
  IconCheck,
  IconDownload,
  IconFileText,
} from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useLocale, useTranslations } from "next-intl";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { OutboundLink } from "@/components/outbound-link";
import { Button } from "@/components/ui/button";
import { useCustomizerConfig } from "@/features/customizer/store";
import {
  focusField,
  MobileQr,
  useInView,
} from "@/features/payment/components/mobile-qr";
import type { QrActionsState } from "@/features/payment/components/use-qr-actions";
import { useQrActions } from "@/features/payment/components/use-qr-actions";
import type { DraftField } from "@/features/payment/draft";
import {
  draftStore,
  useDraftData,
  useDraftInvoice,
} from "@/features/payment/draft-store";
import type { PaymentFormData } from "@/features/payment/schema";
import { getPaymentFingerprint } from "@/features/payment/store";
import { useUndoShortcuts } from "@/features/payment/undo";
import type { LiveQr } from "@/features/payment/use-live-qr";
import { useLiveQr } from "@/features/payment/use-live-qr";
import { okfakturaUrl } from "@/features/promo/okfaktura";
import { downloadInvoicePdf } from "../download-invoice";
import type { InvoiceProblem, VatBlock } from "../invoice";
import { invoiceProblems, vatBlock } from "../invoice";
import { invoiceDocument } from "../invoice-document";
import { issueInvoice } from "../invoice-draft";
import { sampleInvoice } from "../sample";
import type { Invoice, SupplierCountry } from "../types";
import { InvoicePreview } from "./invoice-preview";

/** Input ids of the invoice form, for the links in the missing list. */
const PROBLEM_FIELDS: Record<InvoiceProblem, string> = {
  customerAddress: "#cus-street",
  customerName: "#cus-name",
  customerVatId: "#cus-vat",
  issueDate: "#inv-issued",
  items: "#item-0-desc",
  number: "#inv-number",
  supplierAddress: "#sup-street",
  supplierIco: "#sup-ico",
  supplierName: "#recipient",
  supplierRegister: "#sup-register",
  supplierVatId: "#sup-vatid",
  total: "#item-0-price",
  vatPayer: "#sup-vat",
};

const PAYMENT_FIELDS: Partial<Record<DraftField, string>> = {
  amount: "#item-0-price",
  bic: "#sup-bic",
  iban: "#iban",
  recipientName: "#recipient",
  variableSymbol: "#vs",
};

interface Issue {
  key: string;
  label: string;
  target: string;
}

/** What still keeps the invoice from its PDF, each with the field that fixes it. */
function useIssues(invoice: Invoice, state: LiveQr): Issue[] {
  const t = useTranslations("Invoice.missing");
  const issues: Issue[] = [];
  if (state.status === "waiting" && state.missing.includes("iban")) {
    issues.push({ key: "iban", label: t("iban"), target: "#iban" });
  }
  if (state.status === "invalid") {
    issues.push({
      key: "payment",
      label: state.message,
      target: (state.field && PAYMENT_FIELDS[state.field]) ?? "#iban",
    });
  }
  const emptyItem = Math.max(
    0,
    invoice.items.findIndex((item) => !item.description.trim())
  );
  for (const problem of invoiceProblems(invoice)) {
    issues.push({
      key: problem,
      label: t(problem),
      target:
        problem === "items"
          ? `#item-${emptyItem}-desc`
          : PROBLEM_FIELDS[problem],
    });
  }
  return issues;
}

function MissingList({
  issues,
  onSample,
  samplePending,
}: {
  issues: Issue[];
  onSample: () => void;
  samplePending: boolean;
}) {
  const t = useTranslations("Invoice.missing");
  return (
    <div className="bg-card flex flex-col gap-3 border p-4 text-sm">
      <p className="font-medium">{t("title")}</p>
      <p className="text-muted-foreground mt-1">
        {issues.map((issue, index) => (
          <span key={issue.key}>
            <button
              className="text-link hover:text-foreground underline underline-offset-2"
              onClick={() => focusField(issue.target)}
              type="button"
            >
              {issue.label}
            </button>
            {index < issues.length - 1 ? ", " : null}
          </span>
        ))}
      </p>
      <button
        className="text-link hover:text-foreground inline-flex items-center gap-1.5 self-start text-sm underline underline-offset-2 disabled:opacity-60"
        disabled={samplePending}
        onClick={onSample}
        type="button"
      >
        <IconFileText aria-hidden className="size-4" />
        {t("sample")}
      </button>
    </div>
  );
}

/** A VAT payer gets no PDF here: the reason, and where such invoices are made. */
function VatBlockCard({
  block,
  country,
}: {
  block: Exclude<VatBlock, null>;
  country: SupplierCountry;
}) {
  const t = useTranslations("Invoice.vat");
  const czech = country === "CZ";
  return (
    <section
      aria-labelledby="invoice-vat-title"
      className="bg-card border-l-link flex flex-col gap-2 border border-l-4 p-4"
    >
      <h3 className="text-base font-semibold" id="invoice-vat-title">
        {block === "einvoice" ? t("einvoiceTitle") : t("payerTitle")}
      </h3>
      <p className="text-muted-foreground text-sm">
        {block === "einvoice" ? t("einvoiceText") : t("payerText")}
      </p>
      <OutboundLink
        className="border-foreground hover:bg-muted mt-1 inline-flex h-10 items-center gap-1.5 self-start border px-3 text-sm font-medium transition-colors duration-150 ease-out"
        event="okfaktura_link_clicked"
        href={okfakturaUrl(czech ? "czech" : "contractors", "invoice-vat")}
        placement="invoice-vat"
      >
        {czech ? t("ctaCZ") : t("ctaSK")}
        <IconArrowUpRight aria-hidden className="size-4" />
      </OutboundLink>
      {czech ? null : (
        <p className="text-muted-foreground text-xs">{t("noteSK")}</p>
      )}
    </section>
  );
}

/** The phone bar's next step: what the invoice still needs, or its download. */
function InvoiceBar({
  blocked,
  issues,
  onDownload,
  onShowPanel,
  pending,
}: {
  blocked: boolean;
  issues: Issue[];
  onDownload: () => void;
  onShowPanel: () => void;
  pending: boolean;
}) {
  const t = useTranslations("Invoice.mobile");
  if (blocked) {
    return (
      <>
        <p className="min-w-0 grow truncate text-sm">{t("blocked")}</p>
        <Button className="h-11 px-4" onClick={onShowPanel} variant="outline">
          {t("why")}
        </Button>
      </>
    );
  }
  const [first] = issues;
  if (first) {
    return (
      <>
        <p className="text-muted-foreground min-w-0 grow truncate text-sm">
          {t("missing", { count: issues.length })}
        </p>
        <Button
          className="h-11 px-4"
          onClick={() => focusField(first.target)}
          variant="outline"
        >
          {t("fill")}
        </Button>
      </>
    );
  }
  return (
    <div className="grid w-full grid-cols-[1fr_1.6fr] gap-2">
      <Button className="h-11" onClick={onShowPanel} variant="outline">
        {t("preview")}
      </Button>
      <Button className="h-11" isPending={pending} onClick={onDownload}>
        {pending ? null : <IconDownload />}
        {t("download")}
      </Button>
    </div>
  );
}

function samePayment(payment: PaymentFormData): boolean {
  return (
    getPaymentFingerprint(payment) ===
    getPaymentFingerprint(draftStore.getState().draft.data)
  );
}

function useInvoiceDownload(actions: QrActionsState) {
  const config = useCustomizerConfig();
  const t = useTranslations("Invoice.actions");
  const [pending, startDownload] = useTransition();

  const download = () =>
    startDownload(async () => {
      try {
        // The QR and the invoice of one moment: typing while the QR was
        // drawn changes the draft, so draw again for the draft as it is now.
        let rendered = await actions.freshQr();
        if (!samePayment(rendered.payment)) {
          rendered = await actions.freshQr();
        }
        const { invoice } = draftStore.getState().draft;
        if (!(invoice && samePayment(rendered.payment))) {
          throw new Error("The invoice changed while its QR was drawn");
        }
        const doc = await downloadInvoicePdf(invoice, rendered.payment, config);
        // Counted first: the PDF is saved even if history fails below.
        track("invoice_pdf_downloaded", {
          bilingual: invoice.bilingual,
          customer: invoice.customer.kind,
          format: rendered.payment.format,
          items: invoice.items.length,
          language: doc.language,
          source: "generator",
        });
        toast.success(t("downloaded"));
        issueInvoice(rendered, invoice);
      } catch (error) {
        console.error("[InvoicePanel] Failed to build the invoice PDF:", error);
        toast.error(t("downloadFailed"));
      }
    });

  return { download, pending };
}

/** A filled-in sample PDF, so the result is visible before anything is typed. */
function useSampleDownload(invoice: Invoice) {
  const config = useCustomizerConfig();
  const t = useTranslations("Invoice.actions");
  const [pending, startSample] = useTransition();
  const { country } = invoice.supplier;

  const downloadSample = () =>
    startSample(async () => {
      try {
        const sample = sampleInvoice(country);
        await downloadInvoicePdf(sample.invoice, sample.payment, config);
        track("invoice_sample_downloaded", { country });
      } catch (error) {
        console.error("[InvoicePanel] Failed to build the sample PDF:", error);
        toast.error(t("downloadFailed"));
      }
    });

  return { downloadSample, samplePending: pending };
}

/**
 * The invoice as it will print, what it still needs, and its download. The
 * QR on it is the live one, in the design picked for plain QR codes.
 */
export function InvoicePanel() {
  const invoice = useDraftInvoice();
  return invoice ? <InvoicePanelBody invoice={invoice} /> : null;
}

function InvoicePanelBody({ invoice }: { invoice: Invoice }) {
  const { format } = useDraftData();
  const { ensure, state } = useLiveQr();
  const actions = useQrActions(ensure);
  const { download, pending } = useInvoiceDownload(actions);
  const { downloadSample, samplePending } = useSampleDownload(invoice);
  const t = useTranslations("Invoice");
  const locale = useLocale();
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const panelVisible = useInView(panel, 0.1);
  useUndoShortcuts();

  const issues = useIssues(invoice, state);
  const qr = state.status === "valid" ? state.qr : null;
  const doc = invoiceDocument(invoice, format);
  const block = vatBlock(invoice);
  const ready = !block && issues.length === 0 && state.status === "valid";
  const firstIssue = issues[0] ?? { target: "#iban" };
  const showPanel = () =>
    panel?.scrollIntoView({ behavior: "smooth", block: "start" });

  return (
    <aside
      aria-label={t("preview.panelLabel")}
      className="flex flex-col gap-6 self-start lg:sticky lg:top-20 lg:-mx-1 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:px-1 lg:pb-1"
      data-invoice-panel
      ref={setPanel}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{t("preview.title")}</h2>
        <span className="text-muted-foreground flex items-center gap-1 text-xs">
          <IconCheck aria-hidden className="text-success size-3.5" />
          {t("preview.live")}
        </span>
      </div>
      {block ? (
        <VatBlockCard block={block} country={invoice.supplier.country} />
      ) : (
        <div className="flex gap-2">
          <Button
            className="h-10 flex-1"
            isPending={pending}
            // Not disabled: until the invoice is complete, the button takes
            // the user to the first thing it still needs.
            onClick={ready ? download : () => focusField(firstIssue.target)}
          >
            {pending ? null : <IconDownload />}
            {t("actions.downloadPdf")}
          </Button>
          {qr ? (
            <Button
              className="h-10"
              isPending={actions.downloadPending}
              onClick={actions.download}
              variant="outline"
            >
              {t("actions.qrOnly")}
            </Button>
          ) : null}
        </div>
      )}
      {!block && issues.length > 0 ? (
        <MissingList
          issues={issues}
          onSample={downloadSample}
          samplePending={samplePending}
        />
      ) : null}
      {block && state.status === "invalid" ? (
        <p className="text-destructive flex items-center gap-1 text-xs">
          <IconAlertTriangle aria-hidden className="size-3.5" />
          {state.message}
        </p>
      ) : null}
      <div className="bg-muted p-3">
        <InvoicePreview doc={doc} qr={qr?.dataUrl ?? null} />
      </div>
      <p className="text-muted-foreground text-xs">
        {t.rich("actions.footer", {
          link: (chunks) => (
            <OutboundLink
              className="text-link underline underline-offset-2"
              event="okfaktura_link_clicked"
              href={okfakturaUrl(
                locale === "cs" ? "czech" : "home",
                "invoice-footer"
              )}
              placement="invoice-footer"
            >
              {chunks}
            </OutboundLink>
          ),
        })}
      </p>
      <MobileQr
        actions={actions}
        bar={
          <InvoiceBar
            blocked={Boolean(block)}
            issues={issues}
            onDownload={download}
            onShowPanel={showPanel}
            pending={pending}
          />
        }
        hidden={panelVisible}
        onDesign={showPanel}
        onShowPanel={showPanel}
        state={state}
        stripOnlyWhenValid
      />
    </aside>
  );
}
