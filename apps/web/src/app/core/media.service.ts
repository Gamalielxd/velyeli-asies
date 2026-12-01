import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { SettingsService } from './settings.service';
import { OfflineCacheService } from './offline-cache.service';
import { environment } from '../../environments/environment';
import { MediaItem } from './models';

const DIRECT_PROXY_MAX_BYTES = 8 * 1024 * 1024;

@Injectable({ providedIn: 'root' })
export class MediaService {
  private readonly supabase = inject(SupabaseService).client;
  private readonly auth = inject(AuthService);
  private readonly settings = inject(SettingsService);
  private readonly cache = inject(OfflineCacheService);

  async loadForSession(sessionId: string): Promise<MediaItem[]> {
    const cacheKey = `media_session_${sessionId}`;
    try {
      const { data, error } = await this.supabase
        .from('media_items')
        .select('*')
        .eq('session_id', sessionId)
        .is('deleted_at', null)
        .order('created_at', { ascending: true });

      if (error) throw error;
      const list = (data ?? []) as MediaItem[];
      this.cache.set(cacheKey, list);
      return list;
    } catch (err) {
      const cached = this.cache.get<MediaItem[]>(cacheKey);
      if (cached) return cached;
      throw err;
    }
  }

  async loadFirstImagesBySessionIds(
    sessionIds: string[],
  ): Promise<Record<string, string>> {
    if (!sessionIds.length) return {};
    const token = (await this.auth.accessToken()) ?? '';
    const cacheKey = `media_covers_${sessionIds.slice().sort().join('_').slice(0, 120)}`;

    const buildUrl = (fileId: string) =>
      `${environment.supabaseUrl}/functions/v1/drive-media?fileId=${encodeURIComponent(
        fileId,
      )}&token=${encodeURIComponent(token)}`;

    try {
      const { data, error } = await this.supabase
        .from('media_items')
        .select('session_id, drive_file_id, media_type')
        .in('session_id', sessionIds)
        .eq('media_type', 'IMAGE')
        .is('deleted_at', null)
        .order('created_at', { ascending: true });

      if (error) throw error;

      const bySession: Record<string, string> = {};
      for (const row of (data ?? []) as Array<{
        session_id: string;
        drive_file_id: string;
      }>) {
        if (!bySession[row.session_id] && row.drive_file_id) {
          bySession[row.session_id] = row.drive_file_id;
        }
      }
      this.cache.set(cacheKey, bySession);

      const urls: Record<string, string> = {};
      for (const [sid, fileId] of Object.entries(bySession)) {
        urls[sid] = buildUrl(fileId);
      }
      return urls;
    } catch {
      const cached = this.cache.get<Record<string, string>>(cacheKey);
      if (!cached) return {};
      const urls: Record<string, string> = {};
      for (const [sid, fileId] of Object.entries(cached)) {
        urls[sid] = buildUrl(fileId);
      }
      return urls;
    }
  }

  async upload(sessionId: string, rawFile: File): Promise<MediaItem> {
    const isVideo =
      rawFile.type.startsWith('video/') ||
      /\.(mp4|mov|m4v|webm)$/i.test(rawFile.name);
    const prepared = isVideo
      ? rawFile
      : await this.normalizeImage(rawFile, 1920, 0.86);
    const mimeType =
      prepared.type || (isVideo ? 'video/mp4' : 'image/jpeg');
    const fileName = `${Date.now()}-${prepared.name || (isVideo ? 'video.mp4' : 'foto.jpg')}`;

    const driveFileId = await this.uploadToDrive(prepared, fileName, mimeType);

    const { data: item, error: insertError } = await this.supabase
      .from('media_items')
      .insert({
        session_id: sessionId,
        drive_file_id: driveFileId,
        media_type: isVideo ? 'VIDEO' : 'IMAGE',
        mime_type: mimeType,
        file_size_bytes: prepared.size || 1,
        uploaded_by: this.settings.currentUser()?.id ?? null,
        captured_at: new Date().toISOString(),
      })
      .select()
      .single<MediaItem>();

    if (insertError) throw insertError;
    return item;
  }

