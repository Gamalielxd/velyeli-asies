import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import Animated, { FadeInUp, FadeOutUp } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export type ToastKind = 'warning' | 'success' | 'error' | 'info';

export interface ToastNotice {
  id: number;
  kind: ToastKind;
  title: string;
  message?: string;
}

const PALETTE: Record<
  ToastKind,
  { bg: string; border: string; iconBg: string; iconColor: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  warning: {
    bg: '#FFFFFF',
    border: '#FDE68A',
    iconBg: '#FEF3C7',
    iconColor: '#D97706',
    icon: 'cloud-offline-outline',
  },
  success: {
    bg: '#FFFFFF',
    border: '#A7F3D0',
    iconBg: '#DCFCE7',
    iconColor: '#059669',
    icon: 'checkmark-circle',
  },
  error: {
    bg: '#FFFFFF',
    border: '#FECACA',
    iconBg: '#FEE2E2',
    iconColor: '#DC2626',
    icon: 'alert-circle',
  },
  info: {
    bg: '#FFFFFF',
    border: '#BFDBFE',
    iconBg: '#DBEAFE',
    iconColor: '#2563EB',
    icon: 'information-circle',
  },
};

export function TopToast({
  toast,
  onDismiss,
  durationMs = 3800,
}: {
  toast: ToastNotice | null;
  onDismiss: () => void;
  durationMs?: number;
}) {
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(onDismiss, durationMs);
    return () => clearTimeout(timer);
  }, [toast, durationMs, onDismiss]);

  if (!toast) return null;

  const style = PALETTE[toast.kind];

  return (
    <Animated.View
      key={toast.id}
      entering={FadeInUp.duration(260).springify().damping(18)}
      exiting={FadeOutUp.duration(220)}
      style={{
        position: 'absolute',
        top: insets.top + 10,
        left: 16,
        right: 16,
        zIndex: 999,
        elevation: 16,
      }}
      pointerEvents="box-none"
    >
      <Pressable
        onPress={onDismiss}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          backgroundColor: style.bg,
          borderWidth: 1.5,
          borderColor: style.border,
          borderRadius: 18,
          paddingVertical: 12,
          paddingHorizontal: 14,
          shadowColor: '#0F172A',
          shadowOpacity: 0.16,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 8 },
          elevation: 12,
        }}
      >
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 18,
            backgroundColor: style.iconBg,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Ionicons name={style.icon} size={20} color={style.iconColor} />
        </View>
        <View style={{ flex: 1, gap: 1 }}>
          <Text style={{ fontWeight: '800', fontSize: 14, color: '#111827' }}>
            {toast.title}
          </Text>
          {toast.message ? (
            <Text style={{ fontSize: 12, color: '#4B5563', lineHeight: 17 }}>
              {toast.message}
            </Text>
          ) : null}
        </View>
        <Ionicons name="close" size={18} color="#9CA3AF" />
      </Pressable>
    </Animated.View>
  );
}
