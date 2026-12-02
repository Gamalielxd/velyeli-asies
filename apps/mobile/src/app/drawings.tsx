import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  DrawingCanvasWebView,
  type DrawingCanvasHandle,
  type DrawingTool,
} from '../components/DrawingCanvasWebView';
import { PrimaryButton } from '../components/PrimaryButton';
import { useApp } from '../lib/app-context';
import {
  MAX_DRAWING_LAYERS,
  addDrawingLayer,
  createActiveDrawing,
  deleteDrawingLayer,
  discardActiveDrawing,
  finalizeDrawing,
  loadActiveDrawing,
  loadCompletedDrawings,
  readCachedCompletedDrawings,
  reorderDrawingLayers,
  saveDrawingTurn,
  softDeleteDrawing,
} from '../lib/drawings';
import { getErrorMessage } from '../lib/errors';
import { buildDriveImageSource } from '../lib/media';
import { getContrastTextColor } from '../lib/theme';
import type { Drawing, DrawingLayer, DrawingStroke } from '../lib/types';

const MAX_UNDO = 20;

const PALETTE = [
  '#1F2937',
  '#FFFFFF',
  '#FF5C8A',
  '#EF4444',
  '#F97316',
  '#FACC15',
  '#22C55E',
  '#06B6D4',
  '#3B82F6',
  '#8B5CF6',
  '#EC4899',
  '#92400E',
];

const BG_PRESETS = ['#FFFFFF', '#FFF5F7', '#FEFCE8', '#EFF6FF', '#1F2937'];
const BRUSH_SIZES = [6, 14, 26, 44];

interface UndoEntry {
  layerId: string;
  before: DrawingStroke[];
  after: DrawingStroke[];
}

