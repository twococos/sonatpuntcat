"use client"
import { SessionProvider } from "next-auth/react"
import type { ReactNode } from "react"
import { PreferencesSync } from "./PreferencesSync"

export function AuthProvider({ children }: { children: ReactNode }) {
  return (
    <SessionProvider>
      <PreferencesSync />
      {children}
    </SessionProvider>
  )
}
