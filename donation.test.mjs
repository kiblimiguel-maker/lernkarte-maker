import assert from 'node:assert/strict';
import Stripe from 'stripe';
import {
  DONATIONS_ENABLED,
  DONATION_MAX_CENTS,
  DONATION_MIN_CENTS,
  DONATION_PRESETS_CENTS,
  DONATION_REMINDER_INTERVAL_MS,
  classifyDonationWebhookEvent,
  createDonationCheckoutIdempotencyKey,
  donationStatusFromStripeSession,
  formatDonationAmount,
  isDonationCheckoutSessionId,
  isValidDonationAmountCents,
  markDonationWelcomeShown,
  parseDonationAmountCents,
  persistDonationEventOnce,
  setDonationReminderEnabled,
  shouldShowDonationWelcome
} from './donation-values.mjs';
import { createStripeWebhookHandler } from './api/stripe-webhook.mjs';
import { POST as createCheckout, createDonationCheckoutHandler } from './api/support-checkout.mjs';
import { GET as checkDonationStatus, createDonationStatusHandler } from './api/support-status.mjs';
import { GET as checkDonationReadiness, isDonationCheckoutConfigured } from './api/support-readiness.mjs';
import { getAuthenticatedUser, getDonationEventStore, isAllowedAppOrigin } from './server/donation-utils.mjs';

assert.deepEqual(DONATION_PRESETS_CENTS, [500, 1000, 2000]);
const completeDonationConfig = {
  STRIPE_SECRET_KEY: 'configured', STRIPE_WEBHOOK_SECRET: 'configured',
  VITE_SUPABASE_URL: 'https://example.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'configured',
  SUPABASE_SECRET_KEY: 'configured', APP_BASE_URL: 'https://wortwerk.example'
};
assert.equal(isDonationCheckoutConfigured(completeDonationConfig), true);
assert.equal(isDonationCheckoutConfigured({ ...completeDonationConfig, STRIPE_WEBHOOK_SECRET: '' }), false);
assert.equal(isDonationCheckoutConfigured({ ...completeDonationConfig, SUPABASE_SECRET_KEY: '' }), false);
assert.equal(isDonationCheckoutConfigured({ ...completeDonationConfig, VITE_SUPABASE_URL: 'not-a-url' }), false);
assert.equal(isDonationCheckoutConfigured({ ...completeDonationConfig, APP_BASE_URL: 'http://wortwerk.example' }), false);
assert.equal(isDonationCheckoutConfigured({ ...completeDonationConfig, APP_BASE_URL: 'http://localhost:5173' }), true);
assert.equal(isDonationCheckoutConfigured({ ...completeDonationConfig, APP_BASE_URL: 'ftp://localhost:5173' }), false);
assert.equal(isDonationCheckoutConfigured({ ...completeDonationConfig, APP_BASE_URL: 'https://user@wortwerk.example' }), false);
const readiness = await checkDonationReadiness();
assert.equal(readiness.status, 200);
if (!DONATIONS_ENABLED) assert.deepEqual(await readiness.json(), { configured: false });
const invalidAddresses = ['http://remote.invalid', 'https://user@project.invalid', 'https://project.invalid/?query=1', 'https://project.invalid/#fragment'];
for (const SUPABASE_URL of invalidAddresses) {
  const env = { ...completeDonationConfig, SUPABASE_URL };
  assert.equal(isDonationCheckoutConfigured(env), false);
  assert.throws(() => getDonationEventStore(env), /SUPABASE_SERVER_KEY_NOT_CONFIGURED/);
}
for (const SUPABASE_URL of ['http://localhost:54321', 'http://127.0.0.1:54321', 'http://[::1]:54321']) {
  assert.equal(isDonationCheckoutConfigured({ ...completeDonationConfig, SUPABASE_URL }), true);
}
assert.equal(parseDonationAmountCents('0.50'), 50);
assert.equal(parseDonationAmountCents('12,5'), 1250);
assert.equal(parseDonationAmountCents('999999.99'), DONATION_MAX_CENTS);
assert.equal(parseDonationAmountCents('0.49'), null);
assert.equal(parseDonationAmountCents('1000000'), null);
assert.equal(parseDonationAmountCents('1.001'), null);
assert.equal(parseDonationAmountCents('CHF 5'), null);
assert.equal(isValidDonationAmountCents(DONATION_MIN_CENTS), true);
assert.equal(isValidDonationAmountCents(DONATION_MAX_CENTS), true);
assert.equal(isValidDonationAmountCents(49), false);
assert.equal(formatDonationAmount(500).includes('5'), true);

