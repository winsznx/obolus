import { NextRequest, NextResponse } from "next/server";
import { getAddress } from "viem";
import { z } from "zod";
import {
  creatorSubmissionMessage,
  verifyCreatorSignature,
} from "@/lib/obolus/creator-auth";
import { ingestSource } from "@/lib/obolus/ingest";
import { createServiceClient } from "@/lib/obolus/source-registry";
import { CONTEXT_ASSET_KINDS } from "@/lib/obolus/context-assets";

const SourceSubmissionSchema = z.object({
  wallet: z.string().regex(/^0x[0-9a-fA-F]{40}$/),
  display_name: z.string().min(2).max(80),
  website_url: z
    .string()
    .url("Website must be a full URL, e.g. https://example.com")
    .optional()
    .or(z.literal("")),
  social_handle: z.string().max(80).optional(),
  bio: z.string().max(240).optional(),
  source_url: z.string().url("Source URL must be a full URL, e.g. https://example.com"),
  source_kind: z.enum(CONTEXT_ASSET_KINDS).optional(),
  price_atoms: z.string().regex(/^\d+$/),
  title: z.string().max(160).optional(),
  nonce: z.string().min(8),
  signature: z.string().regex(/^0x[0-9a-fA-F]+$/),
});

export async function POST(request: NextRequest) {
  let payload: z.infer<typeof SourceSubmissionSchema>;
  try {
    payload = SourceSubmissionSchema.parse(await request.json());
  } catch (error) {
    if (error instanceof z.ZodError) {
      const message = error.issues
        .map((issue) => `${issue.path.join(".") || "field"}: ${issue.message}`)
        .join("; ");
      return NextResponse.json({ error: "Invalid creator source submission.", message }, { status: 400 });
    }
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: "Invalid creator source submission.", message }, { status: 400 });
  }

  const wallet = getAddress(payload.wallet as `0x${string}`);
  const message = creatorSubmissionMessage({
    wallet,
    display_name: payload.display_name,
    source_url: payload.source_url,
    price_atoms: payload.price_atoms,
    nonce: payload.nonce,
  });

  try {
    await verifyCreatorSignature({
      wallet,
      message,
      signature: payload.signature as `0x${string}`,
    });

    const supabase = createServiceClient();
    const { error: profileError } = await supabase.from("creator_profiles").upsert(
      {
        wallet,
        display_name: payload.display_name.trim(),
        website_url: payload.website_url || null,
        social_handle: payload.social_handle?.trim() || null,
        bio: payload.bio?.trim() || null,
        last_signed_message: message,
        last_signature: payload.signature,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "wallet" },
    );

    if (profileError) {
      throw new Error(`Failed to save creator profile: ${profileError.message}`);
    }

    const source = await ingestSource({
      source_url: payload.source_url,
      source_kind: payload.source_kind,
      author_wallet: wallet,
      price_atoms: payload.price_atoms,
      title: payload.title?.trim() || undefined,
    });

    return NextResponse.json({ creator: { wallet }, source }, { status: 201 });
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { error: "Creator source onboarding failed.", message: messageText },
      { status: 422 },
    );
  }
}
