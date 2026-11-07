import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { Eye, EyeOff, type LucideIcon } from "lucide-react-native";
import { colors, fonts, radius } from "@/theme";

interface Props extends TextInputProps {
  label: string;
  icon: LucideIcon;
  password?: boolean;
}

/** Labeled input with a leading icon (Login / Sign Up in Figma): 52px tall, 16px radius. */
export function TextField({ label, icon: Icon, password, style, ...input }: Props) {
  const [hidden, setHidden] = useState(!!password);
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={[styles.box, focused && styles.boxFocused]}>
        <Icon size={18} color={colors.muted} />
        <TextInput
          {...input}
          secureTextEntry={hidden}
          onFocus={(e) => { setFocused(true); input.onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); input.onBlur?.(e); }}
          placeholderTextColor="rgba(100,114,107,0.7)"
          style={[styles.input, style]}
        />
        {password && (
          <Pressable onPress={() => setHidden((h) => !h)} hitSlop={8}>
            {hidden ? <Eye size={18} color={colors.muted} /> : <EyeOff size={18} color={colors.muted} />}
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 16 },
  label: { fontFamily: fonts.headingSemi, fontSize: 13, lineHeight: 20, color: colors.muted, marginBottom: 6 },
  box: {
    height: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 16,
    backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg,
  },
  boxFocused: { borderColor: colors.green },
  input: { flex: 1, fontFamily: fonts.body, fontSize: 15, color: colors.ink },
});
