/**
 * Sign and Broadcast Hook
 * Orchestrates the complete flow: PSBT generation → signing → broadcast
 */

import { useState, useCallback } from 'react';
import { psbtService, type CommitSpellPSBTs } from '../services/psbt-service';
import { bitcoinService, type PackageBroadcastResult } from '../services/bitcoin-service';
import type { ProverResponse } from '../services/charms-service';

// ============================================================================
// Interfaces
// ============================================================================

export interface SignAndBroadcastState {
  step: 'idle' | 'generating-psbt' | 'signing' | 'broadcasting' | 'complete' | 'error';
  psbts: CommitSpellPSBTs | null;
  signedCommitTx: string | null;
  signedSpellTx: string | null;
  broadcastResult: PackageBroadcastResult | null;
  error: string | null;
}

export interface FundingInfo {
  utxo: string; // txid:vout format
  value: number; // satoshis
  scriptPubKey: string; // hex
}

export interface UseSignAndBroadcastReturn {
  state: SignAndBroadcastState;
  isSigningModalOpen: boolean;
  openSigningModal: () => void;
  closeSigningModal: () => void;
  generatePSBTs: (proverResponse: ProverResponse, fundingInfo: FundingInfo) => void;
  handleSigningComplete: (signedCommitHex: string, signedSpellHex: string) => Promise<void>;
  reset: () => void;
}

// ============================================================================
// Hook
// ============================================================================

export function useSignAndBroadcast(): UseSignAndBroadcastReturn {
  const [state, setState] = useState<SignAndBroadcastState>({
    step: 'idle',
    psbts: null,
    signedCommitTx: null,
    signedSpellTx: null,
    broadcastResult: null,
    error: null,
  });

  const [isSigningModalOpen, setIsSigningModalOpen] = useState(false);

  const openSigningModal = useCallback(() => {
    setIsSigningModalOpen(true);
  }, []);

  const closeSigningModal = useCallback(() => {
    setIsSigningModalOpen(false);
  }, []);

  /**
   * Generate PSBTs from Prover API response
   */
  const generatePSBTs = useCallback((
    proverResponse: ProverResponse,
    fundingInfo: FundingInfo
  ) => {
    setState(prev => ({ ...prev, step: 'generating-psbt', error: null }));

    try {
      const psbts = psbtService.generateCommitAndSpellPSBTs(
        proverResponse.commitTx,
        proverResponse.spellTx,
        fundingInfo.utxo,
        fundingInfo.value,
        fundingInfo.scriptPubKey
      );

      setState(prev => ({
        ...prev,
        step: 'signing',
        psbts,
      }));

      // Open signing modal
      setIsSigningModalOpen(true);
    } catch (error) {
      console.error('Failed to generate PSBTs:', error);
      setState(prev => ({
        ...prev,
        step: 'error',
        error: error instanceof Error ? error.message : 'Failed to generate PSBTs',
      }));
    }
  }, []);

  /**
   * Handle completion of signing (from SigningModal)
   */
  const handleSigningComplete = useCallback(async (
    signedCommitHex: string,
    signedSpellHex: string
  ) => {
    setState(prev => ({
      ...prev,
      step: 'broadcasting',
      signedCommitTx: signedCommitHex,
      signedSpellTx: signedSpellHex,
    }));

    // Close signing modal
    setIsSigningModalOpen(false);

    try {
      // Broadcast both transactions as a package
      const result = await bitcoinService.broadcastPackage(
        signedCommitHex,
        signedSpellHex
      );

      if (result.success) {
        setState(prev => ({
          ...prev,
          step: 'complete',
          broadcastResult: result,
        }));
      } else {
        setState(prev => ({
          ...prev,
          step: 'error',
          broadcastResult: result,
          error: result.error || 'Broadcast failed',
        }));
      }
    } catch (error) {
      console.error('Broadcast failed:', error);
      setState(prev => ({
        ...prev,
        step: 'error',
        error: error instanceof Error ? error.message : 'Broadcast failed',
      }));
    }
  }, []);

  /**
   * Reset state for new transaction
   */
  const reset = useCallback(() => {
    setState({
      step: 'idle',
      psbts: null,
      signedCommitTx: null,
      signedSpellTx: null,
      broadcastResult: null,
      error: null,
    });
    setIsSigningModalOpen(false);
  }, []);

  return {
    state,
    isSigningModalOpen,
    openSigningModal,
    closeSigningModal,
    generatePSBTs,
    handleSigningComplete,
    reset,
  };
}
