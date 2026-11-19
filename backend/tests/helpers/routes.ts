import type { Router } from 'express';
import app, { MOUNTS } from '../../src/app';

// Lists every route the app really serves, read from the Express routers (not from a hand
// written list), so a new route cannot be added without the authorisation matrix noticing.

export interface RouteInfo {
  /** "GET /api/courses/:id" */
  key: string;
  method: string;
  path: string;
  /** Names of the handlers on the route, in order (authenticate, authorizeRoles, ...). */
  handlers: string[];
}

type Layer = {
  route?: { path: string | string[]; methods: Record<string, boolean>; stack: { name: string; handle: { name?: string } }[] };
  name: string;
  handle: { stack?: Layer[] };
};

const walk = (stack: Layer[], prefix: string, out: RouteInfo[], skipRouters = false) => {
  for (const layer of stack) {
    if (layer.route) {
      const paths = Array.isArray(layer.route.path) ? layer.route.path : [layer.route.path];
      for (const p of paths) {
        const full = `${prefix}${p === '/' ? '' : p}` || '/';
        for (const method of Object.keys(layer.route.methods).filter((m) => layer.route!.methods[m])) {
          out.push({
            key: `${method.toUpperCase()} ${full}`,
            method: method.toUpperCase(),
            path: full,
            handlers: layer.route.stack.map((s) => s.name || s.handle?.name || 'anonymous'),
          });
        }
      }
    } else if (layer.name === 'router' && layer.handle.stack && !skipRouters) {
      throw new Error('A router nested inside a router is not expected here; extend tests/helpers/routes.ts to walk it.');
    }
  }
};

export const listRoutes = (): RouteInfo[] => {
  const out: RouteInfo[] = [];
  for (const { prefix, router } of MOUNTS) walk((router as unknown as { stack: Layer[] }).stack, prefix, out);

  // Routes registered directly on the app (health check, the Stripe webhook).
  const appStack = ((app as unknown as { router: { stack: Layer[] } }).router.stack) as Layer[];
  // (mounted routers show up here too; they are already covered through MOUNTS)
  walk(appStack, '', out, true);

  const seen = new Set<string>();
  for (const r of out) {
    if (seen.has(r.key)) throw new Error(`Duplicate route ${r.key}`);
    seen.add(r.key);
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
};
