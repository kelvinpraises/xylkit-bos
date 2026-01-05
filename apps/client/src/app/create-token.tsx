import { useState } from "react";
import { useWallet } from "../hooks/useWallet";
import { charmsService, type ProverRequest } from "../services/charms-service";
import { psbtService } from "../services/psbt-service";
import { bitcoinService } from "../services/bitcoin-service";
import { useStreamingStore, type Token } from "../stores/streaming-store";
import { SigningModal } from "../components/molecules/signing-modal";
import type { CommitSpellPSBTs } from "../services/psbt-service";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../components/atoms/card";
import { Input } from "../components/atoms/input";
import { Label } from "../components/atoms/label";
import { Button } from "../components/atoms/button";
import { Coins, Loader2, ChevronDown, ChevronUp, AlertCircle } from "lucide-react";
import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/create-token')({
  component: CreateToken,
})

interface FormData {
  name: string;
  symbol: string;
  totalSupply: string;
  decimals: string;
  destinationAddress: string;
  appId: string;
  appVk: string;
  fundingUtxo: string;
  fundingUtxoValue: string;
  fundingScriptPubKey: string;
  changeAddress: string;
  feeRate: string;
}

interface CreateTokenResult {
  tokenId: string;
  txHash: string;
  appId: string;
  appVk: string;
}

