<script lang="ts">
  import H1 from '$/components/headers/H1.svelte';
  import H2 from '$/components/headers/H2.svelte';
  import Icon from '$/components/utility/Icon.svelte';
  import Image from '$/components/utility/Image.svelte';
  import { formatDate, formatExposure } from '$/lib/functions';
  import { getState } from '$/lib/state.svelte';
  import type { PageProps } from './$types';

  const { data }: PageProps = $props();
  const _state = getState();
  const _lang = $derived(_state.lang.gallery);
  const _langDynamic = $derived(data.dynamicTranslations);
  const formattedTotalLight = $derived(formatExposure(data.totalLightSeconds));
</script>

<section
  class="mx-auto flex h-full w-full max-w-7xl flex-1 flex-col gap-6 px-4 pt-6 pb-10 md:pt-10"
>
  <a
    href="/{_state.selectedLang}/gallery"
    class="text-text-muted hover:text-primary flex w-max items-center gap-1 text-sm font-bold transition-colors duration-200"
  >
    <Icon name="bi-arrow-left" />
    <span>{_lang.back}</span>
  </a>

  <div class="flex flex-col items-center gap-4 text-center">
    <H1 class="mx-auto text-center">{data.objectName}</H1>

    <div
      class="text-text-muted flex flex-wrap items-center justify-center gap-4 rounded-xl border border-white/5 bg-slate-950/40 px-5 py-3 text-sm font-semibold backdrop-blur-md md:text-base"
    >
      <div class="flex items-center gap-1.5">
        <Icon name="bi-images" class="text-primary text-sm" />
        <span class="text-text-strong font-mono font-bold">{data.posts.length}</span>
      </div>
      {#if formattedTotalLight}
        <div class="flex items-center gap-1.5">
          <Icon name="bi-hourglass-split" class="text-primary text-sm" />
          <span>{_lang.totalExposure}:</span>
          <span class="text-primary-text font-mono font-bold">{formattedTotalLight}</span>
        </div>
      {/if}
    </div>

    {#if data.uniqueEquipment.length > 0}
      <div class="flex max-w-3xl flex-wrap items-center justify-center gap-2">
        {#each data.uniqueEquipment as eqName (eqName)}
          <span
            class="text-text-muted rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold md:text-sm"
          >
            {eqName}
          </span>
        {/each}
      </div>
    {/if}
  </div>

  <div class="flex flex-wrap justify-center gap-6 p-2 md:p-4">
    {#each data.posts as post (post.id)}
      {@const lightExposure = formatExposure(post.lightSeconds)}
      <a
        href="/{_state.selectedLang}/gallery/{post.id}"
        class="group hover:border-primary/30 flex aspect-[4/5] w-full flex-col overflow-hidden rounded-2xl border border-white/5 bg-slate-950/40 shadow-xl backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:scale-[1.02] hover:shadow-[0_15px_30px_rgba(0,0,0,0.5),_0_0_20px_rgba(var(--color-primary-500),0.1)] sm:w-[calc(50%_-_0.5rem)] lg:w-md xl:w-lg"
      >
        <div class="relative h-1/2 flex-1/2 overflow-hidden">
          {#if post.images[0]}
            <Image
              class="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
              name={post.images[0].name}
              alt={(_langDynamic[post.images[0].alt_text] || '').trim() ||
                `${data.objectName} – ${_langDynamic[post.title] || ''}`}
            />
          {:else}
            <div
              class="text-text-muted flex h-full w-full items-center justify-center bg-slate-900"
            >
              <Icon name="bi-image" class="text-3xl opacity-40" />
            </div>
          {/if}
          {#if lightExposure}
            <div class="absolute top-4 right-4">
              <div
                class="text-text-strong flex items-center gap-1 rounded-full border border-white/10 bg-slate-950/75 px-2.5 py-1 text-xs font-bold shadow-lg backdrop-blur-md"
              >
                <Icon name="bi-clock" class="text-primary text-[10px]" />
                <span>{lightExposure}</span>
              </div>
            </div>
          {/if}
        </div>

        <div class="flex flex-1/2 flex-col gap-3 p-5">
          <H2
            class="group-hover:text-primary truncate font-bold transition-colors duration-200"
          >
            {_langDynamic[post.title]}
          </H2>

          {#if (_langDynamic[post.description] || '').trim()}
            <p class="text-text-muted line-clamp-2 text-lg leading-relaxed">
              {_langDynamic[post.description]}
            </p>
          {/if}

          <div class="flex w-full flex-wrap gap-1.5 py-1">
            {#each post.equipment.slice(0, 3) as equipment (equipment.id)}
              <div
                class="text-text-muted rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-sm font-semibold"
              >
                {equipment.name}
              </div>
            {/each}
            {#if post.equipment.length > 3}
              <div
                class="text-text-muted rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-sm font-semibold"
              >
                +{post.equipment.length - 3}
                {_lang.more}
              </div>
            {/if}
          </div>

          <div
            class="text-text-muted mt-auto flex items-center justify-between border-t border-white/5 pt-3 text-sm"
          >
            <div>
              <Icon name="bi-calendar" class="mr-1" />
              {formatDate(post.created_at, false)}
            </div>
            <div
              class="group-hover:text-primary flex items-center gap-1 font-bold transition-colors duration-200"
            >
              <span>{_lang.readMore}</span>
              <Icon
                name="bi-arrow-right"
                class="transition-transform duration-200 group-hover:translate-x-1"
              />
            </div>
          </div>
        </div>
      </a>
    {/each}
  </div>
</section>
