import { Image } from 'expo-image';
import { Text, View } from 'react-native';
import { useApp } from '../lib/app-context';
import { resolveAvatarUri } from '../lib/media';
import { getContrastTextColor } from '../lib/theme';

export function Avatar({
  avatarUrl,
  name,
  size = 44,
}: {
  avatarUrl?: string | null;
  name?: string | null;
  size?: number;
}) {
  const { theme, accessToken } = useApp();
  const uri = resolveAvatarUri(avatarUrl, accessToken);
  const initial = (name?.trim()[0] ?? 'V').toUpperCase();
  const onPrimary = getContrastTextColor(theme.primary_color);

  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          borderWidth: 2,
          borderColor: theme.primary_color,
          backgroundColor: theme.surface_color,
        }}
        contentFit="cover"
        cachePolicy="memory-disk"
      />
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: theme.primary_color,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Text
        style={{
          color: onPrimary,
          fontSize: Math.round(size * 0.42),
          fontWeight: '800',
        }}
      >
        {initial}
      </Text>
    </View>
  );
}
