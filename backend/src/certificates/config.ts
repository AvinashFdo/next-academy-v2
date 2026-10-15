import path from 'path';
import { appUrl } from '../emails/config';

// Where the certificate renderer finds its local assets, who signs, and the
// address the QR code points at.

/** backend/assets (same relative position in src/ under ts-node and in dist/). */
export const ASSETS_DIR = path.resolve(__dirname, '../../assets');

/**
 * The signatory block. Hidden unless CERT_SIGNATORY_NAME is set: no name means
 * no signature, name or title anywhere. CERT_SIGNATORY_TITLE and
 * CERT_SIGNATURE_PATH (a transparent PNG >= 750 x 150 px, or an SVG) are optional.
 */
export const signatory = (): { name: string; title: string; signaturePath: string | null } | null => {
  const name = (process.env.CERT_SIGNATORY_NAME || '').trim();
  if (!name) return null;
  return {
    name,
    title: (process.env.CERT_SIGNATORY_TITLE || '').trim(),
    signaturePath: process.env.CERT_SIGNATURE_PATH ? path.resolve(process.env.CERT_SIGNATURE_PATH) : null,
  };
};

/**
 * Optional awarding-body / endorsement slot (logo and/or short text, e.g.
 * "Endorsed by ..."). Hidden unless CERT_ENDORSEMENT_TEXT or
 * CERT_ENDORSEMENT_LOGO_PATH (PNG, SVG or JPEG) is set.
 */
export const endorsement = (): { text: string; logoPath: string | null } | null => {
  const text = (process.env.CERT_ENDORSEMENT_TEXT || '').trim();
  const logoPath = process.env.CERT_ENDORSEMENT_LOGO_PATH ? path.resolve(process.env.CERT_ENDORSEMENT_LOGO_PATH) : null;
  return text || logoPath ? { text, logoPath } : null;
};

/** The public page that checks a certificate; the QR code encodes it. */
export const verifyUrlFor = (certificateNumber: string): string =>
  `${appUrl()}/certificates/verify/${encodeURIComponent(certificateNumber)}`;

/** The same address as printed text, without the scheme. */
export const verifyUrlLabel = (certificateNumber: string): string => verifyUrlFor(certificateNumber).replace(/^https?:\/\//, '');
