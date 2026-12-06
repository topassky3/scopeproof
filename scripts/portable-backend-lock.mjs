// RR-03B: frozen backend lock identity; update only after a reviewed dependency change.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
export const PORTABLE_BACKEND_LOCK_SHA256='87a56f04d99319b5dedd9082559d90df9b859322a6b7a9922f6b215a9ebcb70c';
export function verifyPortableBackendLock(bytes){
 assert(Buffer.isBuffer(bytes),'Portable lock must be raw bytes');
 const hash=createHash('sha256').update(bytes).digest('hex');
 assert.equal(hash,PORTABLE_BACKEND_LOCK_SHA256,'PORTABLE_BACKEND_LOCK_CHANGED');
 return hash;
}
