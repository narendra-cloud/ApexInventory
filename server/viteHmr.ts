import type http from 'node:http';
import type { ServerOptions } from 'vite';

export function shouldDisableViteHmr(
  env: Record<string, string | undefined> = process.env
): boolean {
  return env.DISABLE_HMR === 'true' || Boolean(env.K_SERVICE);
}

export function buildViteServerOptions(params: {
  port: number;
  httpServer: http.Server;
  env?: Record<string, string | undefined>;
}): ServerOptions {
  const hmrDisabled = shouldDisableViteHmr(params.env);
  if (hmrDisabled) {
    return {
      middlewareMode: true,
      port: params.port,
      hmr: false,
      ws: false,
    };
  }

  return {
    middlewareMode: true,
    port: params.port,
    hmr: true,
    ws: { server: params.httpServer },
  };
}

/**
 * Replacement for Vite's /@vite/client when HMR is disabled.
 * Vite 8 still injects /@vite/client in middlewareMode even when hmr=false & ws=false,
 * which otherwise attempts a WebSocket connection on port 24678 and throws an unhandled
 * promise rejection. This shim preserves CSS injection and module helpers with zero WebSockets.
 */
export const NO_HMR_VITE_CLIENT_SHIM = `
export class ErrorOverlay {
  constructor(err) {
    if (typeof console !== 'undefined') {
      console.error('[vite] runtime error:', err);
    }
  }
  close() {}
}

export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    decline: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}

export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const { search, hash } = new URL(url, 'http://vite.dev');
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search.slice(1) : ''}\${hash || ''}\`;
}

const sheetsMap = new Map();
const linkSheetsMap = new Map();

if (typeof document !== 'undefined') {
  document.querySelectorAll('style[data-vite-dev-id]').forEach((el) => {
    sheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
  document.querySelectorAll('link[rel="stylesheet"][data-vite-dev-id]').forEach((el) => {
    linkSheetsMap.set(el.getAttribute('data-vite-dev-id'), el);
  });
}

let lastInsertedStyle;

export function updateStyle(id, content) {
  if (typeof document === 'undefined' || linkSheetsMap.has(id)) return;
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => {
        lastInsertedStyle = undefined;
      }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement('afterend', style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  if (typeof document === 'undefined') return;
  if (linkSheetsMap.has(id)) {
    document
      .querySelectorAll(\`link[rel="stylesheet"][data-vite-dev-id="\${CSS.escape(id)}"]\`)
      .forEach((el) => el.remove());
    linkSheetsMap.delete(id);
  }
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
`;
