"use client"
import { useEffect } from "react"
import { useSession } from "next-auth/react"
import { startAccountSync } from "@/lib/preferences/client"

/** Amb sessió iniciada, lliga les preferències del navegador amb les del compte. */
export function PreferencesSync() {
  const { data } = useSession()
  const userId = data?.user?.id
  useEffect(() => {
    if (!userId || userId === "0") return
    return startAccountSync()
  }, [userId])
  return null
}
