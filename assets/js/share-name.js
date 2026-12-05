/**
 * Optional display names for shared result links.
 *
 * A name is UTF-8 encoded, Base64URL encoded, and appended as `name` on a
 * results URL or `an` / `bn` on a comparison URL. This is encoding, not
 * encryption: the name is readable by anyone with the link.
 */

export const MAX_SHARE_NAME_LENGTH = 50;

export function normalizeShareName(value) {
  const normalized = String(value ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return Array.from(normalized).slice(0, MAX_SHARE_NAME_LENGTH).join("");
}

export function encodeShareName(value) {
  const name = normalizeShareName(value);
  if (!name) return "";

  const bytes = new TextEncoder().encode(name);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export function decodeShareName(value) {
  if (typeof value !== "string" || value.trim() === "") return "";
  const trimmed = value.trim();
  if (!/^[A-Za-z0-9_-]+$/.test(trimmed)) return "";

  const normalized = trimmed.replace(/-/g, "+").replace(/_/g, "/");
  if (normalized.length % 4 === 1) return "";
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);

  let binary;
  try {
    binary = atob(padded);
  } catch {
    return "";
  }

  try {
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return normalizeShareName(
      new TextDecoder("utf-8", { fatal: true }).decode(bytes),
    );
  } catch {
    return "";
  }
}

/**
 * Add, replace, or remove the `name` parameter on a URL.
 *
 * @param {string|URL} baseUrl
 * @param {string} name
 * @returns {string}
 */
export function appendShareName(baseUrl, name) {
  const url = new URL(baseUrl);
  const encoded = encodeShareName(name);
  if (encoded) {
    url.searchParams.set("name", encoded);
  } else {
    url.searchParams.delete("name");
  }
  return url.toString();
}
