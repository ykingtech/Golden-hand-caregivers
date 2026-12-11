const assert = require('node:assert/strict');
const test = require('node:test');

const {
  TRUSTED_DOCUMENT_WORKER_ORIGIN,
  fetchSecureDocument,
  trustedDocumentUrl,
} = require('../electron/document-service');

test('only the trusted HTTPS worker accepts administrator tokens', () => {
  assert.equal(trustedDocumentUrl(`${TRUSTED_DOCUMENT_WORKER_ORIGIN}/files/id-front.jpg`).origin, TRUSTED_DOCUMENT_WORKER_ORIGIN);
  assert.throws(() => trustedDocumentUrl('https://example.com/private.jpg'), /trusted Golden Hand upload worker/);
  assert.throws(() => trustedDocumentUrl('http://golden-hand-upload-worker.whatthewithyking.workers.dev/file'), /trusted Golden Hand upload worker/);
});

test('secure fetch includes the bearer token and returns document bytes', async () => {
  let request;
  const result = await fetchSecureDocument({
    rawUrl: `${TRUSTED_DOCUMENT_WORKER_ORIGIN}/files/id-front.jpg`,
    idToken: 'admin-token',
    fetchImpl: async (url, options) => {
      request = { url, options };
      return new Response(new Uint8Array([1, 2, 3]), {
        headers: { 'content-type': 'image/jpeg', 'content-disposition': 'attachment; filename="nic.jpg"' },
      });
    },
  });
  assert.equal(request.options.headers.Authorization, 'Bearer admin-token');
  assert.equal(request.options.redirect, 'manual');
  assert.equal(result.mimeType, 'image/jpeg');
  assert.equal(result.filename, 'nic.jpg');
  assert.deepEqual([...result.bytes], [1, 2, 3]);
});

test('secure fetch returns useful authentication and missing-file errors', async () => {
  for (const [status, code] of [[401, 'DOCUMENT_UNAUTHORIZED'], [403, 'DOCUMENT_FORBIDDEN'], [404, 'DOCUMENT_NOT_FOUND']]) {
    await assert.rejects(
      fetchSecureDocument({
        rawUrl: `${TRUSTED_DOCUMENT_WORKER_ORIGIN}/files/missing`,
        idToken: 'admin-token',
        fetchImpl: async () => new Response('', { status }),
      }),
      (error) => error.code === code,
    );
  }
});
