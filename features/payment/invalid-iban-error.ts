/** The IBAN fails its checksum. Kept apart from the encoders so the live preview can tell it apart without loading them. */
export class InvalidIBANError extends Error {
  constructor(iban: string) {
    super(`Invalid IBAN: ${iban}`);
    this.name = "InvalidIBANError";
  }
}
