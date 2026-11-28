// In-memory session token store to keep credentials out of Web Storage.
// Cross-reload persistence is handled by the HttpOnly, Secure, SameSite=None session cookie.

let inMemoryAuthToken: string | null = null;

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token && token.trim().length > 0 ? token.trim() : null;
}
