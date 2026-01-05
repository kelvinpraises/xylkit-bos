import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { StreamCard } from "@/components/molecules/stream-card";
import { useStreamingStore } from "@/stores/streaming-store";
import { useWallet } from "@/hooks/useWallet";
import { bitcoinService } from "@/services/bitcoin-service";

export const Route = createFileRoute("/")({
  component: Dashboard,
});

function Dashboard() {
  const { wallet } = useWallet();
  const navigate = useNavigate();
  
  const { streams, currentBlock, setCurrentBlock, getStreamsByAddress, walletAddress, setWalletAddress } = useStreamingStore();
  
  const [addressInput, setAddressInput] = useState(walletAddress || "");
  const [trackingAddress, setTrackingAddress] = useState(walletAddress || "");

  // Use tracking address (from input or connected wallet)
  const activeAddress = wallet.address || trackingAddress;
  
  // Get streams filtered by active address
  const filteredStreams = activeAddress 
    ? getStreamsByAddress(activeAddress)
    : { asSender: [], asRecipient: [] };

  // Fetch and update current block height
  useEffect(() => {
    const fetchBlockHeight = async () => {
      try {
        const blockHeight = await bitcoinService.getCurrentBlock();
        setCurrentBlock(blockHeight);
      } catch (error) {
        console.error("Failed to fetch block height:", error);
      }
    };

    // Fetch immediately on mount
    fetchBlockHeight();

    // Poll every 60 seconds for block updates
    const interval = setInterval(fetchBlockHeight, 60000);

    return () => clearInterval(interval);
  }, [setCurrentBlock]);

  // Update tracking address when wallet connects
  useEffect(() => {
    if (wallet.address) {
      setTrackingAddress(wallet.address);
      setAddressInput(wallet.address);
      setWalletAddress(wallet.address);
    }
  }, [wallet.address, setWalletAddress]);

  const handleAddressSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (addressInput.trim()) {
      setTrackingAddress(addressInput.trim());
      setWalletAddress(addressInput.trim());
    }
  };

  const handleClaim = async (streamId: string) => {
    // Find the stream to get its walrusBlobId
    const stream = streams.find((s) => s.id === streamId);
    if (stream?.walrusBlobId) {
      navigate({ to: `/claim/${stream.walrusBlobId}` });
    } else {
      alert("Stream claim template not found");
    }
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold mb-2">Dashboard</h1>
          <p className="text-muted-foreground">
            Track and manage token streams
          </p>
        </div>
        <div className="flex items-center gap-4">
          <div className="text-sm text-muted-foreground">
            Block:{" "}
            <span className="font-mono font-medium">
              {currentBlock.toLocaleString()}
            </span>
          </div>
        </div>
      </div>

      {!activeAddress && (
        <div className="mb-8 border rounded-lg p-6 bg-muted/50">
          <h3 className="text-lg font-semibold mb-2">Enter a Bitcoin Address to Track</h3>
          <p className="text-sm text-muted-foreground mb-4">
            Paste any Bitcoin address to view its token streams, or connect your wallet
          </p>
          <form onSubmit={handleAddressSubmit} className="flex gap-2">
            <input
              type="text"
              value={addressInput}
              onChange={(e) => setAddressInput(e.target.value)}
              placeholder="bc1q... or tb1q..."
              className="flex-1 px-4 py-2 border rounded-md"
            />
            <button
              type="submit"
              className="px-6 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
            >
              Track Address
            </button>
          </form>
        </div>
      )}

      {activeAddress && (
        <div className="mb-6 flex items-center justify-between border rounded-lg p-4 bg-muted/30">
          <div>
            <div className="text-sm text-muted-foreground">Tracking Address</div>
            <div className="font-mono text-sm">
              {activeAddress.slice(0, 12)}...{activeAddress.slice(-8)}
            </div>
          </div>
          <button
            onClick={() => {
              setTrackingAddress("");
              setAddressInput("");
              setWalletAddress(null);
            }}
            className="text-sm text-muted-foreground hover:text-foreground"
          >
            Change Address
          </button>
        </div>
      )}

      <div className="space-y-8">
        <div>
          <h2 className="text-xl font-semibold mb-4">
            Incoming Streams ({filteredStreams.asRecipient.length})
          </h2>
          {filteredStreams.asRecipient.length === 0 ?
            <div className="border rounded-lg p-12 text-center">
              <p className="text-muted-foreground">
                No incoming streams for this address
              </p>
            </div>
          : <div className="grid gap-4 md:grid-cols-2">
              {filteredStreams.asRecipient.map((stream) => (
                <StreamCard
                  key={stream.id}
                  stream={stream}
                  currentBlock={currentBlock}
                  mode="recipient"
                  onClaim={handleClaim}
                />
              ))}
            </div>
          }
        </div>

        <div>
          <h2 className="text-xl font-semibold mb-4">
            Outgoing Streams ({filteredStreams.asSender.length})
          </h2>
          {filteredStreams.asSender.length === 0 ?
            <div className="border rounded-lg p-12 text-center">
              <p className="text-muted-foreground mb-4">
                No outgoing streams for this address
              </p>
              {wallet.connected && (
                <a
                  href="/create-stream"
                  className="inline-block px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
                >
                  Create Your First Stream
                </a>
              )}
            </div>
          : <div className="grid gap-4 md:grid-cols-2">
              {filteredStreams.asSender.map((stream) => (
                <StreamCard
                  key={stream.id}
                  stream={stream}
                  currentBlock={currentBlock}
                  mode="sender"
                />
              ))}
            </div>
          }
        </div>
      </div>
    </div>
  );
}
