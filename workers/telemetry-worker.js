/**
 * Cloudflare Worker: Qalam Note Telemetry & Feedback Proxy (Layer 2)
 * Protects GAS_WEBHOOK_URL & GAS_SHARED_SECRET behind X-Worker-Secret.
 */

const NATIVE_ALLOWED_ORIGINS = new Set([
  'https://localhost',
  'http://localhost',
  'capacitor://localhost',
  'tauri://localhost',
  'http://tauri.localhost',
  'https://tauri.localhost',
  'app://-',
  'file://',
  'null',
]);

const MAX_PAYLOAD_BYTES = 16384; // 16 KB

function timingSafeEqual(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  const enc = new TextEncoder();
  const bytesA = enc.encode(strA);
  const bytesB = enc.encode(strB);
  const maxLen = Math.max(bytesA.length, bytesB.length);
  let diff = bytesA.length ^ bytesB.length;
  for (let i = 0; i < maxLen; i++) {
    diff |= (bytesA[i] || 0) ^ (bytesB[i] || 0);
  }
  return diff === 0;
}

function parseAllowedOrigins(raw) {
  if (!raw || typeof raw !== 'string') return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function isAllowedOrigin(origin, env) {
  if (!origin) return true;
  if (NATIVE_ALLOWED_ORIGINS.has(origin)) return true;
  const configured = parseAllowedOrigins(env?.ALLOWED_ORIGINS);
  if (configured.has(origin)) return true;
  return false;
}

function buildHeaders(origin, allowCors) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (allowCors && origin) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type, X-Worker-Secret';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function jsonResp(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const requireSecret = String(env?.REQUIRE_WORKER_SECRET ?? 'true').toLowerCase() !== 'false';
    const corsAllowed = isAllowedOrigin(origin, env);
    const headers = buildHeaders(origin, corsAllowed || requireSecret);

    if (request.method === 'OPTIONS') {
      if (!corsAllowed && !requireSecret) {
        return jsonResp({ status: 'error', message: 'origin_not_allowed' }, 403, headers);
      }
      return new Response(null, { status: 204, headers });
    }

    if (requireSecret) {
      const provided = request.headers.get('X-Worker-Secret') || '';
      const expected = String(env?.WORKER_SHARED_SECRET || '').trim();
      if (!expected || !timingSafeEqual(provided, expected)) {
        return jsonResp({ status: 'error', message: 'unauthorized_worker_caller' }, 403, headers);
      }
    } else if (!corsAllowed) {
      return jsonResp({ status: 'error', message: 'origin_not_allowed' }, 403, headers);
    }

    if (request.method === 'GET') {
      const gasUrl = String(env?.GAS_WEBHOOK_URL || '').trim();
      const gasSecret = String(env?.GAS_SHARED_SECRET || '').trim();
      const workerSecret = String(env?.WORKER_SHARED_SECRET || '').trim();
      return jsonResp(
        {
          workerConfigured: Boolean(gasUrl),
          workerRequireSecret: requireSecret,
          workerHasSecret: Boolean(workerSecret),
          workerHasGasSecret: Boolean(gasSecret),
        },
        200,
        headers
      );
    }

    if (request.method !== 'POST') {
      return jsonResp({ status: 'error', message: 'method_not_allowed' }, 405, headers);
    }

    let rawBody = '';
    try {
      rawBody = await request.text();
    } catch {
      return jsonResp({ status: 'error', message: 'invalid_body' }, 400, headers);
    }

    if (new TextEncoder().encode(rawBody).length > MAX_PAYLOAD_BYTES) {
      return jsonResp({ status: 'error', message: 'payload_too_large' }, 413, headers);
    }

    let payload;
    try {
      payload = JSON.parse(rawBody || '{}');
    } catch {
      return jsonResp({ status: 'error', message: 'invalid_json' }, 400, headers);
    }

    const action = String(payload?.action || '').toLowerCase();
    if (action !== 'ping' && action !== 'feedback') {
      return jsonResp({ status: 'error', message: 'invalid_action' }, 400, headers);
    }

    if (action === 'feedback') {
      const msg = String(payload.message || '').trim();
      if (!msg) {
        return jsonResp({ status: 'error', message: 'empty_message' }, 400, headers);
      }
      if (msg.length > 2000) {
        return jsonResp({ status: 'error', message: 'message_too_long' }, 400, headers);
      }
    }

    const gasUrl = String(env?.GAS_WEBHOOK_URL || '').trim();
    const gasSecret = String(env?.GAS_SHARED_SECRET || '').trim();
    if (!gasUrl) {
      return jsonResp({ status: 'error', message: 'gas_webhook_not_configured' }, 503, headers);
    }

    try {
      const gasResp = await fetch(gasUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          secret: gasSecret,
        }),
        redirect: 'follow',
      });

      const text = await gasResp.text();
      let gasJson;
      try {
        gasJson = JSON.parse(text);
      } catch {
        return jsonResp(
          { status: 'error', message: 'gas_auth_required_or_html_response' },
          502,
          headers
        );
      }

      if (gasJson?.status === 'error' && gasJson?.message === 'unauthorized') {
        return jsonResp({ status: 'error', message: 'unauthorized' }, 502, headers);
      }

      return jsonResp(gasJson, gasJson?.status === 'success' ? 200 : 400, headers);
    } catch (err) {
      return jsonResp(
        { status: 'error', message: err?.message || 'gas_request_failed' },
        502,
        headers
      );
    }
  },
};
