/**
 * Walrus Storage Service
 * For storing and retrieving claim templates
 */

/**
 * ClaimTemplate - Self-contained template for claiming stream tokens
 * Contains ALL information needed for a recipient to claim without local state
 * Stored on Walrus and retrieved via blobId
 */
export interface ClaimTemplate {
  streamId: string;
  tokenAppSpec: string;     // Charms app spec: "t/<app_id>/<app_vk>"
  streamAppVk: string;      // Stream NFT verification key (same as token for same contract)
  recipient: string;
  sender: string;           // Original sender address (for remaining stream tokens)
  totalAmount: number;      // Total tokens in stream
  startBlock: number;       // Stream start block
  duration: number;         // Stream duration in blocks
  claimedAmount: number;    // Amount already claimed
  currentUtxoId: string;    // UTXO holding the stream tokens (format: "txid:vout")
  prevTxHex: string;        // Previous transaction hex for Prover API
  createdAt: number;        // Timestamp when stream was created
}

export class WalrusService {
  private publisherUrl: string;
  private aggregatorUrl: string;

  constructor(
    publisherUrl = "https://publisher.walrus-testnet.walrus.space",
    aggregatorUrl = "https://aggregator.walrus-testnet.walrus.space"
  ) {
    this.publisherUrl = publisherUrl;
    this.aggregatorUrl = aggregatorUrl;
  }

  /**
   * Upload claim template to Walrus
   * Returns blobId which becomes the shareable stream ID
   * URL pattern: /claim/{blobId}
   */
  async uploadTemplate(template: ClaimTemplate): Promise<string> {
    try {
      const response = await fetch(`${this.publisherUrl}/v1/store`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(template),
      });

      if (!response.ok) {
        throw new Error(`Walrus upload failed: ${response.statusText}`);
      }

      const result = await response.json();
      
      // Walrus returns a blob ID - this becomes the shareable stream ID
      return result.newlyCreated?.blobObject?.blobId || result.alreadyCertified?.blobId;
    } catch (error) {
      console.error("Failed to upload to Walrus:", error);
      throw error;
    }
  }

  /**
   * Retrieve claim template from Walrus
   * Recipient uses this to get ALL info needed to claim without local state
   */
  async getTemplate(blobId: string): Promise<ClaimTemplate> {
    try {
      const response = await fetch(
        `${this.aggregatorUrl}/v1/${blobId}`
      );

      if (!response.ok) {
        throw new Error(`Walrus fetch failed: ${response.statusText}`);
      }

      return await response.json();
    } catch (error) {
      console.error("Failed to fetch from Walrus:", error);
      throw error;
    }
  }

  /**
   * Check if blob exists on Walrus
   */
  async blobExists(blobId: string): Promise<boolean> {
    try {
      const response = await fetch(
        `${this.aggregatorUrl}/v1/${blobId}`,
        { method: "HEAD" }
      );
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * Upload multiple templates (batch)
   */
  async uploadBatch(templates: ClaimTemplate[]): Promise<string[]> {
    const promises = templates.map((template) => this.uploadTemplate(template));
    return Promise.all(promises);
  }
}

// Singleton instance
export const walrusService = new WalrusService();
