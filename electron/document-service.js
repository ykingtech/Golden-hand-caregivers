'use strict';

const TRUSTED_DOCUMENT_WORKER_ORIGIN = 'https://golden-hand-upload-worker.whatthewithyking.workers.dev';
const MAX_DOCUMENT_BYTES = 25 * 1024 * 1024;

function trustedDocumentUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) throw new Error('A document URL is required.');
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('The document URL is invalid.');
  }
  if (parsed.protocol !== 'https:' || parsed.origin !== TRUSTED_DOCUMENT_WORKER_ORIGIN) {
    throw new Error('Private document access is restricted to the trusted Golden Hand upload worker.');
  }
  return parsed;
}

function documentFilename(parsedUrl, contentDisposition) {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(contentDisposition || '')?.[1];
  const plain = /filename="?([^";]+)"?/i.exec(contentDisposition || '')?.[1];
  const pathnameName = parsedUrl.pathname.split('/').filter(Boolean).pop();
  const selected = encoded ? decodeURIComponent(encoded) : plain || pathnameName || 'document';
  return selected.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').slice(0, 180) || 'document';
}

async function fetchSecureDocument({ rawUrl, idToken, fetchImpl = globalThis.fetch }) {
  const parsedUrl = trustedDocumentUrl(rawUrl);
  if (typeof idToken !== 'string' || !idToken.trim()) throw new Error('Administrator authentication is required.');
  if (typeof fetchImpl !== 'function') throw new Error('Secure document downloads are unavailable.');

  const response = await fetchImpl(parsedUrl.href, {
    method: 'GET',
    headers: { Authorization: `Bearer ${idToken.trim()}` },
    redirect: 'manual',
  });
  if (response.status >= 300 && response.status < 400) throw new Error('Private document redirects are not allowed.');
  if (response.status === 401) throw Object.assign(new Error('Your administrator session expired.'), { code: 'DOCUMENT_UNAUTHORIZED' });
  if (response.status === 403) throw Object.assign(new Error('You are not allowed to view this document.'), { code: 'DOCUMENT_FORBIDDEN' });
  if (response.status === 404) throw Object.assign(new Error('This document no longer exists.'), { code: 'DOCUMENT_NOT_FOUND' });
  if (!response.ok) throw new Error(`Document download failed (HTTP ${response.status}).`);

  const declaredLength = Number(response.headers.get('content-length') || 0);
  if (declaredLength > MAX_DOCUMENT_BYTES) throw new Error('This document exceeds the 25 MB secure preview limit.');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_DOCUMENT_BYTES) throw new Error('This document exceeds the 25 MB secure preview limit.');
  return {
    bytes,
    mimeType: response.headers.get('content-type')?.split(';')[0]?.trim() || 'application/octet-stream',
    filename: documentFilename(parsedUrl, response.headers.get('content-disposition')),
  };
}

module.exports = {
  MAX_DOCUMENT_BYTES,
  TRUSTED_DOCUMENT_WORKER_ORIGIN,
  documentFilename,
  fetchSecureDocument,
  trustedDocumentUrl,
};
