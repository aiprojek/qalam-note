/**
 * URL Parameter Obfuscation & Compact Link Codec for Qalam Note
 * Packs note/wiki routing IDs and backend endpoint URLs into a compact, URL-safe parameter:
 * - Single Note: ?k=<encoded_param>
 * - Interactive Wiki: ?w=<encoded_param> or ?k=<encoded_param> (with isWiki: true)
 *
 * NOTE: This codec applies lightweight XOR obfuscation solely to shorten and tidy public share URLs.
 * It is NOT cryptographic encryption and MUST NEVER carry secret tokens or confidential data.
 */

export interface PublishLinkPayload {
  id: string; // Note ID or Folder/Wiki ID
  gasUrl?: string;
  title?: string;
  author?: string;
  publishedAt?: number;
  isKanban?: boolean;
  isWiki?: boolean; // Zim-Style Digital Garden interactive wiki
  landingNoteId?: string; // Default landing note for Wiki
  disableCopy?: boolean; // Anti copy-paste UI flag
}

export type PublishCipherPayload = PublishLinkPayload;

// Fixed obfuscation mask for compact public reader query parameters (not a secret key)
const OBFUSCATION_MASK = [
  0x51, 0x61, 0x6c, 0x61, 0x6d, 0x4e, 0x6f, 0x74, 0x65, 0x50, 0x75, 0x62, 0x32, 0x30, 0x32, 0x36,
  0x73, 0x65, 0x63, 0x75, 0x72, 0x65, 0x6c, 0x69, 0x6e, 0x6b, 0x39, 0x39, 0x31, 0x38, 0x32, 0x37,
];

/**
 * Encodes publish routing payload into a compact URL-safe obfuscated string.
 * Minimizes URL length by stripping common prefixes and omitting redundant metadata when endpoint URL is present.
 */
