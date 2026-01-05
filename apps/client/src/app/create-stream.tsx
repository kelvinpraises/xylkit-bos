import { useState, useEffect } from "react";
import { useWallet } from "../hooks/useWallet";
import { charmsService, type ProverRequest } from "../services/charms-service";
import { psbtService } from "../services/psbt-service";
import { bitcoinService } from "../services/bitcoin-service";
import { walrusService, type ClaimTemplate } from "../services/walrus-service";
import { useStreamingStore, type Stream } from "../stores/streaming-store";
import { daysToBlocks, validateStreamParams } from "../services/streaming-math";
import { SigningModal } from "../components/molecules/signing-modal";
import type { CommitSpellPSBTs } from "../services/psbt-service";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/atoms/card";
import { Input } from "../components/atoms/input";
import { Label } from "../components/atoms/label";
import { Button } from "../components/atoms/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/atoms/tabs";
import { ArrowRight, Loader2, AlertCircle, ChevronDown, ChevronUp, Copy, Check } from "lucide-react";
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/create-stream')({
  component: CreateStream,
})

interface NewTokenFormData {
  // Token fields
  tokenName: string;
  tokenSymbol: string;
  tokenSupply: string;
  tokenDecimals: string;
  tokenAppId: string;
  tokenAppVk: string;
  // Stream fields
  recipient: string;
  amount: string;
  durationDays: string;
  streamName: string;
  streamDescription: string;
  // Transaction fields
  fundingUtxo: string;
  fundingUtxoValue: string;
  fundingScriptPubKey: string;
  changeAddress: string;
  feeRate: string;
}

interface ExistingTokenFormData {
  // Token reference
  tokenAppId: string;
  tokenAppVk: string;
  sourceUtxoId: string;
  sourceUtxoValue: string;
  // Stream fields
  recipient: string;
  amount: string;
  durationDays: string;
  streamName: string;
  streamDescription: string;
  streamAppId: string;
  streamAppVk: string;
  // Transaction fields
  fundingUtxo: string;
  fundingUtxoValue: string;
  fundingScriptPubKey: string;
  changeAddress: string;
  feeRate: string;
}

interface CreateStreamResult {
  streamId: string;
  txHash: string;
  walrusBlobId: string;
  shareableLink: string;
}

