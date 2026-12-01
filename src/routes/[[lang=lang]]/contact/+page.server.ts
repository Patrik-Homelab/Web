import type { PageServerLoad } from './$types';

export const load = (async ({ parent }) => {
  const data = await parent();
  const isCs = data.selectedLang === 'cs';

  return {
    meta: {
      title: data.lang.navigation.contact,
      description: isCs
        ? 'Kontaktuj mě – Discord, GitHub, e-mail a sociální sítě.'
        : 'Contact me - Discord, GitHub, email, and social networks.',
      breadcrumbs: [
        { name: data.lang.navigation.home, path: '/' },
        { name: data.lang.navigation.contact, path: '/contact' }
      ]
    }
  };
}) satisfies PageServerLoad;