export function encodePublishLink(payload: PublishLinkPayload): string {
  // 1. ID compression: compress standard prefix 'note-' to '~', and 'folder-' to '@'
  let compactId = payload.id;
  if (compactId.startsWith('note-')) {
    compactId = '~' + compactId.slice(5);
  } else if (compactId.startsWith('folder-')) {
    compactId = '@' + compactId.slice(7);
  }

  // 2. Compress standard Google Apps Script URLs to save 43+ characters
  let compressedGas = payload.gasUrl ? payload.gasUrl.trim() : '';
  let isGasCompressed = false;

  const gasMatch = compressedGas.match(/^https:\/\/script\.google\.com\/macros\/s\/([a-zA-Z0-9_-]+)\/exec$/);
  if (gasMatch && gasMatch[1]) {
    compressedGas = gasMatch[1];
    isGasCompressed = true;
  }

  const packed: Record<string, any> = {
    i: compactId,
  };

  if (compressedGas) {
    packed.g = isGasCompressed ? `^${compressedGas}` : compressedGas;
  }

  // If there is no remote endpoint URL (simulated local preview), retain concise title for reader fallback
  if (!compressedGas && payload.title) {
    packed.t = payload.title.length > 40 ? payload.title.slice(0, 40) : payload.title;
  }

  // Only include author if custom and no remote endpoint URL
  if (!compressedGas && payload.author && payload.author !== 'Anonymous') {
    packed.a = payload.author;
  }

  if (payload.isKanban) {
    packed.k = 1;
  }

  if (payload.isWiki) {
    packed.w = 1;
    if (payload.landingNoteId) {
      let compactLanding = payload.landingNoteId;
      if (compactLanding.startsWith('note-')) {
        compactLanding = '~' + compactLanding.slice(5);
      }
      packed.l = compactLanding;
    }
  }

  if (payload.disableCopy) {
    packed.dc = 1;
  }

  const jsonStr = JSON.stringify(packed);
  const encoder = new TextEncoder();
  const plainBytes = encoder.encode(jsonStr);

  // Generate 2-byte random prefix using CSPRNG (crypto.getRandomValues) for obfuscation variability
  const saltBytes = globalThis.crypto.getRandomValues(new Uint8Array(2));
  const salt0 = saltBytes[0];
  const salt1 = saltBytes[1];

  const obfuscatedBytes = new Uint8Array(plainBytes.length + 2);
  obfuscatedBytes[0] = salt0;
  obfuscatedBytes[1] = salt1;

  for (let idx = 0; idx < plainBytes.length; idx++) {
    const maskByte = OBFUSCATION_MASK[(idx + salt0 + salt1) % OBFUSCATION_MASK.length];
    obfuscatedBytes[idx + 2] = plainBytes[idx] ^ maskByte ^ ((salt0 * 3 + idx) & 0xff);
  }

  // Convert to URL-safe Base64 (base64url without padding)
  let binary = '';
  for (let idx = 0; idx < obfuscatedBytes.length; idx++) {
    binary += String.fromCharCode(obfuscatedBytes[idx]);
  }

  return globalThis.btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Decodes an obfuscated link parameter (?k=... or ?w=...) back to PublishLinkPayload.
 */
export function decodePublishLink(encoded: string): PublishLinkPayload | null {
  if (!encoded || typeof encoded !== 'string') return null;

  try {
    let clean = encoded.trim();
    clean = clean.replace(/^[?&#]*(?:k|w)=/, '');

    let base64 = clean.replace(/-/g, '+').replace(/_/g, '/');
    while (base64.length % 4 !== 0) {
      base64 += '=';
    }

    const binary = globalThis.atob(base64);
    if (binary.length <= 2) return null;

    const obfuscatedBytes = new Uint8Array(binary.length);
    for (let idx = 0; idx < binary.length; idx++) {
      obfuscatedBytes[idx] = binary.charCodeAt(idx);
    }

    const salt0 = obfuscatedBytes[0];
    const salt1 = obfuscatedBytes[1];
    const plainBytes = new Uint8Array(obfuscatedBytes.length - 2);

    for (let idx = 0; idx < plainBytes.length; idx++) {
      const maskByte = OBFUSCATION_MASK[(idx + salt0 + salt1) % OBFUSCATION_MASK.length];
      plainBytes[idx] = obfuscatedBytes[idx + 2] ^ maskByte ^ ((salt0 * 3 + idx) & 0xff);
    }

    const decoder = new TextDecoder();
    const jsonStr = decoder.decode(plainBytes);
    const parsed = JSON.parse(jsonStr);

    if (!parsed || !parsed.i) return null;

    let id = parsed.i;
    if (typeof id === 'string') {
      if (id.startsWith('~')) {
        id = 'note-' + id.slice(1);
      } else if (id.startsWith('@')) {
        id = 'folder-' + id.slice(1);
      }
    }

    let fullGasUrl = '';
    if (parsed.g && typeof parsed.g === 'string') {
      if (parsed.g.startsWith('^')) {
        fullGasUrl = `https://script.google.com/macros/s/${parsed.g.slice(1)}/exec`;
      } else {
        fullGasUrl = parsed.g;
      }
    }

    let landingNoteId = parsed.l;
    if (typeof landingNoteId === 'string' && landingNoteId.startsWith('~')) {
      landingNoteId = 'note-' + landingNoteId.slice(1);
    }

    return {
      id,
      gasUrl: fullGasUrl || undefined,
      title: parsed.t || undefined,
      author: parsed.a || undefined,
      isKanban: parsed.k === 1,
      isWiki: parsed.w === 1,
      landingNoteId: landingNoteId || undefined,
      disableCopy: parsed.dc === 1 || Boolean(parsed.disableCopy),
    };
  } catch (err) {
    console.warn('Unable to decode publish link parameter:', err);
    return null;
  }
}

export const encodePublishCipher = encodePublishLink;
export const decodePublishCipher = decodePublishLink;

/**
 * Builds the canonical public reader URL with ?k=<encoded_param>
 */
export function buildPublishUrl(payload: PublishLinkPayload): string {
  const param = encodePublishLink(payload);
  const baseUrl = typeof window !== 'undefined'
    ? `${window.location.origin}${window.location.pathname.replace(/\/$/, '')}`
    : '';
  return `${baseUrl}/?k=${param}`;
}

/**
 * Builds the canonical public wiki reader URL with ?w=<encoded_param>
 */
export function buildWikiPublishUrl(payload: PublishLinkPayload): string {
  const param = encodePublishLink({ ...payload, isWiki: true });
  const baseUrl = typeof window !== 'undefined'
    ? `${window.location.origin}${window.location.pathname.replace(/\/$/, '')}`
    : '';
  return `${baseUrl}/?w=${param}`;
}