  async uploadAvatar(userId: string, rawFile: File): Promise<string> {
    const prepared = await this.normalizeImage(rawFile, 512, 0.85);
    const mimeType = prepared.type || 'image/jpeg';
    const fileName = `avatar-${userId}-${Date.now()}.jpg`;
    const driveFileId = await this.uploadToDrive(prepared, fileName, mimeType);
    return `drive:${driveFileId}`;
  }

  async resolveAvatarUrl(
    avatarUrl: string | null | undefined,
  ): Promise<string | null> {
    if (!avatarUrl) return null;
    if (avatarUrl.startsWith('drive:')) {
      const fileId = avatarUrl.slice(6).trim();
      if (!fileId) return null;
      return this.urlFor(fileId);
    }
    return avatarUrl;
  }

  async urlFor(driveFileId: string): Promise<string> {
    const token = await this.auth.accessToken();
    return `${environment.supabaseUrl}/functions/v1/drive-media?fileId=${encodeURIComponent(
      driveFileId,
    )}&token=${encodeURIComponent(token ?? '')}`;
  }

  async softDelete(id: string): Promise<void> {
    const { error } = await this.supabase
      .from('media_items')
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw error;
  }

  private async uploadToDrive(
    file: File,
    fileName: string,
    mimeType: string,
  ): Promise<string> {
    // Subida servidor-a-servidor para fotos/avatares <= 8 MB (100% compatible con Safari iOS).
    if (file.size <= DIRECT_PROXY_MAX_BYTES) {
      const form = new FormData();
      form.append('file', file, fileName);
      form.append('fileName', fileName);
      form.append('mimeType', mimeType);

      const { data, error } = await this.supabase.functions.invoke(
        'drive-upload-url',
        { body: form },
      );

      if (error) throw error;
      const result = data as { id?: string; uploadUrl?: string } | null;
      if (result?.id) return result.id;
      if (result?.uploadUrl) {
        return this.putResumable(result.uploadUrl, file, mimeType);
      }
      throw new Error('Google Drive no devolvió el identificador del archivo');
    }

    // Videos grandes (> 8 MB): subida resumable directa con ArrayBuffer exacto.
    const { data, error } = await this.supabase.functions.invoke(
      'drive-upload-url',
      {
        body: {
          fileName,
          mimeType,
          fileSize: file.size,
        },
      },
    );

    if (error) throw error;
    const uploadUrl = (data as { uploadUrl?: string } | null)?.uploadUrl;
    if (!uploadUrl) throw new Error('No se pudo obtener la URL de subida');
    return this.putResumable(uploadUrl, file, mimeType);
  }

  private async putResumable(
    uploadUrl: string,
    file: File,
    mimeType: string,
  ): Promise<string> {
    const bytes = await file.arrayBuffer();
    const uploadRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': mimeType },
      body: bytes,
    });

    if (!uploadRes.ok) {
      throw new Error(
        `Falló la subida del archivo a Google Drive (${uploadRes.status})`,
      );
    }

    const uploaded = (await uploadRes.json()) as { id?: string };
    if (!uploaded.id) throw new Error('Google Drive no devolvió el file id');
    return uploaded.id;
  }

  /**
   * Normaliza imágenes en el navegador (incluyendo fotos HEIC/grandes de iPhone)
   * a JPEG universal respetando orientación EXIF para que carguen rápido en iOS, Android y PC.
   */
  private async normalizeImage(
    file: File,
    maxDim: number,
    quality: number,
  ): Promise<File> {
    if (
      typeof document === 'undefined' ||
      typeof createImageBitmap !== 'function'
    ) {
      return file;
    }
    if (file.type && !file.type.startsWith('image/')) {
      return file;
    }

    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file);
      const w = bitmap.width;
      const h = bitmap.height;
      if (!w || !h) return file;

      const scale = Math.min(1, maxDim / Math.max(w, h));
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;

      ctx.drawImage(bitmap, 0, 0, targetW, targetH);

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', quality),
      );
      if (!blob || blob.size === 0) return file;

      const baseName = (file.name || 'foto').replace(/\.[^.]+$/, '');
      return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
    } catch {
      return file;
    } finally {
      bitmap?.close();
    }
  }
}
