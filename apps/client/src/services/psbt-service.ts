/**
 * PSBT Service
 * Handles PSBT generation, signing, and finalization for Charms transactions
 * 
 * Two signing paths:
 * 1. Unisat wallet - programmatic via window.unisat.signPsbt()
 * 2. Manual - download .psbt file, sign externally, upload signed PSBT
 */

import * as bitcoin from 'bitcoinjs-lib';

// Network configuration - regtest for local dev, testnet/mainnet for production
export type BitcoinNetworkType = 'mainnet' | 'testnet' | 'regtest';

function getNetwork(networkType: BitcoinNetworkType = 'regtest'): bitcoin.Network {
  switch (networkType) {
    case 'mainnet':
      return bitcoin.networks.bitcoin;
    case 'testnet':
      return bitcoin.networks.testnet;
    case 'regtest':
      return bitcoin.networks.regtest;
    default:
      return bitcoin.networks.regtest;
  }
}

// Default to regtest for local development
let currentNetwork = getNetwork('regtest');

export function setNetworkType(networkType: BitcoinNetworkType): void {
  currentNetwork = getNetwork(networkType);
}

export function getNetworkType(): bitcoin.Network {
  return currentNetwork;
}

// ============================================================================
// Interfaces
// ============================================================================

export interface PSBTGenerationInput {
  txHex: string;
  prevTxHex?: string;
  inputsToSign?: SigningInputInfo[];
}

export interface SigningInputInfo {
  index: number;
  address?: string;
  publicKey?: string;
  sighashTypes?: number[];
}

export interface PSBTResult {
  psbtBase64: string;
  psbtHex: string;
}

export interface SignedPSBTResult {
  signedTxHex: string;
  txid: string;
}

export interface CommitSpellPSBTs {
  commitPsbt: PSBTResult;
  spellPsbt: PSBTResult;
}

// ============================================================================
// Helper Functions
// ============================================================================

function bufferToHex(buffer: Uint8Array): string {
  return Array.from(buffer).map(b => b.toString(16).padStart(2, '0')).join('');
}

function hexToBuffer(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes;
}

function reverseBufferToHex(buffer: Uint8Array): string {
  const reversed = new Uint8Array(buffer.length);
  for (let i = 0; i < buffer.length; i++) {
    reversed[i] = buffer[buffer.length - 1 - i];
  }
  return bufferToHex(reversed);
}

