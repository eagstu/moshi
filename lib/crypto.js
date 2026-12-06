/**
 * Criptografia compatível com o SSHX (end-to-end).
 *
 * Derivação: Argon2id (mem 19 MiB, 2 iterações, hash de 16 bytes)
 * Cifra: AES-128-CTR por segmento, com IV = stream(64b) || bloco(64b).
 * Mantenha consistente com src/lib/encrypt.ts do SSHX.
 */
import { argon2id } from "hash-wasm";
import crypto from "node:crypto";

const SALT = Buffer.from(
  "This is a non-random salt for sshx.io, since we want to stretch the security of 83-bit keys!",
  "utf8"
);

export const STREAM_OUTPUT = 0x100000000n; // saída do terminal (host -> viewers)
export const STREAM_INPUT = 0x200000000n; // input do teclado (viewer -> host)

/** Deriva a chave AES-128 a partir da chave textual da URL (#fragment). */
export async function deriveKey(keyString) {
  const hash = await argon2id({
    password: keyString,
    salt: SALT,
    iterations: 2,
    parallelism: 1,
    memorySize: 19 * 1024,
    hashLength: 16,
    outputType: "binary",
  });
  return Buffer.from(hash);
}

function ctr(key, iv, data) {
  const cipher = crypto.createCipheriv("aes-128-ctr", key, iv);
  return Buffer.concat([cipher.update(data), cipher.final()]);
}

/** Bloco de zeros cifrado, usado para autenticar a chave no servidor. */
export async function zeros(key) {
  return ctr(key, Buffer.alloc(16), Buffer.alloc(16));
}

/**
 * Cifra (ou decifra — CTR é simétrico) um segmento em `offset` arbitrário,
 * replicando o comportamento de `Encrypt.segment` do SSHX.
 */
export function segment(key, streamNum, offset, data) {
  if (BigInt(streamNum) === 0n) {
    throw new Error("o número do stream precisa ser diferente de zero");
  }
  const off = BigInt(offset);
  const pad = Number(off % 16n);
  const iv = Buffer.alloc(16);
  iv.writeBigUInt64BE(BigInt(streamNum), 0);
  iv.writeBigUInt64BE(off >> 4n, 8);
  const padded = Buffer.concat([Buffer.alloc(pad), data]);
  return ctr(key, iv, padded).subarray(pad);
}

export const decryptSegment = segment;
export const encryptSegment = segment;
