import { formatExposure } from '$/lib/functions';
import { CANONICAL_ORIGIN, buildCanonicalUrl } from '$/lib/seo';
import { gatherTranslations, redirect } from '$/lib/server/functions';
import { conn } from '$/lib/server/variables';
import type { PageServerLoad } from './$types';

export const load = (async ({ params, parent }) => {
  const parentData = await parent();
  const isCs = parentData.selectedLang === 'cs';

  const object = await conn
    .selectFrom('astronomical_object')
    .selectAll()
    .where('id', '=', params.id)
    .executeTakeFirst();

  if (!object) {
    return redirect(302, '/gallery', params.lang);
  }

  const links = await conn
    .selectFrom('article_object')
    .select('article_id')
    .where('object_id', '=', object.id)
    .execute();

  const articleIds = links.map((l) => l.article_id);

  const posts =
    articleIds.length > 0
      ? await conn
          .selectFrom('article')
          .select(['id', 'title', 'description', 'created_at', 'updated_at'])
          .where('id', 'in', articleIds)
          .orderBy('created_at', 'desc')
          .execute()
      : [];

  const [images, exposures, postsEquipment] =
    articleIds.length > 0
      ? await Promise.all([
          conn
            .selectFrom('gallery_image')
            .selectAll()
            .where('article_id', 'in', articleIds)
            .orderBy('id', 'asc')
            .execute(),
          conn
            .selectFrom('exposure')
            .selectAll()
            .where('article_id', 'in', articleIds)
            .execute(),
          conn
            .selectFrom('article_equipment')
            .innerJoin('equipment', 'article_equipment.equipment_id', 'equipment.id')
            .innerJoin('equipment_type', 'equipment.type_id', 'equipment_type.id')
            .select([
              'article_equipment.article_id',
              'equipment.id',
              'equipment.name',
              'equipment_type.priority'
            ])
            .where('article_equipment.article_id', 'in', articleIds)
            .orderBy('equipment_type.priority', 'desc')
            .execute()
        ])
      : [[], [], []];

  const dynamicTranslations = await gatherTranslations(
    [
      object.name,
      ...posts.map((p) => [p.title, p.description]).flat(),
      ...images.map((img) => img.alt_text)
    ],
    parentData.selectedLang
  );

  const objectName = (dynamicTranslations[object.name] || object.id).trim();

  const enrichedPosts = posts.map((post) => {
    const postImages = images.filter((img) => img.article_id === post.id);
    const postExposures = exposures.filter((ex) => ex.article_id === post.id);
    const lightSeconds = postExposures
      .filter((ex) => ex.type === 'light')
      .reduce((acc, ex) => acc + ex.count * ex.exposure_time_s, 0);
    const postEquipment = postsEquipment
      .filter((eq) => eq.article_id === post.id)
      .sort((a, b) => b.priority - a.priority);

    return {
      ...post,
      images: postImages,
      lightSeconds,
      equipment: postEquipment
    };
  });

  const totalLightSeconds = enrichedPosts.reduce((acc, p) => acc + p.lightSeconds, 0);
  const formattedTotalLight = formatExposure(totalLightSeconds);

  const uniqueEquipment = Array.from(
    new Set(postsEquipment.map((eq) => eq.name.trim()).filter(Boolean))
  );

  const seoTitle = isCs
    ? `${objectName} – Astrofotografie`
    : `${objectName} – Astrophotography`;

  const descParts: string[] = [
    isCs
      ? `Astrofotografie objektu ${objectName} (${enrichedPosts.length} ${enrichedPosts.length === 1 ? 'snímek' : enrichedPosts.length < 5 ? 'snímky' : 'snímků'})`
      : `Astrophotography captures of ${objectName} (${enrichedPosts.length} ${enrichedPosts.length === 1 ? 'capture' : 'captures'})`
  ];
  if (formattedTotalLight) {
    descParts.push(
      isCs
        ? `celková expozice ${formattedTotalLight}`
        : `total exposure ${formattedTotalLight}`
    );
  }
  if (uniqueEquipment.length > 0) {
    descParts.push(
      isCs
        ? `vybavení: ${uniqueEquipment.slice(0, 4).join(', ')}`
        : `equipment: ${uniqueEquipment.slice(0, 4).join(', ')}`
    );
  }
  const seoDescription = `${descParts.join(' • ')}.`;

  const pageUrl = buildCanonicalUrl(
    parentData.selectedLang,
    `/gallery/object/${object.id}`
  );

  const collectionSchema: Record<string, unknown> = {
    '@type': 'CollectionPage',
    '@id': `${pageUrl}#collection`,
    url: pageUrl,
    name: seoTitle,
    description: seoDescription,
    inLanguage: isCs ? 'cs-CZ' : 'en-US',
    isPartOf: {
      '@id': `${CANONICAL_ORIGIN}/#website`
    },
    about: {
      '@type': 'Thing',
      name: objectName
    },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: enrichedPosts.length,
      itemListElement: enrichedPosts.map((post, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: dynamicTranslations[post.title] || post.id,
        url: buildCanonicalUrl(parentData.selectedLang, `/gallery/${post.id}`),
        ...(post.images[0]
          ? {
              image: `${CANONICAL_ORIGIN}/image/${post.images[0].name}?format=jpg&quality=75`
            }
          : {})
      }))
    }
  };

  return {
    object,
    objectName,
    posts: enrichedPosts,
    totalLightSeconds,
    uniqueEquipment,
    dynamicTranslations,
    meta: {
      title: seoTitle,
      description: seoDescription,
      keywords: [
        objectName,
        ...uniqueEquipment,
        isCs ? 'astrofotografie' : 'astrophotography',
        'Patrik Mintěl'
      ],
      image:
        images.length > 0
          ? `${CANONICAL_ORIGIN}/image/${images[0].name}?format=jpg&quality=75`
          : undefined,
      imageAlt: objectName,
      breadcrumbs: [
        { name: parentData.lang.navigation.home, path: '/' },
        { name: parentData.lang.navigation.gallery, path: '/gallery' },
        { name: objectName, path: `/gallery/object/${object.id}` }
      ],
      structuredData: [collectionSchema]
    }
  };
}) satisfies PageServerLoad;
