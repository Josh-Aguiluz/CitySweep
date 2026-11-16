// SPDX-License-Identifier: HAU
import { StyleSheet, Text, View } from "react-native";
import { useNetInfo } from "@react-native-community/netinfo";
import { useQueue } from "@/components/PendingReports";
import { colors, fonts, radius } from "@/theme";

/**
 * "Online / Offline" pill (Figma status bar) + bilang ng reports na nasa phone pa.
 * Pang-display lang ito: binabasa lang yung NetInfo at yung offline queue, walang binabago sa upload.
 * Same na rule ng queue ang gamit para sa "online" (connected at hindi sure na walang internet).
 */
export function ConnectivityPill() {
  const net = useNetInfo();
  const queued = useQueue().length; // sariling reports lang ng naka-login

  // Sa unang saglit hindi pa alam ng NetInfo yung status, kaya wala munang ipinapakita.
  if (net.isConnected === null) return null;
  const online = net.isConnected && net.isInternetReachable !== false;

  return (
    <View
      style={[styles.pill, !online && styles.pillOff]}
      accessibilityRole="text"
      accessibilityLabel={`${online ? "Online" : "Offline"}${queued > 0 ? `, ${queued} queued` : ""}`}
    >
      <View style={[styles.dot, { backgroundColor: online ? colors.green : "#b45309" }]} />
      <Text style={[styles.text, !online && styles.textOff]}>{online ? "Online" : "Offline"}</Text>
      {queued > 0 && <Text style={[styles.count, !online && styles.textOff]}>· {queued} queued</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: colors.greenSoft, borderWidth: 0.8, borderColor: "#cfe8d9" },
  pillOff: { backgroundColor: "#fdf1de", borderColor: "#f5dcb3" },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 18, color: colors.green },
  count: { fontFamily: fonts.body, fontSize: 12, lineHeight: 18, color: colors.green },
  textOff: { color: "#b45309" },
});
