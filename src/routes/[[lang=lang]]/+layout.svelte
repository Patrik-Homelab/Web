<script lang="ts">
  import '../../app.css';
  import '../../fonts.css';
  import 'bootstrap-icons/font/bootstrap-icons.css';

  import { API } from '$/lib/api';
  import type { LayoutProps } from './$types';
  import Navigation from '$/components/Navigation.svelte';
  import SEO from '$/components/utility/SEO.svelte';
  import StarfieldCanvas from '$/components/utility/StarfieldCanvas.svelte';
  import { page } from '$app/state';
  import { getState, setState } from '$/lib/state.svelte';
  import { getPath } from '$/lib/lang';
  import Footer from '$/components/Footer.svelte';
  import { onMount } from 'svelte';

  let { children, data }: LayoutProps = $props();

  const _state = getState();

  API.hydrateFromServer(data.api);

  setState({
    lang: data.lang,
    selectedLang: data.selectedLang,
    languages: data.languageList,
    path: getPath(page.url.pathname, Object.keys(data.languageList)),
    userState: data.userState,
    alterEgo: false
  });

  $effect(() => {
    setState({
      lang: data.lang,
      selectedLang: data.selectedLang,
      path: getPath(page.url.pathname, Object.keys(data.languageList)),
      userState: data.userState
    });
  });

  $effect(() => {
    const isAlterEgo = Boolean(_state.alterEgo);
    if (isAlterEgo) {
      document.documentElement.dataset.theme = 'alter-ego';
    } else {
      delete document.documentElement.dataset.theme;
    }

    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      themeColorMeta.setAttribute('content', isAlterEgo ? '#e843b5' : '#ff7e5b');
    }
  });

  onMount(() => {
    const TRIGGERS = ['pink', 'purple'] as const;
    const MAX_LEN = Math.max(...TRIGGERS.map((word) => word.length));
    let buffer = '';
    let resetTimer: ReturnType<typeof setTimeout> | null = null;

    const isEditableElement = (el: EventTarget | null): boolean => {
      if (!(el instanceof HTMLElement)) return false;
      const tag = el.tagName;
      return (
        tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
      );
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key.length !== 1) return;
      if (isEditableElement(event.target) || isEditableElement(document.activeElement)) {
        return;
      }

      buffer = (buffer + event.key.toLowerCase()).slice(-MAX_LEN);

      if (resetTimer) {
        clearTimeout(resetTimer);
      }
      resetTimer = setTimeout(() => {
        buffer = '';
        resetTimer = null;
      }, 2000);

      if (TRIGGERS.some((word) => buffer.endsWith(word))) {
        buffer = '';
        if (resetTimer) {
          clearTimeout(resetTimer);
          resetTimer = null;
        }
        setState({ alterEgo: !_state.alterEgo });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      if (resetTimer) {
        clearTimeout(resetTimer);
      }
      delete document.documentElement.dataset.theme;
    };
  });
</script>

<SEO />

<StarfieldCanvas />

<section
  class={[
    'text-text font-ubuntu flex h-full min-h-screen w-full flex-col overflow-x-clip bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] text-lg transition-colors duration-500 lg:text-xl',
    _state.alterEgo
      ? 'from-fuchsia-950/35 via-purple-950/50 to-[#090312]'
      : 'from-slate-900/30 via-slate-950 to-black'
  ].join(' ')}
>
  <Navigation />

  <main class="flex flex-1 flex-col pt-24 pb-8 md:pt-28">
    {@render children()}
  </main>

  <Footer />
</section>
