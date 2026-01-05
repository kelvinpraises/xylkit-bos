/**
 * Bitcoin Service
 * Get current block height, blockchain data, and broadcast transactions
 */

export interface BlockInfo {
  height: number;
  hash: string;
  time: number;
}

export interface BroadcastResult {
  txid: string;
  success: boolean;
  error?: string;
}

export interface PackageBroadcastResult {
  commitTxid: string;
  spellTxid: string;
  success: boolean;
  error?: string;
}

export type BitcoinNetwork = "mainnet" | "testnet" | "regtest";

export interface BitcoinServiceConfig {
  network: BitcoinNetwork;
  regtestUrl?: string;
  rpcUser?: string;
  rpcPassword?: string;
}

export class BitcoinService {
  private apiUrl: string;
  private mempoolApiUrl: string;
  private network: BitcoinNetwork;
  private rpcUser?: string;
  private rpcPassword?: string;
  private rpcId = 0;

  constructor(config: BitcoinServiceConfig | BitcoinNetwork = "testnet") {
    const { network, regtestUrl, rpcUser, rpcPassword } = typeof config === "string" 
      ? { network: config, regtestUrl: undefined, rpcUser: undefined, rpcPassword: undefined }
      : config;
    
    this.network = network;
    this.rpcUser = rpcUser;
    this.rpcPassword = rpcPassword;

    if (network === "regtest") {
      this.apiUrl = regtestUrl || "http://127.0.0.1:18443";
      this.mempoolApiUrl = regtestUrl || "http://127.0.0.1:18443";
    } else if (network === "mainnet") {
      this.apiUrl = "https://blockstream.info/api";
      this.mempoolApiUrl = "https://mempool.space/api";
    } else {
      this.apiUrl = "https://blockstream.info/testnet/api";
      this.mempoolApiUrl = "https://mempool.space/testnet/api";
    }
  }

  /**
   * Call Bitcoin Core RPC (for regtest)
   */
  private async rpcCall(method: string, params: any[] = []): Promise<any> {
    if (!this.rpcUser || !this.rpcPassword) {
      throw new Error("RPC credentials not configured for regtest");
    }

    const auth = btoa(`${this.rpcUser}:${this.rpcPassword}`);
    const response = await fetch(this.apiUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Basic ${auth}`,
      },
      body: JSON.stringify({
        jsonrpc: "1.0",
        id: ++this.rpcId,
        method,
        params,
      }),
    });

    if (!response.ok) {
      throw new Error(`RPC call failed: ${response.statusText}`);
    }

    const result = await response.json();
    if (result.error) {
      throw new Error(`RPC error: ${result.error.message}`);
    }

    return result.result;
  }

  /**
   * Get current network
   */
  getNetwork(): BitcoinNetwork {
    return this.network;
  }

  /**
   * Update API URLs (useful for switching networks or custom endpoints)
   */
  setApiUrl(apiUrl: string, mempoolUrl?: string): void {
    this.apiUrl = apiUrl;
    this.mempoolApiUrl = mempoolUrl || apiUrl;
  }

  /**
   * Get current block height
   */
  async getCurrentBlock(): Promise<number> {
    if (this.network === "regtest") {
      return await this.rpcCall("getblockcount");
    }

    try {
      const response = await fetch(`${this.apiUrl}/blocks/tip/height`);
      if (!response.ok) {
        throw new Error(`Failed to fetch block height: ${response.statusText}`);
      }
      return parseInt(await response.text());
    } catch (error) {
      console.error("Failed to get current block:", error);
      throw error;
    }
  }

  /**
   * Get block info by height
   */
  async getBlockByHeight(height: number): Promise<BlockInfo> {
    if (this.network === "regtest") {
      const hash = await this.rpcCall("getblockhash", [height]);
      const block = await this.rpcCall("getblock", [hash]);
      return {
        height: block.height,
        hash: block.hash,
        time: block.time,
      };
    }

    try {
      const response = await fetch(`${this.apiUrl}/block-height/${height}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch block: ${response.statusText}`);
      }
      const hash = await response.text();

      const blockResponse = await fetch(`${this.apiUrl}/block/${hash}`);
      const block = await blockResponse.json();

      return {
        height: block.height,
        hash: block.id,
        time: block.timestamp,
      };
    } catch (error) {
      console.error("Failed to get block by height:", error);
      throw error;
    }
  }

  /**
   * Get transaction details
   */
  async getTransaction(txHash: string): Promise<any> {
    if (this.network === "regtest") {
      const tx = await this.rpcCall("getrawtransaction", [txHash, true]);
      return {
        txid: tx.txid,
        status: {
          confirmed: !!tx.confirmations,
          block_height: tx.blockheight,
          block_hash: tx.blockhash,
        },
        confirmations: tx.confirmations || 0,
      };
    }

    try {
      const response = await fetch(`${this.apiUrl}/tx/${txHash}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch transaction: ${response.statusText}`);
      }
      return await response.json();
    } catch (error) {
      console.error("Failed to get transaction:", error);
      throw error;
    }
  }

  /**
   * Broadcast a single transaction to the network
   */
  async broadcastTransaction(txHex: string): Promise<BroadcastResult> {
    if (this.network === "regtest") {
      try {
        const txid = await this.rpcCall("sendrawtransaction", [txHex]);
        return { txid, success: true };
      } catch (error) {
        console.error("Regtest broadcast failed:", error);
        return {
          txid: "",
          success: false,
          error: error instanceof Error ? error.message : "Broadcast failed",
        };
      }
    }

    try {
      const response = await fetch(`${this.apiUrl}/tx`, {
        method: "POST",
        headers: {
          "Content-Type": "text/plain",
        },
        body: txHex,
      });

      if (!response.ok) {
        const errorText = await response.text();
        throw new Error(`Broadcast failed: ${errorText}`);
      }

      const txid = await response.text();
      return { txid, success: true };
    } catch (error) {
      try {
        const response = await fetch(`${this.mempoolApiUrl}/tx`, {
          method: "POST",
          headers: {
            "Content-Type": "text/plain",
          },
          body: txHex,
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Broadcast failed: ${errorText}`);
        }

