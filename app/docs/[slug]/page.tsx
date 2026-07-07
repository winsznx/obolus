import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteNav } from "@/components/obolus/site-nav";
import { getProductDoc, productDocSections } from "@/lib/obolus/product-docs";
import styles from "../docs.module.css";

type PageProps = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return productDocSections.map((section) => ({ slug: section.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const doc = getProductDoc(slug);

  if (!doc) {
    return {
      title: "Docs | Obolus",
    };
  }

  return {
    title: `${doc.title} | Obolus Docs`,
    description: doc.summary,
  };
}

export default async function ProductDocPage({ params }: PageProps) {
  const { slug } = await params;
  const doc = getProductDoc(slug);

  if (!doc) {
    notFound();
  }

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <SiteNav active="docs" />

        <div className={styles.docLayout}>
          <aside className={styles.sideNav} aria-label="Documentation sections">
            {productDocSections.map((section) => (
              <Link
                key={section.slug}
                className={section.slug === doc.slug ? styles.active : undefined}
                href={`/docs/${section.slug}`}
              >
                {section.title}
              </Link>
            ))}
          </aside>

          <article className={styles.docContent}>
            <header className={styles.docHeader}>
              <p className={styles.eyebrow}>{doc.kicker}</p>
              <h1>{doc.title}</h1>
              <p className={styles.docSummary}>{doc.summary}</p>
              {doc.links ? (
                <div className={styles.docLinks}>
                  {doc.links.map((link) => (
                    <Link key={link.href} className={styles.outlineLink} href={link.href}>
                      {link.label}
                    </Link>
                  ))}
                </div>
              ) : null}
            </header>

            <div className={styles.docBody}>
              {doc.blocks.map((block) => (
                <section key={block.heading} className={styles.docBlock}>
                  <h2>{block.heading}</h2>
                  {block.paragraphs?.map((paragraph) => (
                    <p key={paragraph}>{paragraph}</p>
                  ))}
                  {block.bullets ? (
                    <ul>
                      {block.bullets.map((bullet) => (
                        <li key={bullet}>{bullet}</li>
                      ))}
                    </ul>
                  ) : null}
                  {block.code ? <pre className={styles.code}>{block.code}</pre> : null}
                </section>
              ))}
            </div>

            <p className={styles.footerNote}>
              Need the implementation-level version? Read the root README, Architecture, Security,
              and Adversarial Testing documents in the repository.
            </p>
          </article>
        </div>
      </div>
    </main>
  );
}
