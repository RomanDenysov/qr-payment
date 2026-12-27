/** The recipient name or the note cannot be written in an EPC QR. The schemas reject it first; this stops a caller without one. */
export class EpcTextError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EpcTextError";
  }
}