const userId = '8aebee4d-9883-44a4-bb13-70c126bf07b0';
const requestA = 'd13ebd31-3d77-40c3-9aeb-a14e0d35cb48';
const requestB = '774dcbce-2627-40c6-8ef9-b0050a35f9f2';
assert.equal(createDonationCheckoutIdempotencyKey(userId, requestA), createDonationCheckoutIdempotencyKey(userId, requestA));
assert.notEqual(createDonationCheckoutIdempotencyKey(userId, requestA), createDonationCheckoutIdempotencyKey(userId, requestB));
assert.equal(createDonationCheckoutIdempotencyKey(userId, 'bad'), null);
assert.equal(createDonationCheckoutIdempotencyKey(userId, '-'.repeat(36)), null);
assert.equal(createDonationCheckoutIdempotencyKey(userId, [requestA]), null);
assert.equal(isDonationCheckoutSessionId('cs_test_' + 'x'.repeat(250)), false);

const storageMap = new Map();
const storage = {
  getItem: key => storageMap.get(key) ?? null,
  setItem: (key, value) => storageMap.set(key, value),
  removeItem: key => storageMap.delete(key)
};
assert.equal(shouldShowDonationWelcome(storage, 1_000_000), true);
markDonationWelcomeShown(storage, 1_000_000);
assert.equal(shouldShowDonationWelcome(storage, 1_000_001), false);
assert.equal(shouldShowDonationWelcome(storage, 1_000_000 + DONATION_REMINDER_INTERVAL_MS), true);
setDonationReminderEnabled(false, storage);
assert.equal(shouldShowDonationWelcome(storage, 1_000_000 + 2 * DONATION_REMINDER_INTERVAL_MS), false);
setDonationReminderEnabled(true, storage);
assert.equal(shouldShowDonationWelcome(storage, 1_000_001), true);

const session = {
  object: 'checkout.session',
  id: 'cs_test_donation123',
  mode: 'payment',
  status: 'complete',
  payment_status: 'paid',
  currency: 'chf',
  amount_total: 1250,
  metadata: { app: 'wortwerk', purpose: 'voluntary_donation' }
};
const event = (type, object = session, id = `evt_${type.replace(/[._]/g, '')}`) => ({ id, type, data: { object } });
assert.equal(classifyDonationWebhookEvent(event('checkout.session.completed')).payment_status, 'paid');
assert.equal(classifyDonationWebhookEvent(event('checkout.session.completed', { ...session, payment_status: 'unpaid' })).payment_status, 'pending');
assert.equal(classifyDonationWebhookEvent(event('checkout.session.async_payment_succeeded')).payment_status, 'paid');
assert.equal(classifyDonationWebhookEvent(event('checkout.session.async_payment_failed')).payment_status, 'failed');
assert.equal(classifyDonationWebhookEvent(event('checkout.session.expired', { ...session, amount_total: null })).payment_status, 'expired');
assert.equal(classifyDonationWebhookEvent(event('checkout.session.completed', { ...session, mode: 'subscription' })), null);
assert.equal(classifyDonationWebhookEvent(event('checkout.session.completed', { ...session, amount_total: 49 })), null);
assert.equal(classifyDonationWebhookEvent(event('checkout.session.completed', { ...session, metadata: { app: 'wortwerk', purpose: 'not-a-donation' } })), null);
assert.equal(classifyDonationWebhookEvent(event('checkout.session.completed', { ...session, id: 123 })), null);
assert.equal(classifyDonationWebhookEvent(event('checkout.session.completed', session, 123)), null);
assert.equal(donationStatusFromStripeSession({ ...session, status: 'expired' }), 'expired');
assert.equal(donationStatusFromStripeSession({ ...session, status: 'open', payment_status: 'unpaid' }, { status: 'requires_payment_method', last_payment_error: {} }), 'failed');
assert.equal(donationStatusFromStripeSession({ ...session, payment_status: 'unpaid' }), 'pending');

const eventStore = new Set();
const ledgerRecord = classifyDonationWebhookEvent(event('checkout.session.completed'));
const firstInsert = await persistDonationEventOnce(ledgerRecord, async record => eventStore.add(record.event_id));
const duplicateInsert = await persistDonationEventOnce(ledgerRecord, async record => {
  if (eventStore.has(record.event_id)) throw Object.assign(new Error('duplicate'), { code: '23505' });
  eventStore.add(record.event_id);
});
assert.deepEqual(firstInsert, { recorded: true, duplicate: false });
assert.deepEqual(duplicateInsert, { recorded: true, duplicate: true });
const storageConflict = Object.assign(new Error('write conflict'), { status: 409 });
await assert.rejects(persistDonationEventOnce(ledgerRecord, async () => { throw storageConflict; }), storageConflict);

