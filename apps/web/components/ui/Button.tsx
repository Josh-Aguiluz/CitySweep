import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import styles from "./ui.module.css";

interface Props {
  children: React.ReactNode;
  variant?: "primary" | "secondary" | "danger";
  icon?: LucideIcon;
  href?: string;
  type?: "button" | "submit";
  onClick?: () => void;
  disabled?: boolean;
  block?: boolean;
  /** "sm" = 36px tall, 13px text (e.g. "Apply Filters" on Waste Reports). */
  size?: "md" | "sm";
}

/** "AButton" in Figma: 44px tall, 8px radius, Poppins SemiBold 14. */
export function Button({ children, variant = "primary", icon: Icon, href, type = "button", onClick, block, size = "md", disabled }: Props) {
  const className = `${styles.btn} ${variant === "primary" ? styles.btnPrimary : variant === "danger" ? styles.btnDanger : styles.btnSecondary} ${block ? styles.btnBlock : ""} ${size === "sm" ? styles.btnSm : ""}`;
  const content = (
    <>
      {Icon && <Icon size={size === "sm" ? 16 : 18} strokeWidth={2} />}
      {children}
    </>
  );
  if (href) return <Link href={href} className={className}>{content}</Link>;
  return <button type={type} onClick={onClick} disabled={disabled} className={className}>{content}</button>;
}
