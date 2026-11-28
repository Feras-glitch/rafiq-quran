/* Review of build 5 (م11), build 7: sealing and opening a long recording's row (JSON, UTF-8, AES-GCM) froze the page for 0.2–0.5 s on a desktop,
   several times that on a weak phone. The page hands rows of more than a megabyte to this worker; it holds no state and no database, only the call. */
'use strict';
importScripts('vault-core.js');
onmessage = async e => {
  const { id, op, header, key, store, recordKey, value } = e.data || {};
  try {
    if (op === 'seal') {
      const row = await RQVault.seal(header, key, store, recordKey, value);
      postMessage({ id, ok: true, value: row }, row?.data?.buffer ? [row.data.buffer] : []);
    } else if (op === 'open') {
      postMessage({ id, ok: true, value: await RQVault.open(header, key, store, recordKey, value) });
    } else throw Error('عملية غير معروفة.');
  } catch (err) {
    postMessage({ id, ok: false, message: err?.message || 'تعذر تشفير الصف.' });
  }
};
