import { env } from 'cloudflare:workers';
import { SELF } from 'cloudflare:test';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { posThumbnailUrl } from '@contracts/media';
import { hashOpaqueToken, randomOpaqueToken } from '@server/lib/crypto';
import { AuthRepository } from '@server/repositories/auth-repository';
import { posThumbnailObjectKey } from '@server/repositories/media-repository';
import { MediaService } from '@server/services/media-service';
import { MaintenanceService } from '@server/services/maintenance-service';

function productImage() {
  // A 512×320 PNG padded past the small-image passthrough threshold.
  const bytes = new Uint8Array(9 * 1024);
  const png = atob(
    'iVBORw0KGgoAAAANSUhEUgAAAgAAAAFAAQAAAADis/mmAAAAK0lEQVR42u3BMQEAAADCoPVPbQ0PoAAAAAAAAAAAAAAAAAAAAAAAAAAAvg1RQAABCFPUeAAAAABJRU5ErkJggg==',
  );
  bytes.set(Uint8Array.from(png, (byte) => byte.charCodeAt(0)));
  return new File([bytes], 'product.png', { type: 'image/png' });
}

describe('Media deletion maintenance', () => {
  let storeId: string;
  let userId: string;

  beforeEach(async () => {
    const suffix = crypto.randomUUID();
    storeId = `store-media-cleanup-${suffix}`;
    userId = `user-media-cleanup-${suffix}`;
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare(
        `INSERT INTO stores (id, name, status, created_at, updated_at)
         VALUES (?, 'Media Cleanup Store', 'ACTIVE', ?, ?)`,
      ).bind(storeId, now, now),
      env.DB.prepare(
        `INSERT INTO users (id, username, display_name, status, created_at, updated_at)
         VALUES (?, ?, 'Media Cleanup User', 'ACTIVE', ?, ?)`,
      ).bind(userId, `media_${suffix}`, now, now),
    ]);
  });

  async function ownerCookie(store: string) {
    const rawSession = randomOpaqueToken();
    const now = Date.now();
    await new AuthRepository(env.DB).createSession({
      id: crypto.randomUUID(),
      tokenHash: await hashOpaqueToken(rawSession, env.SESSION_TOKEN_PEPPER),
      userId,
      storeId: store,
      deviceId: null,
      kind: 'OWNER',
      credentialVersion: 1,
      expiresAt: now + 3_600_000,
      idleExpiresAt: now + 3_600_000,
      now,
    });
    return `__Host-propos-session=${rawSession}`;
  }

  it('converts an existing image and serves its saved thumbnail only in the owning store', async () => {
    const service = new MediaService(env);
    const { id } = await service.upload({ storeId, actorId: userId, file: productImage() });
    const key = `stores/${storeId}/media/${id}.png`;
    const thumbnailKey = posThumbnailObjectKey(key);
    expect(await env.MEDIA.head(thumbnailKey)).toBeNull();

    const pending: Promise<unknown>[] = [];
    const thumbnail = await service.getPosThumbnail(storeId, id, (job) => pending.push(job));
    await Promise.all(pending);
    expect(thumbnail.contentType).toBe('image/webp');
    expect(thumbnail.byteSize).toBeLessThan(1024);
    expect(await env.IMAGES.info(new Response(thumbnail.body).body!)).toMatchObject({
      format: 'image/webp',
      width: 256,
      height: 160,
    });
    expect(await env.MEDIA.head(thumbnailKey)).toMatchObject({ size: thumbnail.byteSize });

    const url = `https://pro-pos.test${posThumbnailUrl(id)}`;
    const headers = { Cookie: await ownerCookie(storeId) };
    const response = await SELF.fetch(url, { headers });
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('image/webp');
    expect(response.headers.get('Cache-Control')).toBe('private, max-age=86400, immutable');
    expect(response.headers.get('Vary')).toBe('Cookie');
    expect((await response.arrayBuffer()).byteLength).toBe(thumbnail.byteSize);
    expect((await SELF.fetch(url)).status).toBe(401);

    const otherStoreId = crypto.randomUUID();
    await env.DB.prepare(
      `INSERT INTO stores (id, name, status, created_at, updated_at)
       VALUES (?, 'Other Store', 'ACTIVE', ?, ?)`,
    )
      .bind(otherStoreId, Date.now(), Date.now())
      .run();
    expect(
      (await SELF.fetch(url, { headers: { Cookie: await ownerCookie(otherStoreId) } })).status,
    ).toBe(404);

    await service.remove(storeId, id);
    expect(await env.MEDIA.head(thumbnailKey)).toBeNull();
    expect(await env.MEDIA.head(key)).toBeNull();
    expect((await SELF.fetch(url, { headers })).status).toBe(404);
  });

  it('prepares a new product thumbnail after upload and keeps the original available on failure', async () => {
    const service = new MediaService(env);
    const pending: Promise<unknown>[] = [];
    const file = productImage();
    const { id } = await service.upload({
      storeId,
      actorId: userId,
      file,
      preparePosThumbnail: (job) => pending.push(job),
    });
    await Promise.all(pending);
    const key = `stores/${storeId}/media/${id}.png`;
    const thumbnailKey = posThumbnailObjectKey(key);
    expect(await env.MEDIA.head(thumbnailKey)).not.toBeNull();

    await env.MEDIA.delete(thumbnailKey);
    const resize = vi.spyOn(env.IMAGES, 'input').mockImplementation(() => {
      throw new Error('Images unavailable');
    });
    const fallback = await service.getPosThumbnail(storeId, id, (job) => pending.push(job));
    expect(fallback).toMatchObject({ contentType: 'image/png', byteSize: file.size, fresh: false });
    expect(await new Response(fallback.body).arrayBuffer()).toEqual(await file.arrayBuffer());
    resize.mockRestore();
  });

  it('retains failed R2 tombstones for retry and never touches ACTIVE media', async () => {
    const now = Date.now();
    const tenDaysAgo = now - 10 * 24 * 60 * 60 * 1000;
    const deletedMediaId = crypto.randomUUID();
    const activeMediaId = crypto.randomUUID();
    const deletedObjectKey = `stores/${storeId}/media/${deletedMediaId}.png`;
    const activeObjectKey = `stores/${storeId}/media/${activeMediaId}.png`;
    const body = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);

    await Promise.all([
      env.MEDIA.put(deletedObjectKey, body),
      env.MEDIA.put(posThumbnailObjectKey(deletedObjectKey), body),
      env.MEDIA.put(activeObjectKey, body),
      env.MEDIA.put(posThumbnailObjectKey(activeObjectKey), body),
      env.DB.batch([
        env.DB.prepare(
          `INSERT INTO media_objects (
             id, store_id, object_key, mime_type, byte_size, status,
             created_by, created_at
           ) VALUES (?, ?, ?, 'image/png', 4, 'ACTIVE', ?, ?)`,
        ).bind(deletedMediaId, storeId, deletedObjectKey, userId, tenDaysAgo),
        env.DB.prepare(
          `INSERT INTO media_objects (
             id, store_id, object_key, mime_type, byte_size, status,
             created_by, created_at
           ) VALUES (?, ?, ?, 'image/png', 4, 'ACTIVE', ?, ?)`,
        ).bind(activeMediaId, storeId, activeObjectKey, userId, tenDaysAgo),
      ]),
    ]);

    const deleteSpy = vi.spyOn(env.MEDIA, 'delete').mockRejectedValue(new Error('R2 unavailable'));
    await expect(new MediaService(env).remove(storeId, deletedMediaId)).resolves.toEqual({
      mediaId: deletedMediaId,
      deleted: true,
    });
    await env.DB.prepare('UPDATE media_objects SET deleted_at = ? WHERE id = ?')
      .bind(tenDaysAgo, deletedMediaId)
      .run();

    await new MaintenanceService(env).runRetentionCleanup();

    expect(
      await env.DB.prepare('SELECT status FROM media_objects WHERE id = ?')
        .bind(deletedMediaId)
        .first<{ status: string }>(),
    ).toEqual({ status: 'DELETED' });
    expect(await env.MEDIA.head(deletedObjectKey)).not.toBeNull();
    expect(
      await env.DB.prepare('SELECT status FROM media_objects WHERE id = ?')
        .bind(activeMediaId)
        .first<{ status: string }>(),
    ).toEqual({ status: 'ACTIVE' });
    expect(await env.MEDIA.head(activeObjectKey)).not.toBeNull();

    deleteSpy.mockRestore();
    const retryResult = await new MaintenanceService(env).runRetentionCleanup();

    expect(retryResult.tables.media_objects).toBe(1);
    expect(
      await env.DB.prepare('SELECT id FROM media_objects WHERE id = ?')
        .bind(deletedMediaId)
        .first(),
    ).toBeNull();
    expect(await env.MEDIA.head(deletedObjectKey)).toBeNull();
    expect(await env.MEDIA.head(posThumbnailObjectKey(deletedObjectKey))).toBeNull();
    expect(await env.MEDIA.head(activeObjectKey)).not.toBeNull();
    expect(await env.MEDIA.head(posThumbnailObjectKey(activeObjectKey))).not.toBeNull();
  });
});
