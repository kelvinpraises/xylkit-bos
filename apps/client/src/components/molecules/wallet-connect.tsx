import { useWallet } from "@/hooks/useWallet";

export function WalletConnect() {
  const { wallet, isConnecting, connect, disconnect } = useWallet();

  if (wallet.connected) {
    return (
      <div className="flex items-center gap-3">
        <div className="text-sm">
          <div className="font-medium">
            {wallet.address?.slice(0, 6)}...{wallet.address?.slice(-4)}
          </div>
          <div className="text-muted-foreground text-xs">
            {(wallet.balance / 100000000).toFixed(8)} BTC
          </div>
        </div>
        <button
          onClick={disconnect}
          className="px-3 py-1.5 text-sm border rounded-md hover:bg-accent transition-colors"
        >
          Disconnect
        </button>
      </div>
    );
  }

  return (
    <button
      onClick={connect}
      disabled={isConnecting}
      className="px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors disabled:opacity-50 flex items-center gap-2"
    >
      {isConnecting ? "Connecting..." : "Connect Wallet"}
    </button>
  );
}
