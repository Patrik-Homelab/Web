<script lang="ts">
  import { page } from '$app/state';
  import {
    CANONICAL_ORIGIN,
    buildCanonicalUrl,
    escapeJsonLd,
    toCanonicalAssetUrl,
    type PageMeta
  } from '$/lib/seo';
  import { getState } from '$/lib/state.svelte';

  const _state = getState();

  const meta = $derived((page.data.meta ?? _state.meta) as PageMeta | undefined);
  const selectedLang = $derived(_state.selectedLang || 'cs');
  const isCs = $derived(selectedLang === 'cs');

  const title = $derived.by(() => {
    if (meta?.fullTitle) {
      return meta.fullTitle;
    }
    if (meta?.title) {
      return `${meta.title} | Patrik Mintěl`;
    }
    const navKey = _state.path?.slice(1) as keyof typeof _state.lang.navigation;
    const navName = _state.lang?.navigation?.[navKey];
    if (navName) {
      return `${navName} | Patrik Mintěl`;
    }
    if (!_state.path || _state.path === '' || _state.path === '/') {
      return isCs
        ? 'Patrik Mintěl | Web Developer & Astrofotograf'
        : 'Patrik Mintěl | Web Developer & Astrophotographer';
    }
    return 'Patrik Mintěl';
  });

  const description = $derived(meta?.description ?? _state.lang?.default_desc ?? '');
  const robots = $derived(meta?.robots ?? 'index, follow');
  const keywords = $derived(
    meta?.keywords && meta.keywords.length > 0
      ? Array.from(new Set(meta.keywords.filter(Boolean))).join(', ')
      : ''
  );

  const currentPathWithoutLang = $derived(_state.path || '/');
  const canonicalUrl = $derived(buildCanonicalUrl(selectedLang, currentPathWithoutLang));
  const csUrl = $derived(buildCanonicalUrl('cs', currentPathWithoutLang));
  const enUrl = $derived(buildCanonicalUrl('en', currentPathWithoutLang));

  const imageUrl = $derived(
    meta?.image ? toCanonicalAssetUrl(meta.image) : `${CANONICAL_ORIGIN}/images/PFP.jpg`
  );
  const imageAlt = $derived(meta?.imageAlt || title);
  const pageType = $derived(meta?.type ?? 'website');

  const siteNavItems = $derived([
    {
      name: _state.lang?.navigation?.gallery || (isCs ? 'Galerie' : 'Gallery'),
      url: buildCanonicalUrl(selectedLang, '/gallery')
    },
    {
      name: _state.lang?.navigation?.about || (isCs ? 'O mně' : 'About Me'),
      url: buildCanonicalUrl(selectedLang, '/about')
    },
    {
      name: _state.lang?.navigation?.projects || (isCs ? 'Projekty' : 'Projects'),
      url: buildCanonicalUrl(selectedLang, '/projects')
    },
    {
      name: _state.lang?.gallery?.skyMapTitle || (isCs ? 'Mapa oblohy' : 'Sky Map'),
      url: buildCanonicalUrl(selectedLang, '/gallery/sky-map')
    },
    {
      name: _state.lang?.navigation?.live || (isCs ? 'Astro okénko' : 'Astro Window'),
      url: buildCanonicalUrl(selectedLang, '/live-photo')
    },
    {
      name: _state.lang?.navigation?.movies || (isCs ? 'Filmy' : 'Movies'),
      url: buildCanonicalUrl(selectedLang, '/movies')
    },
    {
      name: _state.lang?.navigation?.contact || (isCs ? 'Kontakt' : 'Contact'),
      url: buildCanonicalUrl(selectedLang, '/contact')
    }
  ]);

  const structuredData = $derived.by(() => {
    const graph: Record<string, unknown>[] = [
      {
        '@type': 'WebSite',
        '@id': `${CANONICAL_ORIGIN}/#website`,
        url: CANONICAL_ORIGIN,
        name: 'Patrik Mintěl',
        alternateName: ['patrik.mintel.cz', 'patrick115'],
        description: _state.lang?.default_desc || '',
        inLanguage: ['cs-CZ', 'en-US'],
        publisher: {
          '@id': `${CANONICAL_ORIGIN}/#person`
        }
      },
      {
        '@type': 'Person',
        '@id': `${CANONICAL_ORIGIN}/#person`,
        name: 'Patrik Mintěl',
        alternateName: 'patrick115',
        url: CANONICAL_ORIGIN,
        image: `${CANONICAL_ORIGIN}/images/PFP.jpg`,
        jobTitle: isCs
          ? 'Vývojář webových aplikací & Astrofotograf'
          : 'Software Developer & Astrophotographer',
        sameAs: [
          'https://github.com/patrick11514',
          'https://astrobin.com/users/patrick115'
        ]
      },
      {
        '@type': 'ItemList',
        '@id': `${CANONICAL_ORIGIN}/#navigation`,
        name: isCs ? 'Hlavní navigace' : 'Main Navigation',
        itemListElement: siteNavItems.map((item, idx) => ({
          '@type': 'SiteNavigationElement',
          position: idx + 1,
          name: item.name,
          url: item.url
        }))
      }
    ];

    if (meta?.breadcrumbs && meta.breadcrumbs.length > 0) {
      graph.push({
        '@type': 'BreadcrumbList',
        '@id': `${canonicalUrl}#breadcrumb`,
        itemListElement: meta.breadcrumbs.map((crumb, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: crumb.name,
          item: buildCanonicalUrl(selectedLang, crumb.path)
        }))
      });
    }

    if (meta?.structuredData && meta.structuredData.length > 0) {
      graph.push(...meta.structuredData);
    }

    return escapeJsonLd(
      JSON.stringify({
        '@context': 'https://schema.org',
        '@graph': graph
      })
    );
  });

  const jsonLdScript = $derived(
    `<script type="application/ld+json">${structuredData}</` + `script>`
  );
