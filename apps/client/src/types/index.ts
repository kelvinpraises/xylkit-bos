/**
 * Core TypeScript types for the streaming platform
 */

/**
 * Stream interface for token streaming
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
  duration: number; // in blocks
  claimedAmount: number;
  active: boolean;
  utxoId: string;        // Current UTXO holding the stream
  walrusBlobId: string;  // Claim template storage - shareable stream ID
  txHash: string;
  createdAt: number;
}

export interface Token {
  id: string;
  name: string;
  symbol: string;
  totalSupply: number;
  decimals: number;
  creator: string;
  createdAt: number;
}

/**
 * ClaimTemplate - Self-contained template for claiming stream tokens
 * Contains ALL information needed for a recipient to claim without local state
 * Stored on Walrus and retrieved via blobId
 */
export interface ClaimTemplate {
  streamId: string;
  tokenAppSpec: string;     // Charms app spec: "t/<app_id>/<app_vk>"
  streamAppVk: string;      // Stream NFT verification key
  recipient: string;
  sender: string;           // Original sender address
  totalAmount: number;      // Total tokens in stream
  startBlock: number;       // Stream start block
  duration: number;         // Stream duration in blocks
  claimedAmount: number;    // Amount already claimed
  currentUtxoId: string;    // UTXO holding the stream tokens (format: "txid:vout")
  prevTxHex: string;        // Previous transaction hex for Prover API
  createdAt: number;        // Timestamp when stream was created
}

export interface WalletState {
  connected: boolean;
  address: string | null;
  balance: number;
  publicKey?: string;
}

export interface StreamStats {
  totalStreamed: number;
  claimable: number;
  claimed: number;
  remaining: number;
  progress: number; // percentage
  isComplete: boolean;
}

export interface CreateTokenParams {
  name: string;
  symbol: string;
  totalSupply: number;
  decimals?: number;
}

export interface CreateStreamParams {
  tokenId: string;
  recipient: string;
  amount: number;
  startBlock: number;
  duration: number;
}

export interface ClaimParams {
  streamId: string;
  amount: number;
  signature: string;
}
