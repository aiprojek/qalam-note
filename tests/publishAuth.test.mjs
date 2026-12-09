import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<!doctype html><html><body></body></html>');
globalThis.window = dom.window;
globalThis.document = dom.window.document;
globalThis.Element = dom.window.Element;
globalThis.Node = dom.window.Node;

import {
  GAS_SCRIPT_CODE_TEMPLATE,
  publishNoteToGAS,
  unpublishNoteFromGAS,
  publishWikiToGAS,
  unpublishWikiFromGAS,
  resolvePublishToken,
} from '../src/services/gas.ts';
import { CLOUDFLARE_WORKER_SCRIPT_TEMPLATE } from '../src/services/publishBackends.ts';
import { encodePublishLink, buildPublishUrl } from '../src/services/publishLinkCodec.ts';
import { generateSyncPairingCode, parseSyncPairingCode } from '../src/services/sync.ts';

const VALID_TOKEN = 'qalam_secret_token_32_chars_min_123456';
const WRONG_TOKEN = 'wrong_secret_token_attempt_9876543210';

function createMockKV() {
  const store = new Map();
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, val) {
      store.set(key, String(val));
    },
    async delete(key) {
      store.delete(key);
    },
    async list({ prefix = '' } = {}) {
      const keys = [];
      for (const k of store.keys()) {
        if (k.startsWith(prefix)) keys.push({ name: k });
      }
      return { keys, list_complete: true };
    },
  };
}

function buildWorkerHandler() {
  const idx = CLOUDFLARE_WORKER_SCRIPT_TEMPLATE.indexOf('export default');
  assert.ok(idx !== -1, 'CLOUDFLARE_WORKER_SCRIPT_TEMPLATE must contain export default');
  const runnable = CLOUDFLARE_WORKER_SCRIPT_TEMPLATE
    .slice(idx)
    .replace(/^export\s+default\s+/, '')
    .trim()
    .replace(/;+$/, '');
  const workerObj = new Function(`return (${runnable})`)();
  return workerObj;
}

function createMockGASRuntime(configuredToken) {
  const sheets = new Map();

  function makeSheet(name) {
    const rows = [];
    const sheetObj = {
      _name: name,
      _rows: rows,
      getName() {
        return this._name;
      },
      setName(newName) {
        sheets.delete(this._name);
        this._name = newName;
        sheets.set(newName, this);
      },
      appendRow(arr) {
        rows.push([...arr]);
      },
      setFrozenRows() {},
      deleteRow(rowNumber1Based) {
        rows.splice(rowNumber1Based - 1, 1);
      },
      clear() {
        rows.length = 0;
      },
      getLastColumn() {
        let max = 0;
        for (const r of rows) {
          if (r.length > max) max = r.length;
        }
        return max;
      },
      getDataRange() {
        return {
          getValues: () => rows.map((r) => [...r]),
        };
      },
      getRange(row, col, numRows = 1, numCols = 1) {
        return {
          setFontWeight() { return this; },
          setBackground() { return this; },
          setFontColor() { return this; },
          clearContent() {
            for (let r = 0; r < numRows; r++) {
              const targetRow = rows[row - 1 + r];
              if (!targetRow) continue;
              for (let c = 0; c < numCols; c++) {
                targetRow[col - 1 + c] = '';
              }
            }
            return this;
          },
          setValues(values2D) {
            for (let r = 0; r < values2D.length; r++) {
              const rIdx = row - 1 + r;
              while (rows.length <= rIdx) rows.push([]);
              for (let c = 0; c < values2D[r].length; c++) {
                rows[rIdx][col - 1 + c] = values2D[r][c];
              }
            }
            return this;
          },
          getValue() {
            const targetRow = rows[row - 1];
            return targetRow ? targetRow[col - 1] : '';
          },
          getValues() {
            const out = [];
            for (let r = 0; r < numRows; r++) {
              const targetRow = rows[row - 1 + r] || [];
              const slice = [];
              for (let c = 0; c < numCols; c++) {
                slice.push(targetRow[col - 1 + c]);
              }
              out.push(slice);
            }
            return out;
          },
        };
      },
    };
    return sheetObj;
  }

  const spreadsheet = {
    getSheetByName(name) {
      return sheets.get(name) || null;
    },
    insertSheet(name) {
      const sh = makeSheet(name);
      sheets.set(name, sh);
      return sh;
    },
    deleteSheet(sh) {
      sheets.delete(sh.getName());
    },
    getSheets() {
      return Array.from(sheets.values());
    },
  };

  const sandbox = {
    PropertiesService: {
      getScriptProperties() {
        return {
          getProperty(key) {
            if (key === 'PUBLISH_TOKEN') return configuredToken;
            return null;
          },
        };
      },
    },
    SpreadsheetApp: {
      getActiveSpreadsheet() {
        return spreadsheet;
      },
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput(text) {
        return {
          _text: text,
          _mime: 'text/plain',
          setMimeType(mime) {
            this._mime = mime;
            return this;
          },
          getContent() {
            return this._text;
          },
        };
      },
    },
    HtmlService: {
      createHtmlOutput(html) {
        return {
          _html: html,
          _title: '',
          setTitle(title) {
            this._title = title;
            return this;
          },
          getContent() {
            return this._html;
          },
        };
      },
    },
    ScriptApp: {
      getService() {
        return {
          getUrl() {
            return 'https://script.google.com/macros/s/MOCK_DEPLOY_ID/exec';
          },
        };
      },
    },
  };

  vm.createContext(sandbox);
  vm.runInContext(GAS_SCRIPT_CODE_TEMPLATE, sandbox);
  return sandbox;
}