function CreateStream() {
  const { wallet, connect } = useWallet();
  const addStream = useStreamingStore((state) => state.addStream);
  const currentBlock = useStreamingStore((state) => state.currentBlock);
  const setCurrentBlock = useStreamingStore((state) => state.setCurrentBlock);
  
  const [tokenSource, setTokenSource] = useState<"new" | "existing">("new");
  const [isCreating, setIsCreating] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateStreamResult | null>(null);
  const [copied, setCopied] = useState(false);
  
  const [showSigningModal, setShowSigningModal] = useState(false);
  const [psbts, setPsbts] = useState<CommitSpellPSBTs | null>(null);
  const [pendingStreamData, setPendingStreamData] = useState<{
    tokenAppSpec: string;
    recipient: string;
    amount: number;
    startBlock: number;
    duration: number;
    streamName: string;
    streamDescription: string;
    sourceUtxoId: string;
  } | null>(null);

  const [newTokenForm, setNewTokenForm] = useState<NewTokenFormData>({
    tokenName: "",
    tokenSymbol: "",
    tokenSupply: "",
    tokenDecimals: "8",
    tokenAppId: "",
    tokenAppVk: "",
    recipient: "",
    amount: "",
    durationDays: "",
    streamName: "",
    streamDescription: "",
    fundingUtxo: "",
    fundingUtxoValue: "",
    fundingScriptPubKey: "",
    changeAddress: "",
    feeRate: "1",
  });

  const [existingTokenForm, setExistingTokenForm] = useState<ExistingTokenFormData>({
    tokenAppId: "",
    tokenAppVk: "",
    sourceUtxoId: "",
    sourceUtxoValue: "",
    recipient: "",
    amount: "",
    durationDays: "",
    streamName: "",
    streamDescription: "",
    streamAppId: "",
    streamAppVk: "",
    fundingUtxo: "",
    fundingUtxoValue: "",
    fundingScriptPubKey: "",
    changeAddress: "",
    feeRate: "1",
  });

  useEffect(() => {
    bitcoinService.getCurrentBlock().then(setCurrentBlock);
  }, [setCurrentBlock]);

  const handleConnectAndFill = async () => {
    try {
      await connect();
      if (wallet.address) {
        if (tokenSource === "new") {
          setNewTokenForm(prev => ({
            ...prev,
            recipient: prev.recipient || wallet.address || "",
            changeAddress: prev.changeAddress || wallet.address || "",
          }));
        } else {
          setExistingTokenForm(prev => ({
            ...prev,
            recipient: prev.recipient || wallet.address || "",
            changeAddress: prev.changeAddress || wallet.address || "",
          }));
        }
      }
    } catch (err) {
      console.error("Failed to connect wallet:", err);
    }
  };

  const validateNewTokenForm = (): string | null => {
    if (!newTokenForm.tokenName.trim()) return "Token name is required";
    if (!newTokenForm.tokenSymbol.trim()) return "Token symbol is required";
    if (!newTokenForm.tokenSupply || parseInt(newTokenForm.tokenSupply) <= 0) {
      return "Token supply must be greater than 0";
    }
    if (!newTokenForm.tokenAppId.trim()) return "Token App ID is required";
    if (!newTokenForm.tokenAppVk.trim()) return "Token App VK is required";
    if (!newTokenForm.recipient.trim()) return "Recipient address is required";
    if (!newTokenForm.amount || parseFloat(newTokenForm.amount) <= 0) {
      return "Stream amount must be greater than 0";
    }
    if (parseFloat(newTokenForm.amount) > parseInt(newTokenForm.tokenSupply)) {
      return "Stream amount cannot exceed token supply";
    }
    if (!newTokenForm.durationDays || parseFloat(newTokenForm.durationDays) <= 0) {
      return "Duration must be greater than 0";
    }
    if (!newTokenForm.fundingUtxo.trim()) return "Funding UTXO is required";
    if (!newTokenForm.fundingUtxoValue || parseInt(newTokenForm.fundingUtxoValue) <= 0) {
      return "Funding UTXO value is required";
    }
    if (!newTokenForm.fundingScriptPubKey.trim()) return "Funding scriptPubKey is required";
    if (!newTokenForm.changeAddress.trim()) return "Change address is required";
    return null;
  };

  const validateExistingTokenForm = (): string | null => {
    if (!existingTokenForm.tokenAppId.trim()) return "Token App ID is required";
    if (!existingTokenForm.tokenAppVk.trim()) return "Token App VK is required";
    if (!existingTokenForm.sourceUtxoId.trim()) return "Source UTXO ID is required";
    if (!existingTokenForm.sourceUtxoValue || parseInt(existingTokenForm.sourceUtxoValue) <= 0) {
      return "Source UTXO value is required";
    }
    if (!existingTokenForm.recipient.trim()) return "Recipient address is required";
    if (!existingTokenForm.amount || parseFloat(existingTokenForm.amount) <= 0) {
      return "Stream amount must be greater than 0";
    }
    if (!existingTokenForm.durationDays || parseFloat(existingTokenForm.durationDays) <= 0) {
      return "Duration must be greater than 0";
    }
    if (!existingTokenForm.streamAppId.trim()) return "Stream App ID is required";
    if (!existingTokenForm.streamAppVk.trim()) return "Stream App VK is required";
    if (!existingTokenForm.fundingUtxo.trim()) return "Funding UTXO is required";
    if (!existingTokenForm.fundingUtxoValue || parseInt(existingTokenForm.fundingUtxoValue) <= 0) {
      return "Funding UTXO value is required";
    }
    if (!existingTokenForm.fundingScriptPubKey.trim()) return "Funding scriptPubKey is required";
    if (!existingTokenForm.changeAddress.trim()) return "Change address is required";
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = tokenSource === "new" 
      ? validateNewTokenForm() 
      : validateExistingTokenForm();
    
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsCreating(true);

    try {
      if (tokenSource === "new") {
        await handleNewTokenStream();
      } else {
        await handleExistingTokenStream();
      }
    } catch (err) {
      console.error("Failed to create stream:", err);
      setError(err instanceof Error ? err.message : "Failed to create stream");
      setIsCreating(false);
    }
  };

  const handleNewTokenStream = async () => {
    // For new tokens: This is a simplified flow
    // In reality, you'd need to create the token first, wait for confirmation,
    // then create the stream. For MVP, we'll show an error message.
    setError("Creating new tokens with streams requires a two-step process. Please create the token first on the Create Token page, then return here to stream it.");
    setIsCreating(false);
  };

  const handleExistingTokenStream = async () => {
    const durationBlocks = daysToBlocks(parseFloat(existingTokenForm.durationDays));
    const startBlock = currentBlock + 10; // Start in ~100 minutes

    const validation = validateStreamParams({
      amount: parseFloat(existingTokenForm.amount),
      duration: durationBlocks,
      startBlock,
      currentBlock,
    });

    if (!validation.valid) {
      setError(validation.error || "Invalid stream parameters");
      setIsCreating(false);
      return;
    }

    const tokenAppSpec = `t/${existingTokenForm.tokenAppId}/${existingTokenForm.tokenAppVk}`;

    // Generate stream spell with correct CreateStreamParams
    const spellJson = charmsService.generateStreamSpell({
      tokenAppId: existingTokenForm.tokenAppId,
      tokenAppVk: existingTokenForm.tokenAppVk,
      streamAppId: existingTokenForm.streamAppId,
      streamAppVk: existingTokenForm.streamAppVk,
      sourceUtxoId: existingTokenForm.sourceUtxoId,
      streamUtxoId: existingTokenForm.fundingUtxo, // Use funding UTXO for stream NFT identity
      tokenAmount: parseFloat(existingTokenForm.amount),
      recipient: existingTokenForm.recipient,
      sender: wallet.address || existingTokenForm.changeAddress,
      startBlock,
      duration: durationBlocks,
    });

    console.log("Generated Stream Spell JSON:", spellJson);

    const proverRequest: ProverRequest = {
      spell: spellJson,
      binaries: {},
      prev_txs: [],
      funding_utxo: existingTokenForm.fundingUtxo,
      funding_utxo_value: parseInt(existingTokenForm.fundingUtxoValue),
      change_address: existingTokenForm.changeAddress,
      fee_rate: parseInt(existingTokenForm.feeRate),
      chain: "bitcoin",
    };

    console.log("Calling Prover API...");
    const proverResponse = await charmsService.prove(proverRequest);
    console.log("Prover response:", proverResponse);

    const generatedPsbts = psbtService.generateCommitAndSpellPSBTs(
      proverResponse.commitTx,
      proverResponse.spellTx,
      existingTokenForm.fundingUtxo,
      parseInt(existingTokenForm.fundingUtxoValue),
      existingTokenForm.fundingScriptPubKey
    );

    setPendingStreamData({
      tokenAppSpec,
      recipient: existingTokenForm.recipient,
      amount: parseFloat(existingTokenForm.amount),
      startBlock,
      duration: durationBlocks,
      streamName: existingTokenForm.streamName || "Token Stream",
      streamDescription: existingTokenForm.streamDescription || "Linear vesting token stream",
      sourceUtxoId: existingTokenForm.sourceUtxoId,
    });

    setPsbts(generatedPsbts);
    setShowSigningModal(true);
    setIsCreating(false);
  };

  const handleSigningComplete = async (signedCommitHex: string, signedSpellHex: string) => {
    if (!pendingStreamData) return;

    setShowSigningModal(false);
    setIsCreating(true);
    setError(null);

    try {
      console.log("Broadcasting transactions...");
      const broadcastResult = await bitcoinService.broadcastPackage(signedCommitHex, signedSpellHex);

      if (!broadcastResult.success) {
        throw new Error(broadcastResult.error || "Broadcast failed");
      }

      console.log("Broadcast successful:", broadcastResult);

      // Create claim template for Walrus with all fields needed for claiming
      const claimTemplate: ClaimTemplate = {
        streamId: broadcastResult.spellTxid,
        tokenAppSpec: pendingStreamData.tokenAppSpec,
        streamAppVk: existingTokenForm.streamAppVk, // Same contract VK
        recipient: pendingStreamData.recipient,
        sender: wallet.address || existingTokenForm.changeAddress,
        totalAmount: pendingStreamData.amount,
        startBlock: pendingStreamData.startBlock,
        duration: pendingStreamData.duration,
        claimedAmount: 0, // New stream starts with 0 claimed
        currentUtxoId: `${broadcastResult.spellTxid}:0`,
        prevTxHex: signedSpellHex,
        createdAt: Date.now(),
      };

      console.log("Uploading claim template to Walrus...");
      const walrusBlobId = await walrusService.uploadTemplate(claimTemplate);
      console.log("Walrus blob ID:", walrusBlobId);

      const streamId = broadcastResult.spellTxid;
      const shareableLink = `/claim/${walrusBlobId}`;

      const newStream: Stream = {
        id: streamId,
        tokenId: pendingStreamData.tokenAppSpec,
        tokenSymbol: "TOKEN",
        sender: wallet.address || "",
        recipient: pendingStreamData.recipient,
        totalAmount: pendingStreamData.amount,
        startBlock: pendingStreamData.startBlock,
        duration: pendingStreamData.duration,
        claimedAmount: 0,
        active: true,
        utxoId: `${broadcastResult.spellTxid}:0`,
        walrusBlobId,
        txHash: broadcastResult.spellTxid,
        createdAt: Date.now(),
      };

      addStream(newStream);

      setResult({
        streamId,
        txHash: broadcastResult.spellTxid,
        walrusBlobId,
        shareableLink,
      });

      // Reset form
      setExistingTokenForm({
        tokenAppId: "",
        tokenAppVk: "",
        sourceUtxoId: "",
        sourceUtxoValue: "",
        recipient: "",
        amount: "",
        durationDays: "",
        streamName: "",
        streamDescription: "",
        streamAppId: "",
        streamAppVk: "",
        fundingUtxo: "",
        fundingUtxoValue: "",
        fundingScriptPubKey: "",
        changeAddress: "",
        feeRate: "1",
      });

      setPendingStreamData(null);
      setPsbts(null);

    } catch (err) {
      console.error("Failed to complete stream creation:", err);
      setError(err instanceof Error ? err.message : "Failed to complete stream creation");
    } finally {
      setIsCreating(false);
    }
  };

  const handleSigningClose = () => {
    setShowSigningModal(false);
    setPsbts(null);
    setPendingStreamData(null);
  };

  const handleCopyLink = () => {
    if (result?.shareableLink) {
      const fullUrl = `${window.location.origin}${result.shareableLink}`;
      navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Create Stream</h1>
        <p className="text-muted-foreground">
          Set up a token stream to vest tokens over time to a recipient
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Stream Configuration</CardTitle>
          <CardDescription>
            Configure the streaming parameters. Tokens will unlock linearly over the duration.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={tokenSource} onValueChange={(v) => setTokenSource(v as "new" | "existing")}>
            <TabsList className="grid w-full grid-cols-2 mb-6">
              <TabsTrigger value="new">Create New Token</TabsTrigger>
              <TabsTrigger value="existing">Use Existing Token</TabsTrigger>
            </TabsList>

            <TabsContent value="new">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="p-3 bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg">
                  <p className="text-sm text-blue-900 dark:text-blue-100">
                    <strong>Note:</strong> Creating a new token with a stream requires a two-step process. 
                    Please create your token first on the <a href="/create-token" className="underline">Create Token</a> page, 
                    then return here to stream it using the "Use Existing Token" option.
                  </p>
                </div>

                <div className="space-y-4 opacity-50 pointer-events-none">
                  <div className="space-y-2">
                    <Label>Token Name</Label>
                    <Input placeholder="e.g., PayrollToken" disabled />
                  </div>
                  <div className="space-y-2">
                    <Label>Token Symbol</Label>
                    <Input placeholder="e.g., PAYROLL" disabled />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>Total Supply</Label>
                      <Input type="number" placeholder="e.g., 1000000" disabled />
                    </div>
                    <div className="space-y-2">
                      <Label>Decimals</Label>
                      <Input type="number" placeholder="8" disabled />
                    </div>
                  </div>
                </div>
              </form>
            </TabsContent>

            <TabsContent value="existing">
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="tokenAppId">Token App ID</Label>
                  <Input
                    id="tokenAppId"
                    placeholder="SHA256 hash of token creation UTXO"
                    value={existingTokenForm.tokenAppId}
                    onChange={(e) => setExistingTokenForm({ ...existingTokenForm, tokenAppId: e.target.value })}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    From your token creation (part of app spec: t/appId/appVk)
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="tokenAppVk">Token App VK</Label>
                  <Input
                    id="tokenAppVk"
                    placeholder="Token verification key"
                    value={existingTokenForm.tokenAppVk}
                    onChange={(e) => setExistingTokenForm({ ...existingTokenForm, tokenAppVk: e.target.value })}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sourceUtxoId">Source UTXO ID</Label>
                  <Input
                    id="sourceUtxoId"
                    placeholder="txid:vout (UTXO containing your tokens)"
                    value={existingTokenForm.sourceUtxoId}
                    onChange={(e) => setExistingTokenForm({ ...existingTokenForm, sourceUtxoId: e.target.value })}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    The UTXO that holds the tokens you want to stream
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="sourceUtxoValue">Source UTXO Token Amount</Label>
                  <Input
                    id="sourceUtxoValue"
                    type="number"
                    placeholder="e.g., 10000"
                    value={existingTokenForm.sourceUtxoValue}
                    onChange={(e) => setExistingTokenForm({ ...existingTokenForm, sourceUtxoValue: e.target.value })}
                    required
                  />
                </div>

                <div className="border-t pt-4 mt-4">
                  <h4 className="font-medium mb-3">Stream Parameters</h4>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="recipient">Recipient Address</Label>
                  <div className="flex gap-2">
                    <Input
                      id="recipient"
                      placeholder="tb1p... (Taproot address)"
                      value={existingTokenForm.recipient}
                      onChange={(e) => setExistingTokenForm({ ...existingTokenForm, recipient: e.target.value })}
                      required
                      className="flex-1"
                    />
                    {!wallet.connected && (
                      <Button type="button" variant="outline" onClick={handleConnectAndFill}>
                        Fill from Wallet
                      </Button>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="amount">Stream Amount</Label>
                  <Input
                    id="amount"
                    type="number"
                    placeholder="e.g., 10000"
                    value={existingTokenForm.amount}
                    onChange={(e) => setExistingTokenForm({ ...existingTokenForm, amount: e.target.value })}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    Total tokens to stream (must not exceed source UTXO amount)
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="duration">Duration (days)</Label>
                  <Input
                    id="duration"
                    type="number"
                    step="0.1"
                    placeholder="e.g., 30"
                    value={existingTokenForm.durationDays}
                    onChange={(e) => setExistingTokenForm({ ...existingTokenForm, durationDays: e.target.value })}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    {existingTokenForm.durationDays && `≈ ${daysToBlocks(parseFloat(existingTokenForm.durationDays))} blocks`}
                  </p>
                </div>

                {existingTokenForm.amount && existingTokenForm.durationDays && (
                  <div className="p-3 bg-muted rounded-lg">
                    <div className="text-sm font-medium mb-1">Streaming Rate</div>
                    <div className="text-2xl font-bold">
                      {(parseFloat(existingTokenForm.amount) / parseFloat(existingTokenForm.durationDays)).toFixed(2)}
                    </div>
                    <div className="text-xs text-muted-foreground">tokens per day</div>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="streamName">Stream Name (optional)</Label>
                  <Input
                    id="streamName"
                    placeholder="e.g., Employee Vesting"
                    value={existingTokenForm.streamName}
                    onChange={(e) => setExistingTokenForm({ ...existingTokenForm, streamName: e.target.value })}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="streamDescription">Stream Description (optional)</Label>
                  <Input
                    id="streamDescription"
                    placeholder="e.g., 12-month vesting schedule"
                    value={existingTokenForm.streamDescription}
                    onChange={(e) => setExistingTokenForm({ ...existingTokenForm, streamDescription: e.target.value })}
                  />
                </div>

                <Button
                  type="button"
                  variant="ghost"
                  className="w-full justify-between"
                  onClick={() => setShowAdvanced(!showAdvanced)}
                >
                  <span>Advanced Settings</span>
                  {showAdvanced ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                </Button>

                {showAdvanced && (
                  <div className="space-y-4 p-4 border rounded-lg bg-muted/50">
                    <div className="space-y-2">
                      <Label htmlFor="streamAppId">Stream App ID</Label>
                      <Input
                        id="streamAppId"
                        placeholder="SHA256 of stream NFT creation UTXO"
                        value={existingTokenForm.streamAppId}
                        onChange={(e) => setExistingTokenForm({ ...existingTokenForm, streamAppId: e.target.value })}
                        required
                      />
                      <p className="text-xs text-muted-foreground">
                        From: echo -n "txid:vout" | sha256sum
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="streamAppVk">Stream App VK</Label>
                      <Input
                        id="streamAppVk"
                        placeholder="Stream NFT verification key"
                        value={existingTokenForm.streamAppVk}
                        onChange={(e) => setExistingTokenForm({ ...existingTokenForm, streamAppVk: e.target.value })}
                        required
                      />
                      <p className="text-xs text-muted-foreground">
                        From: charms app vk $(charms app build)
                      </p>
                    </div>

                    <div className="pt-2 border-t">
                      <h4 className="font-medium mb-2">Funding UTXO</h4>
                      <p className="text-xs text-muted-foreground mb-3">
                        Bitcoin UTXO to pay transaction fees
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="fundingUtxo">UTXO ID</Label>
                      <Input
                        id="fundingUtxo"
                        placeholder="txid:vout"
                        value={existingTokenForm.fundingUtxo}
                        onChange={(e) => setExistingTokenForm({ ...existingTokenForm, fundingUtxo: e.target.value })}
                        required
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="fundingUtxoValue">Value (sats)</Label>
                        <Input
                          id="fundingUtxoValue"
                          type="number"
                          placeholder="e.g., 50000"
                          value={existingTokenForm.fundingUtxoValue}
                          onChange={(e) => setExistingTokenForm({ ...existingTokenForm, fundingUtxoValue: e.target.value })}
                          required
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="feeRate">Fee Rate (sat/vB)</Label>
                        <Input
                          id="feeRate"
                          type="number"
                          placeholder="1"
                          value={existingTokenForm.feeRate}
                          onChange={(e) => setExistingTokenForm({ ...existingTokenForm, feeRate: e.target.value })}
                          required
                        />
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="fundingScriptPubKey">ScriptPubKey (hex)</Label>
                      <Input
                        id="fundingScriptPubKey"
                        placeholder="5120..."
                        value={existingTokenForm.fundingScriptPubKey}
                        onChange={(e) => setExistingTokenForm({ ...existingTokenForm, fundingScriptPubKey: e.target.value })}
                        required
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="changeAddress">Change Address</Label>
                      <Input
                        id="changeAddress"
                        placeholder="tb1p..."
                        value={existingTokenForm.changeAddress}
                        onChange={(e) => setExistingTokenForm({ ...existingTokenForm, changeAddress: e.target.value })}
                        required
                      />
                    </div>
                  </div>
                )}

                {error && (
                  <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg flex items-start gap-2">
                    <AlertCircle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                    <p className="text-sm text-destructive">{error}</p>
                  </div>
                )}

                <Button type="submit" className="w-full" disabled={isCreating}>
                  {isCreating ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Creating Stream...
                    </>
                  ) : (
                    <>
                      <ArrowRight className="mr-2 h-4 w-4" />
                      Create Stream
                    </>
                  )}
                </Button>
              </form>
            </TabsContent>
          </Tabs>

          {result && (
            <div className="mt-6 p-4 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
              <h3 className="font-medium text-green-900 dark:text-green-100 mb-2">
                Stream Created Successfully!
              </h3>
              <div className="space-y-2 text-sm">
                <div>
                  <span className="text-green-700 dark:text-green-300">Stream ID:</span>{" "}
                  <code className="bg-green-100 dark:bg-green-900 px-1 rounded text-xs break-all">
                    {result.streamId}
                  </code>
                </div>
                <div>
                  <span className="text-green-700 dark:text-green-300">Transaction:</span>{" "}
                  <code className="bg-green-100 dark:bg-green-900 px-1 rounded text-xs break-all">
                    {result.txHash}
                  </code>
                </div>
                <div>
                  <span className="text-green-700 dark:text-green-300">Walrus Blob:</span>{" "}
                  <code className="bg-green-100 dark:bg-green-900 px-1 rounded text-xs break-all">
                    {result.walrusBlobId}
                  </code>
                </div>
                <div className="pt-2 border-t border-green-200 dark:border-green-800">
                  <span className="text-green-700 dark:text-green-300 font-medium">Shareable Link:</span>
                  <div className="flex items-center gap-2 mt-1">
                    <code className="bg-green-100 dark:bg-green-900 px-2 py-1 rounded text-xs break-all flex-1">
                      {window.location.origin}{result.shareableLink}
                    </code>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleCopyLink}
                      className="shrink-0"
                    >
                      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    </Button>
                  </div>
                  <p className="text-xs text-green-600 dark:text-green-400 mt-1">
                    Share this link with the recipient to allow them to claim tokens
                  </p>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <SigningModal
        isOpen={showSigningModal}
        onClose={handleSigningClose}
        psbts={psbts}
        onSigningComplete={handleSigningComplete}
        title="Sign Stream Creation"
        description="Sign the transaction to create your token stream"
      />
    </div>
  );
}
