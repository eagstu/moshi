import { test } from "node:test";
import assert from "node:assert/strict";

import { deriveKey, zeros, encryptSegment, decryptSegment, STREAM_OUTPUT, STREAM_INPUT } from "../lib/crypto.js";
import { parseSshxUrl } from "../lib/url.js";
import { wrapCommand } from "../lib/exec.js";

test("derivação de chave é determinística e de 16 bytes", async () => {
  const a = await deriveKey("minha-chave");
  const b = await deriveKey("minha-chave");
  const c = await deriveKey("outra-chave");
  assert.equal(a.length, 16);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test("zeros cifrados têm 16 bytes e dependem da chave", async () => {
  const z1 = await zeros(await deriveKey("k1"));
  const z2 = await zeros(await deriveKey("k1"));
  const z3 = await zeros(await deriveKey("k2"));
  assert.equal(z1.length, 16);
  assert.deepEqual(z1, z2);
  assert.notDeepEqual(z1, z3);
});

test("segment cifra e decifra em offsets não alinhados", async () => {
  const key = await deriveKey("chave-teste");
  const data = Buffer.from("comando secreto 123");
  for (const offset of [0n, 3n, 15n, 16n, 37n, 1023n]) {
    const enc = encryptSegment(key, STREAM_OUTPUT, offset, data);
    const dec = decryptSegment(key, STREAM_OUTPUT, offset, enc);
    assert.deepEqual(dec, data, `falhou no offset ${offset}`);
  }
});

test("streams diferentes produzem textos cifrados diferentes", async () => {
  const key = await deriveKey("chave-teste");
  const data = Buffer.from("mesmos dados");
  const a = encryptSegment(key, STREAM_OUTPUT, 0n, data);
  const b = encryptSegment(key, STREAM_INPUT, 0n, data);
  assert.notDeepEqual(a, b);
});

test("parseSshxUrl extrai id, chave e senha de escrita", () => {
  const p = parseSshxUrl("https://sshx.io/s/A1b2C3d4#minha-chave,minha-senha");
  assert.equal(p.id, "A1b2C3d4");
  assert.equal(p.key, "minha-chave");
  assert.equal(p.writePassword, "minha-senha");
  assert.equal(p.wsUrl, "wss://sshx.io/api/s/A1b2C3d4");
});

test("parseSshxUrl aceita http/ws local", () => {
  const p = parseSshxUrl("http://127.0.0.1:3000/s/xyz#k");
  assert.equal(p.wsUrl, "ws://127.0.0.1:3000/api/s/xyz");
  assert.equal(p.writePassword, null);
});

test("parseSshxUrl rejeita URLs sem sessão ou sem chave", () => {
  assert.throws(() => parseSshxUrl("https://sshx.io/"));
  assert.throws(() => parseSshxUrl("https://sshx.io/s/abc"));
  assert.throws(() => parseSshxUrl("não é url"));
});

test("wrapCommand esconde o marcador do eco", () => {
  const wrapped = wrapCommand("echo oi", "abc123");
  assert.match(wrapped, /\( echo oi\n\)\necho __MOSHI_abc123_DONE_"\$\?"__/);
  assert.doesNotMatch(wrapped, /__MOSHI_abc123_DONE_\d+__/);
});