test('Cloudflare Worker template: fail-closed auth on write actions and open public GET', async () => {
  const worker = buildWorkerHandler();
  const kv = createMockKV();

  const notePayload = {
    action: 'publish',
    id: 'note-123',
    slug: 'catatan-uji',
    title: 'Catatan Uji',
    content: 'Isi catatan publik',
    html: '<p>Isi catatan publik</p>',
    author: 'Penulis',
  };

  // 1. Fail-closed when SYNC_TOKEN is not configured in Worker env
  const resNoEnvToken = await worker.fetch(
    new Request('https://example.workers.dev/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify(notePayload),
    }),
    { QALAM_KV: kv }
  );
  assert.equal(resNoEnvToken.status, 401);
  const bodyNoEnv = await resNoEnvToken.json();
  assert.equal(bodyNoEnv.success, false);
  assert.match(bodyNoEnv.message, /SYNC_TOKEN/);

  const envWithToken = { QALAM_KV: kv, SYNC_TOKEN: VALID_TOKEN };

  // 2. POST publish without token -> 401
  const resMissingHeader = await worker.fetch(
    new Request('https://example.workers.dev/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(notePayload),
    }),
    envWithToken
  );
  assert.equal(resMissingHeader.status, 401);

  // 3. POST publish with token ONLY in JSON body (legacy insecure vector) -> 401
  const resBodyOnlyToken = await worker.fetch(
    new Request('https://example.workers.dev/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...notePayload, token: VALID_TOKEN }),
    }),
    envWithToken
  );
  assert.equal(resBodyOnlyToken.status, 401);

  // 4. POST publish with wrong token in Authorization header -> 401
  const resWrongToken = await worker.fetch(
    new Request('https://example.workers.dev/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${WRONG_TOKEN}`,
      },
      body: JSON.stringify(notePayload),
    }),
    envWithToken
  );
  assert.equal(resWrongToken.status, 401);

  // 5. POST publish with valid Authorization: Bearer token -> 200
  const resValid = await worker.fetch(
    new Request('https://example.workers.dev/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${VALID_TOKEN}`,
      },
      body: JSON.stringify(notePayload),
    }),
    envWithToken
  );
  assert.equal(resValid.status, 200);
  const validJson = await resValid.json();
  assert.equal(validJson.success, true);

  // 6. Public GET remains HTTP 200 WITHOUT any token
  const resPublicGet = await worker.fetch(
    new Request('https://example.workers.dev/?id=note-123', { method: 'GET' }),
    envWithToken
  );
  assert.equal(resPublicGet.status, 200);
  const publicNoteJson = await resPublicGet.json();
  assert.equal(publicNoteJson.success, true);
  assert.equal(publicNoteJson.note.title, 'Catatan Uji');
  assert.equal(publicNoteJson.note.token, undefined);

  // 7. POST unpublish without valid token -> 401; with valid token -> 200
  const resUnpublishUnauthorized = await worker.fetch(
    new Request('https://example.workers.dev/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'unpublish', id: 'note-123' }),
    }),
    envWithToken
  );
  assert.equal(resUnpublishUnauthorized.status, 401);

  // Still readable before authorized unpublish
  const resStillThere = await worker.fetch(
    new Request('https://example.workers.dev/?id=note-123', { method: 'GET' }),
    envWithToken
  );
  assert.equal(resStillThere.status, 200);

  // Wiki publish/unpublish/delete_wiki also require auth and keep GET ?w= open
  const wikiUnauthorized = await worker.fetch(
    new Request('https://example.workers.dev/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'publish_wiki',
        id: 'wiki-1',
        folder_id: 'wiki-1',
        bundle: JSON.stringify({ id: 'wiki-1', title: 'Wiki Uji', notes: [] }),
      }),
    }),
    envWithToken
  );
  assert.equal(wikiUnauthorized.status, 401);

  const wikiAuthorized = await worker.fetch(
    new Request('https://example.workers.dev/', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sync-token': VALID_TOKEN,
      },
      body: JSON.stringify({
        action: 'publish_wiki',
        id: 'wiki-1',
        folder_id: 'wiki-1',
        bundle: JSON.stringify({ id: 'wiki-1', title: 'Wiki Uji', notes: [] }),
      }),
    }),
    envWithToken
  );
  assert.equal(wikiAuthorized.status, 200);

  const wikiGetPublic = await worker.fetch(
    new Request('https://example.workers.dev/?w=wiki-1', { method: 'GET' }),
    envWithToken
  );
  assert.equal(wikiGetPublic.status, 200);
  const wikiGetJson = await wikiGetPublic.json();
  assert.equal(wikiGetJson.success, true);
  assert.equal(wikiGetJson.wiki.title, 'Wiki Uji');
});

