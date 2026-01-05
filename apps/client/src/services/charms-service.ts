/**
 * Charms Service
 * Handles Spell JSON generation and Prover API integration
 * for token creation, stream creation, and token claiming
 */

// ============================================================================
// Spell JSON Interfaces (Charms v8)
// ============================================================================

export interface SpellJSON {
  version: 8;
  apps: Record<string, string>; // e.g., "$01": "t/<app_id>/<app_vk>"
  ins: SpellInput[];
  outs: SpellOutput[];
  public_inputs?: Record<string, any>;
  private_inputs?: Record<string, any>;
}

export interface SpellInput {
  utxo_id: string; // "txid:vout"
  charms?: Record<string, number | object>;
}

export interface SpellOutput {
  address: string;
  charms: Record<string, number | object>;
  sats?: number;
}

// ============================================================================
// Prover API Interfaces
// ============================================================================

export interface ProverRequest {
  spell: SpellJSON;
  binaries: Record<string, string>; // e.g., { "$01": "<base64-wasm>" } for NFT minting
  prev_txs: string[]; // Raw transaction hex strings
  funding_utxo: string;
  funding_utxo_value: number;
  change_address: string;
  fee_rate: number;
  chain: "bitcoin"; // Required top-level field
}

export interface ProverResponse {
  commitTx: string; // hex
  spellTx: string; // hex
}

// ============================================================================
// Parameter Interfaces
// ============================================================================

export interface CreateTokenParams {
  ticker: string;
  totalSupply: number;
  destinationAddress: string;
  appId: string;
  appVk: string;
  sourceUtxoId: string; // UTXO to derive NFT identity from (for minting control)
}

export interface CreateStreamParams {
  tokenAppId: string; // Just the app_id hex (not full spec)
  tokenAppVk: string;
  streamAppId: string;
  streamAppVk: string;
  sourceUtxoId: string; // UTXO containing tokens to stream
  streamUtxoId: string; // UTXO to derive stream NFT identity from
  tokenAmount: number;
  recipient: string;
  sender: string;
  startBlock: number;
  duration: number;
}

export interface ClaimParams {
  streamAppId: string;
  streamAppVk: string;
  tokenAppId: string;
  tokenAppVk: string;
  streamUtxoId: string; // UTXO containing the stream NFT
  claimableAmount: number;
  recipientAddress: string;
  senderAddress: string; // For remaining stream tokens
  // Current stream state (from input)
  currentStreamState: {
    recipient: string;
    sender: string;
    token_app_id: string;
    total_amount: number;
    start_block: number;
    duration: number;
    claimed_amount: number;
  };
  currentLockedTokens: number; // Tokens currently in the stream UTXO
}

// ============================================================================
// Charms Service Class
// ============================================================================

export class CharmsService {
  private proverUrl = "https://v8.charms.dev/spells/prove";

  /**
   * Generate Spell JSON for token creation (minting control NFT)
   * Creates an NFT with NftContent that controls token minting
   * The NFT's "remaining" field tracks how many tokens can still be minted
   */
  generateTokenSpell(params: CreateTokenParams): SpellJSON {
    const nftKey = "$01";
    const nftAppSpec = `n/${params.appId}/${params.appVk}`;

    // NftContent struct from Rust contract
    const nftContent = {
      ticker: params.ticker,
      remaining: params.totalSupply,
    };

    return {
      version: 8,
      apps: {
        [nftKey]: nftAppSpec,
      },
      private_inputs: {
        [nftKey]: params.sourceUtxoId, // UTXO for deriving NFT identity
      },
      ins: [
        {
          utxo_id: params.sourceUtxoId,
        },
      ],
      outs: [
        {
          address: params.destinationAddress,
          charms: {
            [nftKey]: nftContent,
          },
        },
      ],
    };
  }

