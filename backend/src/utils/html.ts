// Escapes a value for use inside HTML email templates, both as element text and
// inside a quoted attribute. Anything that came from the database (names,
// course titles) or a user must go through this before it is interpolated into
// email HTML, otherwise a name such as "<img src=x onerror=...>" is injected
// into the message.
const ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (ch) => ENTITIES[ch]);
