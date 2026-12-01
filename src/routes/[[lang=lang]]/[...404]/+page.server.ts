import type { PageServerLoad } from './$types';

export const load = (async ({ locals }) => {
  locals.is404 = true;
  return {
    meta: {
      title: '404',
      robots: 'noindex, nofollow'
    }
  };
}) satisfies PageServerLoad;