test('Google Apps Script template: fail-closed doPost auth and open doGet public read', () => {
  const payloadBase = {
    action: 'publish',
    id: 'gas-note-1',
    slug: 'catatan-gas',
    title: 'Catatan GAS',
    html: '<p>Konten GAS</p>',
    author: 'Penulis GAS',
  };

  // 1. Missing PUBLISH_TOKEN Script Property -> fail-closed
  const gasNoToken = createMockGASRuntime(null);
  const resNoProp = JSON.parse(
    gasNoToken.doPost({ postData: { contents: JSON.stringify({ ...payloadBase, token: VALID_TOKEN }) } }).getContent()
  );
  assert.equal(resNoProp.success, false);
  assert.equal(resNoProp.message, 'PUBLISH_TOKEN belum diatur di Project Settings > Script properties');

  const gasRuntime = createMockGASRuntime(VALID_TOKEN);

  // 2. Missing data.token -> Unauthorized
  const resMissing = JSON.parse(
    gasRuntime.doPost({ postData: { contents: JSON.stringify(payloadBase) } }).getContent()
  );
  assert.equal(resMissing.success, false);
  assert.equal(resMissing.message, 'Unauthorized');

  // 3. Wrong data.token -> Unauthorized
  const resWrong = JSON.parse(
    gasRuntime.doPost({ postData: { contents: JSON.stringify({ ...payloadBase, token: WRONG_TOKEN }) } }).getContent()
  );
  assert.equal(resWrong.success, false);
  assert.equal(resWrong.message, 'Unauthorized');

  // 4. Valid data.token -> success & token not leaked in response
  const rawSuccess = gasRuntime.doPost({
    postData: { contents: JSON.stringify({ ...payloadBase, token: VALID_TOKEN }) },
  }).getContent();
  assert.ok(!rawSuccess.includes(VALID_TOKEN), 'GAS response must never return PUBLISH_TOKEN');
  const resSuccess = JSON.parse(rawSuccess);
  assert.equal(resSuccess.success, true);

  // 5. Public doGet remains accessible without token
  const resPublicGet = JSON.parse(
    gasRuntime.doGet({ parameter: { id: 'gas-note-1', format: 'json' } }).getContent()
  );
  assert.equal(resPublicGet.success, true);
  assert.equal(resPublicGet.note.title, 'Catatan GAS');
  assert.equal(resPublicGet.note.html, '<p>Konten GAS</p>');

  // 6. Unpublish without token rejected; with token succeeds
  const resUnpubRejected = JSON.parse(
    gasRuntime.doPost({ postData: { contents: JSON.stringify({ action: 'unpublish', id: 'gas-note-1' }) } }).getContent()
  );
  assert.equal(resUnpubRejected.success, false);
  assert.equal(resUnpubRejected.message, 'Unauthorized');

  const resUnpubOk = JSON.parse(
    gasRuntime.doPost({ postData: { contents: JSON.stringify({ action: 'unpublish', id: 'gas-note-1', token: VALID_TOKEN }) } }).getContent()
  );
  assert.equal(resUnpubOk.success, true);
});