function witnessStackToBuffer(witness: Uint8Array[]): Uint8Array {
  const chunks: Uint8Array[] = [];
  chunks.push(new Uint8Array([witness.length]));
  
  for (const item of witness) {
    if (item.length < 0xfd) {
      chunks.push(new Uint8Array([item.length]));
    } else if (item.length <= 0xffff) {
      chunks.push(new Uint8Array([0xfd, item.length & 0xff, (item.length >> 8) & 0xff]));
    } else {
      const lenBuf = new Uint8Array(5);
      lenBuf[0] = 0xfe;
      const view = new DataView(lenBuf.buffer);
      view.setUint32(1, item.length, true);
      chunks.push(lenBuf);
    }
    chunks.push(item);
  }
  
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const result = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

// ============================================================================
// PSBT Service Class
// ============================================================================

export class PSBTService {
  createPSBTFromTxHex(txHex: string): PSBTResult {
    const tx = bitcoin.Transaction.fromHex(txHex);
    const psbt = new bitcoin.Psbt({ network: currentNetwork });
    
    for (let i = 0; i < tx.ins.length; i++) {
      const input = tx.ins[i];
      const txid = reverseBufferToHex(input.hash);
      psbt.addInput({
        hash: txid,
        index: input.index,
        sequence: input.sequence,
      });
    }
    
    for (const output of tx.outs) {
      psbt.addOutput({
        script: output.script,
        value: BigInt(output.value),
      });
    }
    
    return { psbtBase64: psbt.toBase64(), psbtHex: psbt.toHex() };
  }

  generateCommitAndSpellPSBTs(
    commitTxHex: string,
    spellTxHex: string,
    fundingUtxo: string,
    fundingValue: number,
    fundingScriptPubKey: string
  ): CommitSpellPSBTs {
    const commitPsbt = this.generateCommitPSBT(
      commitTxHex, fundingUtxo, fundingValue, fundingScriptPubKey
    );
    
    const commitTx = bitcoin.Transaction.fromHex(commitTxHex);
    const commitTxId = commitTx.getId();
    const commitOutput = commitTx.outs[0];
    
    const spellPsbt = this.generateSpellPSBT(
      spellTxHex,
      commitTxId,
      Number(commitOutput.value),
      bufferToHex(commitOutput.script)
    );
    
    return { commitPsbt, spellPsbt };
  }

  generateCommitPSBT(
    commitTxHex: string,
    fundingUtxo: string,
    fundingValue: number,
    fundingScriptPubKey: string
  ): PSBTResult {
    const tx = bitcoin.Transaction.fromHex(commitTxHex);
    const psbt = new bitcoin.Psbt({ network: currentNetwork });
    const [fundingTxId, fundingVoutStr] = fundingUtxo.split(':');
    const fundingVout = parseInt(fundingVoutStr);
    
    for (let i = 0; i < tx.ins.length; i++) {
      const input = tx.ins[i];
      const txid = reverseBufferToHex(input.hash);
      
      if (txid === fundingTxId && input.index === fundingVout) {
        psbt.addInput({
          hash: txid,
          index: input.index,
          sequence: input.sequence,
          witnessUtxo: {
            script: hexToBuffer(fundingScriptPubKey),
            value: BigInt(fundingValue),
          },
        });
      } else {
        psbt.addInput({
          hash: txid,
          index: input.index,
          sequence: input.sequence,
        });
      }
    }
    
    for (const output of tx.outs) {
      psbt.addOutput({
        script: output.script,
        value: BigInt(output.value),
      });
    }
    
    return { psbtBase64: psbt.toBase64(), psbtHex: psbt.toHex() };
  }

  generateSpellPSBT(
    spellTxHex: string,
    commitTxId: string,
    commitOutputValue: number,
    commitOutputScriptPubKey: string
  ): PSBTResult {
    const tx = bitcoin.Transaction.fromHex(spellTxHex);
    const psbt = new bitcoin.Psbt({ network: currentNetwork });
    
    for (let i = 0; i < tx.ins.length; i++) {
      const input = tx.ins[i];
      const txid = reverseBufferToHex(input.hash);
      
      if (i === 0 && txid === commitTxId) {
        psbt.addInput({
          hash: txid,
          index: input.index,
          sequence: input.sequence,
          witnessUtxo: {
            script: hexToBuffer(commitOutputScriptPubKey),
            value: BigInt(commitOutputValue),
          },
          finalScriptWitness: input.witness.length > 0 
            ? witnessStackToBuffer(input.witness)
            : undefined,
        });
      } else {
        psbt.addInput({
          hash: txid,
          index: input.index,
          sequence: input.sequence,
        });
      }
    }
    
    for (const output of tx.outs) {
      psbt.addOutput({
        script: output.script,
        value: BigInt(output.value),
      });
    }
    
    return { psbtBase64: psbt.toBase64(), psbtHex: psbt.toHex() };
  }

  parsePSBT(psbtBase64: string): bitcoin.Psbt {
    return bitcoin.Psbt.fromBase64(psbtBase64, { network: currentNetwork });
  }

  parsePSBTFromHex(psbtHex: string): bitcoin.Psbt {
    return bitcoin.Psbt.fromHex(psbtHex, { network: currentNetwork });
  }

  finalizePSBT(psbtBase64: string): SignedPSBTResult {
    const psbt = bitcoin.Psbt.fromBase64(psbtBase64, { network: currentNetwork });
    psbt.finalizeAllInputs();
    const tx = psbt.extractTransaction();
    return { signedTxHex: tx.toHex(), txid: tx.getId() };
  }

  finalizePartialPSBT(psbtBase64: string, inputsToFinalize: number[]): SignedPSBTResult {
    const psbt = bitcoin.Psbt.fromBase64(psbtBase64, { network: currentNetwork });
    for (const index of inputsToFinalize) {
      psbt.finalizeInput(index);
    }
    const tx = psbt.extractTransaction();
    return { signedTxHex: tx.toHex(), txid: tx.getId() };
  }

  validateSignedPSBT(psbtBase64: string): boolean {
    try {
      const psbt = bitcoin.Psbt.fromBase64(psbtBase64, { network: currentNetwork });
      psbt.validateSignaturesOfAllInputs(() => true);
      return true;
    } catch {
      return false;
    }
  }

  isFullySigned(psbtBase64: string): boolean {
    try {
      const psbt = bitcoin.Psbt.fromBase64(psbtBase64, { network: currentNetwork });
      const testPsbt = psbt.clone();
      testPsbt.finalizeAllInputs();
      return true;
    } catch {
      return false;
    }
  }

  getSigningStatus(psbtBase64: string): { index: number; signed: boolean; finalized: boolean }[] {
    const psbt = bitcoin.Psbt.fromBase64(psbtBase64, { network: currentNetwork });
    const status: { index: number; signed: boolean; finalized: boolean }[] = [];
    
    for (let i = 0; i < psbt.data.inputs.length; i++) {
      const input = psbt.data.inputs[i];
      const hasSignature = !!(
        input.partialSig?.length ||
        input.tapKeySig ||
        input.tapScriptSig?.length
      );
      const isFinalized = !!(input.finalScriptSig || input.finalScriptWitness);
      status.push({ index: i, signed: hasSignature || isFinalized, finalized: isFinalized });
    }
    return status;
  }

  safeFinalizePSBT(psbtBase64: string): SignedPSBTResult {
    const psbt = bitcoin.Psbt.fromBase64(psbtBase64, { network: currentNetwork });
    
    for (let i = 0; i < psbt.data.inputs.length; i++) {
      const input = psbt.data.inputs[i];
      const isFinalized = !!(input.finalScriptSig || input.finalScriptWitness);
      if (!isFinalized) {
        try {
          psbt.finalizeInput(i);
        } catch (err) {
          console.warn(`Could not finalize input ${i}:`, err);
        }
      }
    }
    
    const tx = psbt.extractTransaction();
    return { signedTxHex: tx.toHex(), txid: tx.getId() };
  }

  combinePSBTs(psbtBase64Array: string[]): string {
    if (psbtBase64Array.length === 0) {
      throw new Error('No PSBTs to combine');
    }
    const basePsbt = bitcoin.Psbt.fromBase64(psbtBase64Array[0], { network: currentNetwork });
    for (let i = 1; i < psbtBase64Array.length; i++) {
      const otherPsbt = bitcoin.Psbt.fromBase64(psbtBase64Array[i], { network: currentNetwork });
      basePsbt.combine(otherPsbt);
    }
    return basePsbt.toBase64();
  }

  downloadPSBT(psbtBase64: string, filename: string): void {
    const blob = new Blob([psbtBase64], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.psbt') ? filename : `${filename}.psbt`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  async readPSBTFromFile(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const content = e.target?.result as string;
        try {
          bitcoin.Psbt.fromBase64(content.trim(), { network: currentNetwork });
          resolve(content.trim());
        } catch {
          try {
            const psbt = bitcoin.Psbt.fromHex(content.trim(), { network: currentNetwork });
            resolve(psbt.toBase64());
          } catch {
            reject(new Error('Invalid PSBT file format'));
          }
        }
      };
      reader.onerror = () => reject(new Error('Failed to read file'));
      reader.readAsText(file);
    });
  }
}

export const psbtService = new PSBTService();