process.env.STRIPE_WEBHOOK_SECRET = 'whsec_test_value';
const webhookEvents = [event('checkout.session.completed')];
const verifiedStripe = { webhooks: { constructEvent: () => webhookEvents[0] } };
const persisted = new Set();
const webhookHandler = createStripeWebhookHandler({
  getStripeClient: () => verifiedStripe,
  persistEvent: async record => {
    if (persisted.has(record.event_id)) throw Object.assign(new Error('duplicate'), { code: '23505' });
    persisted.add(record.event_id);
  }
});
const webhookRequest = () => new Request('https://wortwerk.test/api/stripe-webhook', {
  method: 'POST', headers: { 'stripe-signature': 'valid-signature' }, body: '{}'
});
const firstWebhookResponse = await webhookHandler(webhookRequest());
const duplicateWebhookResponse = await webhookHandler(webhookRequest());
assert.equal(firstWebhookResponse.status, 200);
assert.deepEqual(await firstWebhookResponse.json(), { received: true, duplicate: false });
assert.equal(duplicateWebhookResponse.status, 200);
assert.deepEqual(await duplicateWebhookResponse.json(), { received: true, duplicate: true });

const invalidStripe = { webhooks: { constructEvent: () => { throw new Error('invalid signature'); } } };
const invalidHandler = createStripeWebhookHandler({ getStripeClient: () => invalidStripe, persistEvent: async () => assert.fail('invalid event must not be persisted') });
assert.equal((await invalidHandler(webhookRequest())).status, 400);

const retryableWebhookHandler = createStripeWebhookHandler({
  getStripeClient: () => verifiedStripe,
  persistEvent: async () => { throw storageConflict; }
});
assert.equal((await retryableWebhookHandler(webhookRequest())).status, 503, 'an unconfirmed write is retried by Stripe');

const signatureClient = new Stripe('local-fixture-only');
const rawEvent = JSON.stringify(event('checkout.session.async_payment_succeeded'), null, 2);
const localSignature = signatureClient.webhooks.generateTestHeaderString({ payload: rawEvent, secret: process.env.STRIPE_WEBHOOK_SECRET });
const signedRequest = new Request('https://wortwerk.test/api/stripe-webhook', {
  method: 'POST', headers: { 'stripe-signature': localSignature }, body: rawEvent
});
let genuineEventRecord;
const signedWebhookHandler = createStripeWebhookHandler({
  getStripeClient: () => signatureClient,
  persistEvent: async record => { genuineEventRecord = record; }
});
assert.equal((await signedWebhookHandler(signedRequest)).status, 200);
assert.equal(genuineEventRecord.payment_status, 'paid', 'a real SDK signature is verified against the exact raw request');

process.env.APP_BASE_URL = 'https://lernkarte-maker.vercel.app';
assert.equal(isAllowedAppOrigin(new Request('https://wortwerk.test', { headers: { origin: process.env.APP_BASE_URL } })), true);
assert.equal(isAllowedAppOrigin(new Request('https://wortwerk.test', { headers: { origin: `${process.env.APP_BASE_URL}/another` } })), false);
const anonymousRequest = new Request('https://lernkarte-maker.vercel.app/api/support-checkout', {
  method: 'POST', headers: { origin: 'https://lernkarte-maker.vercel.app', 'content-type': 'application/json' },
  body: JSON.stringify({ amountCents: 500, requestId: requestA })
});
if (!DONATIONS_ENABLED) {
  const paused = await createCheckout(anonymousRequest.clone());
  assert.equal(paused.status, 503);
  assert.match((await paused.json()).error, /pausiert/);
}
const anonymousCheckout = await createDonationCheckoutHandler()(anonymousRequest);
assert.equal(anonymousCheckout.status, 401, 'checkout without a signed-in user is clearly rejected');

