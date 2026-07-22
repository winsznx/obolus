"use client";

import Link from "next/link";
import styles from "./site-nav.module.css";

type SiteNavProps = {
  active?: "home" | "research" | "studio" | "docs" | "demo" | "stats";
  ctaHref?: string;
  ctaLabel?: string;
};

const links = [
  { href: "/", label: "Home", key: "home" },
  { href: "/research", label: "Research", key: "research" },
  { href: "/studio", label: "Creators", key: "studio" },
  { href: "/demovideo", label: "Demo", key: "demo" },
  { href: "/stats", label: "Stats", key: "stats" },
  { href: "/docs", label: "Docs", key: "docs" },
] as const;

export function SiteNav({
  active,
  ctaHref = "/research",
  ctaLabel = "Run research",
}: SiteNavProps) {
  return (
    <nav className={styles.nav} aria-label="Primary navigation">
      <Link className={styles.brand} href="/">
        <span className={styles.mark} aria-hidden="true" />
        Obolus
      </Link>
      <div className={styles.links}>
        {links.map((link) => (
          <Link
            key={link.href}
            className={active === link.key ? styles.active : undefined}
            href={link.href}
          >
            {link.label}
          </Link>
        ))}
        <Link className={styles.cta} href={ctaHref}>
          {ctaLabel}
        </Link>
      </div>
    </nav>
  );
}