        const txid = await response.text();
        return { txid, success: true };
      } catch (fallbackError) {
        console.error("Broadcast failed on both APIs:", error, fallbackError);
        return {
          txid: "",
          success: false,
          error: fallbackError instanceof Error ? fallbackError.message : "Broadcast failed",
        };
      }
    }
  }

  /**
   * Broadcast commit and spell transactions as a package
   * For regtest: uses submitpackage RPC (Bitcoin Core 24+)
   * For testnet/mainnet: broadcasts sequentially with delay
   */
  async broadcastPackage(
    commitTxHex: string,
    spellTxHex: string
  ): Promise<PackageBroadcastResult> {
    if (this.network === "regtest") {
      try {
        // Try submitpackage first (Bitcoin Core 24+)
        const result = await this.rpcCall("submitpackage", [[commitTxHex, spellTxHex]]);
        
        // Extract txids from package result
        const commitTxid = result.tx_results?.[commitTxHex]?.txid || "";
        const spellTxid = result.tx_results?.[spellTxHex]?.txid || "";
        
        if (commitTxid && spellTxid) {
          return { commitTxid, spellTxid, success: true };
        }
        
        throw new Error("Package submission succeeded but txids not found");
      } catch (error) {
        // Fallback to sequential broadcast
        console.warn("submitpackage failed, falling back to sequential:", error);
        return await this.broadcastSequential(commitTxHex, spellTxHex);
      }
    }

    // For testnet/mainnet, always use sequential
    return await this.broadcastSequential(commitTxHex, spellTxHex);
  }

  /**
   * Broadcast transactions sequentially (fallback method)
   */
  private async broadcastSequential(
    commitTxHex: string,
    spellTxHex: string
  ): Promise<PackageBroadcastResult> {
    try {
      const commitResult = await this.broadcastTransaction(commitTxHex);
      
      if (!commitResult.success) {
        return {
          commitTxid: "",
          spellTxid: "",
          success: false,
          error: `Commit tx broadcast failed: ${commitResult.error}`,
        };
      }

      await new Promise(resolve => setTimeout(resolve, 500));

      const spellResult = await this.broadcastTransaction(spellTxHex);
      
      if (!spellResult.success) {
        return {
          commitTxid: commitResult.txid,
          spellTxid: "",
          success: false,
          error: `Spell tx broadcast failed: ${spellResult.error}. Commit tx was broadcast: ${commitResult.txid}`,
        };
      }

      return {
        commitTxid: commitResult.txid,
        spellTxid: spellResult.txid,
        success: true,
      };
    } catch (error) {
      console.error("Package broadcast failed:", error);
      return {
        commitTxid: "",
        spellTxid: "",
        success: false,
        error: error instanceof Error ? error.message : "Package broadcast failed",
      };
    }
  }

  /**
   * Check if a transaction is confirmed
   */
  async isTransactionConfirmed(txid: string): Promise<boolean> {
    try {
      const tx = await this.getTransaction(txid);
      return tx.status?.confirmed === true;
    } catch {
      return false;
    }
  }

  /**
   * Get transaction status (confirmations, block height, etc.)
   */
  async getTransactionStatus(txid: string): Promise<{
    confirmed: boolean;
    blockHeight?: number;
    blockHash?: string;
    confirmations: number;
  }> {
    try {
      const tx = await this.getTransaction(txid);
      const currentBlock = await this.getCurrentBlock();
      
      if (tx.status?.confirmed) {
        const confirmations = currentBlock - tx.status.block_height + 1;
        return {
          confirmed: true,
          blockHeight: tx.status.block_height,
          blockHash: tx.status.block_hash,
          confirmations,
        };
      }
      
      return {
        confirmed: false,
        confirmations: 0,
      };
    } catch (error) {
      console.error("Failed to get transaction status:", error);
      return {
        confirmed: false,
        confirmations: 0,
      };
    }
  }

  /**
   * Estimate blocks until target time
   */
  estimateBlocksUntil(targetTimestamp: number, _currentBlock: number): number {
    const now = Date.now() / 1000;
    const secondsUntil = targetTimestamp - now;
    const blocksUntil = Math.ceil(secondsUntil / 600); // 10 min per block
    return Math.max(0, blocksUntil);
  }

  /**
   * Get address balance (regtest only via RPC)
   */
  async getAddressBalance(address: string): Promise<number> {
    if (this.network !== "regtest") {
      throw new Error("getAddressBalance only works with regtest");
    }

    try {
      // Get all UTXOs for the address
      const utxos = await this.rpcCall("listunspent", [0, 9999999, [address]]);
      const balance = utxos.reduce((sum: number, utxo: any) => sum + utxo.amount, 0);
      return balance * 100000000; // Convert BTC to satoshis
    } catch (error) {
      console.error("Failed to get address balance:", error);
      throw error;
    }
  }

  /**
   * Get address UTXOs (regtest only via RPC)
   */
  async getAddressUTXOs(address: string): Promise<Array<{
    txid: string;
    vout: number;
    amount: number;
    satoshis: number;
    confirmations: number;
  }>> {
    if (this.network !== "regtest") {
      throw new Error("getAddressUTXOs only works with regtest");
    }

    try {
      const utxos = await this.rpcCall("listunspent", [0, 9999999, [address]]);
      return utxos.map((utxo: any) => ({
        txid: utxo.txid,
        vout: utxo.vout,
        amount: utxo.amount,
        satoshis: Math.round(utxo.amount * 100000000),
        confirmations: utxo.confirmations,
      }));
    } catch (error) {
      console.error("Failed to get address UTXOs:", error);
      throw error;
    }
  }

  /**
   * Get recommended fee rates
   */
  async getFeeRates(): Promise<{
    fastestFee: number;
    halfHourFee: number;
    hourFee: number;
    economyFee: number;
    minimumFee: number;
  }> {
    if (this.network === "regtest") {
      // Regtest uses minimal fees
      return {
        fastestFee: 1,
        halfHourFee: 1,
        hourFee: 1,
        economyFee: 1,
        minimumFee: 1,
      };
    }

    try {
      const response = await fetch(`${this.mempoolApiUrl}/v1/fees/recommended`);
      if (!response.ok) {
        throw new Error(`Failed to fetch fee rates: ${response.statusText}`);
      }
      return await response.json();
    } catch (error) {
      console.error("Failed to get fee rates:", error);
      return {
        fastestFee: 10,
        halfHourFee: 5,
        hourFee: 2,
        economyFee: 1,
        minimumFee: 1,
      };
    }
  }
}

// Default to regtest for local development/demos
// Change to "testnet" or "mainnet" for production
export const bitcoinService = new BitcoinService({
  network: "regtest",
  regtestUrl: "http://127.0.0.1:18443",
  rpcUser: "bitcoin",
  rpcPassword: "your_password",
});