const checkoutCalls = [];
const checkoutHandler = createDonationCheckoutHandler({
  authenticate: async () => ({ user: { id: userId } }),
  allowedOrigin: () => true,
  checkoutConfigured: () => true,
  stripeClient: () => ({ checkout: { sessions: { create: async (params, options) => {
    checkoutCalls.push({ params, options });
    return { url: 'https://checkout.stripe.com/c/pay_test' };
  } } } })
});
const checkoutRequest = (amountCents, requestId) => new Request('https://lernkarte-maker.vercel.app/api/support-checkout', {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ amountCents, requestId })
});
const presetCheckoutResponse = await checkoutHandler(checkoutRequest(500, requestA));
assert.equal(presetCheckoutResponse.status, 200);
assert.equal((await presetCheckoutResponse.json()).url, 'https://checkout.stripe.com/c/pay_test');
assert.equal(checkoutCalls[0].params.mode, 'payment', 'donations create one-time Checkout sessions');
assert.equal(checkoutCalls[0].params.line_items[0].price_data.currency, 'chf');
assert.equal(checkoutCalls[0].params.line_items[0].price_data.unit_amount, 500);
assert.equal(checkoutCalls[0].params.metadata.purpose, 'voluntary_donation');
assert.match(checkoutCalls[0].params.success_url, /donation=success/);
assert.match(checkoutCalls[0].params.cancel_url, /donation=cancelled/);
assert.match(checkoutCalls[0].params.integration_identifier, /^wortwerk_donation_[A-Za-z]{8}$/);
assert.equal(checkoutCalls[0].options.idempotencyKey, createDonationCheckoutIdempotencyKey(userId, requestA));
await checkoutHandler(checkoutRequest(500, requestA));
await checkoutHandler(checkoutRequest(1000, requestB));
assert.equal(checkoutCalls[1].options.idempotencyKey, checkoutCalls[0].options.idempotencyKey, 'retries reuse the request idempotency key');
assert.deepEqual(checkoutCalls[1].params, checkoutCalls[0].params, 'Stripe also requires identical parameters for a repeated key');
assert.notEqual(checkoutCalls[2].options.idempotencyKey, checkoutCalls[0].options.idempotencyKey, 'a later donation gets a separate Checkout session');
assert.equal(checkoutCalls[2].params.line_items[0].price_data.unit_amount, 1000);
const invalidAmountResponse = await checkoutHandler(checkoutRequest(49, requestA));
assert.equal(invalidAmountResponse.status, 400);
const paddedRequest = checkoutRequest(500, requestA);
const paddedBody = JSON.stringify({ ...await paddedRequest.json(), padding: 'x'.repeat(4096) });
for (const [headers, body, status] of [
  [{ 'content-type': 'application/json' }, paddedBody, 413],
  [{ 'content-type': 'application/json', 'content-length': '99999' }, '{}', 413],
  [{ 'content-type': 'text/plain' }, '{}', 415],
  [{ 'content-type': 'application/json' }, '{', 400]
]) {
  const response = await checkoutHandler(new Request(paddedRequest.url, { method: 'POST', headers, body }));
  assert.equal(response.status, status);
}
assert.equal(checkoutCalls.length, 3, 'invalid checkout requests never reach Stripe');
let attemptedUnconfirmedCheckout = false;
const checkoutWithoutLedger = createDonationCheckoutHandler({
  authenticate: async () => ({ user: { id: userId } }),
  allowedOrigin: () => true,
  checkoutConfigured: () => isDonationCheckoutConfigured({ ...completeDonationConfig, SUPABASE_SECRET_KEY: '' }),
  stripeClient: () => {
    attemptedUnconfirmedCheckout = true;
    throw new Error('unexpected Stripe use');
  }
});
assert.equal((await checkoutWithoutLedger(checkoutRequest(500, requestA))).status, 503);
assert.equal(attemptedUnconfirmedCheckout, false, 'checkout requires configuration for payment confirmation');

