// SPDX-License-Identifier: HAU
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronRight, MapPin } from "lucide-react-native";
import { colors, fonts, radius } from "@/theme";
import { CATEGORY_LABEL, type MyReport } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { StatusBadge } from "./StatusBadge";

/** "ReportCard" component in Figma (Home + My Reports). */
export function ReportCard({ report, onPress }: { report: MyReport; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.card, pressed && { opacity: 0.85 }]}>
      {/* Kapag walang photo link (hal. hindi na-sign), gray box na lang yung thumbnail */}
      {report.thumbnail ? <Image source={report.thumbnail} style={styles.thumb} /> : <View style={styles.thumb} />}
      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={1}>{CATEGORY_LABEL[report.category]}</Text>
        <View style={styles.row}>
          <MapPin size={13} color={colors.muted} />
          <Text style={styles.landmark} numberOfLines={1}>{report.landmark}</Text>
        </View>
        <View style={[styles.row, styles.footer]}>
          <StatusBadge status={report.status} />
          <Text style={styles.date}>{formatDate(report.submittedAt)}</Text>
        </View>
      </View>
      <ChevronRight size={18} color={colors.muted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row", alignItems: "center", gap: 12, padding: 12,
    backgroundColor: colors.surface, borderWidth: 0.8, borderColor: colors.border, borderRadius: radius.lg,
  },
  thumb: { width: 64, height: 64, borderRadius: radius.md, backgroundColor: colors.subtle },
  body: { flex: 1 },
  title: { fontFamily: fonts.headingSemi, fontSize: 15, lineHeight: 22.5, color: colors.ink },
  row: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  landmark: { flex: 1, fontFamily: fonts.body, fontSize: 13, lineHeight: 19.5, color: colors.muted },
  footer: { justifyContent: "space-between", marginTop: 8 },
  date: { fontFamily: fonts.body, fontSize: 12, color: colors.muted },
});
