import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, Text, View } from 'react-native';
import Animated, { FadeIn, ZoomIn } from 'react-native-reanimated';

export interface ConfirmOptions {
  title: string;
  message: string;
  warning?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
}

export interface PendingConfirm extends ConfirmOptions {
  resolve: (accepted: boolean) => void;
}

export function ConfirmModal({
  request,
  onRespond,
}: {
  request: PendingConfirm | null;
  onRespond: (accepted: boolean) => void;
}) {
  if (!request) return null;

  const isWarning = request.tone === 'warning';
  const accent = isWarning ? '#D97706' : '#DC2626';
  const ringBg = isWarning ? '#FEF3C7' : '#FEE2E2';
  const warnBg = isWarning ? '#FFFBEB' : '#FEF2F2';
  const warnBorder = isWarning ? '#FDE68A' : '#FECACA';
  const warnText = isWarning ? '#92400E' : '#991B1B';

  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={() => onRespond(false)}
    >
      <Animated.View
        entering={FadeIn.duration(160)}
        style={{
          flex: 1,
          backgroundColor: 'rgba(15, 23, 42, 0.58)',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 24,
        }}
      >
        <Pressable
          onPress={() => onRespond(false)}
          style={{ position: 'absolute', inset: 0 }}
        />

        <Animated.View
          entering={ZoomIn.duration(220)}
          style={{
            width: '100%',
            maxWidth: 360,
            backgroundColor: '#FFFFFF',
            borderRadius: 24,
            padding: 22,
            alignItems: 'center',
            gap: 10,
            borderWidth: 1,
            borderColor: warnBorder,
            shadowColor: '#0F172A',
            shadowOpacity: 0.28,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 12 },
            elevation: 16,
          }}
        >
          <View
            style={{
              width: 60,
              height: 60,
              borderRadius: 30,
              backgroundColor: ringBg,
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 4,
            }}
          >
            <Ionicons name="warning" size={30} color={accent} />
          </View>

          <Text
            style={{
              fontSize: 19,
              fontWeight: '800',
              color: '#111827',
              textAlign: 'center',
              letterSpacing: -0.3,
            }}
          >
            {request.title}
          </Text>

          <Text
            style={{
              fontSize: 14,
              color: '#4B5563',
              textAlign: 'center',
              lineHeight: 20,
            }}
          >
            {request.message}
          </Text>

          {request.warning ? (
            <View
              style={{
                width: '100%',
                marginTop: 4,
                padding: 12,
                borderRadius: 14,
                backgroundColor: warnBg,
                borderWidth: 1,
                borderColor: warnBorder,
              }}
            >
              <Text style={{ fontSize: 12.5, color: warnText, lineHeight: 18 }}>
                <Text style={{ fontWeight: '800' }}>Advertencia: </Text>
                {request.warning}
              </Text>
            </View>
          ) : null}

          <View
            style={{
              flexDirection: 'row',
              gap: 10,
              width: '100%',
              marginTop: 10,
            }}
          >
            <Pressable
              onPress={() => onRespond(false)}
              style={{
                flex: 1,
                paddingVertical: 13,
                borderRadius: 14,
                backgroundColor: '#F3F4F6',
                alignItems: 'center',
              }}
            >
              <Text style={{ fontWeight: '700', color: '#374151', fontSize: 14 }}>
                {request.cancelLabel ?? 'Cancelar'}
              </Text>
            </Pressable>

            <Pressable
              onPress={() => onRespond(true)}
              style={{
                flex: 1,
                paddingVertical: 13,
                borderRadius: 14,
                backgroundColor: accent,
                alignItems: 'center',
              }}
            >
              <Text style={{ fontWeight: '800', color: '#FFFFFF', fontSize: 14 }}>
                {request.confirmLabel ?? 'Sí, eliminar'}
              </Text>
            </Pressable>
          </View>
        </Animated.View>
      </Animated.View>
    </Modal>
  );
}
