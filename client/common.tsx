import type { PluginTheme } from "@getpaseo/plugin";
import { Pressable, Text, View } from "react-native";

export type Theme = PluginTheme;

export function Button({
  theme,
  label,
  onPress,
  disabled,
  primary,
}: {
  theme: Theme;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderRadius: 8,
        alignSelf: "flex-start",
        opacity: disabled ? 0.5 : 1,
        backgroundColor: primary ? theme.colors.accent : theme.colors.surface2,
        borderWidth: 1,
        borderColor: primary ? theme.colors.accent : theme.colors.border,
      }}
    >
      <Text style={{ color: primary ? theme.colors.accentForeground : theme.colors.foreground, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function Muted({ theme, children }: { theme: Theme; children: React.ReactNode }) {
  return <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{children}</Text>;
}

export function ErrorText({ theme, children }: { theme: Theme; children: React.ReactNode }) {
  return <Text style={{ color: theme.colors.statusDanger, fontSize: 13 }}>{children}</Text>;
}

export function Card({ theme, children }: { theme: Theme; children: React.ReactNode }) {
  return (
    <View
      style={{
        backgroundColor: theme.colors.surface1,
        borderColor: theme.colors.border,
        borderWidth: 1,
        borderRadius: 10,
        padding: 12,
        gap: 6,
      }}
    >
      {children}
    </View>
  );
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
