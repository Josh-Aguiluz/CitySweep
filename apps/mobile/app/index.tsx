// SPDX-License-Identifier: HAU
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { Redirect } from "expo-router";
import { restoreSession } from "@/lib/api";
import { colors } from "@/theme";

/** Unang screen: tinitingnan kung may naka-save na login. Meron -> Home, wala -> Login. */
export default function Index() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null); // null = chine-check pa

  useEffect(() => {
    let active = true;
    restoreSession()
      .then((ok) => active && setSignedIn(ok))
      .catch(() => active && setSignedIn(false));
    return () => {
      active = false;
    };
  }, []);

  if (signedIn === null) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.bg }}>
        <ActivityIndicator color={colors.green} />
      </View>
    );
  }
  return <Redirect href={signedIn ? "/(tabs)" : "/(auth)/login"} />;
}
