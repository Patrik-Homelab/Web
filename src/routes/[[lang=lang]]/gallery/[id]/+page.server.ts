import { formatExposure } from '$/lib/functions';
import { resolveTranslation } from '$/lib/lang';
import { CANONICAL_ORIGIN, buildCanonicalUrl } from '$/lib/seo';
import { gatherTranslations, redirect } from '$/lib/server/functions';
import { conn } from '$/lib/server/variables';
import type { PageServerLoad } from './$types';

export const load = (async ({ params, parent }) => {
  const parentData = await parent();
  const isCs = parentData.selectedLang === 'cs';

  const post = await conn
    .selectFrom('article')
    .selectAll()
    .where('id', '=', params.id)
    .executeTakeFirst();
  if (!post) {
    return redirect(302, '/gallery', params.lang);
  }

  const images = await conn
    .selectFrom('gallery_image')
    .selectAll()
    .where('article_id', '=', post.id)
    .orderBy('id', 'asc')
    .execute();
  const exposures = await conn
    .selectFrom('exposure')
    .selectAll()
    .where('article_id', '=', post.id)
    .orderBy('date', 'asc')
    .execute();
  const equipment = await conn
    .selectFrom('article_equipment')
    .innerJoin('equipment', 'equipment_id', 'equipment.id')
    .innerJoin('equipment_type', 'type_id', 'equipment_type.id')
    .selectAll()
    .where('article_id', '=', post.id)
    .orderBy('equipment_type.priority', 'desc')
    .execute();

  const objects = await conn
    .selectFrom('article_object')
    .innerJoin(
      'astronomical_object',
      'article_object.object_id',
      'astronomical_object.id'
    )
    .select(['astronomical_object.id', 'astronomical_object.name'])
    .where('article_object.article_id', '=', post.id)
    .orderBy('article_object.id', 'asc')
    .execute();

  const objectIds = objects.map((o) => o.id);
  let relatedPosts: Array<{
    id: string;
    title: string;
    created_at: Date;
    imageName: string | null;
    imageAlt: string | null;
    lightSeconds: number;
  }> = [];

  if (objectIds.length > 0) {
    const relatedLinks = await conn
      .selectFrom('article_object')
      .select('article_id')
      .where('object_id', 'in', objectIds)
      .where('article_id', '!=', post.id)
      .distinct()
      .execute();

    const relatedIds = relatedLinks.map((r) => r.article_id);
    if (relatedIds.length > 0) {
      const [relArticles, relImages, relExposures] = await Promise.all([
        conn
          .selectFrom('article')
          .select(['id', 'title', 'created_at'])
          .where('id', 'in', relatedIds)
          .orderBy('created_at', 'desc')
          .execute(),
        conn
          .selectFrom('gallery_image')
          .select(['article_id', 'name', 'alt_text'])
          .where('article_id', 'in', relatedIds)
          .orderBy('id', 'asc')
          .execute(),
        conn
          .selectFrom('exposure')
          .select(['article_id', 'count', 'exposure_time_s', 'type'])
          .where('article_id', 'in', relatedIds)
          .where('type', '=', 'light')
          .execute()
      ]);

      relatedPosts = relArticles.map((ra) => {
        const firstImg = relImages.find((img) => img.article_id === ra.id);
        const lightSeconds = relExposures
          .filter((ex) => ex.article_id === ra.id)
          .reduce((acc, ex) => acc + ex.count * ex.exposure_time_s, 0);
        return {
          id: ra.id,
          title: ra.title,
          created_at: ra.created_at,
          imageName: firstImg?.name ?? null,
          imageAlt: firstImg?.alt_text ?? null,
          lightSeconds
        };
      });
    }
  }

  const translationKeys = [
    post.title,
    post.description,
    post.content_md,
    ...images.map((image) => image.alt_text),
    ...objects.map((o) => o.name),
    ...relatedPosts.map((rp) => rp.title),
    ...relatedPosts.map((rp) => rp.imageAlt).filter((a): a is string => Boolean(a))
  ];

  const dynamicTranslations = await gatherTranslations(
    translationKeys,
    parentData.selectedLang
  );

  const postTitle = (dynamicTranslations[post.title] || '').trim();
  const postDescription = (dynamicTranslations[post.description] || '').trim();
  const objectNames = objects
    .map((o) => (dynamicTranslations[o.name] || '').trim())
    .filter(Boolean);
  const equipmentNames = equipment.map((e) => e.name.trim()).filter(Boolean);

  const lightExposures = exposures.filter((ex) => ex.type === 'light');
  const totalLightSeconds = lightExposures.reduce(
    (acc, ex) => acc + ex.count * ex.exposure_time_s,
    0
  );
  const totalLightFrames = lightExposures.reduce((acc, ex) => acc + ex.count, 0);
  const formattedLight = formatExposure(totalLightSeconds);

  const titleLower = postTitle.toLowerCase();
  const missingObjects = objectNames.filter(
    (name) => !titleLower.includes(name.toLowerCase())
  );
  const seoTitle =
    missingObjects.length > 0 ? `${postTitle} – ${missingObjects.join(', ')}` : postTitle;

  const techParts: string[] = [];
  if (objectNames.length > 0) {
    techParts.push(
      isCs ? `Objekt: ${objectNames.join(', ')}` : `Object: ${objectNames.join(', ')}`
    );
  }
  if (formattedLight) {
    techParts.push(
      isCs ? `Expozice: ${formattedLight}` : `Total exposure: ${formattedLight}`
    );
  }
  if (equipmentNames.length > 0) {
    techParts.push(
      isCs
        ? `Vybavení: ${equipmentNames.slice(0, 3).join(', ')}`
        : `Equipment: ${equipmentNames.slice(0, 3).join(', ')}`
    );
  }

  const techSummary = techParts.join(' • ');
  const seoDescription = postDescription
    ? techSummary && postDescription.length < 130
      ? `${postDescription} ${techSummary}`
      : postDescription
    : techSummary ||
      (isCs
        ? `Astrofotografie ${postTitle} od Patrika Mintěla.`
        : `Astrophotography of ${postTitle} by Patrik Mintěl.`);

  const canonicalUrl = buildCanonicalUrl(parentData.selectedLang, `/gallery/${post.id}`);
  const publishedIso = new Date(post.created_at).toISOString();
  const modifiedIso = new Date(post.updated_at).toISOString();

  const keywords = Array.from(
    new Set([
      ...objectNames,
      ...equipmentNames,
      isCs ? 'astrofotografie' : 'astrophotography',
      isCs ? 'hluboký vesmír' : 'deep sky',
      'Patrik Mintěl'
    ])
  );

  const exifData: Array<Record<string, unknown>> = [];
  if (objectNames.length > 0) {
    exifData.push({
      '@type': 'PropertyValue',
      name: isCs ? 'Astronomický objekt' : 'Astronomical Object',
      value: objectNames.join(', ')
    });
  }
  if (formattedLight) {
    exifData.push({
      '@type': 'PropertyValue',
      name: isCs ? 'Celková expozice (Light)' : 'Total Light Exposure',
      value: `${formattedLight} (${totalLightFrames} ${isCs ? 'snímků' : 'frames'})`
    });
  }
  for (const eq of equipment) {
    const typeLabel = resolveTranslation(eq.lang_key, parentData.lang);
    const specs: string[] = [];
    if (eq.focal_length) specs.push(`${eq.focal_length}mm`);
    if (eq.aperture) specs.push(`Ø${eq.aperture}mm`);
    if (eq.pixel_size) specs.push(`${eq.pixel_size}µm`);
    if (eq.sensor_width && eq.sensor_height) {
      specs.push(`${eq.sensor_width}×${eq.sensor_height}mm`);
    }
    exifData.push({
      '@type': 'PropertyValue',
      name: typeLabel || (isCs ? 'Vybavení' : 'Equipment'),
      value: specs.length > 0 ? `${eq.name} (${specs.join(', ')})` : eq.name
    });
  }
  if (post.ra !== null && post.dec !== null) {
    exifData.push({
      '@type': 'PropertyValue',
      name: 'RA / DEC (J2000)',
      value: `RA ${post.ra}°, DEC ${post.dec}°`
    });
  }
  if (post.fov_width !== null && post.fov_height !== null) {
    exifData.push({
      '@type': 'PropertyValue',
      name: isCs ? 'Zorné pole (FOV)' : 'Field of View (FOV)',
      value: `${post.fov_width}° × ${post.fov_height}°${post.fov_rotation ? ` (${post.fov_rotation}°)` : ''}`
    });
  }

  const imageSchemas = images.map((img, idx) => {
    const imgUrl = `${CANONICAL_ORIGIN}/image/${img.name}?format=jpg&quality=85`;
    const imgAlt =
      (dynamicTranslations[img.alt_text] || '').trim() ||
      [postTitle, ...objectNames, equipmentNames[0]].filter(Boolean).join(' – ');
    return {
      '@type': ['ImageObject', 'Photograph'],
      '@id': `${canonicalUrl}#image-${idx + 1}`,
      url: canonicalUrl,
      contentUrl: imgUrl,
      name: postTitle,
      caption: imgAlt,
      description: seoDescription,
      datePublished: publishedIso,
      inLanguage: isCs ? 'cs-CZ' : 'en-US',
      creator: {
        '@id': `${CANONICAL_ORIGIN}/#person`
      },
      copyrightHolder: {
        '@id': `${CANONICAL_ORIGIN}/#person`
      },
      copyrightNotice: `© ${new Date(post.created_at).getFullYear()} Patrik Mintěl`,
      license: 'https://creativecommons.org/licenses/by-nc-nd/4.0/',
      acquireLicensePage: buildCanonicalUrl(parentData.selectedLang, '/contact'),
      creditText: 'Patrik Mintěl',
      keywords: keywords.join(', '),
      ...(exifData.length > 0 ? { exifData } : {})
    };
  });

  const articleSchema: Record<string, unknown> = {
    '@type': 'Article',
    '@id': `${canonicalUrl}#article`,
    headline: seoTitle,
    description: seoDescription,
    datePublished: publishedIso,
    dateModified: modifiedIso,
    inLanguage: isCs ? 'cs-CZ' : 'en-US',
    url: canonicalUrl,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl
    },
    isPartOf: {
      '@id': `${CANONICAL_ORIGIN}/#website`
    },
    author: {
      '@id': `${CANONICAL_ORIGIN}/#person`
    },
    publisher: {
      '@id': `${CANONICAL_ORIGIN}/#person`
    },
    keywords: keywords.join(', '),
    ...(images.length > 0
      ? {
          image: images.map(
            (img) => `${CANONICAL_ORIGIN}/image/${img.name}?format=jpg&quality=85`
          )
        }
      : {}),
    ...(objectNames.length > 0
      ? {
          about: objectNames.map((name) => ({
            '@type': 'Thing',
            name
          }))
        }
      : {}),
    ...(equipment.length > 0
      ? {
          mentions: equipment.map((eq) => ({
            '@type': 'Thing',
            name: eq.name,
            ...(eq.link ? { url: eq.link } : {})
          }))
        }
      : {})
  };

  const primaryImageAlt =
    images.length > 0
      ? (dynamicTranslations[images[0].alt_text] || '').trim() || seoTitle
      : seoTitle;

  return {
    post: {
      ...post,
      images,
      exposures,
      equipment
    },
    objects,
    relatedPosts,
    dynamicTranslations,
    meta: {
      title: seoTitle,
      description: seoDescription,
      keywords,
      tags: [...objectNames, ...equipmentNames],
      type: 'article',
      publishedTime: publishedIso,
      modifiedTime: modifiedIso,
      image:
        images.length > 0
          ? `${CANONICAL_ORIGIN}/image/${images[0].name}?format=jpg&quality=75`
          : undefined,
      imageAlt: primaryImageAlt,
      breadcrumbs: [
        { name: parentData.lang.navigation.home, path: '/' },
        { name: parentData.lang.navigation.gallery, path: '/gallery' },
        { name: postTitle, path: `/gallery/${post.id}` }
      ],
      structuredData: [articleSchema, ...imageSchemas]
    }
  };
}) satisfies PageServerLoad;
