import {
  ActivityIndicator,
  Pressable,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useApp } from '../lib/app-context';

export function PrimaryButton({
  label,
  onPress,
  loading,
  disabled,
  variant = 'solid',
  style,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  variant?: 'solid' | 'outline' | 'danger';
  style?: StyleProp<ViewStyle>;
}) {
  const { theme } = useApp();
  const isDisabled = disabled || loading;

  const backgroundColor =
    variant === 'solid'
      ? theme.primary_color
      : variant === 'danger'
        ? '#FEE2E2'
        : 'transparent';
  const textColor =
    variant === 'solid'
      ? '#FFFFFF'
      : variant === 'danger'
        ? '#B91C1C'
        : theme.primary_color;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      style={({ pressed }) => [
        {
          backgroundColor,
          borderWidth: variant === 'outline' ? 1.5 : 0,
          borderColor: theme.primary_color,
          borderRadius: 14,
          paddingVertical: 14,
          paddingHorizontal: 18,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: isDisabled ? 0.6 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={textColor} />
      ) : (
        <Text style={{ color: textColor, fontWeight: '700', fontSize: 16 }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}
