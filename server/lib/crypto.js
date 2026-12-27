// Encrypts sensitive text before it is saved (spec rule A3, design 7.3).
//
// Cipher: AES-256-GCM from Node's built-in crypto. GCM also checks the data
// was not changed: a changed value fails to decrypt instead of giving junk.
//
// Saved form:  v1:<iv>:<tag>:<data>   (each part is base64)
// "v1" is the format version. It lets us change keys or format later.

import crypto from "crypto";

const VERSION = "v1";
const IV_BYTES = 12; // the standard size for GCM
const KEY_BYTES = 32; // 256 bits

// base64 of 12 bytes is 16 chars, of a 16-byte tag is 24 chars.
const PAYLOAD_PATTERN =
  /^v1:[A-Za-z0-9+/]{16}:[A-Za-z0-9+/]{22}==:[A-Za-z0-9+/]*={0,2}$/;

// Reads the key from the env. Throws a clear error if it is missing or wrong.
// Make a key with:
//   node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
export const loadKey = (env = process.env) => {
  const raw = env.DATA_ENCRYPTION_KEY;
  if (!raw || String(raw).trim() === "") {
    throw new Error("DATA_ENCRYPTION_KEY is missing. See server/.env.example.");
  }
  const key = Buffer.from(String(raw).trim(), "base64");
  if (key.length !== KEY_BYTES) {
    throw new Error(
      `DATA_ENCRYPTION_KEY must be ${KEY_BYTES} bytes in base64 (it is ${key.length}).`
    );
  }
  return key;
};

// The key is read once, on first use.
let cachedKey = null;
const defaultKey = () => (cachedKey ??= loadKey());

// True if the value looks like our saved form.
export const isEncrypted = (value) =>
  typeof value === "string" && PAYLOAD_PATTERN.test(value);

// Text in, saved form out. A new random IV every time,
// so the same text never gives the same result twice.
export const encrypt = (text, key = defaultKey()) => {
  if (typeof text !== "string") {
    throw new TypeError("encrypt() needs a string.");
  }
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString("base64"), tag.toString("base64"), data.toString("base64")].join(":");
};

// Saved form in, text out. Throws if the value was changed,
// or was made with a different key.
export const decrypt = (payload, key = defaultKey()) => {
  if (!isEncrypted(payload)) {
    throw new Error("Not an encrypted value.");
  }
  const [, ivB64, tagB64, dataB64] = payload.split(":");
  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64")
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64"));
  try {
    return Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    // Do not pass on the crypto library's message. It adds nothing useful.
    throw new Error("Could not decrypt: the value was changed or the key is wrong.");
  }
};

// Any JSON value (text, number, list, object) in, saved form out.
// Lists like plan goals are stored this way.
export const encryptValue = (value, key = defaultKey()) =>
  encrypt(JSON.stringify(value), key);

// Saved form in, the original JSON value out.
export const decryptValue = (payload, key = defaultKey()) =>
  JSON.parse(decrypt(payload, key));
