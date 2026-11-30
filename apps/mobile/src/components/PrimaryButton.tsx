import {
  ActivityIndicator,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useApp } from '../lib/app-context';
import { getContrastTextColor } from '../lib/theme';
import { ScalePressable } from './Motion';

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
      ? getContrastTextColor(theme.primary_color)
      : variant === 'danger'
        ? '#B91C1C'
        : theme.primary_color;

  return (
    <ScalePressable
      onPress={onPress}
      disabled={isDisabled}
      scaleTo={0.97}
      style={[
        {
          backgroundColor,
          borderWidth: variant === 'outline' ? 1.5 : 0,
          borderColor: theme.primary_color,
          borderRadius: 16,
          paddingVertical: 15,
          paddingHorizontal: 18,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: isDisabled ? 0.6 : 1,
          shadowColor: variant === 'solid' ? theme.primary_color : '#0F172A',
          shadowOpacity: variant === 'solid' ? 0.25 : 0,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 6 },
          elevation: variant === 'solid' ? 4 : 0,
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
    </ScalePressable>
  );
}
