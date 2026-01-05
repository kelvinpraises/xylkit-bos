import { create } from "zustand";
import { devtools, persist, createJSONStorage } from "zustand/middleware";
import { immer } from "zustand/middleware/immer";

/**
 * Token interface for Charms tokens
 * Extends base type with Charms-specific fields
 */
export interface Token {
  id: string;
  name: string;
  symbol: string;
  totalSupply: number;
  decimals: number;
  appId: string;      // Charms app ID
  appVk: string;      // Charms verification key
  creatorAddress: string;
  txHash: string;
  createdAt: number;
}

/**
 * Stream interface for token streaming
 * Includes all fields needed for claiming and tracking
 * walrusBlobId is the shareable link that creators send to recipients
 */
export interface Stream {
  id: string;
  tokenId: string;
  tokenSymbol: string;
  sender: string;
  recipient: string;
  totalAmount: number;
  startBlock: number;
  duration: number;
  claimedAmount: number;
  active: boolean;
  utxoId: string;        // Current UTXO holding the stream
  walrusBlobId: string;  // Claim template location - shareable stream ID
  txHash: string;
  createdAt: number;
}

/**
 * State shape for the streaming store
 */
interface StreamingState {
  tokens: Token[];
  streams: Stream[];
  walletAddress: string | null;
  currentBlock: number;
}

/**
 * Actions for manipulating streaming state
 */
interface StreamingActions {
  addToken: (token: Token) => void;
  addStream: (stream: Stream) => void;
  updateStreamClaim: (streamId: string, claimedAmount: number, newUtxoId: string) => void;
  setWalletAddress: (address: string | null) => void;
  setCurrentBlock: (block: number) => void;
  getStreamsByAddress: (address: string) => { asSender: Stream[]; asRecipient: Stream[] };
}

type StreamingStore = StreamingState & StreamingActions;

export const useStreamingStore = create<StreamingStore>()(
  devtools(
    persist(
      immer((set, get) => ({
        // Initial state
        tokens: [],
        streams: [],
        walletAddress: null,
        currentBlock: 0,

        // Add a new token to the store
        addToken: (token) =>
          set((state) => {
            state.tokens.push(token);
          }),

        // Add a new stream to the store
        // Creator's local state tracks their created streams with blobIds
        // blobId is the shareable link they send to recipients
        // Recipients don't need Zustand - they fetch everything from Walrus
        addStream: (stream) =>
          set((state) => {
            state.streams.push(stream);
          }),

        // Update stream after a claim is made
        updateStreamClaim: (streamId, claimedAmount, newUtxoId) =>
          set((state) => {
            const stream = state.streams.find((s) => s.id === streamId);
            if (stream) {
              stream.claimedAmount = claimedAmount;
              stream.utxoId = newUtxoId;
              // Mark as inactive if fully claimed
              if (claimedAmount >= stream.totalAmount) {
                stream.active = false;
              }
            }
          }),

        // Set the connected wallet address
        setWalletAddress: (address) =>
          set((state) => {
            state.walletAddress = address;
          }),

        // Update current Bitcoin block height
        setCurrentBlock: (block) =>
          set((state) => {
            state.currentBlock = block;
          }),

        // Get streams filtered by address (as sender or recipient)
        getStreamsByAddress: (address) => {
          const state = get();
          return {
            asSender: state.streams.filter((s) => s.sender === address),
            asRecipient: state.streams.filter((s) => s.recipient === address),
          };
        },
      })),
      {
        name: "streaming-storage",
        storage: createJSONStorage(() => localStorage),
        // Only persist tokens, streams, and walletAddress
        // currentBlock should be fetched fresh on load
        partialize: (state) => ({
          tokens: state.tokens,
          streams: state.streams,
          walletAddress: state.walletAddress,
        }),
      }
    ),
    { name: "StreamingStore" }
  )
);
