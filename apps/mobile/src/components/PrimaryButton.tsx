import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import type { LucideIcon } from "lucide-react-native";
import { colors, fonts, radius } from "@/theme";

interface Props {
  title: string;
  onPress?: () => void;
  icon?: LucideIcon;
  variant?: "primary" | "outline" | "danger";
  disabled?: boolean;
  loading?: boolean;
}

/** Big 52px button (Log In, Next, Submit Report, Log Out). */
export function PrimaryButton({ title, onPress, icon: Icon, variant = "primary", disabled, loading }: Props) {
  const v = variants[variant];
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [styles.btn, v.btn, (disabled || pressed) && { opacity: disabled ? 0.5 : 0.85 }]}
    >
      {loading ? (
        <ActivityIndicator color={v.text.color} />
      ) : (
        <View style={styles.row}>
          {Icon && <Icon size={20} color={v.text.color} />}
          <Text style={[styles.text, v.text]}>{title}</Text>
        </View>
      )}
    </Pressable>
  );
}

const variants = {
  primary: { btn: { backgroundColor: colors.green }, text: { color: colors.white } },
  outline: { btn: { backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border }, text: { color: colors.ink } },
  danger: { btn: { backgroundColor: "#fdecec" }, text: { color: colors.danger } },
};

const styles = StyleSheet.create({
  btn: { height: 52, borderRadius: radius.lg, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  text: { fontFamily: fonts.headingSemi, fontSize: 15 },
});
