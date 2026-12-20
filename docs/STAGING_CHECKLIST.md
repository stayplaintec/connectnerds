# Phase 3 staging checklist (things that cannot be proven without your accounts)

Do these on a deployed staging site that uses a Supabase project and Paystack TEST keys. Tick each box.

## A. Setup
- [ ] Supabase: apply `supabase/migrations/*.sql` and `supabase/seed.sql`.
- [ ] Supabase Auth: email confirmation on; redirect URLs include `https://<staging>/auth/callback`; Multi-factor (TOTP) enabled.
- [ ] Storage: bucket `verification-videos` exists and is **private**; `avatars` is public.
- [ ] Env vars on the host: Supabase URL/keys, `NEXT_PUBLIC_APP_URL`, `PAYSTACK_SECRET_KEY` (test key). Nothing else is needed.
- [ ] Paystack dashboard (test mode): webhook URL = `https://<staging>/api/v1/paystack/webhook`.
- [ ] Create a reviewer: `STAFF_EMAIL=... STAFF_PASSWORD=... STAFF_PERMISSIONS=review_verification,suspend_users npm run staff:create`.

## B. Questions for Paystack (Decision D3). Record the answers in DECISIONS.md.
- [ ] Is USD collection enabled for our business account?
- [ ] Which of GHS, NGN, KES, ZAR, UGX, RWF can we collect, and in which channels (card, bank, bank transfer, USSD, QR, mobile money)?
- [ ] Which can we pay out to (needed for Phase 5), and for which countries?
- [ ] How are amounts expressed for UGX and RWF (minor units)? Needed before enabling them.
- [ ] Does Paystack allow our marketplace flow (collect, hold, pay out later)? Get this in writing (escrow/custody question).

## C. Payments
- [ ] Register a freelancer (African country) and confirm the email.
- [ ] Open Activate: the page shows USD price, local amount (if enabled), rate and time.
- [ ] Pay with a Paystack test card (see Paystack docs). You return to "Payment status", which shows "Confirming" then "Payment confirmed" only after the webhook.
- [ ] Paystack dashboard shows the webhook delivered with 200.
- [ ] Close the browser right after paying: the account still activates (webhook, not redirect).
- [ ] Cancel at the payment page: status stays unpaid and you can retry.
- [ ] To enable a local currency after Paystack confirms support:
  `update cms_settings set value = '{"charge_currencies":["USD","GHS"]}'::jsonb where key='payment_currencies';` then repeat with a Ghana account and confirm the charged amount equals the quote.
- [ ] A missed webhook can be recovered: `PAYMENT_REFERENCE=cn_act_... npm run payments:reconcile`.

## D. Recording (test every browser you support)
- [ ] Chrome desktop, Firefox desktop, Safari desktop, Chrome on Android, Safari on iPhone: camera opens, countdown stops at 20 s, preview plays, submit succeeds.
- [ ] Deny camera permission: a clear message appears and the upload option works.
- [ ] Upload a 30-second file: the server rejects it with a clear message.
- [ ] Upload a renamed text file: rejected.

## E. Review
- [ ] Reviewer signs in at `/staff/login`, is sent to `/staff/security`, enrols an authenticator app, then reaches the queue.
- [ ] Without completing 2FA the queue and video links are refused.
- [ ] "Watch video" plays; the link stops working after about 60 seconds; the view appears in `audit_logs`.
- [ ] Approve: user is verified, receives 10 free Bytes once, and appears in Find freelancers.
- [ ] Request re-record and reject both require a note and the user sees it.

## F. Bytes
- [ ] Buy 50 Bytes with a test card: balance rises by 50 only after the webhook; replaying the webhook in Paystack does not add more.

## G. Privacy
- [ ] Confirm retention periods (90 days after approval, 30 after rejection) with your legal adviser. Deletion is automated only in Phase 8.
