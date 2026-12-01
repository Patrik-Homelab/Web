import { formatExposure } from '$/lib/functions';
import { CANONICAL_ORIGIN, escapeXml } from '$/lib/seo';
import { gatherTranslationsAll } from '$/lib/server/functions';
import { conn } from '$/lib/server/variables';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async () => {
  const origin = CANONICAL_ORIGIN;

  let articles: { id: string; title: string; updated_at: Date; created_at: Date }[] = [];
  let images: { article_id: string; name: string; alt_text: string }[] = [];
  let objects: { id: string; name: string }[] = [];
  let articleObjects: { article_id: string; object_id: string }[] = [];
  let articleEquipment: { article_id: string; name: string; priority: number }[] = [];
  let exposures: { article_id: string; count: number; exposure_time_s: number }[] = [];

  try {
    [articles, images, objects, articleObjects, articleEquipment, exposures] =
      await Promise.all([
        conn
          .selectFrom('article')
          .select(['id', 'title', 'updated_at', 'created_at'])
          .orderBy('created_at', 'desc')
          .execute(),
        conn
          .selectFrom('gallery_image')
          .select(['article_id', 'name', 'alt_text'])
          .orderBy('id', 'asc')
          .execute(),
        conn.selectFrom('astronomical_object').select(['id', 'name']).execute(),
        conn.selectFrom('article_object').select(['article_id', 'object_id']).execute(),
        conn
          .selectFrom('article_equipment')
          .innerJoin('equipment', 'article_equipment.equipment_id', 'equipment.id')
          .innerJoin('equipment_type', 'equipment.type_id', 'equipment_type.id')
          .select([
            'article_equipment.article_id',
            'equipment.name',
            'equipment_type.priority'
          ])
          .orderBy('equipment_type.priority', 'desc')
          .execute(),
        conn
          .selectFrom('exposure')
          .select(['article_id', 'count', 'exposure_time_s'])
          .where('type', '=', 'light')
          .execute()
      ]);
  } catch {
    articles = [];
  }

  const translationKeys = Array.from(
    new Set(
      [
        ...articles.map((a) => a.title),
        ...images.map((i) => i.alt_text),
        ...objects.map((o) => o.name)
      ].filter(Boolean)
    )
  );

  const translationsAll: Record<string, Record<string, string>> = translationKeys.length >
  0
    ? await gatherTranslationsAll(translationKeys)
    : {};

  const staticPages = [
    { path: '', priority: '1.0', changefreq: 'weekly' },
    { path: '/about', priority: '0.8', changefreq: 'monthly' },
    { path: '/projects', priority: '0.8', changefreq: 'monthly' },
    { path: '/gallery', priority: '0.9', changefreq: 'daily' },
    { path: '/gallery/sky-map', priority: '0.8', changefreq: 'weekly' },
    { path: '/contact', priority: '0.7', changefreq: 'monthly' },
    { path: '/live-photo', priority: '0.6', changefreq: 'hourly' },
    { path: '/movies', priority: '0.7', changefreq: 'weekly' }
  ];

  const languages = ['cs', 'en'] as const;
  const urls: string[] = [];

  for (const page of staticPages) {
    for (const lang of languages) {
      const pageUrl = `${origin}/${lang}${page.path}`;
      const csUrl = `${origin}/cs${page.path}`;
      const enUrl = `${origin}/en${page.path}`;
      urls.push(`
    <url>
      <loc>${escapeXml(pageUrl)}</loc>
      <changefreq>${page.changefreq}</changefreq>
      <priority>${page.priority}</priority>
      <xhtml:link rel="alternate" hreflang="cs" href="${escapeXml(csUrl)}" />
      <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(enUrl)}" />
      <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(csUrl)}" />
    </url>`);
    }
  }

  // Object hub pages (only objects that have at least one article)
  const usedObjectIds = new Set(articleObjects.map((ao) => ao.object_id));
  for (const obj of objects) {
    if (!usedObjectIds.has(obj.id)) continue;
    for (const lang of languages) {
      const pageUrl = `${origin}/${lang}/gallery/object/${obj.id}`;
      const csUrl = `${origin}/cs/gallery/object/${obj.id}`;
      const enUrl = `${origin}/en/gallery/object/${obj.id}`;
      urls.push(`
    <url>
      <loc>${escapeXml(pageUrl)}</loc>
      <changefreq>weekly</changefreq>
      <priority>0.8</priority>
      <xhtml:link rel="alternate" hreflang="cs" href="${escapeXml(csUrl)}" />
      <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(enUrl)}" />
      <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(csUrl)}" />
    </url>`);
    }
  }

  // Gallery article pages with Image Sitemap entries
  for (const article of articles) {
    const lastmodDate = article.updated_at || article.created_at;
    const lastmod =
      lastmodDate instanceof Date
        ? lastmodDate.toISOString().split('T')[0]
        : new Date().toISOString().split('T')[0];

    const postImages = images.filter((img) => img.article_id === article.id);
    const postObjectIds = articleObjects
      .filter((ao) => ao.article_id === article.id)
      .map((ao) => ao.object_id);
    const postObjects = objects.filter((o) => postObjectIds.includes(o.id));
    const postEquipment = articleEquipment
      .filter((eq) => eq.article_id === article.id)
      .map((eq) => eq.name);
    const lightSeconds = exposures
      .filter((ex) => ex.article_id === article.id)
      .reduce((acc, ex) => acc + ex.count * ex.exposure_time_s, 0);
    const formattedLight = formatExposure(lightSeconds);

    for (const lang of languages) {
      const langMap = translationsAll[lang] || {};
      const pageUrl = `${origin}/${lang}/gallery/${article.id}`;
      const csUrl = `${origin}/cs/gallery/${article.id}`;
      const enUrl = `${origin}/en/gallery/${article.id}`;

      const articleTitle = (langMap[article.title] || '').trim();
      const objNames = postObjects
        .map((o) => (langMap[o.name] || '').trim())
        .filter(Boolean);

      const imageTags = postImages
        .map((img) => {
          const imgLoc = `${origin}/image/${img.name}?format=jpg&quality=85`;
          const altText = (langMap[img.alt_text] || '').trim();
          const captionParts = [
            altText || articleTitle,
            objNames.length > 0 ? objNames.join(', ') : '',
            formattedLight ? formattedLight : '',
            postEquipment.length > 0 ? postEquipment.slice(0, 3).join(', ') : ''
          ].filter(Boolean);
          const caption = captionParts.join(' – ');
          return `
      <image:image>
        <image:loc>${escapeXml(imgLoc)}</image:loc>${
          articleTitle
            ? `\n        <image:title>${escapeXml(articleTitle)}</image:title>`
            : ''
        }${
          caption ? `\n        <image:caption>${escapeXml(caption)}</image:caption>` : ''
        }
      </image:image>`;
        })
        .join('');

      urls.push(`
    <url>
      <loc>${escapeXml(pageUrl)}</loc>
      <lastmod>${lastmod}</lastmod>
      <changefreq>monthly</changefreq>
      <priority>0.8</priority>
      <xhtml:link rel="alternate" hreflang="cs" href="${escapeXml(csUrl)}" />
      <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(enUrl)}" />
      <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(csUrl)}" />${imageTags}
    </url>`);
    }
  }

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('')}
</urlset>`;

  return new Response(xml.trim(), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600'
    }
  });
};
