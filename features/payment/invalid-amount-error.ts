/** An amount no QR may carry: negative, not a number, over the maximum, or under a cent. */
export class InvalidAmountError extends Error {
  constructor(amount: number) {
    super(`Invalid amount: ${amount}`);
    this.name = "InvalidAmountError";
  }
}
