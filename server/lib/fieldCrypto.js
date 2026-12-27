// Encrypts marked fields on save and decrypts them on read (design 7.3).
// It plugs into Prisma as a client extension, so controllers do not
// have to think about it.
//
// How it works:
//   Save: for create / update / upsert / createMany / updateMany, the
//         marked fields in "data" are turned into "v1:..." text.
//   Read: every result is walked. A marked field name that holds a
//         "v1:..." value is decrypted, also inside included relations.
//
// Rules (on purpose, to keep it simple and safe):
//   - No nested writes (a create or update inside another model's data).
//     They would skip the encryption. Write each record through its own
//     model. Plain "connect" is still fine.
//   - Give an encrypted field its plain value. Not Prisma's { set: x } form.
//   - You cannot search ("where") on an encrypted field. The same text
//     encrypts differently every time.

import { encryptValue, decryptValue, isEncrypted } from "./crypto.js";

// Which fields are encrypted, per model. Later tasks add to this list.
// The column must be text (String in schema.prisma).
export const ENCRYPTED_FIELDS = {
  Assessment: ["phq9Answers", "gad7Answers"],
  ChatMessage: ["text"],
  SessionAnalysis: ["summary", "riskReasons", "planDraft", "reviewSummary"],
  TreatmentPlan: ["goals", "careSteps", "warningSigns"],
  PlanTask: ["text"],
  CheckIn: ["note"],
};

// Operations that save data, and where their data sits in "args".
const WRITE_OPERATIONS = {
  create: ["data"],
  update: ["data"],
  updateMany: ["data"],
  updateManyAndReturn: ["data"],
  createMany: ["data"],
  createManyAndReturn: ["data"],
  upsert: ["create", "update"],
};

// Prisma's words for a write inside another model's data.
const NESTED_WRITE_KEYS = [
  "create",
  "createMany",
  "connectOrCreate",
  "upsert",
  "update",
  "updateMany",
  "set",
];

// Only {...} objects. Dates, Buffers and Prisma's own value types are left alone.
const isPlainObject = (value) => {
  if (value === null || typeof value !== "object") return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

// Encrypts the marked fields of one data object. Returns a new object.
// Throws on a nested write.
export const encryptData = (model, data, fieldsByModel, encryptFn) => {
  const encrypted = new Set(fieldsByModel[model] ?? []);
  const out = {};
  for (const [key, value] of Object.entries(data)) {
    if (encrypted.has(key)) {
      out[key] = value === undefined || value === null ? value : encryptFn(value);
      continue;
    }
    if (isPlainObject(value) && NESTED_WRITE_KEYS.some((k) => k in value)) {
      throw new Error(
        `Nested write on ${model}.${key} is not allowed while field ` +
          "encryption is on. Write that record through its own model."
      );
    }
    out[key] = value;
  }
  return out;
};

// Encrypts the data of one Prisma operation's arguments.
// Does nothing when no field is marked anywhere.
export const encryptArgs = (model, operation, args, fieldsByModel, encryptFn) => {
  const keys = WRITE_OPERATIONS[operation];
  if (!keys || !args || Object.keys(fieldsByModel).length === 0) return args;
  const out = { ...args };
  for (const key of keys) {
    if (!out[key]) continue;
    out[key] = Array.isArray(out[key])
      ? out[key].map((d) => encryptData(model, d, fieldsByModel, encryptFn))
      : encryptData(model, out[key], fieldsByModel, encryptFn);
  }
  return out;
};

// Walks a result (object, list, nested relations) and decrypts every
// marked field that holds an encrypted value.
export const decryptResult = (result, fieldNames, decryptFn) => {
  if (Array.isArray(result)) {
    return result.map((r) => decryptResult(r, fieldNames, decryptFn));
  }
  if (!isPlainObject(result)) return result;
  const out = {};
  for (const [key, value] of Object.entries(result)) {
    if (fieldNames.has(key) && isEncrypted(value)) {
      out[key] = decryptFn(value);
    } else if (Array.isArray(value) || isPlainObject(value)) {
      out[key] = decryptResult(value, fieldNames, decryptFn);
    } else {
      out[key] = value;
    }
  }
  return out;
};

// The Prisma client extension. Use it as: prisma.$extends(fieldEncryption())
export const fieldEncryption = (
  fieldsByModel = ENCRYPTED_FIELDS,
  encryptFn = encryptValue,
  decryptFn = decryptValue
) => {
  const fieldNames = new Set(Object.values(fieldsByModel).flat());
  return {
    name: "fieldEncryption",
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const safeArgs = encryptArgs(model, operation, args, fieldsByModel, encryptFn);
          const result = await query(safeArgs);
          return fieldNames.size > 0
            ? decryptResult(result, fieldNames, decryptFn)
            : result;
        },
      },
    },
  };
};
