import { Card } from "./Card";
import styles from "./ui.module.css";

/**
 * Placeholder for pages that are routed but not built yet.
 * Replace the whole component usage with the real page when you start on it.
 */
export function PageStub({ title, figmaFrame, todo }: { title: string; figmaFrame: string; todo: string[] }) {
  return (
    <Card>
      <div className={styles.stub}>
        <span className={styles.stubTag}>Not built yet</span>
        <h2>{title}</h2>
        <p>Build this to match the Figma frame <strong>{figmaFrame}</strong>.</p>
        <ul>
          {todo.map((t) => <li key={t}>{t}</li>)}
        </ul>
      </div>
    </Card>
  );
}
