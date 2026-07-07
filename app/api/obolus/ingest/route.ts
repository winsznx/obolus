import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ingestSource } from "@/lib/obolus/ingest";
import { CONTEXT_ASSET_KINDS } from "@/lib/obolus/context-assets";

const IngestRequestSchema = z.object({
  source_url: z.string().url(),
  author_wallet: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  price_atoms: z.union([z.string().regex(/^\d+$/), z.number().int().positive()]),
  source_kind: z.enum(CONTEXT_ASSET_KINDS).optional(),
  title: z.string().min(1).optional(),
});

function authorized(request: NextRequest) {
  const token = process.env.OBOLUS_INGEST_ADMIN_TOKEN;
  if (!token) return true;

  return request.headers.get("x-obolus-admin-token") === token;
}

export async function POST(request: NextRequest) {
  if (!authorized(request)) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let parsedBody: z.infer<typeof IngestRequestSchema>;
  try {
    parsedBody = IngestRequestSchema.parse(await request.json());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Invalid ingestion request.", message }, { status: 400 });
  }

  try {
    const ingested = await ingestSource(parsedBody);
    return NextResponse.json({ source: ingested }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Source ingestion failed.", message }, { status: 422 });
  }
}
