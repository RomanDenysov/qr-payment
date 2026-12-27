/** The SPAYD payload, or one text in it, is too long. Kept apart from the encoder for the live preview. */
export class SpaydPayloadTooLargeError extends Error {
  constructor(byteLength: number, field = "payload") {
    super(`SPAYD ${field} too large: ${byteLength} bytes`);
    this.name = "SpaydPayloadTooLargeError";
  }
}
