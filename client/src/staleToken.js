// Pure half of api.js's stale-login handling, so it can be tested without Vite.
const STALE_TOKEN_ERRORS = ['Invalid or expired token', 'No token provided'];
const TOKEN_KEYS = {
  token: ['token', 'username', 'userId'],
  adminToken: ['adminToken', 'adminUsername'],
};
export function staleTokenKeys(storage, token, body) {
  if (!body || !STALE_TOKEN_ERRORS.includes(body.error)) return [];
  for (const [key, keys] of Object.entries(TOKEN_KEYS)) {
    if (storage.getItem(key) === token) return keys;
  }
  return [];
}
