import { createFileRoute, useParams } from "@tanstack/react-router";
import { CheckCircle2, Coins, Loader2, AlertCircle } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@/components/atoms/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/atoms/card";
import { Progress } from "@/components/atoms/progress";
import { bitcoinService } from "@/services/bitcoin-service";
import { charmsService } from "@/services/charms-service";
import {
  calculateClaimable,
  getStreamProgress,
} from "@/services/streaming-math";
import { walrusService, type ClaimTemplate } from "@/services/walrus-service";
import { SigningModal } from "@/components/molecules/signing-modal";
import { psbtService } from "@/services/psbt-service";
import type { CommitSpellPSBTs } from "@/services/psbt-service";

export const Route = createFileRoute("/claim/$streamId")({
  component: Claim,
});

function Claim() {
  const { streamId } = useParams({ from: "/claim/$streamId" });
  const [isLoading, setIsLoading] = useState(true);
  const [isClaiming, setIsClaiming] = useState(false);
  const [template, setTemplate] = useState<ClaimTemplate | null>(null);
  const [currentBlock, setCurrentBlock] = useState(0);
  const [claimResult, setClaimResult] = useState<{ 
    commitTxid: string;
    spellTxid: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSigningModal, setShowSigningModal] = useState(false);
  const [psbts, setPsbts] = useState<CommitSpellPSBTs | null>(null);

  useEffect(() => {
    loadStreamData();
  }, [streamId]);

  const loadStreamData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Fetch current block height
      const block = await bitcoinService.getCurrentBlock();
      setCurrentBlock(block);

      // Fetch claim template from Walrus using blobId from URL
      const claimTemplate = await walrusService.getTemplate(streamId);
      setTemplate(claimTemplate);
    } catch (err) {
      console.error("Failed to load stream:", err);
      setError(err instanceof Error ? err.message : "Failed to load stream data");
    } finally {
      setIsLoading(false);
    }
  };

  const handleClaim = async () => {
    if (!template) return;

    setIsClaiming(true);
    setError(null);
    
    try {
      // Calculate claimable amount
      const streamData = {
        id: template.streamId,
        tokenId: template.tokenAppSpec,
        tokenSymbol: "", // Not needed for calculation
        sender: "", // Not needed for calculation
        recipient: template.recipient,
        totalAmount: template.totalAmount,
        startBlock: template.startBlock,
        duration: template.duration,
        claimedAmount: 0, // Will be updated from actual stream state
        active: true,
        utxoId: template.currentUtxoId,
        walrusBlobId: streamId,
        txHash: "",
        createdAt: template.createdAt,
      };
      
      const claimable = calculateClaimable(streamData, currentBlock);
      
      if (claimable === 0) {
        setError("No tokens available to claim yet");
        setIsClaiming(false);
        return;
      }

      // Parse token app spec to get appId and appVk
      // Format: "t/<app_id>/<app_vk>"
      const tokenParts = template.tokenAppSpec.split('/');
      const tokenAppId = tokenParts[1] || '';
      const tokenAppVk = tokenParts[2] || '';
      
      // Stream app uses the same vk (same contract)
      const streamAppId = template.streamId.split('-')[0] || template.streamId;
      const streamAppVk = template.streamAppVk || tokenAppVk;

      // Generate claim Spell JSON with correct ClaimParams
      const claimSpell = charmsService.generateClaimSpell({
        streamAppId,
        streamAppVk,
        tokenAppId,
        tokenAppVk,
        streamUtxoId: template.currentUtxoId,
        claimableAmount: claimable,
        recipientAddress: template.recipient,
        senderAddress: template.sender,
        currentStreamState: {
          recipient: template.recipient,
          sender: template.sender,
          token_app_id: tokenAppId,
          total_amount: template.totalAmount,
          start_block: template.startBlock,
          duration: template.duration,
          claimed_amount: template.claimedAmount || 0,
        },
        currentLockedTokens: template.totalAmount - (template.claimedAmount || 0),
      });

      // Get funding UTXO (user needs to provide this)
      // For now, we'll use a placeholder - in production, this should come from wallet
      const fundingUtxo = "placeholder:0";
      const fundingValue = 10000; // 10k sats for fees
      const changeAddress = template.recipient;

      // Call Prover API
      const proverResponse = await charmsService.prove({
        spell: claimSpell,
        binaries: {}, // App binaries if needed
        prev_txs: [template.prevTxHex],
        funding_utxo: fundingUtxo,
        funding_utxo_value: fundingValue,
        change_address: changeAddress,
        fee_rate: 1,
        chain: "bitcoin",
      });

      // Generate PSBTs for signing
      const generatedPsbts = psbtService.generateCommitAndSpellPSBTs(
        proverResponse.commitTx,
        proverResponse.spellTx,
        fundingUtxo,
        fundingValue,
        "0014" + "0".repeat(40) // Placeholder scriptPubKey
      );

      setPsbts(generatedPsbts);
      setShowSigningModal(true);
    } catch (err) {
      console.error("Failed to prepare claim:", err);
      setError(err instanceof Error ? err.message : "Failed to prepare claim");
      setIsClaiming(false);
    }
  };

  const handleSigningComplete = async (signedCommitHex: string, signedSpellHex: string) => {
    try {
      // Broadcast the package
      const result = await bitcoinService.broadcastPackage(signedCommitHex, signedSpellHex);
      
      if (!result.success) {
        throw new Error(result.error || "Broadcast failed");
      }

      setClaimResult({
        commitTxid: result.commitTxid,
        spellTxid: result.spellTxid,
      });
      setShowSigningModal(false);
    } catch (err) {
      console.error("Failed to broadcast:", err);
      setError(err instanceof Error ? err.message : "Failed to broadcast transaction");
      setShowSigningModal(false);
    } finally {
      setIsClaiming(false);
    }
  };

  if (isLoading) {
    return (
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardContent className="text-center py-12">
            <Loader2 className="h-8 w-8 animate-spin mx-auto mb-4" />
            <p className="text-muted-foreground">Loading stream data...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (error || !template) {
    return (
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardContent className="text-center py-12">
            <AlertCircle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h3 className="font-medium mb-2">Stream Not Found</h3>
            <p className="text-sm text-muted-foreground mb-4">
              {error || "The stream you're looking for doesn't exist or has been removed"}
            </p>
            <Button onClick={() => window.location.href = "/"} variant="outline">
              Return to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Calculate claimable and progress from template
  const streamData = {
    id: template.streamId,
    tokenId: template.tokenAppSpec,
    tokenSymbol: "", // Not displayed
    sender: "", // Not displayed
    recipient: template.recipient,
    totalAmount: template.totalAmount,
    startBlock: template.startBlock,
    duration: template.duration,
    claimedAmount: 0, // Will be updated from actual stream state
    active: true,
    utxoId: template.currentUtxoId,
    walrusBlobId: streamId,
    txHash: "",
    createdAt: template.createdAt,
  };
  
  const claimable = calculateClaimable(streamData, currentBlock);
  const progress = getStreamProgress(streamData, currentBlock);

  if (claimResult) {
    return (
      <div className="max-w-2xl mx-auto">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-6 w-6 text-green-600" />
              <CardTitle>Claim Successful!</CardTitle>
            </div>
            <CardDescription>
              Your tokens have been claimed successfully
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-3">
              <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                <div className="text-sm text-green-700 mb-1">
                  Commit Transaction
                </div>
                <code className="text-xs bg-green-100 px-2 py-1 rounded block break-all">
                  {claimResult.commitTxid}
                </code>
              </div>
              <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                <div className="text-sm text-green-700 mb-1">
                  Spell Transaction
                </div>
                <code className="text-xs bg-green-100 px-2 py-1 rounded block break-all">
                  {claimResult.spellTxid}
                </code>
              </div>
            </div>
            <Button
              onClick={() => (window.location.href = "/")}
              className="w-full"
            >
              Return to Dashboard
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Claim Tokens</h1>
        <p className="text-muted-foreground">
          Claim your vested tokens from this stream
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Stream #{template.streamId.slice(-8)}</CardTitle>
          <CardDescription>
            Token: {template.tokenAppSpec}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-2 gap-4">
            <div className="p-4 bg-muted rounded-lg">
              <div className="text-sm text-muted-foreground mb-1">
                Total Amount
              </div>
              <div className="text-2xl font-bold">
                {template.totalAmount.toLocaleString()}
              </div>
              <div className="text-xs text-muted-foreground">tokens</div>
            </div>
            <div className="p-4 bg-muted rounded-lg">
              <div className="text-sm text-muted-foreground mb-1">
                Recipient
              </div>
              <div className="text-sm font-mono break-all">
                {template.recipient.slice(0, 8)}...{template.recipient.slice(-6)}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">Vesting Progress</span>
              <span className="font-medium">{progress.toFixed(1)}%</span>
            </div>
            <Progress value={progress} />
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Block {template.startBlock}</span>
              <span>Block {template.startBlock + template.duration}</span>
            </div>
          </div>

          <div className="p-6 bg-gradient-to-br from-green-50 to-emerald-50 border border-green-200 rounded-lg text-center">
            <div className="text-sm text-green-700 mb-2">
              Available to Claim
            </div>
            <div className="text-4xl font-bold text-green-900 mb-1">
              {claimable.toLocaleString()}
            </div>
            <div className="text-sm text-green-700">tokens</div>
          </div>

          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
              <div className="flex items-center gap-2 text-red-700">
                <AlertCircle className="h-4 w-4" />
                <span className="text-sm">{error}</span>
              </div>
            </div>
          )}

          <Button
            className="w-full"
            size="lg"
            onClick={handleClaim}
            disabled={isClaiming || claimable === 0}
          >
            {isClaiming ?
              <>
                <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                Preparing Claim...
              </>
            : <>
                <Coins className="mr-2 h-5 w-5" />
                Claim {claimable.toLocaleString()} Tokens
              </>
            }
          </Button>

          {claimable === 0 && (
            <p className="text-sm text-center text-muted-foreground">
              No tokens available to claim yet. Check back later!
            </p>
          )}

          <div className="pt-4 border-t">
            <div className="text-xs text-muted-foreground space-y-1">
              <div>Current Block: {currentBlock.toLocaleString()}</div>
              <div>Stream Start: Block {template.startBlock.toLocaleString()}</div>
              <div>Stream Duration: {template.duration.toLocaleString()} blocks</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Signing Modal */}
      <SigningModal
        isOpen={showSigningModal}
        onClose={() => {
          setShowSigningModal(false);
          setIsClaiming(false);
        }}
        psbts={psbts}
        onSigningComplete={handleSigningComplete}
        title="Sign Claim Transaction"
        description="Sign the transaction to claim your vested tokens"
      />
    </div>
  );
}