  /**
   * Generate Spell JSON for stream creation
   * Creates a stream NFT with StreamContent that locks tokens for linear vesting
   * Both the stream NFT and locked tokens go to the same output
   */
  generateStreamSpell(params: CreateStreamParams): SpellJSON {
    const tokenKey = "$00";
    const streamKey = "$01";
    const tokenAppSpec = `t/${params.tokenAppId}/${params.tokenAppVk}`;
    const streamAppSpec = `n/${params.streamAppId}/${params.streamAppVk}`;

    // StreamContent struct from Rust contract
    const streamContent = {
      recipient: params.recipient,
      sender: params.sender,
      token_app_id: params.tokenAppId, // Just the hex app_id, not full spec
      total_amount: params.tokenAmount,
      start_block: params.startBlock,
      duration: params.duration,
      claimed_amount: 0, // New stream starts with 0 claimed
    };

    return {
      version: 8,
      apps: {
        [tokenKey]: tokenAppSpec,
        [streamKey]: streamAppSpec,
      },
      private_inputs: {
        [streamKey]: params.streamUtxoId, // UTXO for deriving stream NFT identity
      },
      ins: [
        {
          utxo_id: params.sourceUtxoId,
          charms: {
            [tokenKey]: params.tokenAmount,
          },
        },
      ],
      outs: [
        {
          address: params.sender, // Stream NFT goes to sender initially
          charms: {
            [streamKey]: streamContent, // Stream NFT
            [tokenKey]: params.tokenAmount, // Locked tokens
          },
        },
      ],
    };
  }

  /**
   * Generate Spell JSON for claiming tokens from a stream
   * Transfers vested tokens to recipient and updates stream state
   * If stream is fully claimed, no output stream NFT is created
   */
  generateClaimSpell(params: ClaimParams): SpellJSON {
    const tokenKey = "$00";
    const streamKey = "$01";
    const tokenAppSpec = `t/${params.tokenAppId}/${params.tokenAppVk}`;
    const streamAppSpec = `n/${params.streamAppId}/${params.streamAppVk}`;

    // Calculate remaining locked tokens after claim
    const remainingLocked = params.currentLockedTokens - params.claimableAmount;
    const newClaimedAmount =
      params.currentStreamState.claimed_amount + params.claimableAmount;

    const outputs: SpellOutput[] = [
      // Output 1: Claimed tokens to recipient
      {
        address: params.recipientAddress,
        charms: {
          [tokenKey]: params.claimableAmount,
        },
      },
    ];

    // Output 2: Updated stream NFT with remaining locked tokens (if any left)
    if (remainingLocked > 0) {
      // Updated StreamContent with new claimed_amount
      const updatedStreamContent = {
        recipient: params.currentStreamState.recipient,
        sender: params.currentStreamState.sender,
        token_app_id: params.currentStreamState.token_app_id,
        total_amount: params.currentStreamState.total_amount,
        start_block: params.currentStreamState.start_block,
        duration: params.currentStreamState.duration,
        claimed_amount: newClaimedAmount,
      };

      outputs.push({
        address: params.senderAddress,
        charms: {
          [streamKey]: updatedStreamContent,
          [tokenKey]: remainingLocked,
        },
      });
    }

    return {
      version: 8,
      apps: {
        [tokenKey]: tokenAppSpec,
        [streamKey]: streamAppSpec,
      },
      ins: [
        {
          utxo_id: params.streamUtxoId,
          charms: {
            [streamKey]: params.currentStreamState,
            [tokenKey]: params.currentLockedTokens,
          },
        },
      ],
      outs: outputs,
    };
  }

  /**
   * Call Prover API to generate unsigned transactions
   * Returns commit transaction and spell transaction as hex strings
   */
  async prove(request: ProverRequest): Promise<ProverResponse> {
    try {
      const response = await fetch(this.proverUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(request),
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(
          `Prover API failed (${response.status}): ${errorText}`
        );
      }

      const result = await response.json();

      // API returns array [commit_tx, spell_tx]
      if (!Array.isArray(result) || result.length !== 2) {
        throw new Error("Invalid Prover API response format");
      }

      return {
        commitTx: result[0],
        spellTx: result[1],
      };
    } catch (error) {
      console.error("Prover API error:", error);
      throw error;
    }
  }
}

// Singleton instance
export const charmsService = new CharmsService();
