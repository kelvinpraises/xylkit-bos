import { createRootRoute, Link, Outlet } from "@tanstack/react-router";
import { TanStackRouterDevtools } from "@tanstack/react-router-devtools";
import { Coins } from "lucide-react";

import { Toaster } from "@/components/atoms/sonner";
// WalletConnect removed - wallet interaction only happens at signing time (Task 5.2)
import "@/styles/globals.css";

export const Route = createRootRoute({
  component: RootLayout,
});

function RootLayout() {
  return (
    <>
      <div className="min-h-screen flex flex-col">
        <header className="border-b">
          <nav className="container mx-auto px-4 py-4 flex items-center justify-between">
            <Link to="/" className="text-xl font-bold flex items-center gap-2">
              <Coins className="h-6 w-6" />
              <span>Token Streams</span>
            </Link>
            <div className="flex items-center gap-6">
              <Link
                to="/"
                className="text-sm font-medium hover:text-primary transition-colors"
                activeProps={{ className: "text-primary" }}
              >
                Dashboard
              </Link>
              <Link
                to="/create-token"
                className="text-sm font-medium hover:text-primary transition-colors"
                activeProps={{ className: "text-primary" }}
              >
                Create Token
              </Link>
              <Link
                to="/create-stream"
                className="text-sm font-medium hover:text-primary transition-colors"
                activeProps={{ className: "text-primary" }}
              >
                Create Stream
              </Link>
              <Link
                to="/claim"
                className="text-sm font-medium hover:text-primary transition-colors"
                activeProps={{ className: "text-primary" }}
              >
                Claim Tokens
              </Link>
              {/* Wallet connection removed - signing happens on-demand when user submits a transaction */}
            </div>
          </nav>
        </header>
        <main className="flex-1">
          <Outlet />
        </main>
      </div>
      <Toaster />
      <TanStackRouterDevtools />
    </>
  );
}
