/** The SPAYD payload is too long. Kept apart from the encoder (and @spayd/core) for the live preview. */
export class SpaydPayloadTooLargeError extends Error {
  constructor(byteLength: number) {
    super(`SPAYD payload too large: ${byteLength} bytes`);
    this.name = "SpaydPayloadTooLargeError";
  }
}
