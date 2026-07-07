import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const envPath = path.resolve(".env.local");
const status = execFileSync("supabase", ["status", "-o", "env"], {
  encoding: "utf8",
});

const values = Object.fromEntries(
  status
    .split("\n")
    .map((line) => /^([A-Z_]+)="([^"]*)"$/.exec(line.trim()))
    .filter((match): match is RegExpExecArray => Boolean(match))
    .map((match) => [match[1], match[2]]),
);

const required = {
  NEXT_PUBLIC_SUPABASE_URL: values.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: values.PUBLISHABLE_KEY,
  SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY,
};

for (const [key, value] of Object.entries(required)) {
  if (!value) {
    throw new Error(`supabase status did not include ${key}`);
  }
}

let content = fs.existsSync(envPath) ? fs.readFileSync(envPath, "utf8") : "";

for (const [key, value] of Object.entries(required)) {
  const line = `${key}=${value}`;
  const regex = new RegExp(`^${key}=.*$`, "m");
  content = regex.test(content)
    ? content.replace(regex, line)
    : `${content.trimEnd()}\n${line}`;
}

fs.writeFileSync(envPath, `${content.trim()}\n`);
console.log("Synced local Supabase env vars into .env.local");
