import { Directory, File, Paths } from 'expo-file-system';
import type { ImageSource } from 'expo-image';
import { supabase, supabaseUrl } from './supabase';
import type { LocalMediaItem, MediaItem } from './types';

export interface PickedMediaAsset {
  uri: string;
  fileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  type?: 'image' | 'video' | 'livePhoto' | 'pairedVideo' | null;
}

export async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? '';
}

export function driveMediaUrl(driveFileId: string, token: string): string {
  return `${supabaseUrl}/functions/v1/drive-media?fileId=${encodeURIComponent(
    driveFileId,
  )}&token=${encodeURIComponent(token)}`;
}

/**
 * Builds an expo-image source with a stable `cacheKey` independent of the
 * rotating 1-hour JWT query token so cached avatars and photos still load
 * from disk after token rotation or completely offline.
 */
export function buildDriveImageSource(
  driveFileId: string,
  token: string,
): ImageSource | null {
  const cleanId = driveFileId.trim();
  if (!cleanId) return null;
  const uri = token
    ? driveMediaUrl(cleanId, token)
    : `${supabaseUrl}/functions/v1/drive-media?fileId=${encodeURIComponent(cleanId)}`;
  return {
    uri,
    cacheKey: `drive-file-${cleanId}`,
  };
}

export function resolveMediaImageSource(
  item: Pick<LocalMediaItem, 'drive_file_id' | 'local_uri'>,
  token: string,
): ImageSource | null {
  if (item.local_uri) {
    return { uri: item.local_uri };
  }
  return buildDriveImageSource(item.drive_file_id, token);
}

export function resolveAvatarImageSource(
  avatarUrl: string | null | undefined,
  token: string,
): ImageSource | null {
  if (!avatarUrl) return null;
  if (avatarUrl.startsWith('drive:')) {
    return buildDriveImageSource(avatarUrl.slice(6), token);
  }
  return { uri: avatarUrl, cacheKey: avatarUrl };
}

export async function persistAssetLocally(
  asset: PickedMediaAsset,
): Promise<{
  localUri: string;
  mediaType: 'IMAGE' | 'VIDEO';
  mimeType: string;
  fileSize: number;
}> {
  const isVideo =
    asset.type === 'video' || Boolean(asset.mimeType?.startsWith('video/'));
  const mimeType =
    asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
  const ext = isVideo ? 'mp4' : 'jpg';
  const dir = new Directory(Paths.document, 'offline-media');
  dir.create({ idempotent: true, intermediates: true });

  const destName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const destFile = new File(dir, destName);
  const srcFile = new File(asset.uri);
  await srcFile.copy(destFile);

  const size = asset.fileSize || destFile.size || 1;
  return {
    localUri: destFile.uri,
    mediaType: isVideo ? 'VIDEO' : 'IMAGE',
    mimeType,
    fileSize: size,
  };
}

export function safeDeleteLocalFile(uri: string | null | undefined): void {
  if (!uri) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignora si el archivo ya fue eliminado o no es accesible.
  }
}

const DIRECT_PROXY_MAX_BYTES = 8 * 1024 * 1024;

