import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Link, router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Check, ChevronLeft, Lock, Mail, Phone, User } from "lucide-react-native";
import { TextField } from "@/components/TextField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { register, setToken } from "@/lib/api";
import { colors, fonts, radius } from "@/theme";

function Checkbox({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <Pressable onPress={onToggle} style={styles.checkRow}>
      <View style={[styles.checkbox, checked && styles.checkboxOn]}>{checked && <Check size={16} color="#fff" />}</View>
      <Text style={styles.checkText}>{children}</Text>
    </Pressable>
  );
}

/** Figma: "Sign Up" (node 19:86) */
export default function SignUpScreen() {
  const [form, setForm] = useState({ fullName: "", contactNumber: "", email: "", password: "", confirm: "" });
  const [agreed, setAgreed] = useState(false);
  const [adult, setAdult] = useState(false); // manuscript: 18+ only — not in Figma yet, add it there too
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function onSubmit() {
    if (form.password.length < 8) return setError("Password must be at least 8 characters.");
    if (form.password !== form.confirm) return setError("Passwords do not match.");
    if (!agreed || !adult) return setError("Please tick both boxes to continue.");
    setError(null);
    setLoading(true);
    try {
      const res = await register({
        fullName: form.fullName, contactNumber: form.contactNumber, email: form.email, password: form.password,
        agreedToPrivacyNotice: true, confirmedAdult: true,
      });
      await setToken(res.token);
      router.replace("/(tabs)");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <Pressable onPress={() => router.back()} style={styles.back}><ChevronLeft size={22} color={colors.ink} /></Pressable>
        <Text style={styles.title}>Create your account</Text>
        <Text style={styles.subtitle}>Join your barangay in keeping Sapang Biabas clean.</Text>

        <TextField label="Full Name" icon={User} placeholder="Juan Dela Cruz" value={form.fullName} onChangeText={set("fullName")} />
        <TextField label="Contact Number" icon={Phone} placeholder="+63 9XX XXX XXXX" keyboardType="phone-pad" value={form.contactNumber} onChangeText={set("contactNumber")} />
        <TextField label="Email Address" icon={Mail} placeholder="you@email.com" keyboardType="email-address" autoCapitalize="none" value={form.email} onChangeText={set("email")} />
        <TextField label="Password" icon={Lock} password placeholder="At least 8 characters" value={form.password} onChangeText={set("password")} />
        <TextField label="Confirm Password" icon={Lock} password placeholder="Re-enter password" value={form.confirm} onChangeText={set("confirm")} />

        <Checkbox checked={agreed} onToggle={() => setAgreed((a) => !a)}>
          I agree to the <Text style={styles.linkInline}>Data Privacy Notice</Text> and <Text style={styles.linkInline}>Terms of Use</Text>
        </Checkbox>
        <Checkbox checked={adult} onToggle={() => setAdult((a) => !a)}>I am 18 years old or above</Checkbox>

        {error && <Text style={styles.error}>{error}</Text>}
        <View style={{ marginTop: 24 }}>
          <PrimaryButton title="Create Account" onPress={onSubmit} loading={loading} />
        </View>
        <View style={styles.footer}>
          <Text style={styles.footerText}>Already registered? </Text>
          <Link href="/(auth)/login"><Text style={styles.linkInline}>Log In</Text></Link>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 40 },
  back: {
    width: 36, height: 36, borderRadius: radius.pill, alignItems: "center", justifyContent: "center",
    backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, marginBottom: 12,
  },
  title: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 39, color: colors.ink },
  subtitle: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.muted, marginBottom: 8 },
  checkRow: { flexDirection: "row", gap: 12, marginTop: 18, alignItems: "flex-start" },
  checkbox: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, alignItems: "center", justifyContent: "center" },
  checkboxOn: { backgroundColor: colors.green, borderColor: colors.green },
  checkText: { flex: 1, fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.ink },
  linkInline: { fontFamily: fonts.headingSemi, color: colors.green },
  error: { fontFamily: fonts.body, color: colors.danger, marginTop: 12 },
  footer: { flexDirection: "row", justifyContent: "center", marginTop: 16 },
  footerText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
});