const paidOwnedSession = {
  ...session,
  client_reference_id: userId,
  metadata: { app: 'wortwerk', purpose: 'voluntary_donation', user_id: userId },
  payment_intent: { status: 'succeeded' }
};
let ledgerConfirmation = { amount_total: 1250, currency: 'chf' };
let statusSession = paidOwnedSession;
let paymentIntentReads = 0;
const statusHandler = createDonationStatusHandler({
  authenticate: async () => ({ user: { id: userId } }),
  stripeClient: () => ({
    checkout: { sessions: { retrieve: async () => statusSession } },
    paymentIntents: { retrieve: async () => {
      paymentIntentReads++;
      return { status: 'requires_payment_method', last_payment_error: {} };
    } }
  }),
  eventStore: () => ({ from: () => {
    const query = {
      select: () => query,
      eq: () => query,
      order: () => query,
      limit: () => query,
      maybeSingle: async () => ({ data: ledgerConfirmation, error: null })
    };
    return query;
  } })
});
const statusRequest = () => new Request('https://lernkarte-maker.vercel.app/api/support-status?session_id=cs_test_donation123');
const successfulStatus = await statusHandler(statusRequest());
assert.equal(successfulStatus.status, 200);
assert.deepEqual(await successfulStatus.json(), { status: 'paid', amountCents: 1250, currency: 'chf' });
ledgerConfirmation = null;
assert.deepEqual(await (await statusHandler(statusRequest())).json(), { status: 'pending' }, 'a Stripe success redirect without a verified webhook is not confirmed');
ledgerConfirmation = { amount_total: 1000, currency: 'chf' };
assert.equal((await statusHandler(statusRequest())).status, 502, 'a mismatched webhook amount is rejected');
ledgerConfirmation = { amount_total: 1250, currency: 'chf' };
statusSession = { ...paidOwnedSession, client_reference_id: 'another-user' };
assert.equal((await statusHandler(statusRequest())).status, 403, 'a session from another user cannot be inspected');
statusSession = { ...paidOwnedSession, status: 'open', payment_status: 'unpaid', payment_intent: { status: 'requires_payment_method', last_payment_error: {} } };
assert.deepEqual(await (await statusHandler(statusRequest())).json(), { status: 'failed' });
statusSession = { ...paidOwnedSession, payment_intent: 'pi_fixture' };
assert.deepEqual(await (await statusHandler(statusRequest())).json(), { status: 'paid', amountCents: 1250, currency: 'chf' });
statusSession = { ...paidOwnedSession, status: 'expired', payment_intent: 'pi_fixture' };
assert.deepEqual(await (await statusHandler(statusRequest())).json(), { status: 'expired' });
assert.equal(paymentIntentReads, 0, 'paid or expired sessions require no extra PaymentIntent lookup');
statusSession = { ...paidOwnedSession, status: 'open', payment_status: 'unpaid', payment_intent: 'pi_fixture' };
assert.deepEqual(await (await statusHandler(statusRequest())).json(), { status: 'failed' });
assert.equal(paymentIntentReads, 1, 'unexpanded PaymentIntents are resolved only when still relevant');
statusSession = { ...paidOwnedSession, id: 'cs_test_anothersession' };
assert.equal((await statusHandler(statusRequest())).status, 403, 'the retrieved Checkout session must match the reference');
assert.equal((await statusHandler(new Request('https://lernkarte-maker.vercel.app/api/support-status?session_id=invalid'))).status, 400);
assert.equal((await checkDonationStatus(new Request('https://lernkarte-maker.vercel.app/api/support-status?session_id=cs_test_donation123'))).status, 401);

const originalFetch = globalThis.fetch;
try {
  process.env.SUPABASE_URL = 'https://supabase.example';
  process.env.SUPABASE_PUBLISHABLE_KEY = 'fixture-public-key';
  const authenticatedRequest = new Request('https://wortwerk.test/api/support-status', { headers: { authorization: 'Bearer fixture-only' } });
  let authCalls = 0;
  globalThis.fetch = async () => { authCalls++; return Response.json({ id: userId }); };
  for (const url of invalidAddresses) {
    process.env.SUPABASE_URL = url;
    await assert.rejects(getAuthenticatedUser(authenticatedRequest), /SUPABASE_NOT_CONFIGURED/);
  }
  assert.equal(authCalls, 0, 'blocked configuration must not send a bearer token');
  process.env.SUPABASE_URL = 'https://supabase.example';
  assert.equal((await getAuthenticatedUser(authenticatedRequest)).user.id, userId);
  for (const payload of [{}, { id: null }, { id: 'invalid' }]) {
    globalThis.fetch = async () => Response.json(payload);
    const auth = await getAuthenticatedUser(authenticatedRequest);
    assert.equal(auth.error.status, 503);
    assert.equal(auth.user, undefined);
  }
  for (const [providerStatus, applicationStatus] of [[503, 503], [429, 503], [401, 401]]) {
    globalThis.fetch = async url => {
      assert.equal(new URL(url).origin, 'https://supabase.example');
      return new Response(JSON.stringify({ message: 'fixture response' }), { status: providerStatus, headers: { 'content-type': 'application/json' } });
    };
    const result = await getAuthenticatedUser(authenticatedRequest);
    assert.equal(result.error.status, applicationStatus);
  }
} finally {
  globalThis.fetch = originalFetch;
}

console.log('donation.test.mjs passed');
