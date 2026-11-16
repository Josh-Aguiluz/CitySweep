// SPDX-License-Identifier: HAU
import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Lock } from "lucide-react-native";
import { PrimaryButton } from "@/components/PrimaryButton";
import { FormMessage, ScreenHeader } from "@/components/ScreenHeader";
import { TextField } from "@/components/TextField";
import { ApiError, changePassword, firstValidationError } from "@/lib/api";
import { errorMessage } from "@/lib/useApiData";
import { colors, fonts } from "@/theme";

const EMPTY = { current: "", next: "", confirm: "" };

/** Change Password — POST /auth/change-password. Kailangan tama yung current password. */
export default function ChangePasswordScreen() {
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const set = (k: keyof typeof EMPTY) => (v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setDone(false);
  };

  async function onSubmit() {
    setDone(false);
    if (!form.current) return setError("Enter your current password.");
    if (form.next.length < 8) return setError("New password must be at least 8 characters.");
    if (form.next !== form.confirm) return setError("New passwords do not match.");
    if (form.next === form.current) return setError("New password must be different from the current password.");

    setError(null);
    setSaving(true);
    try {
      await changePassword(form.current, form.next);
      setForm(EMPTY);
      setDone(true);
    } catch (e) {
      // 400 na may string message = mali yung current password (or same yung luma at bago).
      // Sinasabi na ng server kung alin, kaya yun na mismo ang ipinapakita.
      if (e instanceof ApiError && e.status === 429) setError("Too many attempts. Please try again later.");
      else setError(firstValidationError(e) ?? errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Change Password" />
        <Text style={styles.intro}>Enter your current password, then choose a new one.</Text>

        <TextField label="Current Password" icon={Lock} password placeholder="Your current password" autoCapitalize="none" value={form.current} onChangeText={set("current")} />
        <TextField label="New Password" icon={Lock} password placeholder="At least 8 characters" autoCapitalize="none" value={form.next} onChangeText={set("next")} />
        <TextField label="Confirm New Password" icon={Lock} password placeholder="Re-enter new password" autoCapitalize="none" value={form.confirm} onChangeText={set("confirm")} />

        {error ? <FormMessage tone="error" text={error} /> : null}
        {done ? <FormMessage tone="success" text="Password changed. Use your new password the next time you log in." /> : null}

        <View style={{ marginTop: 24 }}>
          <PrimaryButton title="Change Password" onPress={onSubmit} loading={saving} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40 },
  intro: { marginTop: 12, fontFamily: fonts.body, fontSize: 14, lineHeight: 21, color: colors.muted },
});
