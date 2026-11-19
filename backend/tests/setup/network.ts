import net from 'node:net';

// No network in the suite. Every outgoing connection passes through Socket.connect (fetch,
// http, https, the Stripe SDK and nodemailer all do), so one patch there covers them. Only
// the machine itself (supertest) and the test database are allowed.

const LOCAL = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0']);

export class NetworkBlocked extends Error {
  constructor(host: string) {
    super(`Network blocked in tests: attempted to connect to "${host}". Stub it instead.`);
    this.name = 'NetworkBlocked';
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
export const installNetworkGuard = (allowedHosts: string[]) => {
  const allowed = new Set([...LOCAL, ...allowedHosts.map((h) => h.toLowerCase())]);
  const original = net.Socket.prototype.connect as (...a: any[]) => any;

  (net.Socket.prototype as any).connect = function patched(this: net.Socket, ...args: any[]) {
    // net.createConnection (used by http) passes an already normalised [options, cb] array.
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const second = Array.isArray(args[0]) ? args[0][1] : args[1];
    let host: string | undefined;
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      if (first.path) return original.apply(this, args); // unix socket
      host = first.host ?? 'localhost';
    } else if (typeof first === 'number' || (typeof first === 'string' && /^\d+$/.test(first))) {
      host = typeof second === 'string' ? second : 'localhost';
    } else {
      return original.apply(this, args); // a socket path
    }
    if (host !== undefined && !allowed.has(host.toLowerCase())) {
      const err = new NetworkBlocked(host);
      process.nextTick(() => this.destroy(err));
      return this;
    }
    return original.apply(this, args);
  };

  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const host = new URL(url, 'http://localhost').hostname;
    if (!allowed.has(host.toLowerCase())) throw new NetworkBlocked(host);
    return realFetch(input, init);
  }) as typeof fetch;
};
