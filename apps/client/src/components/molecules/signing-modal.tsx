/**
 * Signing Modal Component
 * Provides two signing paths:
 * 1. Unisat wallet - programmatic signing via window.unisat.signPsbt()
 * 2. Manual - download .psbt file, sign externally, upload signed PSBT
 */

import { useState, useCallback, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '../atoms/dialog';
import { Button } from '../atoms/button';
import { Input } from '../atoms/input';
import { Label } from '../atoms/label';
import { 
  Download, 
  Wallet, 
  Loader2, 
  CheckCircle2, 
  AlertCircle,
  FileUp
} from 'lucide-react';
import { psbtService, type CommitSpellPSBTs } from '../../services/psbt-service';

// Unisat type is declared in useWallet.ts

// ============================================================================
// Interfaces
// ============================================================================

export interface SigningModalProps {
  isOpen: boolean;
  onClose: () => void;
  psbts: CommitSpellPSBTs | null;
  onSigningComplete: (signedCommitHex: string, signedSpellHex: string) => void;
  title?: string;
  description?: string;
}

type SigningStep = 'select' | 'unisat-signing' | 'manual-download' | 'manual-upload' | 'complete' | 'error';

// ============================================================================
// Component
// ============================================================================

export function SigningModal({
  isOpen,
  onClose,
  psbts,
  onSigningComplete,
  title = 'Sign Transaction',
  description = 'Sign the transaction to complete your action',
}: SigningModalProps) {
  const [step, setStep] = useState<SigningStep>('select');
  const [hasUnisat, setHasUnisat] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [signedCommitPsbt, setSignedCommitPsbt] = useState<string | null>(null);
  const [signedSpellPsbt, setSignedSpellPsbt] = useState<string | null>(null);

  // Check for Unisat wallet on mount
  useEffect(() => {
    setHasUnisat(typeof window.unisat !== 'undefined');
  }, []);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setStep('select');
      setError(null);
      setSignedCommitPsbt(null);
      setSignedSpellPsbt(null);
    }
  }, [isOpen]);

  // Handle Unisat signing
  const handleUnisatSign = useCallback(async () => {
    if (!psbts || !window.unisat) return;

    setStep('unisat-signing');
    setIsLoading(true);
    setError(null);

    try {
      // Request account access first
      await window.unisat.requestAccounts();

      // Sign commit transaction PSBT
      const signedCommit = await window.unisat.signPsbt(psbts.commitPsbt.psbtHex, {
        autoFinalized: true,
      });

      // Sign spell transaction PSBT
      // Note: First input (commit output) is already signed by Prover
      const signedSpell = await window.unisat.signPsbt(psbts.spellPsbt.psbtHex, {
        autoFinalized: true,
        toSignInputs: [
          // Skip index 0 (already has witness from Prover)
          // Sign remaining inputs
        ],
      });

      setSignedCommitPsbt(signedCommit);
      setSignedSpellPsbt(signedSpell);

      // Finalize and extract transactions
      const commitResult = psbtService.finalizePSBT(signedCommit);
      const spellResult = psbtService.finalizePSBT(signedSpell);

      setStep('complete');
      onSigningComplete(commitResult.signedTxHex, spellResult.signedTxHex);
    } catch (err) {
      console.error('Unisat signing failed:', err);
      setError(err instanceof Error ? err.message : 'Signing failed');
      setStep('error');
    } finally {
      setIsLoading(false);
    }
  }, [psbts, onSigningComplete]);

  // Handle manual PSBT download
  const handleDownloadPSBTs = useCallback(() => {
    if (!psbts) return;

    // Download commit PSBT
    psbtService.downloadPSBT(psbts.commitPsbt.psbtBase64, 'commit-transaction.psbt');
    
    // Small delay before downloading spell PSBT
    setTimeout(() => {
      psbtService.downloadPSBT(psbts.spellPsbt.psbtBase64, 'spell-transaction.psbt');
    }, 500);

    setStep('manual-upload');
  }, [psbts]);

  // Handle file upload for signed PSBTs
  const handleFileUpload = useCallback(async (
    event: React.ChangeEvent<HTMLInputElement>,
    type: 'commit' | 'spell'
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setError(null);

    try {
      const psbtBase64 = await psbtService.readPSBTFromFile(file);
      
      if (type === 'commit') {
        setSignedCommitPsbt(psbtBase64);
      } else {
        setSignedSpellPsbt(psbtBase64);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read PSBT file');
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Complete manual signing flow
  const handleManualComplete = useCallback(() => {
    if (!signedCommitPsbt || !signedSpellPsbt) return;

    setIsLoading(true);
    setError(null);

    try {
      const commitResult = psbtService.finalizePSBT(signedCommitPsbt);
      const spellResult = psbtService.finalizePSBT(signedSpellPsbt);

      setStep('complete');
      onSigningComplete(commitResult.signedTxHex, spellResult.signedTxHex);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to finalize PSBTs');
      setStep('error');
    } finally {
      setIsLoading(false);
    }
  }, [signedCommitPsbt, signedSpellPsbt, onSigningComplete]);

  // Render content based on current step
  const renderContent = () => {
    switch (step) {
      case 'select':
        return (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Choose how you want to sign the transaction:
            </p>
            
            {hasUnisat && (
              <Button
                onClick={handleUnisatSign}
                className="w-full justify-start gap-3"
                variant="outline"
              >
                <Wallet className="h-5 w-5" />
                <div className="text-left">
                  <div className="font-medium">Sign with Unisat</div>
                  <div className="text-xs text-muted-foreground">
                    Quick signing via browser extension
                  </div>
                </div>
              </Button>
            )}
            
            <Button
              onClick={() => setStep('manual-download')}
              className="w-full justify-start gap-3"
              variant="outline"
            >
              <Download className="h-5 w-5" />
              <div className="text-left">
                <div className="font-medium">Download PSBT</div>
                <div className="text-xs text-muted-foreground">
                  Sign with Sparrow, Electrum, or other wallet
                </div>
              </div>
            </Button>
          </div>
        );

      case 'unisat-signing':
        return (
          <div className="flex flex-col items-center justify-center py-8 space-y-4">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">
              Please confirm the transaction in your Unisat wallet...
            </p>
          </div>
        );

      case 'manual-download':
        return (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Download both PSBT files and sign them with your preferred wallet:
            </p>
            
            <div className="space-y-2">
              <div className="p-3 border rounded-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium text-sm">1. Commit Transaction</div>
                    <div className="text-xs text-muted-foreground">
                      Signs the funding input
                    </div>
                  </div>
                </div>
              </div>
              
              <div className="p-3 border rounded-lg">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="font-medium text-sm">2. Spell Transaction</div>
                    <div className="text-xs text-muted-foreground">
                      Signs additional inputs (if any)
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <Button onClick={handleDownloadPSBTs} className="w-full">
              <Download className="mr-2 h-4 w-4" />
              Download Both PSBTs
            </Button>
          </div>
        );

      case 'manual-upload':
        return (
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Upload the signed PSBT files:
            </p>
            
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="commit-psbt">Signed Commit PSBT</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="commit-psbt"
                    type="file"
                    accept=".psbt,.txt"
                    onChange={(e) => handleFileUpload(e, 'commit')}
                    className="flex-1"
                  />
                  {signedCommitPsbt && (
                    <CheckCircle2 className="h-5 w-5 text-green-500" />
                  )}
                </div>
              </div>
              
              <div className="space-y-2">
                <Label htmlFor="spell-psbt">Signed Spell PSBT</Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="spell-psbt"
                    type="file"
                    accept=".psbt,.txt"
                    onChange={(e) => handleFileUpload(e, 'spell')}
                    className="flex-1"
                  />
                  {signedSpellPsbt && (
                    <CheckCircle2 className="h-5 w-5 text-green-500" />
                  )}
                </div>
              </div>
            </div>

            <Button
              onClick={handleManualComplete}
              disabled={!signedCommitPsbt || !signedSpellPsbt || isLoading}
              className="w-full"
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <FileUp className="mr-2 h-4 w-4" />
                  Complete Signing
                </>
              )}
            </Button>

            <Button
              variant="ghost"
              onClick={() => setStep('manual-download')}
              className="w-full"
            >
              Download PSBTs Again
            </Button>
          </div>
        );

      case 'complete':
        return (
          <div className="flex flex-col items-center justify-center py-8 space-y-4">
            <CheckCircle2 className="h-12 w-12 text-green-500" />
            <div className="text-center">
              <p className="font-medium">Transaction Signed!</p>
              <p className="text-sm text-muted-foreground">
                Broadcasting to the network...
              </p>
            </div>
          </div>
        );

      case 'error':
        return (
          <div className="flex flex-col items-center justify-center py-8 space-y-4">
            <AlertCircle className="h-12 w-12 text-destructive" />
            <div className="text-center">
              <p className="font-medium text-destructive">Signing Failed</p>
              <p className="text-sm text-muted-foreground">{error}</p>
            </div>
            <Button onClick={() => setStep('select')} variant="outline">
              Try Again
            </Button>
          </div>
        );
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {renderContent()}
      </DialogContent>
    </Dialog>
  );
}
