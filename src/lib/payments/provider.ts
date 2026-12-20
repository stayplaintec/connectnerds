/** Provider-agnostic payment interface (Decision D3). Paystack is the first implementation; others can be added without touching callers. */
export interface InitializeInput {
  email: string; amountMinor: number; currency: string; reference: string; callbackUrl: string;
  metadata: Record<string, unknown>; channels?: string[];
}
export interface InitializeResult { authorizationUrl: string; accessCode: string; reference: string }
export interface VerifiedTransaction {
  reference: string; status: 'success' | 'failed' | 'abandoned' | 'pending';
  amountMinor: number; currency: string; providerTxId: string; paidAt: string | null;
}
export interface WebhookEvent { eventId: string; type: string; reference: string | null }

export interface PaymentProvider {
  readonly name: string;
  initialize(input: InitializeInput): Promise<InitializeResult>;
  /** Server-to-server confirmation: the only trusted source for amount, currency and status. */
  verifyTransaction(reference: string): Promise<VerifiedTransaction>;
  verifyWebhookSignature(rawBody: string, signature: string | null): boolean;
  parseWebhook(rawBody: string): WebhookEvent;
}
