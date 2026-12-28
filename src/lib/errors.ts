/** A rule said no. The message is written for the person at the desk. */
export class RuleError extends Error {
  constructor(message: string, public field?: string) {
    super(message);
    this.name = "RuleError";
  }
}
export class NotAllowed extends RuleError {
  constructor(message = "Your account can't do this. Ask the Digital Manager.") {
    super(message);
    this.name = "NotAllowed";
  }
}
