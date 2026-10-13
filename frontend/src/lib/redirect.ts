// Post-login / post-register redirect targets come from the `?redirect=` query
// string, so they are untrusted input. Only same-site relative paths are
// accepted: it must start with a single "/" — "//evil.com" and "/\evil.com"
// are rejected because browsers treat both as protocol-relative URLs to
// another origin — and it must still resolve to our own origin.

export const safeRedirectPath = (value: string | null | undefined): string | null => {
  if (!value || typeof value !== 'string') return null;
  if (!value.startsWith('/')) return null;
  if (value.startsWith('//') || value.startsWith('/\\')) return null;
  // No backslashes or control characters anywhere (some browsers normalise "\" to "/").
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return null;

  try {
    const parsed = new URL(value, 'http://localhost.invalid');
    if (parsed.origin !== 'http://localhost.invalid') return null;
  } catch {
    return null;
  }
  return value;
};

// Reads ?redirect= from the current URL and returns it only if it is safe.
export const getSafeRedirectFromLocation = (): string | null => {
  if (typeof window === 'undefined') return null;
  return safeRedirectPath(new URLSearchParams(window.location.search).get('redirect'));
};

// Appends a (validated) redirect to an auth-page link so it survives hopping
// between "Sign in" and "Create an account".
export const withRedirect = (path: string, redirect: string | null): string =>
  redirect ? `${path}?redirect=${encodeURIComponent(redirect)}` : path;
