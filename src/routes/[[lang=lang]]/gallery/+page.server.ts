import { CANONICAL_ORIGIN, buildCanonicalUrl } from '$/lib/seo';
import { gatherTranslations } from '$/lib/server/functions';
import { conn } from '$/lib/server/variables';
import type { PageServerLoad } from './$types';

export const load = (async ({ parent }) => {
  const parentData = await parent();
  const isCs = parentData.selectedLang === 'cs';

  const posts = await conn
    .selectFrom('article')
    .select([
      'id',
      'title',
      'description',
      'created_at',
      'updated_at',
      'ra',
      'dec',
      'fov_width',
      'fov_height',
      'fov_rotation'
    ])
    .orderBy('created_at', 'desc')
    .execute();

  const postsEquipment = await conn
    .selectFrom('article_equipment')
    .innerJoin('equipment', 'article_equipment.equipment_id', 'equipment.id')
    .innerJoin('equipment_type', 'equipment.type_id', 'equipment_type.id')
    .selectAll(['equipment_type', 'equipment'])
    .select('article_id')
    .execute();

  const images = await conn.selectFrom('gallery_image').selectAll().execute();
  const exposures = await conn.selectFrom('exposure').selectAll().execute();
  const objects = await conn.selectFrom('astronomical_object').selectAll().execute();
  const articleObjects = await conn
    .selectFrom('article_object')
    .select(['article_id', 'object_id'])
    .execute();

  const dynamicTranslations = await gatherTranslations(
    [
      ...posts.map((post) => [post.title, post.description]).flat(),
      ...images.map((image) => image.alt_text),
      ...objects.map((obj) => obj.name as string)
    ],
    parentData.selectedLang
  );

  const enrichedPosts = posts.map((post) => ({
    ...post,
    object_ids: articleObjects
      .filter((ao) => ao.article_id === post.id)
      .map((ao) => ao.object_id),
    equipment: postsEquipment
      .filter((eq) => eq.article_id === post.id)
      .sort((a, b) => b.priority - a.priority),
    images: images.filter((image) => image.article_id === post.id),
    exposures: exposures.filter((exposure) => exposure.article_id === post.id)
  }));

  const galleryUrl = buildCanonicalUrl(parentData.selectedLang, '/gallery');
  const galleryDescription = isCs
    ? 'Galerie astrofotografií – mlhoviny, galaxie, hvězdokupy a objekty hlubokého vesmíru včetně použitého vybavení a expozičních dat.'
    : 'Astrophotography gallery – nebulae, galaxies, star clusters, and deep sky objects with equipment specs and exposure logs.';

  const collectionSchema: Record<string, unknown> = {
    '@type': 'CollectionPage',
    '@id': `${galleryUrl}#collection`,
    url: galleryUrl,
    name: parentData.lang.navigation.gallery,
    description: galleryDescription,
    inLanguage: isCs ? 'cs-CZ' : 'en-US',
    isPartOf: {
      '@id': `${CANONICAL_ORIGIN}/#website`
    },
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: enrichedPosts.length,
      itemListElement: enrichedPosts.slice(0, 50).map((post, idx) => ({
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
    posts: enrichedPosts,
    objects,
    dynamicTranslations,
    meta: {
      title: parentData.lang.navigation.gallery,
      description: galleryDescription,
      keywords: [
        isCs ? 'astrofotografie' : 'astrophotography',
        isCs ? 'galerie' : 'gallery',
        isCs ? 'mlhoviny' : 'nebulae',
        isCs ? 'galaxie' : 'galaxies',
        ...objects
          .map((o) => dynamicTranslations[o.name as string])
          .filter(Boolean)
          .slice(0, 12)
      ],
      image:
        images.length > 0
          ? `${CANONICAL_ORIGIN}/image/${images[0].name}?format=jpg&quality=75`
          : undefined,
      breadcrumbs: [
        { name: parentData.lang.navigation.home, path: '/' },
        { name: parentData.lang.navigation.gallery, path: '/gallery' }
      ],
      structuredData: [collectionSchema]
    }
  };
}) satisfies PageServerLoad;
