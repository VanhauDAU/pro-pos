export const POS_THUMBNAIL_SEGMENT = 'pos-thumbnail-v1';

export function posThumbnailUrl(mediaId: string) {
  return `/api/v1/media/${encodeURIComponent(mediaId)}/${POS_THUMBNAIL_SEGMENT}`;
}