function CreateToken() {
  const { wallet, connect } = useWallet();
  const addToken = useStreamingStore((state) => state.addToken);
  
  const [isCreating, setIsCreating] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<CreateTokenResult | null>(null);
  
  const [showSigningModal, setShowSigningModal] = useState(false);
  const [psbts, setPsbts] = useState<CommitSpellPSBTs | null>(null);
  const [pendingTokenData, setPendingTokenData] = useState<{
    name: string;
    symbol: string;
    totalSupply: number;
    decimals: number;
    appId: string;
    appVk: string;
    destinationAddress: string;
  } | null>(null);

  const [formData, setFormData] = useState<FormData>({
    name: "",
    symbol: "",
    totalSupply: "",
    decimals: "8",
    destinationAddress: "",
    appId: "",
    appVk: "",
    fundingUtxo: "",
    fundingUtxoValue: "",
    fundingScriptPubKey: "",
    changeAddress: "",
    feeRate: "1",
  });

  const handleConnectAndFill = async () => {
    try {
      await connect();
      if (wallet.address) {
        setFormData(prev => ({
          ...prev,
          destinationAddress: prev.destinationAddress || wallet.address || "",
          changeAddress: prev.changeAddress || wallet.address || "",
        }));
      }
    } catch (err) {
      console.error("Failed to connect wallet:", err);
    }
  };

  const validateForm = (): string | null => {
    if (!formData.name.trim()) return "Token name is required";
    if (!formData.symbol.trim()) return "Token symbol is required";
    if (!formData.totalSupply || parseInt(formData.totalSupply) <= 0) {
      return "Total supply must be greater than 0";
    }
    if (!formData.destinationAddress.trim()) return "Destination address is required";
    if (!formData.appId.trim()) return "App ID is required";
    if (!formData.appVk.trim()) return "App VK is required";
    if (!formData.fundingUtxo.trim()) return "Funding UTXO is required";
    if (!formData.fundingUtxoValue || parseInt(formData.fundingUtxoValue) <= 0) {
      return "Funding UTXO value is required";
    }
    if (!formData.fundingScriptPubKey.trim()) return "Funding scriptPubKey is required";
    if (!formData.changeAddress.trim()) return "Change address is required";
    return null;
  };


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    setIsCreating(true);

    try {
      // Generate token spell with correct CreateTokenParams
      // Uses ticker (symbol) and sourceUtxoId (funding UTXO for identity derivation)
      const spellJson = charmsService.generateTokenSpell({
        ticker: formData.symbol,
        totalSupply: parseInt(formData.totalSupply),
        destinationAddress: formData.destinationAddress,
        appId: formData.appId,
        appVk: formData.appVk,
        sourceUtxoId: formData.fundingUtxo, // UTXO for deriving NFT identity
      });

      console.log("Generated Spell JSON:", spellJson);

      const proverRequest: ProverRequest = {
        spell: spellJson,
        binaries: {}, // TODO: Add Wasm binary for NFT minting: { "$01": "<base64-wasm>" }
        prev_txs: [],
        funding_utxo: formData.fundingUtxo,
        funding_utxo_value: parseInt(formData.fundingUtxoValue),
        change_address: formData.changeAddress,
        fee_rate: parseInt(formData.feeRate),
        chain: "bitcoin",
      };

      console.log("Calling Prover API...");
      const proverResponse = await charmsService.prove(proverRequest);
      console.log("Prover response:", proverResponse);

      const generatedPsbts = psbtService.generateCommitAndSpellPSBTs(
        proverResponse.commitTx,
        proverResponse.spellTx,
        formData.fundingUtxo,
        parseInt(formData.fundingUtxoValue),
        formData.fundingScriptPubKey
      );

      setPendingTokenData({
        name: formData.name,
        symbol: formData.symbol,
        totalSupply: parseInt(formData.totalSupply),
        decimals: parseInt(formData.decimals),
        appId: formData.appId,
        appVk: formData.appVk,
        destinationAddress: formData.destinationAddress,
      });

      setPsbts(generatedPsbts);
      setShowSigningModal(true);
      setIsCreating(false);

    } catch (err) {
      console.error("Failed to create token:", err);
      setError(err instanceof Error ? err.message : "Failed to create token");
      setIsCreating(false);
    }
  };

  const handleSigningComplete = async (signedCommitHex: string, signedSpellHex: string) => {
    if (!pendingTokenData) return;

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

      const tokenId = formData.fundingUtxo.replace(":", "-");
      
      const newToken: Token = {
        id: tokenId,
        name: pendingTokenData.name,
        symbol: pendingTokenData.symbol,
        totalSupply: pendingTokenData.totalSupply,
        decimals: pendingTokenData.decimals,
        appId: pendingTokenData.appId,
        appVk: pendingTokenData.appVk,
        creatorAddress: pendingTokenData.destinationAddress,
        txHash: broadcastResult.spellTxid,
        createdAt: Date.now(),
      };

      addToken(newToken);

      setResult({
        tokenId: tokenId,
        txHash: broadcastResult.spellTxid,
        appId: pendingTokenData.appId,
        appVk: pendingTokenData.appVk,
      });

      setFormData(prev => ({
        ...prev,
        name: "",
        symbol: "",
        totalSupply: "",
        fundingUtxo: "",
        fundingUtxoValue: "",
        fundingScriptPubKey: "",
      }));

      setPendingTokenData(null);
      setPsbts(null);

    } catch (err) {
      console.error("Failed to broadcast token:", err);
      setError(err instanceof Error ? err.message : "Failed to broadcast transaction");
    } finally {
      setIsCreating(false);
    }
  };

  const handleSigningClose = () => {
    setShowSigningModal(false);
    setPsbts(null);
    setPendingTokenData(null);
  };


  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Create Token</h1>
        <p className="text-muted-foreground">
          Create a new Charms token on Bitcoin that can be streamed to recipients
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Token Details</CardTitle>
          <CardDescription>
            Configure your new token. This will be deployed on Bitcoin.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="name">Token Name</Label>
              <Input
                id="name"
                placeholder="e.g., PayrollToken"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="symbol">Token Symbol</Label>
              <Input
                id="symbol"
                placeholder="e.g., PAYROLL"
                value={formData.symbol}
                onChange={(e) => setFormData({ ...formData, symbol: e.target.value.toUpperCase() })}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="supply">Total Supply</Label>
                <Input
                  id="supply"
                  type="number"
                  placeholder="e.g., 1000000"
                  value={formData.totalSupply}
                  onChange={(e) => setFormData({ ...formData, totalSupply: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="decimals">Decimals</Label>
                <Input
                  id="decimals"
                  type="number"
                  placeholder="8"
                  value={formData.decimals}
                  onChange={(e) => setFormData({ ...formData, decimals: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="destinationAddress">Destination Address</Label>
              <div className="flex gap-2">
                <Input
                  id="destinationAddress"
                  placeholder="tb1p... (Taproot address)"
                  value={formData.destinationAddress}
                  onChange={(e) => setFormData({ ...formData, destinationAddress: e.target.value })}
                  required
                  className="flex-1"
                />
                {!wallet.connected && (
                  <Button type="button" variant="outline" onClick={handleConnectAndFill}>
                    Fill from Wallet
                  </Button>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Address to receive the minted tokens
              </p>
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
                  <Label htmlFor="appId">App ID</Label>
                  <Input
                    id="appId"
                    placeholder="SHA256 of funding UTXO"
                    value={formData.appId}
                    onChange={(e) => setFormData({ ...formData, appId: e.target.value })}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    From: echo -n "txid:vout" | sha256sum
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="appVk">App Verification Key</Label>
                  <Input
                    id="appVk"
                    placeholder="From: charms app vk"
                    value={formData.appVk}
                    onChange={(e) => setFormData({ ...formData, appVk: e.target.value })}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    From: charms app vk $(charms app build)
                  </p>
                </div>

                <div className="pt-2 border-t">
                  <h4 className="font-medium mb-2">Funding UTXO</h4>
                  <p className="text-xs text-muted-foreground mb-3">
                    Bitcoin UTXO to pay transaction fees. Get from: bitcoin-cli listunspent
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="fundingUtxo">UTXO ID</Label>
                  <Input
                    id="fundingUtxo"
                    placeholder="txid:vout (e.g., abc123...:0)"
                    value={formData.fundingUtxo}
                    onChange={(e) => setFormData({ ...formData, fundingUtxo: e.target.value })}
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
                      value={formData.fundingUtxoValue}
                      onChange={(e) => setFormData({ ...formData, fundingUtxoValue: e.target.value })}
                      required
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="feeRate">Fee Rate (sat/vB)</Label>
                    <Input
                      id="feeRate"
                      type="number"
                      placeholder="1"
                      value={formData.feeRate}
                      onChange={(e) => setFormData({ ...formData, feeRate: e.target.value })}
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="fundingScriptPubKey">ScriptPubKey (hex)</Label>
                  <Input
                    id="fundingScriptPubKey"
                    placeholder="5120... (Taproot scriptPubKey)"
                    value={formData.fundingScriptPubKey}
                    onChange={(e) => setFormData({ ...formData, fundingScriptPubKey: e.target.value })}
                    required
                  />
                  <p className="text-xs text-muted-foreground">
                    From: bitcoin-cli gettxout txid vout | jq .scriptPubKey.hex
                  </p>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="changeAddress">Change Address</Label>
                  <Input
                    id="changeAddress"
                    placeholder="tb1p... (Taproot address)"
                    value={formData.changeAddress}
                    onChange={(e) => setFormData({ ...formData, changeAddress: e.target.value })}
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
                  Creating Token...
                </>
              ) : (
                <>
                  <Coins className="mr-2 h-4 w-4" />
                  Create Token
                </>
              )}
            </Button>
          </form>

          {result && (
            <div className="mt-6 p-4 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
              <h3 className="font-medium text-green-900 dark:text-green-100 mb-2">
                Token Created Successfully!
              </h3>
              <div className="space-y-1 text-sm">
                <div>
                  <span className="text-green-700 dark:text-green-300">Token ID:</span>{" "}
                  <code className="bg-green-100 dark:bg-green-900 px-1 rounded text-xs break-all">
                    {result.tokenId}
                  </code>
                </div>
                <div>
                  <span className="text-green-700 dark:text-green-300">Transaction:</span>{" "}
                  <code className="bg-green-100 dark:bg-green-900 px-1 rounded text-xs break-all">
                    {result.txHash}
                  </code>
                </div>
                <div>
                  <span className="text-green-700 dark:text-green-300">App Spec:</span>{" "}
                  <code className="bg-green-100 dark:bg-green-900 px-1 rounded text-xs break-all">
                    t/{result.appId}/{result.appVk}
                  </code>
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
        title="Sign Token Creation"
        description="Sign the transaction to create your new Charms token"
      />
    </div>
  );
}
