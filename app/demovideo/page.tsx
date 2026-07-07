import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { SiteNav } from "@/components/obolus/site-nav";
import styles from "./demovideo.module.css";

export const metadata: Metadata = {
  title: "Demo Video | Obolus",
  description:
    "Watch the Obolus demo: AI agents buying paid context, attributing quotes, and paying creators through x402 on Arc.",
};

type VideoConfig =
  | {
      configured: true;
      rawUrl: string;
      embedUrl: string | null;
      watchUrl: string | null;
      videoId: string | null;
    }
  | {
      configured: false;
      rawUrl: "";
      embedUrl: null;
      watchUrl: null;
      videoId: null;
    };

function getYouTubeVideoId(rawUrl: string) {
  try {
    const url = new URL(rawUrl);
    const host = url.hostname.replace(/^www\./, "");

    if (host === "youtu.be") {
      return url.pathname.split("/").filter(Boolean)[0] ?? null;
    }

    if (
      host === "youtube.com" ||
      host === "m.youtube.com" ||
      host === "music.youtube.com" ||
      host === "youtube-nocookie.com"
    ) {
      if (url.pathname === "/watch") {
        return url.searchParams.get("v");
      }

      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "embed" || parts[0] === "shorts" || parts[0] === "live") {
        return parts[1] ?? null;
      }
    }
  } catch {
    return null;
  }

  return null;
}

function getVideoConfig(): VideoConfig {
  const rawUrl =
    process.env.OBOLUS_DEMO_VIDEO_URL?.trim() ||
    process.env.NEXT_PUBLIC_DEMO_VIDEO_URL?.trim() ||
    "";

  if (!rawUrl) {
    return {
      configured: false,
      rawUrl: "",
      embedUrl: null,
      watchUrl: null,
      videoId: null,
    };
  }

  const videoId = getYouTubeVideoId(rawUrl);

  return {
    configured: true,
    rawUrl,
    videoId,
    embedUrl: videoId ? `https://www.youtube-nocookie.com/embed/${videoId}` : null,
    watchUrl: videoId ? `https://www.youtube.com/watch?v=${videoId}` : rawUrl,
  };
}

export default async function DemoVideoPage() {
  await connection();
  const video = getVideoConfig();

  return (
    <main className={styles.page}>
      <div className={styles.shell}>
        <SiteNav active="demo" />

        <header className={styles.header}>
          <p className={styles.eyebrow}>OBOLUS / DEMO VIDEO</p>
          <h1>One page for the recorded walkthrough.</h1>
          <p className={styles.lede}>
            Use this route for the hackathon video link. Set one environment variable, redeploy,
            and the page embeds the YouTube recording without changing code.
          </p>
        </header>

        <section className={styles.videoPanel} aria-label="Demo video">
          {video.embedUrl ? (
            <iframe
              title="Obolus demo video"
              src={video.embedUrl}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
              allowFullScreen
            />
          ) : (
            <div className={styles.placeholder}>
              <p className={styles.placeholderLabel}>
                {video.configured ? "Video URL needs review" : "Video pending"}
              </p>
              <h2>
                {video.configured
                  ? "The configured URL is not a recognized YouTube link."
                  : "Upload the recording, then set the YouTube URL in env."}
              </h2>
              <p>
                Use `OBOLUS_DEMO_VIDEO_URL` for a normal YouTube watch, share, shorts, live, or
                embed link. The page will convert it to a privacy-enhanced YouTube embed.
              </p>
            </div>
          )}
        </section>

        <section className={styles.details} aria-label="Demo video details">
          <div>
            <span>Environment variable</span>
            <strong>OBOLUS_DEMO_VIDEO_URL</strong>
          </div>
          <div>
            <span>Status</span>
            <strong>{video.embedUrl ? "Ready" : video.configured ? "Invalid URL" : "Waiting"}</strong>
          </div>
          <div>
            <span>Playback source</span>
            {video.watchUrl ? (
              <a href={video.watchUrl} target="_blank" rel="noreferrer">
                YouTube
              </a>
            ) : (
              <strong>Not set</strong>
            )}
          </div>
        </section>

        <div className={styles.actions}>
          <Link className={styles.primaryLink} href="/research">
            Run research
          </Link>
          <Link className={styles.outlineLink} href="/docs">
            Read docs
          </Link>
        </div>
      </div>
    </main>
  );
}
