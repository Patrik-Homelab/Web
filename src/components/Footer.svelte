<script lang="ts">
  import { getState } from '$/lib/state.svelte';

  const _state = getState();
  const lang = $derived(_state.selectedLang || 'cs');

  const footerLinks = $derived([
    { name: _state.lang.navigation.home, href: `/${lang}` },
    { name: _state.lang.navigation.about, href: `/${lang}/about` },
    { name: _state.lang.navigation.projects, href: `/${lang}/projects` },
    { name: _state.lang.navigation.gallery, href: `/${lang}/gallery` },
    { name: _state.lang.gallery.skyMapTitle, href: `/${lang}/gallery/sky-map` },
    { name: _state.lang.navigation.live, href: `/${lang}/live-photo` },
    { name: _state.lang.navigation.movies, href: `/${lang}/movies` },
    { name: _state.lang.navigation.contact, href: `/${lang}/contact` }
  ]);
</script>

<footer class="border-t border-white/5 px-4 py-6 text-center text-sm text-slate-400">
  <nav
    aria-label="Footer navigation"
    class="mx-auto mb-3 flex max-w-4xl flex-wrap items-center justify-center gap-x-5 gap-y-2"
  >
    {#each footerLinks as item (item.href)}
      <a
        href={item.href}
        class="text-text-muted hover:text-primary transition-colors duration-200"
      >
        {item.name}
      </a>
    {/each}
  </nav>
  <div>
    <span class="font-ephesis text-base font-bold">Patrik Mintěl</span> &copy; {new Date().getFullYear()}
  </div>
</footer>
