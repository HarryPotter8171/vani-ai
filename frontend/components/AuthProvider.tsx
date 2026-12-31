"use client";

import { SessionProvider } from "next-auth/react";

/**
 * Thin NextAuth SessionProvider — the only auth context in the app.
 * UI identity reads exclusively via useSession / useAuthUser.
 */
export default function AuthProvider({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider
      // Avoid duplicate/aborted /api/auth/session fetches triggered by mount + visibilitychange.
      // Cross-tab auth sync remains active via NextAuth's storage broadcast listener.
      refetchOnWindowFocus={false}
      refetchWhenOffline={false}
      // Avoid an unbounded session spin on flaky mobile networks.
      refetchInterval={0}
    >
      {children}
    </SessionProvider>
  );
}
