// SPDX-License-Identifier: HAU
import { useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Mail, Phone, User } from "lucide-react-native";
import { PrimaryButton } from "@/components/PrimaryButton";
import { FormMessage, ScreenHeader } from "@/components/ScreenHeader";
import { ErrorState, LoadingState } from "@/components/ScreenState";
import { TextField } from "@/components/TextField";
import { firstValidationError, getMe, updateProfile } from "@/lib/api";
import { errorMessage, useApiData } from "@/lib/useApiData";
import { colors, fonts } from "@/theme";

// Same rule sa server (PATCH /auth/me): numbers, space, +, -, ( ) lang, 7 to 20 characters.
const CONTACT_PATTERN = /^\+?[0-9 ()-]{7,20}$/;

/** Edit Profile — full name at contact number lang. Hindi napapalitan dito yung email. */
export default function EditProfileScreen() {
  const { data: me, setData: setMe, error: loadError, loading, retry } = useApiData(getMe);
  const [fullName, setFullName] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  // Isang beses lang nilalagay yung laman ng form, para hindi mabura yung tina-type ng user
  // kapag nag-reload yung profile.
  const filled = useRef(false);
  useEffect(() => {
    if (!me || filled.current) return;
    filled.current = true;
    setFullName(me.full_name);
    setContactNumber(me.contact_number ?? "");
  }, [me]);

  async function onSave() {
    if (!me) return;
    const name = fullName.trim();
    const contact = contactNumber.trim();
    setSaved(false);

    if (name.length < 2) return setError("Please enter your full name (at least 2 characters).");
    if (name.length > 100) return setError("Full name is too long (100 characters max).");
    // Hindi pa kayang burahin ng server yung contact number, kaya bawal iwanang blangko kapag meron na.
    if (!contact && me.contact_number) return setError("Contact number can't be empty.");
    if (contact && !CONTACT_PATTERN.test(contact)) {
      return setError("Enter a valid contact number (7 to 20 digits; +, spaces and dashes are okay).");
    }

    // Yung nagbago lang ang sine-send.
    const changes: { fullName?: string; contactNumber?: string } = {};
    if (name !== me.full_name) changes.fullName = name;
    if (contact && contact !== (me.contact_number ?? "")) changes.contactNumber = contact;
    if (Object.keys(changes).length === 0) return setError("Nothing changed yet.");

    setError(null);
    setSaving(true);
    try {
      // Pinapalitan na rin ng updateProfile yung naka-cache na profile (Home greeting, Profile tab).
      const updated = await updateProfile(changes);
      setMe(updated);
      setFullName(updated.full_name);
      setContactNumber(updated.contact_number ?? "");
      setSaved(true);
    } catch (e) {
      setError(firstValidationError(e) ?? errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Edit Profile" />

        {me ? (
          <>
            <TextField
              label="Full Name" icon={User} placeholder="Juan Dela Cruz" maxLength={100}
              value={fullName} onChangeText={(v) => { setFullName(v); setSaved(false); }}
            />
            <TextField
              label="Contact Number" icon={Phone} placeholder="+63 9XX XXX XXXX" keyboardType="phone-pad" maxLength={20}
              value={contactNumber} onChangeText={(v) => { setContactNumber(v); setSaved(false); }}
            />
            <TextField label="Email Address" icon={Mail} value={me.email} editable={false} style={{ color: colors.muted }} />
            <Text style={styles.hint}>Your email address can&apos;t be changed here.</Text>

            {error ? <FormMessage tone="error" text={error} /> : null}
            {saved ? <FormMessage tone="success" text="Profile updated." /> : null}

            <View style={{ marginTop: 24 }}>
              <PrimaryButton title="Save Changes" onPress={onSave} loading={saving} />
            </View>
          </>
        ) : loading ? (
          <LoadingState label="Loading your profile…" />
        ) : (
          <ErrorState message={loadError ?? "Couldn't load your profile."} onRetry={retry} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  container: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 40 },
  hint: { marginTop: 6, fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.muted },
});
