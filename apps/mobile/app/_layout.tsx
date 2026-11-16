// SPDX-License-Identifier: HAU
import { useEffect } from "react";
import { Stack, router } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useFonts, Poppins_600SemiBold, Poppins_700Bold } from "@expo-google-fonts/poppins";
import { Inter_400Regular, Inter_600SemiBold, Inter_700Bold } from "@expo-google-fonts/inter";
import { onSessionCleared } from "@/lib/api";
import { ReportDraftProvider } from "@/lib/ReportDraftContext";
import { startAutoSync } from "@/lib/offlineQueue";
import { colors } from "@/theme";

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [loaded] = useFonts({ Poppins_600SemiBold, Poppins_700Bold, Inter_400Regular, Inter_600SemiBold, Inter_700Bold });

  useEffect(() => {
    if (loaded) SplashScreen.hideAsync();
  }, [loaded]);

  useEffect(() => startAutoSync(), []); // flush offline reports whenever the phone reconnects

  // Kapag na-expire yung session (401 galing sa server), ibalik sa Login kahit nasaang screen.
  // Yung normal na Log Out, yung Profile screen na mismo ang nagre-redirect.
  useEffect(
    () =>
      onSessionCleared((expired) => {
        if (expired) router.replace("/(auth)/login");
      }),
    [],
  );

  if (!loaded) return null;

  return (
    <SafeAreaProvider>
      <ReportDraftProvider>
        <StatusBar style="dark" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
      </ReportDraftProvider>
    </SafeAreaProvider>
  );
}
