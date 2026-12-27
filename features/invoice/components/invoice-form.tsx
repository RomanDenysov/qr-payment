"use client";

import { IconFilePlus } from "@tabler/icons-react";
import { track } from "@vercel/analytics";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { UndoButtons } from "@/features/payment/components/undo-buttons";
import { useDraft, useDraftInvoice } from "@/features/payment/draft-store";
import { useDraftStatus } from "@/features/payment/use-draft-status";
import { isCrossBorder } from "../invoice";
import { startNewInvoice } from "../invoice-draft";
import { CustomerSection } from "./customer-section";
import { DetailsSection } from "./details-section";
import { ItemsSection } from "./items-section";
import { PaymentSection } from "./payment-section";
import { SupplierSection } from "./supplier-section";

/**
 * The invoice form: supplier (remembered in this browser), customer,
 * dates, items. The QR's account, amount and variable symbol follow from it,
 * so the invoice and the payment cannot disagree.
 */
export function InvoiceForm() {
  const invoice = useDraftInvoice();
  const draft = useDraft();
  const { errors } = useDraftStatus();
  const t = useTranslations("Invoice");

  if (!invoice) {
    return null;
  }
  // Any payment error in the supplier's fields, shown or not: the missing
  // list links to them, so they must be on screen.
  const supplierNeedsAttention =
    Boolean(errors.iban || errors.recipientName || errors.bic) ||
    (isCrossBorder(invoice) && !invoice.supplier.vatId.trim());

  return (
    <form
      className="flex min-w-0 flex-col gap-16"
      onSubmit={(event) => event.preventDefault()}
    >
      <SupplierSection
        forceOpen={supplierNeedsAttention}
        supplier={invoice.supplier}
      />
      <CustomerSection invoice={invoice} />
      <DetailsSection invoice={invoice} />
      <ItemsSection format={draft.data.format} invoice={invoice} />
      <PaymentSection invoice={invoice} key={draft.id} />
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-6">
        <Button
          className="text-muted-foreground -ml-2.5"
          onClick={() => {
            startNewInvoice();
            track("invoice_started", { source: "new" });
          }}
          type="button"
          variant="ghost"
        >
          <IconFilePlus />
          {t("newInvoice")}
        </Button>
        <UndoButtons />
      </div>
    </form>
  );
}