</script>

<svelte:head>
  <title>{title}</title>
  <meta name="description" content={description} />
  <meta name="robots" content={robots} />
  {#if keywords}
    <meta name="keywords" content={keywords} />
  {/if}
  <link rel="canonical" href={canonicalUrl} />

  <!-- Hreflang alternates -->
  <link rel="alternate" hreflang="cs" href={csUrl} />
  <link rel="alternate" hreflang="en" href={enUrl} />
  <link rel="alternate" hreflang="x-default" href={csUrl} />

  <!-- Open Graph -->
  <meta property="og:type" content={pageType} />
  <meta property="og:site_name" content="Patrik Mintěl" />
  <meta property="og:title" content={title} />
  <meta property="og:description" content={description} />
  <meta property="og:url" content={canonicalUrl} />
  <meta property="og:image" content={imageUrl} />
  <meta property="og:image:alt" content={imageAlt} />
  <meta property="og:locale" content={isCs ? 'cs_CZ' : 'en_US'} />
  <meta property="og:locale:alternate" content={isCs ? 'en_US' : 'cs_CZ'} />
  {#if meta?.publishedTime}
    <meta property="article:published_time" content={meta.publishedTime} />
  {/if}
  {#if meta?.modifiedTime}
    <meta property="article:modified_time" content={meta.modifiedTime} />
  {/if}
  {#if meta?.tags && meta.tags.length > 0}
    {#each meta.tags as tag (tag)}
      <meta property="article:tag" content={tag} />
    {/each}
  {/if}

  <!-- Twitter Cards -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content={title} />
  <meta name="twitter:description" content={description} />
  <meta name="twitter:image" content={imageUrl} />
  <meta name="twitter:image:alt" content={imageAlt} />

  <!-- Schema.org Structured Data -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html jsonLdScript}
</svelte:head>
