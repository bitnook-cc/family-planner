const SETTINGS_PIN_KEY = "family-planner:settings-pin:v1";
const ITERATIONS = 180_000;

interface PinRecord {
  salt: string;
  hash: string;
  iterations: number;
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function base64ToBytes(value: string) {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function readPinRecord(): PinRecord | null {
  try {
    const value = window.localStorage.getItem(SETTINGS_PIN_KEY);
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<PinRecord>;
    if (
      typeof parsed.salt !== "string" ||
      typeof parsed.hash !== "string" ||
      typeof parsed.iterations !== "number"
    ) {
      return null;
    }
    return parsed as PinRecord;
  } catch {
    return null;
  }
}

async function derivePin(pin: string, salt: Uint8Array, iterations: number) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(pin),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: salt as BufferSource, iterations },
    material,
    256,
  );
  return bytesToBase64(new Uint8Array(bits));
}

export function hasSettingsPin() {
  return readPinRecord() !== null;
}

export async function saveSettingsPin(pin: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const record: PinRecord = {
    salt: bytesToBase64(salt),
    hash: await derivePin(pin, salt, ITERATIONS),
    iterations: ITERATIONS,
  };
  window.localStorage.setItem(SETTINGS_PIN_KEY, JSON.stringify(record));
}

export async function verifySettingsPin(pin: string) {
  const record = readPinRecord();
  if (!record) return true;
  const actual = await derivePin(pin, base64ToBytes(record.salt), record.iterations);
  if (actual.length !== record.hash.length) return false;
  let difference = 0;
  for (let index = 0; index < actual.length; index += 1) {
    difference |= actual.charCodeAt(index) ^ record.hash.charCodeAt(index);
  }
  return difference === 0;
}

export function removeSettingsPin() {
  window.localStorage.removeItem(SETTINGS_PIN_KEY);
}
