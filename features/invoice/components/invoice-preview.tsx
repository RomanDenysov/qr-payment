"use client";

import type { InvoiceDocument, PartyBlock, Row } from "../invoice-document";

/*
 * Sizes follow the PDF: the page is 210 mm wide = 100cqw, so 1 mm is
 * 0.476cqw and 1 pt is 0.168cqw. The paper stays white in the dark theme.
 */

function Rows({ rows }: { rows: Row[] }) {
  return (
    <dl className="grid grid-cols-[minmax(18cqw,auto)_1fr] gap-x-[2cqw]">
      {rows.map((row) => (
        <div className="contents" key={row.label}>
          <dt className="text-[#525252]">{row.label}</dt>
          <dd className="text-[#0a0a0a]">{row.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Party({ party }: { party: PartyBlock }) {
  return (
    <div className="min-w-0 break-words">
      <p className="mb-[0.6cqw] text-[1.34cqw] text-[#525252]">
        {party.heading}
      </p>
      <p className="text-[1.76cqw] leading-[1.35] font-semibold text-[#0a0a0a]">
        {party.name || "-"}
      </p>
      {party.lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}

/**
 * The invoice as it will print, live while the form is typed in. It draws
 * the same document as the PDF; only line breaks may fall differently.
 */
export function InvoicePreview({
  doc,
  qr,
}: {
  doc: InvoiceDocument;
  /** The live QR, or null while the payment is not valid. */
  qr: string | null;
}) {
  return (
    <div className="@container w-full">
      <article
        aria-label={doc.title}
        className="flex aspect-[210/297] w-full flex-col bg-white p-[8.57cqw] text-[1.43cqw] leading-[1.4] text-[#404040] shadow-xs"
        lang={doc.language}
      >
        <h3 className="text-[3.02cqw] leading-[1.3] font-semibold text-[#0a0a0a]">
          {doc.title}
        </h3>
        <div className="mt-[1cqw]">
          <Rows rows={doc.dates} />
        </div>
        <div className="mt-[4cqw] grid grid-cols-2 gap-[5.7cqw]">
          <Party party={doc.supplier} />
          <Party party={doc.customer} />
        </div>
        <table className="mt-[4.8cqw] w-full border-collapse">
          <thead>
            <tr className="border-b border-[#0a0a0a] text-left text-[1.34cqw] text-[#525252]">
              <th className="pb-[0.8cqw] font-normal">
                {doc.columns.description}
              </th>
              <th className="pb-[0.8cqw] text-right font-normal">
                {doc.columns.quantity}
              </th>
              <th className="pb-[0.8cqw] text-right font-normal">
                {doc.columns.unitPrice}
              </th>
              <th className="pb-[0.8cqw] text-right font-normal">
                {doc.columns.total}
              </th>
            </tr>
          </thead>
          <tbody>
            {doc.items.map((item, index) => (
              <tr
                className="border-b border-[#e5e5e5] align-top text-[1.51cqw] text-[#0a0a0a]"
                // biome-ignore lint/suspicious/noArrayIndexKey: printed rows have no identity of their own
                key={index}
              >
                <td className="py-[0.9cqw] pr-[1cqw] break-words">
                  {item.description}
                </td>
                <td className="py-[0.9cqw] pl-[1cqw] text-right whitespace-nowrap">
                  {item.quantity}
                </td>
                <td className="py-[0.9cqw] pl-[1cqw] text-right whitespace-nowrap">
                  {item.unitPrice}
                </td>
                <td className="py-[0.9cqw] pl-[1cqw] text-right whitespace-nowrap">
                  {item.total}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-[1.5cqw] flex justify-between text-[2.02cqw] font-semibold text-[#0a0a0a]">
          <span>{doc.total.label}</span>
          <span className="whitespace-nowrap">{doc.total.value}</span>
        </p>
        <div className="mt-auto flex items-end justify-between gap-[3cqw] border-t border-[#e5e5e5] pt-[2cqw]">
          <div className="min-w-0">
            <Rows rows={doc.payment} />
            {doc.notes.map((note) => (
              <p className="mt-[1cqw] font-semibold text-[#0a0a0a]" key={note}>
                {note}
              </p>
            ))}
          </div>
          <div className="flex w-[18.1cqw] shrink-0 flex-col items-center gap-[0.5cqw] text-center text-[1.18cqw] text-[#525252]">
            {qr ? (
              // biome-ignore lint/performance/noImgElement: a data URL drawn in the browser
              <img
                alt=""
                className="h-auto w-full"
                height={240}
                src={qr}
                width={240}
              />
            ) : (
              <span className="flex aspect-square w-full items-center justify-center border border-dashed border-[#8a8a8a] p-[1cqw]">
                QR
              </span>
            )}
            <span>{doc.qrCaption}</span>
          </div>
        </div>
      </article>
    </div>
  );
}
