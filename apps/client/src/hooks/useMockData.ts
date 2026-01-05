import { useState, useEffect } from "react";
import type { Stream } from "../types";

// Mock data for demo
const MOCK_STREAMS: Stream[] = [
  {
    id: "stream_demo_001",
    tokenId: "token_payroll_001",
    tokenSymbol: "PAYROLL",
    sender: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
    recipient: "bc1q9x30ez765ju6qvqk2xz8w3s3p3u4k3hxqjzqvx",
    totalAmount: 10000,
    startBlock: 850000,
    duration: 1440, // ~10 days
    claimedAmount: 3000,
    active: true,
    utxoId: "abc123:0",
    walrusBlobId: "blob_abc123",
    txHash: "abc123def456",
    createdAt: Date.now() - 86400000 * 5, // 5 days ago
  },
  {
    id: "stream_demo_002",
    tokenId: "token_equity_001",
    tokenSymbol: "EQUITY",
    sender: "bc1q9x30ez765ju6qvqk2xz8w3s3p3u4k3hxqjzqvx",
    recipient: "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh",
    totalAmount: 50000,
    startBlock: 851000,
    duration: 4320, // ~30 days
    claimedAmount: 15000,
    active: true,
    utxoId: "def456:0",
    walrusBlobId: "blob_def456",
    txHash: "def456ghi789",
    createdAt: Date.now() - 86400000 * 10, // 10 days ago
  },
];

export function useMockStreams(walletAddress: string | null) {
  const [streams, setStreams] = useState<{
    asSender: Stream[];
    asRecipient: Stream[];
  }>({
    asSender: [],
    asRecipient: [],
  });
  const [currentBlock, setCurrentBlock] = useState(850720); // Mock current block

  useEffect(() => {
    if (!walletAddress) {
      setStreams({ asSender: [], asRecipient: [] });
      return;
    }

    // Filter mock streams based on wallet address
    const asSender = MOCK_STREAMS.filter((s) => s.sender === walletAddress);
    const asRecipient = MOCK_STREAMS.filter((s) => s.recipient === walletAddress);

    setStreams({ asSender, asRecipient });

    // Simulate block progression
    const interval = setInterval(() => {
      setCurrentBlock((prev) => prev + 1);
    }, 10000); // Increment every 10 seconds for demo

    return () => clearInterval(interval);
  }, [walletAddress]);

  return { streams, currentBlock };
}

export function useMockTokens(walletAddress: string | null) {
  const [tokens, setTokens] = useState<any[]>([]);

  useEffect(() => {
    if (!walletAddress) {
      setTokens([]);
      return;
    }

    // Mock tokens
    setTokens([
      {
        id: "token_payroll_001",
        name: "PayrollToken",
        symbol: "PAYROLL",
        totalSupply: 1000000,
        decimals: 8,
        creator: walletAddress,
      },
      {
        id: "token_equity_001",
        name: "EquityToken",
        symbol: "EQUITY",
        totalSupply: 500000,
        decimals: 8,
        creator: walletAddress,
      },
    ]);
  }, [walletAddress]);

  return tokens;
}
