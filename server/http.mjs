export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

export function sameOrigin(request) {
  const supplied = request.headers.get('origin');
  if (!supplied) return request.method === 'GET';
  try { return supplied === new URL(request.url).origin; } catch { return false; }
}

export async function readSmallJson(request, maxBytes) {
  const type = (request.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') throw Object.assign(new Error('Verwende eine JSON-Anfrage.'), { status: 415 });
  if (Number(request.headers.get('content-length')) > maxBytes) throw Object.assign(new Error('Die Anfrage ist zu gross.'), { status: 413 });
  const reader = request.body?.getReader();
  if (!reader) throw Object.assign(new Error('Die Angaben fehlen.'), { status: 400 });
  let total = 0;
  const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) throw Object.assign(new Error('Die Anfrage ist zu gross.'), { status: 413 });
      chunks.push(value);
    }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const result = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Invalid body');
    return result;
  } catch (error) {
    if (error.status) throw error;
    throw Object.assign(new Error('Prüfe die übermittelten Angaben.'), { status: 400 });
  } finally { await reader.cancel().catch(() => {}); }
}
