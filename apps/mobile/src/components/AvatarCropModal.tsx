import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useApp } from '../lib/app-context';
import { getErrorMessage } from '../lib/errors';
import type { PickedMediaAsset } from '../lib/media';
import { getContrastTextColor } from '../lib/theme';

export interface PendingAvatarCrop {
  userId: string;
  uri: string;
  width: number;
  height: number;
  fileName?: string | null;
}

const STAGE_SIZE = 260;
const EXPORT_SIZE = 512;

export function AvatarCropModal({
  pending,
  onCancel,
  onConfirm,
}: {
  pending: PendingAvatarCrop | null;
  onCancel: () => void;
  onConfirm: (userId: string, asset: PickedMediaAsset) => void;
}) {
  const { theme } = useApp();
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const zoomRef = useRef(1);
  const rotationRef = useRef(0);
  const panRef = useRef({ x: 0, y: 0 });
  const dragStartRef = useRef({ x: 0, y: 0 });
  const srcDimsRef = useRef({ w: 1000, h: 1000 });

  useEffect(() => {
    if (!pending) return;
    srcDimsRef.current = {
      w: Math.max(1, pending.width || 1000),
      h: Math.max(1, pending.height || 1000),
    };
    zoomRef.current = 1;
    rotationRef.current = 0;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
    setError(null);
    setProcessing(false);
  }, [pending]);

  const clampPan = (x: number, y: number, nextZoom: number, nextRot: number) => {
    const { w, h } = srcDimsRef.current;
    const swapped = nextRot % 180 !== 0;
    const rotW = swapped ? h : w;
    const rotH = swapped ? w : h;
    const baseScale = Math.max(STAGE_SIZE / rotW, STAGE_SIZE / rotH);
    const totalScale = baseScale * nextZoom;
    const maxX = Math.max(0, (rotW * totalScale - STAGE_SIZE) / 2);
    const maxY = Math.max(0, (rotH * totalScale - STAGE_SIZE) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, x)),
      y: Math.max(-maxY, Math.min(maxY, y)),
    };
  };

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: () => {
          dragStartRef.current = { ...panRef.current };
        },
        onPanResponderMove: (_evt, gesture) => {
          const next = clampPan(
            dragStartRef.current.x + gesture.dx,
            dragStartRef.current.y + gesture.dy,
            zoomRef.current,
            rotationRef.current,
          );
          panRef.current = next;
          setPan(next);
        },
      }),
    [],
  );

  if (!pending) return null;

  const srcW = Math.max(1, pending.width || 1000);
  const srcH = Math.max(1, pending.height || 1000);
  const swapped = rotation % 180 !== 0;
  const rotW = swapped ? srcH : srcW;
  const rotH = swapped ? srcW : srcH;
  const baseScale = Math.max(STAGE_SIZE / rotW, STAGE_SIZE / rotH);
  const dispW = srcW * baseScale * zoom;
  const dispH = srcH * baseScale * zoom;

  const onSurface = getContrastTextColor(theme.surface_color);
  const onPrimary = getContrastTextColor(theme.primary_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  function adjustZoom(delta: number) {
    const nextZoom = Math.max(1, Math.min(3, Math.round((zoomRef.current + delta) * 100) / 100));
    zoomRef.current = nextZoom;
    const nextPan = clampPan(
      panRef.current.x,
      panRef.current.y,
      nextZoom,
      rotationRef.current,
    );
    panRef.current = nextPan;
    setZoom(nextZoom);
    setPan(nextPan);
  }

  function rotateBy(deltaDeg: number) {
    const nextRot = ((rotationRef.current + deltaDeg) % 360 + 360) % 360;
    rotationRef.current = nextRot;
    const nextPan = clampPan(
      panRef.current.x,
      panRef.current.y,
      zoomRef.current,
      nextRot,
    );
    panRef.current = nextPan;
    setRotation(nextRot);
    setPan(nextPan);
  }

  function resetAll() {
    zoomRef.current = 1;
    rotationRef.current = 0;
    panRef.current = { x: 0, y: 0 };
    setZoom(1);
    setRotation(0);
    setPan({ x: 0, y: 0 });
  }

  async function handleConfirm() {
    if (!pending) return;
    setProcessing(true);
    setError(null);
    try {
      const rotCtx = ImageManipulator.manipulate(pending.uri);
      if (rotationRef.current !== 0) {
        rotCtx.rotate(rotationRef.current);
      }
      const rotRef = await rotCtx.renderAsync();

      const actualW = Math.max(1, rotRef.width);
      const actualH = Math.max(1, rotRef.height);
      const actualBaseScale = Math.max(
        STAGE_SIZE / actualW,
        STAGE_SIZE / actualH,
      );
      const totalScale = actualBaseScale * zoomRef.current;

      const cropSize = Math.max(
        1,
        Math.min(actualW, actualH, Math.round(STAGE_SIZE / totalScale)),
      );
      const centerX = actualW / 2 - panRef.current.x / totalScale;
      const centerY = actualH / 2 - panRef.current.y / totalScale;
      const originX = Math.max(
        0,
        Math.min(actualW - cropSize, Math.round(centerX - cropSize / 2)),
      );
      const originY = Math.max(
        0,
        Math.min(actualH - cropSize, Math.round(centerY - cropSize / 2)),
      );

      const finalRef = await ImageManipulator.manipulate(rotRef)
        .crop({
          originX,
          originY,
          width: cropSize,
          height: cropSize,
        })
        .resize({ width: EXPORT_SIZE, height: EXPORT_SIZE })
        .renderAsync();

      const saved = await finalRef.saveAsync({
        compress: 0.88,
        format: SaveFormat.JPEG,
      });

      onConfirm(pending.userId, {
        uri: saved.uri,
        fileName: `avatar-${pending.userId}.jpg`,
        mimeType: 'image/jpeg',
        type: 'image',
      });
    } catch (err) {
      setError(getErrorMessage(err));
      setProcessing(false);
    }
  }

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={() => {
        if (!processing) onCancel();
      }}
    >
      <View style={styles.backdrop}>
        <View
          style={[
            styles.card,
            { backgroundColor: theme.surface_color },
          ]}
        >
          <View style={{ alignItems: 'center', gap: 3 }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: onSurface }}>
              Ajustar foto de perfil
            </Text>
            <Text style={{ fontSize: 12.5, color: mutedColor, textAlign: 'center' }}>
              Arrastra para encuadrar, haz zoom o rota tu foto.
            </Text>
          </View>

          {/* Interactive crop stage */}
          <View
            {...panResponder.panHandlers}
            style={styles.stage}
          >
            <Image
              source={{ uri: pending.uri }}
              style={{
                width: dispW,
                height: dispH,
                transform: [
                  { translateX: pan.x },
                  { translateY: pan.y },
                  { rotate: `${rotation}deg` },
                ],
              }}
              contentFit="cover"
            />
            {/* Circular frame highlight */}
            <View pointerEvents="none" style={styles.circleFrame} />
          </View>

          {error ? (
            <Text style={{ color: '#DC2626', fontSize: 12.5, textAlign: 'center' }}>
              {error}
            </Text>
          ) : null}

          {/* Zoom controls */}
          <View style={styles.zoomRow}>
            <Pressable
              onPress={() => adjustZoom(-0.25)}
              disabled={zoom <= 1 || processing}
              style={[
                styles.zoomBtn,
                { backgroundColor: theme.background_color, opacity: zoom <= 1 ? 0.45 : 1 },
              ]}
            >
              <Ionicons name="remove" size={18} color={onSurface} />
            </Pressable>

            <View style={[styles.zoomTrack, { backgroundColor: theme.background_color }]}>
              <View
                style={[
                  styles.zoomFill,
                  {
                    backgroundColor: theme.primary_color,
                    width: `${Math.round(((zoom - 1) / 2) * 100)}%`,
                  },
                ]}
              />
            </View>

            <Pressable
              onPress={() => adjustZoom(0.25)}
              disabled={zoom >= 3 || processing}
              style={[
                styles.zoomBtn,
                { backgroundColor: theme.background_color, opacity: zoom >= 3 ? 0.45 : 1 },
              ]}
            >
              <Ionicons name="add" size={18} color={onSurface} />
            </Pressable>

            <Text style={{ fontSize: 12, fontWeight: '700', color: mutedColor, width: 38, textAlign: 'right' }}>
              {zoom.toFixed(1)}×
            </Text>
          </View>

          {/* Rotate controls */}
          <View style={styles.rotateRow}>
            <Pressable
              onPress={() => rotateBy(-90)}
              disabled={processing}
              style={[
                styles.pillBtn,
                {
                  backgroundColor: `${theme.primary_color}18`,
                  borderColor: `${theme.primary_color}45`,
                },
              ]}
            >
              <Ionicons name="refresh" size={15} color={theme.primary_color} style={{ transform: [{ scaleX: -1 }] }} />
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.primary_color }}>
                Izq. 90°
              </Text>
            </Pressable>

            <Pressable
              onPress={() => rotateBy(90)}
              disabled={processing}
              style={[
                styles.pillBtn,
                {
                  backgroundColor: `${theme.primary_color}18`,
                  borderColor: `${theme.primary_color}45`,
                },
              ]}
            >
              <Ionicons name="refresh" size={15} color={theme.primary_color} />
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: theme.primary_color }}>
                Der. 90°
              </Text>
            </Pressable>

            <Pressable
              onPress={resetAll}
              disabled={processing}
              style={[
                styles.pillBtn,
                {
                  backgroundColor: theme.background_color,
                  borderColor: 'rgba(15, 23, 42, 0.1)',
                },
              ]}
            >
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: mutedColor }}>
                Centrar
              </Text>
            </Pressable>
          </View>

          {/* Actions */}
          <View style={styles.actions}>
            <Pressable
              onPress={onCancel}
              disabled={processing}
              style={[
                styles.actionBtn,
                { backgroundColor: theme.background_color },
              ]}
            >
              <Text style={{ fontWeight: '700', color: onSurface, fontSize: 14 }}>
                Cancelar
              </Text>
            </Pressable>

            <Pressable
              onPress={() => void handleConfirm()}
              disabled={processing}
              style={[
                styles.actionBtn,
                { backgroundColor: theme.primary_color, opacity: processing ? 0.7 : 1 },
              ]}
            >
              {processing ? (
                <ActivityIndicator color={onPrimary} size="small" />
              ) : (
                <Text style={{ fontWeight: '800', color: onPrimary, fontSize: 14 }}>
                  Usar esta foto
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.68)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    borderRadius: 26,
    padding: 20,
    alignItems: 'center',
    gap: 14,
    shadowColor: '#0F172A',
    shadowOpacity: 0.35,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 16,
  },
  stage: {
    width: STAGE_SIZE,
    height: STAGE_SIZE,
    borderRadius: STAGE_SIZE / 2,
    overflow: 'hidden',
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleFrame: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: STAGE_SIZE / 2,
    borderWidth: 3,
    borderColor: 'rgba(255, 255, 255, 0.92)',
  },
  zoomRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  zoomBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    overflow: 'hidden',
  },
  zoomFill: {
    height: '100%',
    borderRadius: 4,
  },
  rotateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  actions: {
    width: '100%',
    flexDirection: 'row',
    gap: 10,
    marginTop: 2,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
