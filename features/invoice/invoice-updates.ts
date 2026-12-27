import { updateInvoice } from "./invoice-draft";
import type { Customer, Invoice, InvoiceItem, Supplier } from "./types";

/* What the invoice form edits: one part of the invoice at a time. */

export function updateDetails(change: Partial<Invoice>): void {
  updateInvoice((invoice) => ({ ...invoice, ...change }));
}

export function updateCustomer(change: Partial<Customer>): void {
  updateInvoice((invoice) => ({
    ...invoice,
    customer: { ...invoice.customer, ...change },
  }));
}

export function updateSupplier(change: Partial<Supplier>): void {
  updateInvoice((invoice) => ({
    ...invoice,
    supplier: { ...invoice.supplier, ...change },
  }));
}

export function updateItems(
  change: (items: InvoiceItem[]) => InvoiceItem[]
): void {
  updateInvoice((invoice) => ({ ...invoice, items: change(invoice.items) }));
}

export function updateItem(id: string, change: Partial<InvoiceItem>): void {
  updateItems((items) =>
    items.map((item) => (item.id === id ? { ...item, ...change } : item))
  );
}
