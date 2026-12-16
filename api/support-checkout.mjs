import { readSmallJson } from '../server/http.mjs';
import { DONATIONS_ENABLED, createDonationCheckoutIdempotencyKey, isValidDonationAmountCents } from '../donation-values.mjs';
import {
  getAuthenticatedUser,
  getDonationAppOrigin,
  getStripe,
  isAllowedAppOrigin,
  isDonationCheckoutConfigured,
  json
} from '../server/donation-utils.mjs';

// Stripe compares all Checkout parameters when an idempotency key is reused.
const CHECKOUT_INTEGRATION = 'wortwerk_donation_ZCMTCTIz';

export function createDonationCheckoutHandler({
  authenticate = getAuthenticatedUser,
  stripeClient = getStripe,
  allowedOrigin = isAllowedAppOrigin,
  checkoutConfigured = isDonationCheckoutConfigured
} = {}) {
  return async function POST(request) {
    if (!allowedOrigin(request)) return json({ error: 'Diese Anfrage konnte nicht zugeordnet werden.' }, 403);

    const auth = await authenticate(request).catch(() => {
      console.error('Spenden-Checkout Supabase-Authentifizierung fehlgeschlagen.');
      return { error: json({ error: 'Die sichere Zahlungsprüfung ist noch nicht vollständig konfiguriert.' }, 503) };
    });
    if (auth.error) return auth.error;

    let payload;
    try {
      payload = await readSmallJson(request, 1024);
    } catch (error) {
      if (error.status === 413 || error.status === 415) return json({ error: error.message }, error.status);
      return json({ error: 'Bitte wähle einen gültigen Betrag.' }, 400);
    }
    const amountCents = payload?.amountCents;
    if (!isValidDonationAmountCents(amountCents)) {
      return json({ error: 'Bitte wähle einen gültigen Spendenbetrag zwischen CHF 0.50 und CHF 999’999.99.' }, 400);
    }
    const idempotencyKey = createDonationCheckoutIdempotencyKey(auth.user.id, payload?.requestId);
    if (!idempotencyKey) return json({ error: 'Die Spendenanfrage ist ungültig. Bitte versuche es erneut.' }, 400);

    const baseUrl = getDonationAppOrigin();
    if (!baseUrl || !checkoutConfigured()) {
      return json({ error: 'Die Zahlungsseite ist noch nicht vollständig konfiguriert.' }, 503);
    }

    let stripe;
    try {
      stripe = stripeClient();
    } catch {
      return json({ error: 'Stripe ist noch nicht eingerichtet. Du kannst Lernkarten Maker weiterhin kostenlos nutzen.' }, 503);
    }

    try {
      const checkoutSession = await stripe.checkout.sessions.create({
        mode: 'payment',
        line_items: [{
          price_data: {
            currency: 'chf',
            unit_amount: amountCents,
            product_data: {
              name: 'Freiwillige Spende für Lernkarten Maker',
              description: 'Einmalige Spende ohne Gegenleistung. Lernkarten Maker bleibt vollständig kostenlos.'
            }
          },
          quantity: 1
        }],
        client_reference_id: auth.user.id,
        metadata: { app: 'wortwerk', purpose: 'voluntary_donation', user_id: auth.user.id },
        success_url: `${baseUrl}/?donation=success&session_id={CHECKOUT_SESSION_ID}#donations`,
        cancel_url: `${baseUrl}/?donation=cancelled#donations`,
        integration_identifier: CHECKOUT_INTEGRATION
      }, { idempotencyKey });

      if (!checkoutSession.url) return json({ error: 'Stripe konnte keine Checkout-Seite bereitstellen. Bitte versuche es erneut.' }, 502);
      return json({ url: checkoutSession.url });
    } catch (error) {
      console.error('Stripe Checkout konnte nicht erstellt werden.', error.type || error.name || 'StripeError');
      return json({ error: 'Stripe konnte die Zahlung gerade nicht vorbereiten. Bitte versuche es später erneut.' }, 502);
    }
  }
}

export const POST = DONATIONS_ENABLED
  ? createDonationCheckoutHandler()
  : () => json({ error: 'Spenden sind zurzeit pausiert.' }, 503);

export function GET() {
  return json({ error: 'Diese Adresse unterstützt nur sichere POST-Anfragen.' }, 405);
}