export default function DrawingsScreen() {
  const router = useRouter();
  const { theme, users, currentUser, accessToken, confirm, showToast } = useApp();

  const canvasRef = useRef<DrawingCanvasHandle | null>(null);
  const dirtyLayerIdsRef = useRef<Set<string>>(new Set());

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [drawingGesture, setDrawingGesture] = useState(false);

  const [active, setActive] = useState<Drawing | null>(null);
  const [layers, setLayers] = useState<DrawingLayer[]>([]);
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const [title, setTitle] = useState('Dibujo juntos');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [newTitle, setNewTitle] = useState('');
  const [newBg, setNewBg] = useState('#FFFFFF');

  const [tool, setTool] = useState<DrawingTool>('pen');
  const [color, setColor] = useState('#1F2937');
  const [brushSize, setBrushSize] = useState(14);
  const [brushOpacity, setBrushOpacity] = useState(1);
  const [zoom, setZoom] = useState<1 | 2 | 3>(1);

  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [redoStack, setRedoStack] = useState<UndoEntry[]>([]);
  const [hasUnsaved, setHasUnsaved] = useState(false);

  const [completed, setCompleted] = useState<Drawing[]>([]);
  const [viewing, setViewing] = useState<Drawing | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const cached = await readCachedCompletedDrawings();
      if (cached.length > 0) setCompleted(cached);

      const [bundle, gallery] = await Promise.all([
        loadActiveDrawing(),
        loadCompletedDrawings(),
      ]);

      setCompleted(gallery);
      if (bundle) {
        setActive(bundle.drawing);
        setTitle(bundle.drawing.title);
        setBgColor(bundle.drawing.background_color);
        setLayers(bundle.layers);
        setActiveLayerId((prev) =>
          prev && bundle.layers.some((l) => l.id === prev)
            ? prev
            : (bundle.layers[bundle.layers.length - 1]?.id ?? null),
        );
      } else {
        setActive(null);
        setLayers([]);
        setActiveLayerId(null);
      }
      dirtyLayerIdsRef.current.clear();
      setUndoStack([]);
      setRedoStack([]);
      setHasUnsaved(false);
    } catch (err) {
      showToast('error', 'No se pudo cargar Dibujos', getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll]),
  );

  const onPrimary = getContrastTextColor(theme.primary_color);
  const onSurface = getContrastTextColor(theme.surface_color);
  const onBackground = getContrastTextColor(theme.background_color);
  const mutedColor = onSurface === '#FFFFFF' ? '#D1D5DB' : '#6B7280';

  async function handleStartDrawing() {
    setBusy(true);
    try {
      const bundle = await createActiveDrawing(
        newTitle.trim() || 'Dibujo juntos',
        newBg,
        currentUser?.id ?? null,
        currentUser?.display_name ?? null,
      );
      setActive(bundle.drawing);
      setTitle(bundle.drawing.title);
      setBgColor(bundle.drawing.background_color);
      setLayers(bundle.layers);
      setActiveLayerId(bundle.layers[0]?.id ?? null);
      setNewTitle('');
      dirtyLayerIdsRef.current.clear();
      setHasUnsaved(false);
    } catch (err) {
      showToast('error', 'No se pudo iniciar', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function handleStrokeComplete(layerId: string, stroke: DrawingStroke) {
    setLayers((prev) => {
      const target = prev.find((l) => l.id === layerId);
      if (!target) return prev;
      const before = target.strokes;
      const after = [...before, stroke];
      setUndoStack((stack) => [...stack.slice(-(MAX_UNDO - 1)), { layerId, before, after }]);
      setRedoStack([]);
      return prev.map((l) => (l.id === layerId ? { ...l, strokes: after } : l));
    });
    dirtyLayerIdsRef.current.add(layerId);
    setHasUnsaved(true);
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-(MAX_UNDO - 1)), last]);
    setLayers((prev) =>
      prev.map((l) => (l.id === last.layerId ? { ...l, strokes: last.before } : l)),
    );
    dirtyLayerIdsRef.current.add(last.layerId);
    setHasUnsaved(true);
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-(MAX_UNDO - 1)), next]);
    setLayers((prev) =>
      prev.map((l) => (l.id === next.layerId ? { ...l, strokes: next.after } : l)),
    );
    dirtyLayerIdsRef.current.add(next.layerId);
    setHasUnsaved(true);
  }

  async function handleAddLayer(position: 'top' | 'bottom') {
    if (!active) return;
    if (layers.length >= MAX_DRAWING_LAYERS) {
      showToast('info', `Límite de ${MAX_DRAWING_LAYERS} capas alcanzado`);
      return;
    }
    setBusy(true);
    try {
      const updated = await addDrawingLayer(
        active.id,
        layers,
        position,
        currentUser?.id ?? null,
        currentUser?.display_name ?? null,
      );
      const newest = updated.find((l) => !layers.some((old) => old.id === l.id));
      setLayers(updated);
      if (newest) setActiveLayerId(newest.id);
    } catch (err) {
      showToast('error', 'No se pudo crear la capa', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleMoveLayer(layerId: string, delta: 1 | -1) {
    const ordered = [...layers].sort((a, b) => a.z_index - b.z_index);
    const index = ordered.findIndex((l) => l.id === layerId);
    const targetIdx = index + delta;
    if (index < 0 || targetIdx < 0 || targetIdx >= ordered.length) return;
    const swapped = [...ordered];
    const [moved] = swapped.splice(index, 1);
    swapped.splice(targetIdx, 0, moved);

    setBusy(true);
    try {
      const saved = await reorderDrawingLayers(swapped);
      setLayers(saved);
    } catch (err) {
      showToast('error', 'No se pudo mover la capa', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function toggleLayerField(layerId: string, field: 'visible' | 'locked') {
    setLayers((prev) =>
      prev.map((l) => (l.id === layerId ? { ...l, [field]: !l[field] } : l)),
    );
    dirtyLayerIdsRef.current.add(layerId);
    setHasUnsaved(true);
  }

  async function handleDeleteLayer(layer: DrawingLayer) {
    if (layers.length <= 1) {
      showToast('info', 'Debe quedar al menos 1 capa');
      return;
    }
    const ok = await confirm({
      title: `¿Eliminar «${layer.name}»?`,
      message: 'Se borrarán los trazos de esta capa.',
      warning: 'Las demás capas del dibujo se conservan intactas.',
      confirmLabel: 'Sí, eliminar capa',
    });
    if (!ok) return;

    setBusy(true);
    try {
      const remaining = await deleteDrawingLayer(layer.id, layers);
      setLayers(remaining);
      dirtyLayerIdsRef.current.delete(layer.id);
      if (activeLayerId === layer.id) {
        setActiveLayerId(remaining[remaining.length - 1]?.id ?? null);
      }
    } catch (err) {
      showToast('error', 'No se pudo eliminar la capa', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveTurn() {
    if (!active) return;
    setBusy(true);
    try {
      const dirty = new Set(dirtyLayerIdsRef.current);
      await saveDrawingTurn(active.id, title, bgColor, layers, dirty);
      const fresh = await loadActiveDrawing();
      if (fresh) {
        setActive(fresh.drawing);
        setTitle(fresh.drawing.title);
        setBgColor(fresh.drawing.background_color);
        setLayers(fresh.layers);
      }
      dirtyLayerIdsRef.current.clear();
      setHasUnsaved(false);
      showToast('success', 'Turno guardado', 'Tu pareja ya puede ver tus trazos.');
    } catch (err) {
      showToast('error', 'No se pudo guardar el turno', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleFinalize() {
    if (!active) return;
    const ok = await confirm({
      title: '¿Finalizar y guardar en Google Drive?',
      message: 'El dibujo se exportará en PNG (1080×1080) dentro de Velyeli/Dibujos y aparecerá en su calendario.',
      warning: 'Una vez terminado se limpiarán las capas temporales para ahorrar espacio y ya no se podrá editar.',
      confirmLabel: 'Sí, finalizar dibujo',
    });
    if (!ok) return;

    setBusy(true);
    try {
      if (dirtyLayerIdsRef.current.size > 0 || hasUnsaved) {
        await saveDrawingTurn(
          active.id,
          title,
          bgColor,
          layers,
          new Set(dirtyLayerIdsRef.current),
        );
      }
      const pngDataUrl = await canvasRef.current?.exportPng();
      if (!pngDataUrl) throw new Error('No se pudo renderizar el PNG del dibujo.');

      const finished = await finalizeDrawing(
        active,
        title,
        pngDataUrl,
        currentUser?.id ?? null,
      );
      setActive(null);
      setLayers([]);
      setActiveLayerId(null);
      dirtyLayerIdsRef.current.clear();
      setUndoStack([]);
      setRedoStack([]);
      setHasUnsaved(false);
      setCompleted((prev) => [finished, ...prev.filter((d) => d.id !== finished.id)]);
      showToast(
        'success',
        '¡Dibujo terminado! 🎨',
        'Se guardó en Velyeli/Dibujos y en su galería.',
      );
    } catch (err) {
      showToast('error', 'No se pudo finalizar', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDiscardActive() {
    if (!active) return;
    const ok = await confirm({
      title: '¿Descartar el dibujo en curso?',
      message: 'Se borrará el lienzo actual y todas sus capas sin guardar en Drive.',
      warning: 'Esta acción no se puede deshacer.',
      confirmLabel: 'Sí, descartar',
    });
    if (!ok) return;
    setBusy(true);
    try {
      await discardActiveDrawing(active.id);
      setActive(null);
      setLayers([]);
      setActiveLayerId(null);
      dirtyLayerIdsRef.current.clear();
      setHasUnsaved(false);
      showToast('info', 'Dibujo descartado');
    } catch (err) {
      showToast('error', 'No se pudo descartar', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteCompleted(item: Drawing) {
    const ok = await confirm({
      title: `¿Eliminar «${item.title}»?`,
      message: 'Dejará de aparecer en la galería y en el calendario de dibujos.',
      warning: 'El archivo PNG en Google Drive se conservará como respaldo.',
      confirmLabel: 'Sí, eliminar',
    });
    if (!ok) return;
    try {
      await softDeleteDrawing(item.id);
      setCompleted((prev) => prev.filter((d) => d.id !== item.id));
      if (viewing?.id === item.id) setViewing(null);
      showToast('info', 'Dibujo eliminado');
    } catch (err) {
      showToast('error', 'No se pudo eliminar', getErrorMessage(err));
    }
  }

  function authorName(userId: string | null): string {
    return users.find((u) => u.id === userId)?.display_name ?? 'Pareja';
  }

  const orderedLayersTopFirst = [...layers].sort((a, b) => b.z_index - a.z_index);

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: theme.background_color }}
      edges={['top', 'left', 'right']}
    >
      <ScrollView
        scrollEnabled={!drawingGesture}
        contentContainerStyle={{ padding: 18, paddingBottom: 44, gap: 16 }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ gap: 4 }}>
          <Pressable onPress={() => router.back()} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={18} color={theme.primary_color} />
            <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 14 }}>
              Inicio
            </Text>
          </Pressable>
          <Text style={[styles.title, { color: onBackground }]}>
            Dibujar juntos
          </Text>
          <Text style={{ color: mutedColor, fontSize: 13 }}>
            Lienzo 1080×1080 hasta 5 capas. Al finalizar se guarda en Drive (Velyeli/Dibujos).
          </Text>
        </View>

        {loading ? (
          <Text style={{ color: mutedColor, textAlign: 'center', padding: 20 }}>
            Cargando estudio…
          </Text>
        ) : !active ? (
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface_color,
                borderColor: `${theme.primary_color}24`,
              },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: onSurface }]}>
              Empezar nuevo dibujo colaborativo
            </Text>
            <Text style={{ color: mutedColor, fontSize: 13 }}>
              Solo hay un dibujo activo a la vez para que trabajen por turnos y mantengan ligera la nube.
            </Text>
            <TextInput
              value={newTitle}
              onChangeText={setNewTitle}
              placeholder="Título (ej. Gatito juntos)"
              placeholderTextColor={mutedColor}
              style={[
                styles.input,
                {
                  color: onSurface,
                  borderColor: `${theme.primary_color}30`,
                  backgroundColor: theme.background_color,
                },
              ]}
            />
            <View style={{ gap: 6 }}>
              <Text style={{ color: mutedColor, fontSize: 12, fontWeight: '700' }}>
                Fondo del lienzo
              </Text>
              <View style={styles.swatchRow}>
                {BG_PRESETS.map((hex) => (
                  <Pressable
                    key={hex}
                    onPress={() => setNewBg(hex)}
                    style={[
                      styles.swatch,
                      {
                        backgroundColor: hex,
                        borderColor:
                          newBg === hex ? theme.primary_color : 'rgba(15,23,42,0.2)',
                        borderWidth: newBg === hex ? 3 : 1,
                      },
                    ]}
                  />
                ))}
              </View>
            </View>
            <PrimaryButton
              label={busy ? 'Creando lienzo…' : 'Crear lienzo 🎨'}
              disabled={busy}
              onPress={() => void handleStartDrawing()}
            />
          </View>
        ) : (
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface_color,
                borderColor: `${theme.primary_color}26`,
              },
            ]}
          >
            <View style={styles.topRow}>
              <TextInput
                value={title}
                onChangeText={(val) => {
                  setTitle(val);
                  setHasUnsaved(true);
                }}
                placeholder="Título del dibujo"
                placeholderTextColor={mutedColor}
                style={[
                  styles.input,
                  {
                    flex: 1,
                    color: onSurface,
                    borderColor: `${theme.primary_color}30`,
                    backgroundColor: theme.background_color,
                  },
                ]}
              />
              <Pressable
                disabled={busy}
                onPress={() => void loadAll()}
                style={[
                  styles.iconPill,
                  { borderColor: `${theme.primary_color}30` },
                ]}
              >
                <Ionicons name="refresh" size={18} color={theme.primary_color} />
              </Pressable>
            </View>

            <DrawingCanvasWebView
              ref={canvasRef}
              backgroundColor={bgColor}
              layers={layers}
              activeLayerId={activeLayerId}
              tool={tool}
              color={color}
              size={brushSize}
              opacity={brushOpacity}
              zoom={zoom}
              onStrokeComplete={handleStrokeComplete}
              onLockedTouch={() =>
                showToast('info', 'Capa bloqueada u oculta', 'Desbloquéala o elige otra capa.')
              }
              onDrawingGestureChange={setDrawingGesture}
            />

            {/* Herramientas + Zoom + Deshacer */}
            <View style={styles.toolRow}>
              {(
                [
                  { id: 'pen', label: 'Pincel', icon: 'brush' },
                  { id: 'eraser', label: 'Borrador', icon: 'bandage' },
                  { id: 'pan', label: 'Mover', icon: 'hand-left' },
                ] as const
              ).map((item) => {
                const selected = tool === item.id;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setTool(item.id)}
                    style={[
                      styles.toolBtn,
                      {
                        backgroundColor: selected
                          ? theme.primary_color
                          : `${theme.primary_color}14`,
                      },
                    ]}
                  >
                    <Ionicons
                      name={item.icon}
                      size={15}
                      color={selected ? onPrimary : onSurface}
                    />
                    <Text
                      style={{
                        color: selected ? onPrimary : onSurface,
                        fontWeight: '800',
                        fontSize: 12,
                      }}
                    >
                      {item.label}
                    </Text>
                  </Pressable>
                );
              })}

              <Pressable
                disabled={undoStack.length === 0}
                onPress={handleUndo}
                style={[
                  styles.iconPill,
                  {
                    borderColor: `${theme.primary_color}30`,
                    opacity: undoStack.length === 0 ? 0.35 : 1,
                  },
                ]}
              >
                <Ionicons name="arrow-undo" size={17} color={onSurface} />
              </Pressable>

              <Pressable
                disabled={redoStack.length === 0}
                onPress={handleRedo}
                style={[
                  styles.iconPill,
                  {
                    borderColor: `${theme.primary_color}30`,
                    opacity: redoStack.length === 0 ? 0.35 : 1,
                  },
                ]}
              >
                <Ionicons name="arrow-redo" size={17} color={onSurface} />
              </Pressable>
            </View>

            {/* Zoom + Tamaños + Opacidad */}
            <View style={styles.toolRow}>
              {([1, 2, 3] as const).map((z) => (
                <Pressable
                  key={z}
                  onPress={() => {
                    setZoom(z);
                    if (z === 1) canvasRef.current?.resetView();
                  }}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor:
                        zoom === z ? theme.primary_color : `${theme.primary_color}12`,
                    },
                  ]}
                >
                  <Text
                    style={{
                      color: zoom === z ? onPrimary : onSurface,
                      fontWeight: '800',
                      fontSize: 12,
                    }}
                  >
                    {z}×
                  </Text>
                </Pressable>
              ))}

              <View style={{ width: 6 }} />

              {BRUSH_SIZES.map((s) => (
                <Pressable
                  key={s}
                  onPress={() => setBrushSize(s)}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor:
                        brushSize === s
                          ? `${theme.primary_color}28`
                          : `${theme.primary_color}10`,
                      borderWidth: brushSize === s ? 1.5 : 0,
                      borderColor: theme.primary_color,
                    },
                  ]}
                >
                  <Text style={{ color: onSurface, fontWeight: '700', fontSize: 11 }}>
                    {s}px
                  </Text>
                </Pressable>
              ))}

              {[0.5, 1].map((op) => (
                <Pressable
                  key={op}
                  onPress={() => setBrushOpacity(op)}
                  style={[
                    styles.miniChip,
                    {
                      backgroundColor:
                        brushOpacity === op
                          ? `${theme.primary_color}28`
                          : `${theme.primary_color}10`,
                    },
                  ]}
                >
                  <Text style={{ color: onSurface, fontWeight: '700', fontSize: 11 }}>
                    {Math.round(op * 100)}%
                  </Text>
                </Pressable>
              ))}
            </View>

            {/* Paleta de colores */}
            <View style={styles.swatchRow}>
              {PALETTE.map((hex) => (
                <Pressable
                  key={hex}
                  onPress={() => {
                    setColor(hex);
                    setTool('pen');
                  }}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: hex,
                      borderColor:
                        color === hex && tool === 'pen'
                          ? theme.primary_color
                          : 'rgba(15,23,42,0.2)',
                      borderWidth: color === hex && tool === 'pen' ? 3 : 1,
                    },
                  ]}
                />
              ))}
            </View>

            {/* Capas */}
            <View style={{ gap: 8, marginTop: 4 }}>
              <View style={styles.layerHead}>
                <Text style={{ color: onSurface, fontWeight: '800', fontSize: 14 }}>
                  Capas ({layers.length}/{MAX_DRAWING_LAYERS})
                </Text>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  <Pressable
                    disabled={busy || layers.length >= MAX_DRAWING_LAYERS}
                    onPress={() => void handleAddLayer('top')}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: `${theme.primary_color}18`,
                        opacity: layers.length >= MAX_DRAWING_LAYERS ? 0.4 : 1,
                      },
                    ]}
                  >
                    <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 11 }}>
                      + Arriba
                    </Text>
                  </Pressable>
                  <Pressable
                    disabled={busy || layers.length >= MAX_DRAWING_LAYERS}
                    onPress={() => void handleAddLayer('bottom')}
                    style={[
                      styles.miniChip,
                      {
                        backgroundColor: `${theme.primary_color}18`,
                        opacity: layers.length >= MAX_DRAWING_LAYERS ? 0.4 : 1,
                      },
                    ]}
                  >
                    <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 11 }}>
                      + Abajo
                    </Text>
                  </Pressable>
                </View>
              </View>

              {orderedLayersTopFirst.map((layer) => {
                const isSelected = layer.id === activeLayerId;
                return (
                  <Pressable
                    key={layer.id}
                    onPress={() => setActiveLayerId(layer.id)}
                    style={[
                      styles.layerRow,
                      {
                        backgroundColor: isSelected
                          ? `${theme.primary_color}18`
                          : theme.background_color,
                        borderColor: isSelected
                          ? theme.primary_color
                          : 'rgba(15,23,42,0.08)',
                      },
                    ]}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ color: onSurface, fontWeight: '800', fontSize: 13 }}>
                        {layer.name}
                      </Text>
                      <Text style={{ color: mutedColor, fontSize: 11 }}>
                        {layer.strokes.length} trazo(s) ·{' '}
                        {layer.locked ? 'Bloqueada' : 'Editable'}
                      </Text>
                    </View>

                    <Pressable
                      onPress={() => void handleMoveLayer(layer.id, 1)}
                      style={styles.layerIcon}
                    >
                      <Ionicons name="arrow-up" size={16} color={onSurface} />
                    </Pressable>
                    <Pressable
                      onPress={() => void handleMoveLayer(layer.id, -1)}
                      style={styles.layerIcon}
                    >
                      <Ionicons name="arrow-down" size={16} color={onSurface} />
                    </Pressable>
                    <Pressable
                      onPress={() => toggleLayerField(layer.id, 'visible')}
                      style={styles.layerIcon}
                    >
                      <Ionicons
                        name={layer.visible ? 'eye' : 'eye-off'}
                        size={16}
                        color={layer.visible ? theme.primary_color : mutedColor}
                      />
                    </Pressable>
                    <Pressable
                      onPress={() => toggleLayerField(layer.id, 'locked')}
                      style={styles.layerIcon}
                    >
                      <Ionicons
                        name={layer.locked ? 'lock-closed' : 'lock-open'}
                        size={16}
                        color={layer.locked ? '#D97706' : mutedColor}
                      />
                    </Pressable>
                    {layers.length > 1 ? (
                      <Pressable
                        onPress={() => void handleDeleteLayer(layer)}
                        style={styles.layerIcon}
                      >
                        <Ionicons name="trash-outline" size={16} color="#DC2626" />
                      </Pressable>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            {/* Acciones de turno / finalizar */}
            <View style={{ gap: 8, marginTop: 4 }}>
              <PrimaryButton
                label={
                  busy
                    ? 'Guardando…'
                    : hasUnsaved
                      ? 'Guardar turno *'
                      : 'Guardar turno'
                }
                disabled={busy}
                onPress={() => void handleSaveTurn()}
              />
              <PrimaryButton
                label="Finalizar y guardar en Drive 🎨"
                variant="outline"
                disabled={busy}
                onPress={() => void handleFinalize()}
              />
              <Pressable
                disabled={busy}
                onPress={() => void handleDiscardActive()}
                style={{ alignSelf: 'center', paddingVertical: 4 }}
              >
                <Text style={{ color: '#DC2626', fontWeight: '700', fontSize: 12 }}>
                  Descartar dibujo actual
                </Text>
              </Pressable>
            </View>
          </View>
        )}

        {/* Galería de dibujos terminados */}
        <View style={{ gap: 10, marginTop: 4 }}>
          <View style={styles.layerHead}>
            <Text style={[styles.sectionTitle, { color: onBackground }]}>
              Galería de dibujos
            </Text>
            <Text style={{ color: mutedColor, fontSize: 12, fontWeight: '700' }}>
              {completed.length} terminado(s)
            </Text>
          </View>

          {completed.length === 0 ? (
            <Text style={{ color: mutedColor, textAlign: 'center', padding: 14 }}>
              Cuando terminen su primer dibujo, aparecerá aquí y en el calendario.
            </Text>
          ) : (
            <View style={styles.galleryGrid}>
              {completed.map((item) => {
                const src = item.drive_file_id
                  ? buildDriveImageSource(item.drive_file_id, accessToken)
                  : null;
                return (
                  <Pressable
                    key={item.id}
                    onPress={() => setViewing(item)}
                    style={[
                      styles.galleryCard,
                      {
                        backgroundColor: theme.surface_color,
                        borderColor: `${theme.primary_color}20`,
                      },
                    ]}
                  >
                    {src ? (
                      <Image
                        source={src}
                        style={styles.galleryImg}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={styles.galleryImg} />
                    )}
                    <View style={{ padding: 10, gap: 2 }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: onSurface, fontWeight: '800', fontSize: 13 }}
                      >
                        {item.title}
                      </Text>
                      <Text style={{ color: mutedColor, fontSize: 11 }}>
                        {(item.drawing_date ?? item.completed_at ?? '').slice(0, 10)}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <Modal
        visible={Boolean(viewing)}
        transparent
        animationType="fade"
        onRequestClose={() => setViewing(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.surface_color },
            ]}
          >
            {viewing ? (
              <>
                <View style={styles.layerHead}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: onSurface, fontWeight: '800', fontSize: 17 }}>
                      {viewing.title}
                    </Text>
                    <Text style={{ color: mutedColor, fontSize: 12 }}>
                      Por {authorName(viewing.created_by)} ·{' '}
                      {(viewing.drawing_date ?? viewing.completed_at ?? '').slice(0, 10)}
                    </Text>
                  </View>
                  <Pressable onPress={() => setViewing(null)}>
                    <Ionicons name="close" size={24} color={onSurface} />
                  </Pressable>
                </View>

                {viewing.drive_file_id ? (
                  <Image
                    source={buildDriveImageSource(viewing.drive_file_id, accessToken) ?? undefined}
                    style={styles.modalImg}
                    contentFit="contain"
                  />
                ) : null}

                <View style={styles.modalFoot}>
                  <Pressable onPress={() => void handleDeleteCompleted(viewing)}>
                    <Text style={{ color: '#DC2626', fontWeight: '800', fontSize: 13 }}>
                      Eliminar dibujo
                    </Text>
                  </Pressable>
                  <Pressable onPress={() => setViewing(null)}>
                    <Text style={{ color: theme.primary_color, fontWeight: '800', fontSize: 13 }}>
                      Cerrar
                    </Text>
                  </Pressable>
                </View>
              </>
            ) : null}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  card: {
    borderRadius: 22,
    padding: 16,
    gap: 12,
    borderWidth: 1,
  },
  input: {
    borderWidth: 1.5,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  toolRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
  },
  toolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 999,
  },
  iconPill: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniChip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  swatchRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  swatch: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  layerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  layerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1.5,
  },
  layerIcon: {
    padding: 5,
  },
  galleryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  galleryCard: {
    width: '48%',
    flexGrow: 1,
    borderRadius: 18,
    overflow: 'hidden',
    borderWidth: 1,
  },
  galleryImg: {
    width: '100%',
    aspectRatio: 1,
    backgroundColor: '#FFFFFF',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    justifyContent: 'center',
    padding: 18,
  },
  modalCard: {
    borderRadius: 24,
    padding: 18,
    gap: 14,
  },
  modalImg: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
  },
  modalFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
});