export async function uploadAssetToDrive(
  asset: PickedMediaAsset,
  prefix = 'velyeli',
  subFolder?: string,
): Promise<{
  driveFileId: string;
  mimeType: string;
  fileSize: number;
  mediaType: 'IMAGE' | 'VIDEO';
}> {
  const isVideo =
    asset.type === 'video' || Boolean(asset.mimeType?.startsWith('video/'));
  const mimeType =
    asset.mimeType || (isVideo ? 'video/mp4' : 'image/jpeg');
  const ext = isVideo ? 'mp4' : mimeType === 'image/png' ? 'png' : 'jpg';
  const rawName = asset.fileName || `${prefix}-${Date.now()}.${ext}`;
  const fileName = `${Date.now()}-${rawName}`;

  const knownSize = asset.fileSize ?? 0;
  const shouldUseProxy =
    !isVideo && (knownSize === 0 || knownSize <= DIRECT_PROXY_MAX_BYTES);

  // Subida unificada servidor-a-servidor (1 petición, igual que Web) para fotos y avatares <= 8 MB.
  if (shouldUseProxy) {
    try {
      const form = new FormData();
      form.append('file', {
        uri: asset.uri,
        name: fileName,
        type: mimeType,
      } as unknown as Blob);
      form.append('fileName', fileName);
      form.append('mimeType', mimeType);
      if (subFolder) {
        form.append('subFolder', subFolder);
      }

      const { data, error } = await supabase.functions.invoke(
        'drive-upload-url',
        { body: form },
      );

      if (!error) {
        const result = data as { id?: string; fileSize?: number } | null;
        if (result?.id) {
          return {
            driveFileId: result.id,
            mimeType,
            fileSize: result.fileSize || knownSize || 1,
            mediaType: 'IMAGE',
          };
        }
      }
    } catch {
      // Si el entorno RN no serializa FormData con este URI, caemos al flujo resumable.
    }
  }

  const localRes = await fetch(asset.uri);
  const blob = await localRes.blob();
  const fileSize = blob.size || asset.fileSize || 1;

  const { data, error } = await supabase.functions.invoke('drive-upload-url', {
    body: {
      fileName,
      mimeType,
      fileSize,
      ...(subFolder ? { subFolder } : {}),
    },
  });

  if (error) throw error;
  const uploadUrl = (data as { uploadUrl?: string } | null)?.uploadUrl;
  if (!uploadUrl) {
    throw new Error('No se pudo obtener la URL de subida a Google Drive');
  }

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': mimeType },
    body: blob,
  });

  if (!uploadRes.ok) {
    throw new Error('Falló la subida del archivo a Google Drive');
  }

  const uploaded = (await uploadRes.json()) as { id?: string };
  if (!uploaded.id) {
    throw new Error('Google Drive no devolvió el identificador del archivo');
  }

  return {
    driveFileId: uploaded.id,
    mimeType,
    fileSize,
    mediaType: isVideo ? 'VIDEO' : 'IMAGE',
  };
}

export async function loadMediaForSession(sessionId: string): Promise<MediaItem[]> {
  const { data, error } = await supabase
    .from('media_items')
    .select('*')
    .eq('session_id', sessionId)
    .is('deleted_at', null)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data ?? []) as MediaItem[];
}

export async function uploadSessionMedia(
  sessionId: string,
  asset: PickedMediaAsset,
  uploadedBy: string | null,
): Promise<MediaItem> {
  const uploaded = await uploadAssetToDrive(asset, 'recuerdo');
  const { data, error } = await supabase
    .from('media_items')
    .insert({
      session_id: sessionId,
      drive_file_id: uploaded.driveFileId,
      media_type: uploaded.mediaType,
      mime_type: uploaded.mimeType,
      file_size_bytes: uploaded.fileSize,
      uploaded_by: uploadedBy,
      captured_at: new Date().toISOString(),
    })
    .select()
    .single<MediaItem>();

  if (error) throw error;
  return data;
}

export async function softDeleteMediaItem(id: string): Promise<void> {
  const { error } = await supabase
    .from('media_items')
    .update({ deleted_at: new Date().toISOString() })
    .eq('id', id);

  if (error) throw error;
}

export async function uploadBase64PngToDrive(
  base64Data: string,
  fileName: string,
  subFolder?: string,
): Promise<string> {
  const cleanBase64 = base64Data.replace(/^data:image\/png;base64,/, '');
  const tmpFile = new File(
    Paths.cache,
    `drawing-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.png`,
  );
  tmpFile.create({ overwrite: true });
  tmpFile.write(cleanBase64, { encoding: 'base64' });

  try {
    const uploaded = await uploadAssetToDrive(
      {
        uri: tmpFile.uri,
        fileName,
        mimeType: 'image/png',
        fileSize: tmpFile.size || undefined,
        type: 'image',
      },
      'dibujo',
      subFolder,
    );
    return uploaded.driveFileId;
  } finally {
    safeDeleteLocalFile(tmpFile.uri);
  }
}
