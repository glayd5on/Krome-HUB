/** The value of one cookie from the request, or null. */
export function readCookie(req, name) {
  for (const pair of String(req.headers.cookie ?? '').split(';')) {
    const separator = pair.indexOf('=');
    if (separator !== -1 && pair.slice(0, separator).trim() === name) return pair.slice(separator + 1).trim();
  }
  return null;
}
