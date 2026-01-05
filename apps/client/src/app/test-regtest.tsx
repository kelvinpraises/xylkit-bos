import { useState } from 'react';
import { createFileRoute } from '@tanstack/react-router';
import { bitcoinService } from '../services/bitcoin-service';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/atoms/card';
import { Input } from '../components/atoms/input';
import { Button } from '../components/atoms/button';
import { Label } from '../components/atoms/label';
import { Loader2, CheckCircle2, AlertCircle, Copy } from 'lucide-react';

export const Route = createFileRoute('/test-regtest')({
  component: TestRegtest,
});

interface UTXO {
  txid: string;
  vout: number;
  amount: number;
  satoshis: number;
  confirmations: number;
}

function TestRegtest() {
  const [address, setAddress] = useState('');
  const [balance, setBalance] = useState<number | null>(null);
  const [utxos, setUtxos] = useState<UTXO[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blockHeight, setBlockHeight] = useState<number | null>(null);

  const handleCheckBalance = async () => {
    if (!address.trim()) {
      setError('Please enter an address');
      return;
    }

    setLoading(true);
    setError(null);
    setBalance(null);
    setUtxos([]);

    try {
      // Get block height
      const height = await bitcoinService.getCurrentBlock();
      setBlockHeight(height);

      // Get balance
      const balanceSats = await bitcoinService.getAddressBalance(address);
      setBalance(balanceSats);

      // Get UTXOs
      const addressUtxos = await bitcoinService.getAddressUTXOs(address);
      setUtxos(addressUtxos);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to fetch balance');
      setBalance(null);
      setUtxos([]);
    } finally {
      setLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      handleCheckBalance();
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
  };

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Regtest Address Balance Checker</h1>
        <p className="text-muted-foreground">
          Check Bitcoin Core regtest address balances and UTXOs
        </p>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Check Address</CardTitle>
          <CardDescription>
            Enter a Bitcoin regtest address to see its balance and UTXOs
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="address">Bitcoin Address</Label>
            <Input
              id="address"
              placeholder="bcrt1q... or 2N... or m/n..."
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              onKeyPress={handleKeyPress}
              disabled={loading}
            />
          </div>

          <Button
            onClick={handleCheckBalance}
            disabled={loading || !address.trim()}
            className="w-full"
          >
            {loading ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Checking...
              </>
            ) : (
              'Check Balance'
            )}
          </Button>

          {error && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg flex gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-medium text-red-900">Error</p>
                <p className="text-sm text-red-700">{error}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {balance !== null && (
        <>
          <Card className="mb-6">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-green-600" />
                Balance Information
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="p-4 bg-slate-50 rounded-lg">
                  <p className="text-sm text-muted-foreground mb-1">Total Balance</p>
                  <p className="text-2xl font-bold">{(balance / 100000000).toFixed(8)} BTC</p>
                  <p className="text-xs text-muted-foreground mt-1">{balance.toLocaleString()} sats</p>
                </div>

                <div className="p-4 bg-slate-50 rounded-lg">
                  <p className="text-sm text-muted-foreground mb-1">Current Block Height</p>
                  <p className="text-2xl font-bold">{blockHeight}</p>
                </div>

                <div className="p-4 bg-slate-50 rounded-lg">
                  <p className="text-sm text-muted-foreground mb-1">UTXO Count</p>
                  <p className="text-2xl font-bold">{utxos.length}</p>
                </div>

                <div className="p-4 bg-slate-50 rounded-lg">
                  <p className="text-sm text-muted-foreground mb-1">Address</p>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-mono truncate">{address}</p>
                    <button
                      onClick={() => copyToClipboard(address)}
                      className="p-1 hover:bg-slate-200 rounded"
                    >
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {utxos.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>UTXOs ({utxos.length})</CardTitle>
                <CardDescription>
                  Unspent transaction outputs for this address
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-2 px-2">TXID</th>
                        <th className="text-left py-2 px-2">Vout</th>
                        <th className="text-right py-2 px-2">Amount (BTC)</th>
                        <th className="text-right py-2 px-2">Satoshis</th>
                        <th className="text-right py-2 px-2">Confirmations</th>
                      </tr>
                    </thead>
                    <tbody>
                      {utxos.map((utxo, idx) => (
                        <tr key={idx} className="border-b hover:bg-slate-50">
                          <td className="py-2 px-2">
                            <code className="text-xs font-mono truncate max-w-xs block">
                              {utxo.txid}
                            </code>
                          </td>
                          <td className="py-2 px-2">{utxo.vout}</td>
                          <td className="text-right py-2 px-2 font-mono">
                            {utxo.amount.toFixed(8)}
                          </td>
                          <td className="text-right py-2 px-2 font-mono">
                            {utxo.satoshis.toLocaleString()}
                          </td>
                          <td className="text-right py-2 px-2">
                            {utxo.confirmations > 0 ? (
                              <span className="text-green-600 font-medium">
                                {utxo.confirmations}
                              </span>
                            ) : (
                              <span className="text-yellow-600 font-medium">Unconfirmed</span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}

          {utxos.length === 0 && balance === 0 && (
            <Card>
              <CardContent className="pt-6">
                <p className="text-center text-muted-foreground">
                  No UTXOs found for this address
                </p>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <div className="mt-8 p-4 bg-blue-50 border border-blue-200 rounded-lg">
        <p className="text-sm text-blue-900">
          <strong>Note:</strong> This page connects to Bitcoin Core regtest on{' '}
          <code className="bg-blue-100 px-1 rounded">127.0.0.1:18443</code>. Make sure your
          Bitcoin Core is running with regtest enabled and RPC credentials configured.
        </p>
      </div>
    </div>
  );
}
