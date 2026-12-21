/** The EPC QR payload is over 331 bytes. Kept apart from the encoder so the live preview can tell it apart without loading it. */
export class EpcPayloadTooLargeError extends Error {
  constructor(byteLength: number) {
    super(`EPC QR payload too large: ${byteLength} bytes (max 331)`);
    this.name = "EpcPayloadTooLargeError";
  }
}