test('Client publish requests & secret token isolation checks', async () => {
  const sampleNote = {
    id: 'n-1',
    folder_id: 'f-1',
    title: 'Judul Uji',
    body: 'Isi catatan',
    body_html: '<p>Isi catatan</p>',
    created_time: 1000,
    updated_time: 2000,
    tags: ['test'],
    is_todo: false,
    todo_completed: 0,
    is_pinned: false,
    is_deleted: false,
    sync_status: 'synced',
  };

  const originalFetch = globalThis.fetch;
  const capturedCalls = [];
  globalThis.fetch = async (url, init) => {
    capturedCalls.push({ url, init });
    return new Response(JSON.stringify({ success: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  try {
    // 1. Missing token blocks remote publish before network request
    const missingTokenRes = await publishNoteToGAS(
      sampleNote,
      'https://qalam.user.workers.dev',
      'Penulis',
      { token: '' }
    );
    assert.equal(missingTokenRes.success, false);
    assert.equal(capturedCalls.length, 0);

    // 2. Worker publish sends Authorization: Bearer header and NO token in JSON body
    const workerRes = await publishNoteToGAS(
      sampleNote,
      'https://qalam.user.workers.dev',
      'Penulis',
      { token: VALID_TOKEN }
    );
    assert.equal(workerRes.success, true);
    assert.equal(capturedCalls.length, 1);
    assert.equal(capturedCalls[0].init.headers.Authorization, `Bearer ${VALID_TOKEN}`);
    const workerBody = JSON.parse(capturedCalls[0].init.body);
    assert.equal(workerBody.token, undefined);

    // 3. GAS publish sends token in JSON body (no custom Authorization header)
    const gasRes = await publishNoteToGAS(
      sampleNote,
      'https://script.google.com/macros/s/DEPLOY123/exec',
      'Penulis',
      { token: VALID_TOKEN }
    );
    assert.equal(gasRes.success, true);
    assert.equal(capturedCalls.length, 2);
    assert.equal(capturedCalls[1].init.headers.Authorization, undefined);
    const gasBody = JSON.parse(capturedCalls[1].init.body);
    assert.equal(gasBody.token, VALID_TOKEN);

    // 4. Unpublish note & wiki require token when remote URL is set
    const unpubBlocked = await unpublishNoteFromGAS('n-1', 'https://qalam.user.workers.dev', '');
    assert.equal(unpubBlocked, false);
    const unpubWikiBlocked = await unpublishWikiFromGAS('w-1', 'Wiki', 'https://qalam.user.workers.dev', '');
    assert.equal(unpubWikiBlocked, false);
    assert.equal(capturedCalls.length, 2);

    // 5. Wiki publish sends Authorization: Bearer for Worker and body.token for GAS
    const wikiBundle = {
      id: 'w-1',
      title: 'Wiki Test',
      author: 'Penulis',
      landing_note_id: 'n-1',
      notes: [],
      created_at: 1000,
      updated_at: 2000,
    };
    const wikiWorkerRes = await publishWikiToGAS(wikiBundle, 'https://qalam.user.workers.dev', 'Wiki', VALID_TOKEN);
    assert.equal(wikiWorkerRes.success, true);
    assert.equal(capturedCalls[2].init.headers.Authorization, `Bearer ${VALID_TOKEN}`);
    assert.equal(JSON.parse(capturedCalls[2].init.body).token, undefined);

    const wikiGasRes = await publishWikiToGAS(wikiBundle, 'https://script.google.com/macros/s/DEPLOY123/exec', 'Wiki', VALID_TOKEN);
    assert.equal(wikiGasRes.success, true);
    assert.equal(capturedCalls[3].init.headers.Authorization, undefined);
    assert.equal(JSON.parse(capturedCalls[3].init.body).token, VALID_TOKEN);
  } finally {
    globalThis.fetch = originalFetch;
  }

  // 5. Public link codec never contains publish/sync tokens, and pairing codes are PIN-encrypted (QLMSYNC2_)
  const encodedLink = encodePublishLink({
    id: 'n-1',
    gasUrl: 'https://qalam.user.workers.dev',
    title: 'Judul Uji',
    author: 'Penulis',
    publishedAt: 2000,
  });
  const publicUrl = buildPublishUrl({
    id: 'n-1',
    gasUrl: 'https://qalam.user.workers.dev',
    title: 'Judul Uji',
    author: 'Penulis',
    publishedAt: 2000,
  });
  assert.ok(!encodedLink.includes(VALID_TOKEN));
  assert.ok(!publicUrl.includes(VALID_TOKEN));

  const generatedPairing = await generateSyncPairingCode(
    {
      target: 'cloudflare',
      auto_sync_interval: 15,
      last_sync_time: 0,
      webdav: { url: '', username: '', password: '', path: '/qalam', cors_proxy: true },
      dropbox: { app_key: '', access_token: '', refresh_token: '', path: '/QalamNote' },
      cloudflare: { url: 'https://qalam.user.workers.dev', token: VALID_TOKEN },
      custom: { url: 'https://api.example.com', token: 'custom_secret_token_999' },
    },
    {
      provider: 'cloudflare',
      web_app_url: 'https://qalam.user.workers.dev',
      publish_token: VALID_TOKEN,
      author_name: 'Penulis',
      auto_update_on_edit: true,
    }
  );
  assert.ok(generatedPairing.code.startsWith('QLMSYNC2_'));
  assert.match(generatedPairing.pin, /^\d{6}$/);

  const rawEnvelopeB64 = generatedPairing.code.slice('QLMSYNC2_'.length)
    .replace(/-/g, '+').replace(/_/g, '/');
  const rawEnvelopeJson = Buffer.from(rawEnvelopeB64, 'base64').toString('utf8');
  assert.ok(!rawEnvelopeJson.includes(VALID_TOKEN), 'Encrypted pairing envelope must never expose tokens without PIN');
  assert.ok(!rawEnvelopeJson.includes('custom_secret_token_999'), 'Encrypted pairing envelope must not expose custom token');

  const parsedPairing = await parseSyncPairingCode(generatedPairing.code, generatedPairing.pin);
  assert.equal(parsedPairing.cloudflare.token, VALID_TOKEN);
  assert.equal(parsedPairing.gas?.publish_token, VALID_TOKEN);

  await assert.rejects(
    () => parseSyncPairingCode(generatedPairing.code, '000000' === generatedPairing.pin ? '111111' : '000000'),
    /PIN/i
  );

  // 6. resolvePublishToken reads local token accurately without polluting links
  const resolved = resolvePublishToken(
    { provider: 'cloudflare', web_app_url: 'https://qalam.user.workers.dev', publish_token: VALID_TOKEN, author_name: 'A', auto_update_on_edit: true },
    'https://qalam.user.workers.dev'
  );
  assert.equal(resolved, VALID_TOKEN);
});
