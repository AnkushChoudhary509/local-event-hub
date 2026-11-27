import { API_BASE_URL } from '../api/api';

// The API base URL ends in "/api" (e.g. http://localhost:5000/api);
// stored images come back as "/api/images/<id>", so we prefix the server origin.
const SERVER_ORIGIN = API_BASE_URL.replace(/\/api\/?$/, '');

// Resolves an event's imageUrl to something an <img> tag can load:
// - absolute URLs (http/https) are returned as-is
// - relative paths from our own /api/images endpoint are prefixed with the server origin
export function resolveImageUrl(imageUrl) {
  if (!imageUrl) return '';
  if (/^https?:\/\//i.test(imageUrl) || imageUrl.startsWith('data:')) return imageUrl;
  return `${SERVER_ORIGIN}${imageUrl}`;
}
