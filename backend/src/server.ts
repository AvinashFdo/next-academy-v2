// Load .env before anything else. This must stay the very first import: imports run in
// order, and modules such as utils/prisma read process.env (DATABASE_URL) the moment
// they are first imported, so a later dotenv.config() call is too late for them.
import 'dotenv/config';
import app from './app';
import { resumePendingRenders } from './services/certificateRender.service';
import { checkEmailConfig } from './utils/email';

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`Backend running on port ${PORT} in ${process.env.NODE_ENV} mode`);
});

// Certificates issued but not yet rendered (e.g. the server restarted mid-queue).
setTimeout(() => void resumePendingRenders(), 5000).unref();

// Google sign-in needs both halves of the OAuth client.
if (process.env.GOOGLE_CLIENT_ID && !process.env.GOOGLE_CLIENT_SECRET) {
  console.warn('[google] GOOGLE_CLIENT_ID is set but GOOGLE_CLIENT_SECRET is not: Google sign-in will answer 503 until it is.');
}

// Email settings: in production a missing one stops the server; in development
// this only warns and tests the SMTP connection.
checkEmailConfig().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

export default app;
