import { supabaseConfigured as privacyConfigured } from './config.mjs';
import { json } from './http.mjs';
import { bearerToken, getAuthenticatedUser, getServiceClient, isUuid } from './supabase.mjs';

export { json, readSmallJson, sameOrigin } from './http.mjs';
export { privacyConfigured };
export const DELETE_CONFIRMATION = 'KONTO LÖSCHEN';

export function getPrivacyServiceClient(env = process.env) {
  if (!privacyConfigured(env)) throw new Error('PRIVACY_NOT_CONFIGURED');
  return getServiceClient(env);
}

export async function authenticatePrivacy(request) {
  const auth = await getAuthenticatedUser(request);
  if (auth.error) return auth;
  if (auth.user.is_anonymous === true) return { error: json({ error: 'Melde dich mit deinem vollständigen Konto an.' }, 401) };
  return { ...auth, token: bearerToken(request) };
}

export function privacyUnavailable() {
  return json({ error: 'Diese Datenschutzfunktion ist noch nicht vollständig eingerichtet. Bitte versuche es später oder verwende den konfigurierten Datenschutzkontakt.', code: 'PRIVACY_UNAVAILABLE' }, 503);
}

// Read only after Supabase getUser verified this exact JWT. Refreshed iat is
// intentionally ignored; the database checks the original live session record.
export function verifiedSessionId(token, verifiedUser) {
  try {
    const claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
    return claims.sub === verifiedUser.id && isUuid(claims.session_id) ? claims.session_id : null;
  } catch { return null; }
}
