/**
 * TEST-ONLY access to Node's built-ins (`fs`, `path`, `crypto`, `util`, `buffer`), with minimal local typings
 * (`@types/node` is not a project dependency). Production decoder code must never import this file.
 *
 * Buffer and TextDecoder appear here ONLY as test oracles and for hashing: the decoder itself uses neither.
 */
declare const __dirname: string;
declare function require(id: string): unknown;

interface Hash {
  update(data: Uint8Array | string): Hash;
  digest(encoding: 'hex'): string;
}
interface NodeCrypto {
  createHash(algorithm: string): Hash;
}
interface NodeFs {
  readFileSync(file: string): Uint8Array;
  readdirSync(dir: string): string[];
  statSync(file: string): { isDirectory(): boolean; size: number };
}
interface NodePath {
  join(...parts: string[]): string;
}
interface NodeBuffer {
  from(text: string, encoding: 'utf8'): Uint8Array;
}
interface NodeTextDecoder {
  decode(bytes: Uint8Array): string;
}
interface NodeUtil {
  TextDecoder: new (label: string, options: { fatal: boolean; ignoreBOM: boolean }) => NodeTextDecoder;
}

const nodeCrypto = require('crypto') as NodeCrypto;
const nodeFs = require('fs') as NodeFs;
const nodePath = require('path') as NodePath;
const nodeBuffer = (require('buffer') as { Buffer: NodeBuffer }).Buffer;
const nodeUtil = require('util') as NodeUtil;

export const testDirectory = (): string => __dirname;
export const joinPath = (...parts: string[]): string => nodePath.join(...parts);

export function readBytes(file: string): Uint8Array {
  return new Uint8Array(nodeFs.readFileSync(file));
}

export function readText(file: string): string {
  return utf8DecodeLossless(readBytes(file));
}

export function listDirectory(dir: string): string[] {
  return nodeFs.readdirSync(dir);
}

export function isDirectory(file: string): boolean {
  return nodeFs.statSync(file).isDirectory();
}

export function fileSize(file: string): number {
  return nodeFs.statSync(file).size;
}

export function sha256Hex(bytes: Uint8Array | string): string {
  return nodeCrypto.createHash('sha256').update(bytes).digest('hex');
}

/** A new Uint8Array (of THIS realm) holding the UTF-8 bytes of a string. */
export function utf8Encode(text: string): Uint8Array {
  return new Uint8Array(nodeBuffer.from(text, 'utf8'));
}

const fatalDecoder = new nodeUtil.TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** The test ORACLE for strict UTF-8: Node's fatal TextDecoder (which keeps a leading BOM). Returns `null` for malformed input. */
export function oracleUtf8Decode(bytes: Uint8Array): string | null {
  try {
    return fatalDecoder.decode(bytes);
  } catch {
    return null;
  }
}

function utf8DecodeLossless(bytes: Uint8Array): string {
  const text = oracleUtf8Decode(bytes);
  if (text === null) {
    throw new Error('fixture is not valid UTF-8');
  }
  return text;
}

/** "4f43" -> bytes. */
export function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += (bytes[i] < 16 ? '0' : '') + bytes[i].toString(16);
  }
  return out;
}
