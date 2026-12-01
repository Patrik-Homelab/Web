import type { Handle } from '@sveltejs/kit';
import { CANONICAL_ORIGIN } from './lib/seo';
import { getClientIp } from './lib/server/network';
import { logVisitor } from './lib/server/visitorLogger';

const LEGACY_HOSTS = new Set(['patrick115.eu', 'www.patrick115.eu']);

export const handle = (async ({ event, resolve }) => {
  const host = event.url.hostname.toLowerCase();
  if (LEGACY_HOSTS.has(host)) {
    const target = `${CANONICAL_ORIGIN}${event.url.pathname}${event.url.search}`;
    return new Response(null, {
      status: 301,
      headers: {
        Location: target
      }
    });
  }

  const response = await resolve(event, {
    transformPageChunk: ({ html }) => html.replace('%lang%', event.params.lang || 'cs')
  });
  const path = event.url.pathname;

  const disallowedPaths = ['/api'];
  const UA = event.request.headers.get('user-agent') || '';
  const isBot = /bot|crawl|spider|slurp/i.test(UA);

  if (
    !isBot &&
    response.status === 200 &&
    !event.locals.is404 &&
    !disallowedPaths.some((p) => path.startsWith(p))
  ) {
    logVisitor({
      ip: getClientIp(event.request, () => event.getClientAddress()),
      page: path,
      user_agent: UA
    });
  }

  if (event.locals.is404) {
    return new Response(response.body, {
      status: 404,
      statusText: 'Not Found',
      headers: response.headers
    });
  }

  return response;
}) satisfies Handle;
