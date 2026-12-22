import test from 'node:test';
import assert from 'node:assert/strict';
import { detectFormat, formatBytes, sha256Hex } from '../tgcloud/lib/inspect-file.js';

test('detects PDF by signature', () => assert.equal(detectFormat(new TextEncoder().encode('%PDF-1.7\n'), 'misleading.txt').mime, 'application/pdf'));
test('detects PNG by signature', () => assert.equal(detectFormat(new Uint8Array([137,80,78,71,13,10,26,10])).name, 'PNG image'));
test('detects ZIP by signature', () => assert.equal(detectFormat(new Uint8Array([0x50,0x4b,3,4,0,0])).mime, 'application/zip'));
test('does not call arbitrary binary text', () => assert.equal(detectFormat(new Uint8Array([0,1,2,3,255])).mime, 'application/octet-stream'));
test('formats byte sizes', () => { assert.equal(formatBytes(512),'512 B'); assert.equal(formatBytes(1024),'1.00 KB'); });
test('computes SHA-256', async () => assert.equal(await sha256Hex(new TextEncoder().encode('abc')),'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'));
