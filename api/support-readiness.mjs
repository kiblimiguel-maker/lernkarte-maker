import { DONATIONS_ENABLED } from '../donation-values.mjs';
import { isDonationCheckoutConfigured } from '../server/config.mjs';
import { json } from '../server/http.mjs';

export { isDonationCheckoutConfigured };

export function GET() {
  return json({ configured: DONATIONS_ENABLED && isDonationCheckoutConfigured() });
}

export function POST() {
  return json({ error: 'Diese Adresse unterstützt nur GET-Anfragen.' }, 405);
}
