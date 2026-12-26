import { NextResponse } from "next/server"
import { requireAuth } from "@/lib/session"
import { getPreferences, updatePreferences } from "@/db/queries/account"
import { preferencesPatchSchema } from "@/lib/schemas/preferences"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

// ─── GET /api/account/preferences ────────────────────────────

/** `null` si el compte encara no en té cap de desada. */
export async function GET() {
  try {
    const authResult = await requireAuth()
    if (authResult instanceof NextResponse) return authResult
    return NextResponse.json({ preferences: getPreferences(authResult.user.id) })
  } catch (err) {
    console.error("[GET /api/account/preferences]", err)
    return NextResponse.json({ error: "Error intern del servidor" }, { status: 500 })
  }
}

// ─── PATCH /api/account/preferences ──────────────────────────

export async function PATCH(request: Request) {
  try {
    const authResult = await requireAuth()
    if (authResult instanceof NextResponse) return authResult
    const parsed = preferencesPatchSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) {
      return NextResponse.json({ error: "Dades invàlides" }, { status: 400 })
    }
    updatePreferences(authResult.user.id, parsed.data)
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error("[PATCH /api/account/preferences]", err)
    return NextResponse.json({ error: "Error intern del servidor" }, { status: 500 })
  }
}
