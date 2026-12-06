// RR-03B: frozen backend lock identity; update only after a reviewed dependency change.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
export const PORTABLE_BACKEND_LOCK_SHA256='4400995130f8be6a5ac981346b326694ebfb37b5614cbac71ee33392e21cfc1c';
export function verifyPortableBackendLock(bytes){
 assert(Buffer.isBuffer(bytes),'Portable lock must be raw bytes');
 const hash=createHash('sha256').update(bytes).digest('hex');
 assert.equal(hash,PORTABLE_BACKEND_LOCK_SHA256,'PORTABLE_BACKEND_LOCK_CHANGED');
 return hash;
}
