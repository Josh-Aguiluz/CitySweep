import styles from "./dashboard.module.css";

/**
 * STATIC placeholder matching the "Heatmap Preview" card in Figma.
 * TODO(team): replace the inner <div className={styles.mapCanvas}> with a Leaflet map
 * (react-leaflet + leaflet.heat) fed by GET /api/reports/heatmap. Leaflet must be loaded
 * with next/dynamic({ ssr: false }) because it touches `window`.
 */
const BLOBS = [
  { left: 244, top: 18, color: "220,38,38", alpha: 0.5 },
  { left: 296, top: 28, color: "234,115,23", alpha: 0.5 },
  { left: 466, top: 42, color: "234,115,23", alpha: 0.45 },
  { left: 517, top: 10, color: "217,119,6", alpha: 0.4 },
];

export function HeatmapPreview() {
  return (
    <>
      <div className={styles.mapCanvas}>
        <svg className={styles.boundary} viewBox="0 0 851 158" preserveAspectRatio="none" aria-hidden>
          {/* Rough stand-in for the Sapang Biabas boundary polygon */}
          <polygon
            points="88,26 230,18 380,12 560,22 735,30 860,62 768,108 520,120 330,114 120,92 58,64"
            fill="none" stroke="#2e9e5b" strokeOpacity="0.55" strokeWidth="1.5" strokeDasharray="6 5"
          />
        </svg>
        {BLOBS.map((b, i) => (
          <span
            key={i}
            className={styles.blob}
            style={{
              left: `${(b.left / 851) * 100}%`,
              top: b.top,
              background: `radial-gradient(circle, rgba(${b.color},${b.alpha}) 0%, rgba(${b.color},0) 70%)`,
            }}
          />
        ))}
      </div>
      <div className={styles.legend}>
        <span>Low</span>
        <span className={styles.legendBar} />
        <span>High</span>
      </div>
    </>
  );
}
