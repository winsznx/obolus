"use client";

import Link from "next/link";
import styles from "./landing-nav.module.css";

const centerLinks = [
  { href: "/research", label: "Product" },
  { href: "#how-it-works", label: "How it works" },
  { href: "#receipts", label: "Receipts" },
  { href: "#use-cases", label: "For agents" },
  { href: "/studio", label: "For creators" },
];

export function LandingNav() {
  return (
    <nav className={styles.nav} aria-label="Landing navigation">
      <Link className={styles.brand} href="/">
        <span className={styles.mark} aria-hidden="true" />
        Obolus
      </Link>
      <div className={styles.centerLinks}>
        {centerLinks.map((link) => (
          <Link key={link.href} href={link.href}>
            {link.label}
          </Link>
        ))}
      </div>
      <div className={styles.rightActions}>
        <Link className={styles.launchApp} href="/research">
          Launch app
        </Link>
      </div>
    </nav>
  );
}
