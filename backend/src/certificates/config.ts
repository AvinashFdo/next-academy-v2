import path from 'path';
import { appUrl } from '../emails/config';

// Where the certificate renderer finds its local assets, who signs, and the
// address the QR code points at.

/** backend/assets (same relative position in src/ under ts-node and in dist/). */
export const ASSETS_DIR = path.resolve(__dirname, '../../assets');

/**
 * The signatory printed on every certificate. Placeholders until the real
 * person and signature are set: CERT_SIGNATORY_NAME, CERT_SIGNATORY_TITLE and
 * CERT_SIGNATURE_PATH (a transparent PNG >= 750 x 150 px, or an SVG).
 */
export const signatory = () => ({
  name: process.env.CERT_SIGNATORY_NAME || 'Dr Eleanor Hart',
  title: process.env.CERT_SIGNATORY_TITLE || 'Head of Learning, Altitude Learning Lab',
  signaturePath: process.env.CERT_SIGNATURE_PATH
    ? path.resolve(process.env.CERT_SIGNATURE_PATH)
    : path.join(ASSETS_DIR, 'certificate/signature.svg'),
});

/** The public page that checks a certificate; the QR code encodes it. */
export const verifyUrlFor = (certificateNumber: string): string =>
  `${appUrl()}/certificates/verify/${encodeURIComponent(certificateNumber)}`;

/** The same address as printed text, without the scheme. */
export const verifyUrlLabel = (certificateNumber: string): string => verifyUrlFor(certificateNumber).replace(/^https?:\/\//, '');
