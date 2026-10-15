// Formatting helpers for email copy. Dates are shown in UK time (Europe/London,
// BST or GMT) as "d MMM yyyy" and "d MMM yyyy, HH:mm BST"; money is USD.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const parts = (date: Date, withTime: boolean) => {
  const fmt = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    ...(withTime ? { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' as const, timeZoneName: 'short' as const } : {}),
  });
  const get = (type: string) => fmt.formatToParts(date).find((p) => p.type === type)?.value ?? '';
  return { get };
};

/** 14 Oct 2026 */
export const formatDate = (date: Date): string => {
  const { get } = parts(date, false);
  return `${Number(get('day'))} ${MONTHS[Number(get('month')) - 1]} ${get('year')}`;
};

const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** 14 October 2026 (UK time) */
export const formatLongDate = (date: Date): string => {
  const { get } = parts(date, false);
  return `${Number(get('day'))} ${MONTHS_LONG[Number(get('month')) - 1]} ${get('year')}`;
};

/** 14 Oct 2026, 09:42 BST */
export const formatDateTime = (date: Date): string => {
  const { get } = parts(date, true);
  return `${Number(get('day'))} ${MONTHS[Number(get('month')) - 1]} ${get('year')}, ${get('hour')}:${get('minute')} ${get('timeZoneName')}`;
};

const usd = (currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency });

/** $149.00 (two decimals, as on receipts) */
export const formatMoney = (amount: number, currency = 'USD'): string => usd(currency).format(amount);

/** −$50.00 */
export const formatDiscount = (amount: number, currency = 'USD'): string => `−${usd(currency).format(amount)}`;

/** First word of a name, or "there" when there is none. */
export const firstNameOf = (name: string | null | undefined): string => name?.trim().split(/\s+/)[0] || 'there';

/**
 * s***@gmail.com: first character of the part before the @, three stars, then
 * the domain. Used so a notice sent to an OLD address never reveals the new one.
 */
export const maskEmail = (email: string): string => {
  const at = email.lastIndexOf('@');
  if (at < 1) return '***';
  return `${email[0]}***${email.slice(at)}`;
};

/** "Chrome on macOS" from a User-Agent header, or null when it is not recognisable. */
export const describeDevice = (userAgent: string | undefined | null): string | null => {
  if (!userAgent) return null;
  const browser =
    /Edg\//.test(userAgent) ? 'Edge'
    : /OPR\/|Opera/.test(userAgent) ? 'Opera'
    : /Firefox\//.test(userAgent) ? 'Firefox'
    : /Chrome\/|CriOS\//.test(userAgent) ? 'Chrome'
    : /Safari\//.test(userAgent) ? 'Safari'
    : null;
  const os =
    /Windows/.test(userAgent) ? 'Windows'
    : /iPhone|iPad|iPod/.test(userAgent) ? 'iOS'
    : /Android/.test(userAgent) ? 'Android'
    : /Mac OS X|Macintosh/.test(userAgent) ? 'macOS'
    : /Linux/.test(userAgent) ? 'Linux'
    : null;
  if (browser && os) return `${browser} on ${os}`;
  return browser ?? os;
};

/** "Visa", "Mastercard" from Stripe's lowercase brand ids. */
export const capitaliseBrand = (brand: string | null | undefined): string | null => {
  if (!brand) return null;
  const known: Record<string, string> = { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', discover: 'Discover', jcb: 'JCB', diners: 'Diners Club', unionpay: 'UnionPay' };
  return known[brand.toLowerCase()] ?? brand.charAt(0).toUpperCase() + brand.slice(1);
};
