// SPDX-License-Identifier: HAU
import { useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Link, router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Lock, Mail } from "lucide-react-native";
import { TextField } from "@/components/TextField";
import { PrimaryButton } from "@/components/PrimaryButton";
import { login, setToken } from "@/lib/api";
import { errorMessage } from "@/lib/useApiData";
import { colors, fonts } from "@/theme";

/** Figma: "LOGIN" (node 18:6) */
export default function LoginScreen() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onLogin() {
    // TEMP (dev build lang): empty login para ma-click through yung UI kahit walang server.
    // Walang token dito, kaya error state ang lalabas sa mga screen. Tanggalin bago mag-UAT.
    if (__DEV__ && identifier === "" && password === "") return router.replace("/(tabs)");

    setError(null);
    setLoading(true);
    try {
      const res = await login(identifier.trim(), password);
      await setToken(res.token); // naka-save sa secure store, kaya hindi na kailangang mag-login ulit
      router.replace("/(tabs)");
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <Image source={require("../../assets/images/logo.png")} style={styles.logo} />
            <Text style={styles.title}>Welcome back</Text>
            <Text style={styles.subtitle}>Log in to continue reporting</Text>
          </View>

          <TextField label="Email or phone" icon={Mail} value={identifier} onChangeText={setIdentifier}
            autoCapitalize="none" keyboardType="email-address" placeholder="jomar.delacruz@gmail.com" />
          <TextField label="Password" icon={Lock} password value={password} onChangeText={setPassword} />

          <Pressable style={styles.forgot} onPress={() => { /* TODO(team): forgot-password flow */ }}>
            <Text style={styles.link}>Forgot password?</Text>
          </Pressable>

          {error && <Text style={styles.error}>{error}</Text>}
          <PrimaryButton title="Log In" onPress={onLogin} loading={loading} />

          <View style={styles.footer}>
            <Text style={styles.footerText}>Don&apos;t have an account? </Text>
            <Link href="/(auth)/signup"><Text style={styles.link}>Sign Up</Text></Link>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 32 },
  header: { alignItems: "center", marginBottom: 16 },
  logo: { width: 83, height: 83, resizeMode: "contain" },
  title: { fontFamily: fonts.heading, fontSize: 26, lineHeight: 39, color: colors.ink, marginTop: 8 },
  subtitle: { fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.muted },
  forgot: { alignSelf: "flex-end", paddingVertical: 16 },
  link: { fontFamily: fonts.headingSemi, fontSize: 13, color: colors.green },
  error: { fontFamily: fonts.body, color: colors.danger, marginBottom: 12 },
  footer: { flexDirection: "row", justifyContent: "center", alignItems: "center", marginTop: 28 },
  footerText: { fontFamily: fonts.body, fontSize: 14, color: colors.muted },
});
