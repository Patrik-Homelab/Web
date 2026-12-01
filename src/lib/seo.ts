export const CANONICAL_ORIGIN = 'https://patrik.mintel.cz';

export type BreadcrumbItem = {
  name: string;
  path: string;
};

export type PageMeta = {
  title?: string;
  fullTitle?: string;
  description?: string;
  keywords?: string[];
  robots?: string;
  type?: string;
  image?: string;
  imageAlt?: string;
  publishedTime?: string;
  modifiedTime?: string;
  tags?: string[];
  breadcrumbs?: BreadcrumbItem[];
  structuredData?: Record<string, unknown>[];
};

export function normalizePath(path: string): string {
  if (!path || path === '/') return '';
  return path.startsWith('/') ? path.replace(/\/+$/, '') : `/${path.replace(/\/+$/, '')}`;
}

export function buildCanonicalUrl(lang: string, path = ''): string {
  const cleanLang = lang || 'cs';
  const cleanPath = normalizePath(path);
  return `${CANONICAL_ORIGIN}/${cleanLang}${cleanPath}`;
}

export function toCanonicalAssetUrl(urlOrPath: string): string {
  if (urlOrPath.startsWith('http://') || urlOrPath.startsWith('https://')) {
    try {
      const parsed = new URL(urlOrPath);
      return `${CANONICAL_ORIGIN}${parsed.pathname}${parsed.search}`;
    } catch {
      return urlOrPath;
    }
  }
  const clean = urlOrPath.startsWith('/') ? urlOrPath : `/${urlOrPath}`;
  return `${CANONICAL_ORIGIN}${clean}`;
}

export function escapeJsonLd(json: string): string {
  return json.replace(/</g, '\\u003c');
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}
