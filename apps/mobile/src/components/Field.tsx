import { Text, TextInput, View, type TextInputProps } from 'react-native';
import { useApp } from '../lib/app-context';

export function Field({
  label,
  hint,
  ...inputProps
}: TextInputProps & { label: string; hint?: string }) {
  const { theme } = useApp();

  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontWeight: '600', color: '#374151', fontSize: 13 }}>
        {label}
      </Text>
      <TextInput
        {...inputProps}
        placeholderTextColor="#9CA3AF"
        style={{
          backgroundColor: theme.surface_color,
          borderWidth: 1,
          borderColor: '#E5E7EB',
          borderRadius: 12,
          paddingHorizontal: 14,
          paddingVertical: 12,
          fontSize: 15,
          color: '#111827',
        }}
      />
      {hint ? <Text style={{ color: '#9CA3AF', fontSize: 12 }}>{hint}</Text> : null}
    </View>
  );
}
