import Link from "next/link";
import { SiteNav } from "@/components/obolus/site-nav";
import { productDocSections } from "@/lib/obolus/product-docs";
import styles from "./docs.module.css";

const particles = Array.from({ length: 96 }, (_, index) => {
  const colors = ["#8052ff", "#ffffff", "#ffb829", "#15846e", "#9a9a9a"];
  const shapes = ["circle", "diamond", "square", "triangle"];
  return {
    id: index,
    left: (index * 37) % 100,
    top: (index * 61) % 100,
    size: 2 + ((index * 7) % 5),
    color: colors[index % colors.length],
    shape: shapes[index % shapes.length],
    opacity: 0.26 + ((index * 11) % 48) / 100,
  };
});

function ParticleField() {
  return (
    <div className={styles.particleField} aria-hidden="true">
      {particles.map((particle) => (
        <span
          key={particle.id}
          className={`${styles.particle} ${styles[particle.shape]}`}
          style={{
            left: `${particle.left}%`,
            top: `${particle.top}%`,
            width: `${particle.size}px`,
            height: `${particle.size}px`,
            backgroundColor: particle.shape === "triangle" ? "transparent" : particle.color,
            borderBottomColor: particle.shape === "triangle" ? particle.color : undefined,
            opacity: particle.opacity,
          }}
        />
      ))}
    </div>
  );
}

export default function DocsPage() {
  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <SiteNav active="docs" />

        <header className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className={styles.eyebrow}>OBOLUS DOCS / TESTNET RESEARCH PAYMENTS</p>
            <h1>Read the system before you trust the receipt.</h1>
            <p className={styles.lede}>
              Product docs for researchers, creators, judges, and reviewers. Each section is split
              into its own page so the flow is easy to audit.
            </p>
            <div className={styles.heroActions}>
              <Link className={styles.primaryLink} href="/docs/overview">
                Start reading
              </Link>
              <Link className={styles.outlineLink} href="/docs/architecture">
                Root architecture
              </Link>
            </div>
          </div>
          <ParticleField />
        </header>

        <section className={styles.section} aria-labelledby="sections">
          <div className={styles.sectionIntro}>
            <p className={styles.sectionLabel}>Sections</p>
            <h2 id="sections">Product manual</h2>
            <p className={styles.lede}>
              The docs are organized by user job: ask a question, onboard a source, verify a
              payment, and audit the security model.
            </p>
          </div>

          <div className={styles.grid}>
            {productDocSections.map((section) => (
              <Link key={section.slug} className={styles.card} href={`/docs/${section.slug}`}>
                <span>
                  <p className={styles.cardKicker}>{section.kicker}</p>
                  <h3>{section.title}</h3>
                </span>
                <p>{section.summary}</p>
              </Link>
            ))}
          </div>
        </section>

        <p className={styles.footerNote}>
          Repository-level engineering documents remain in the root: README, Architecture,
          Adversarial Testing, Security, Notice, and License.
        </p>
      </div>
    </main>
  );
}
