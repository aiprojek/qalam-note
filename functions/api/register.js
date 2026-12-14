/**
 * Cloudflare Pages Function: /api/register
 * Layer 1 security proxy for anonymous telemetry pings & user feedback.
 * Keeps TELEMETRY_WORKER_URL & TELEMETRY_WORKER_SECRET strictly server-side.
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

function parseAllowedExtraOrigins(raw) {
  if (!raw || typeof raw !== 'string') return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function isOriginAllowed(requestOrigin, requestUrlOrigin, env) {
  if (!requestOrigin) {
    return true;
  }
  if (requestOrigin === requestUrlOrigin) {
    return true;
  }
  if (NATIVE_ALLOWED_ORIGINS.has(requestOrigin)) {
    return true;
  }
  const extraOrigins = parseAllowedExtraOrigins(env?.TELEMETRY_ALLOWED_ORIGIN);
  if (extraOrigins.has(requestOrigin)) {
    return true;
  }
  // Allow localhost dev origins with ports (e.g., http://localhost:3000)
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(requestOrigin)) {
    return true;
  }
  return false;
}

function buildCorsHeaders(requestOrigin, isAllowed) {
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    Vary: 'Origin',
  };
  if (isAllowed && requestOrigin) {
    headers['Access-Control-Allow-Origin'] = requestOrigin;
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type';
    headers['Access-Control-Max-Age'] = '86400';
  }
  return headers;
}

function jsonResponse(body, status, headers) {
  return new Response(JSON.stringify(body), { status, headers });
}

export async function onRequestOptions(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const origin = request.headers.get('Origin') || '';
  const allowed = isOriginAllowed(origin, url.origin, env);
  const headers = buildCorsHeaders(origin, allowed);

  if (!allowed) {
    return jsonResponse({ status: 'error', message: 'origin_not_allowed' }, 403, headers);
  }
  return new Response(null, { status: 204, headers });
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const origin = request.headers.get('Origin') || '';
  const allowed = isOriginAllowed(origin, url.origin, env);
  const headers = buildCorsHeaders(origin, allowed);

  if (!allowed) {
    return jsonResponse({ status: 'error', message: 'origin_not_allowed' }, 403, headers);
  }

  const workerUrl = String(env?.TELEMETRY_WORKER_URL || '').trim();
  const workerSecret = String(env?.TELEMETRY_WORKER_SECRET || '').trim();
  const legacyGasUrl = String(env?.GAS_WEBHOOK_URL || '').trim();

  if (url.searchParams.get('deep') !== '1') {
    return jsonResponse(
      {
        ok: Boolean(workerUrl || legacyGasUrl),
        configured: Boolean(workerUrl),
        via: workerUrl ? 'worker' : legacyGasUrl ? 'gas' : 'none',
      },
      200,
      headers
    );
  }

  if (!workerUrl) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        via: legacyGasUrl ? 'gas' : 'none',
        hasPagesWorkerSecret: Boolean(workerSecret),
      },
      200,
      headers
    );
  }

  try {
    const diagUrl = new URL(workerUrl);
    diagUrl.searchParams.set('deep', '1');
    const resp = await fetch(diagUrl.toString(), {
      method: 'GET',
      headers: {
        'X-Worker-Secret': workerSecret,
      },
    });
    const rawText = await resp.text();
    let parsed = null;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      parsed = null;
    }

    return jsonResponse(
      {
        ok: Boolean(resp.ok && parsed && parsed.workerConfigured),
        configured: true,
        via: 'worker',
        hasPagesWorkerSecret: Boolean(workerSecret),
        workerStatus: resp.status,
        workerConfigured: Boolean(parsed?.workerConfigured),
        workerRequireSecret: Boolean(parsed?.workerRequireSecret),
        workerHasSecret: Boolean(parsed?.workerHasSecret),
        workerHasGasSecret: Boolean(parsed?.workerHasGasSecret),
      },
      200,
      headers
    );
  } catch (err) {
    return jsonResponse(
      {
        ok: false,
        configured: true,
        via: 'worker',
        hasPagesWorkerSecret: Boolean(workerSecret),
        workerStatus: 502,
        error: err?.message || 'worker_unreachable',
      },
      200,
      headers
    );
  }
}

export async function onRequestPost(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const origin = request.headers.get('Origin') || '';
  const allowed = isOriginAllowed(origin, url.origin, env);
  const headers = buildCorsHeaders(origin, allowed);

  if (!allowed) {
    return jsonResponse({ status: 'error', message: 'origin_not_allowed' }, 403, headers);
  }

  let rawBody = '';
  try {
    rawBody = await request.text();
  } catch {
    return jsonResponse({ status: 'error', message: 'invalid_body' }, 400, headers);
  }

  const byteLength = new TextEncoder().encode(rawBody).length;
  if (byteLength > MAX_PAYLOAD_BYTES) {
    return jsonResponse({ status: 'error', message: 'payload_too_large' }, 413, headers);
  }

  let payload;
  try {
    payload = JSON.parse(rawBody || '{}');
  } catch {
    return jsonResponse({ status: 'error', message: 'invalid_json' }, 400, headers);
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return jsonResponse({ status: 'error', message: 'invalid_payload' }, 400, headers);
  }

  const action = String(payload.action || '').toLowerCase();
  if (action !== 'ping' && action !== 'feedback') {
    return jsonResponse({ status: 'error', message: 'invalid_action' }, 400, headers);
  }

  if (action === 'feedback') {
    const msg = String(payload.message || '').trim();
    if (!msg) {
      return jsonResponse({ status: 'error', message: 'empty_message' }, 400, headers);
    }
    if (msg.length > 2000) {
      return jsonResponse({ status: 'error', message: 'message_too_long' }, 400, headers);
    }
  }

  const workerUrl = String(env?.TELEMETRY_WORKER_URL || '').trim();
  const workerSecret = String(env?.TELEMETRY_WORKER_SECRET || '').trim();
  if (!workerUrl) {
    return jsonResponse({ status: 'error', message: 'telemetry_not_configured' }, 503, headers);
  }

  try {
    const forwardResp = await fetch(workerUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Worker-Secret': workerSecret,
      },
      body: JSON.stringify({
        action,
        device_id: String(payload.device_id || '').slice(0, 128),
        device_type: String(payload.device_type || '').slice(0, 160),
        app_version: String(payload.app_version || '').slice(0, 32),
        local_date: String(payload.local_date || '').slice(0, 16),
        category: action === 'feedback' ? String(payload.category || 'Pesan').slice(0, 40) : undefined,
        message: action === 'feedback' ? String(payload.message || '').slice(0, 2000) : undefined,
        contact: action === 'feedback' ? String(payload.contact || '').slice(0, 160) : undefined,
      }),
    });

    const respText = await forwardResp.text();
    let parsed;
    try {
      parsed = JSON.parse(respText);
    } catch {
      return jsonResponse({ status: 'error', message: 'invalid_non_json_response' }, 502, headers);
    }

    return jsonResponse(parsed, forwardResp.status, headers);
  } catch (err) {
    return jsonResponse(
      { status: 'error', message: err?.message || 'worker_request_failed' },
      502,
      headers
    );
  }
}
