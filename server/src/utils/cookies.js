/**
 * Minimal Cookie header parser for Socket.IO handshake authentication.
 * Avoids adding a separate cookie parsing dependency.
 */
export function parseCookieHeader(headerValue) {
  const cookies = Object.create(null);
  if (typeof headerValue !== "string" || !headerValue.trim()) {
    return cookies;
  }

  const pairs = headerValue.split(";");
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf("=");
    if (separatorIndex === -1) {
      continue;
    }

    const name = pair.slice(0, separatorIndex).trim();
    if (!name) {
      continue;
    }

    let value = pair.slice(separatorIndex + 1).trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1);
    }

    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }

  return cookies;
}
