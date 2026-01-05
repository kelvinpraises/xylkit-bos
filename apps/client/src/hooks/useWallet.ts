/**
 * Wallet Connection Hook
 * For connecting to Bitcoin wallets (Unisat, Xverse, etc.)
 */

import { useState, useEffect } from "react";
import type { WalletState } from "../types";

// Extend Window interface for wallet providers
declare global {
  interface Window {
    unisat?: any;
    xverse?: any;
  }
}

export function useWallet() {
  const [wallet, setWallet] = useState<WalletState>({
    connected: false,
    address: null,
    balance: 0,
  });

  const [isConnecting, setIsConnecting] = useState(false);

  // Check if wallet is already connected on mount
  useEffect(() => {
    checkConnection();
  }, []);

  const checkConnection = async () => {
    if (typeof window.unisat !== "undefined") {
      try {
        const accounts = await window.unisat.getAccounts();
        if (accounts.length > 0) {
          const balance = await window.unisat.getBalance();
          setWallet({
            connected: true,
            address: accounts[0],
            balance: balance.total || 0,
          });
        }
      } catch (error) {
        console.error("Failed to check wallet connection:", error);
      }
    }
  };

  const connect = async () => {
    setIsConnecting(true);
    try {
      if (typeof window.unisat !== "undefined") {
        // Unisat wallet
        const accounts = await window.unisat.requestAccounts();
        const balance = await window.unisat.getBalance();
        const publicKey = await window.unisat.getPublicKey();

        setWallet({
          connected: true,
          address: accounts[0],
          balance: balance.total || 0,
          publicKey,
        });
      } else {
        alert("Please install Unisat wallet extension");
      }
    } catch (error) {
      console.error("Wallet connection failed:", error);
      alert("Failed to connect wallet");
    } finally {
      setIsConnecting(false);
    }
  };

  const disconnect = () => {
    setWallet({
      connected: false,
      address: null,
      balance: 0,
    });
  };

  const signMessage = async (message: string): Promise<string> => {
    if (!wallet.connected) {
      throw new Error("Wallet not connected");
    }

    try {
      const signature = await window.unisat.signMessage(message);
      return signature;
    } catch (error) {
      console.error("Failed to sign message:", error);
      throw error;
    }
  };

  const sendBitcoin = async (to: string, amount: number): Promise<string> => {
    if (!wallet.connected) {
      throw new Error("Wallet not connected");
    }

    try {
      const txid = await window.unisat.sendBitcoin(to, amount);
      return txid;
    } catch (error) {
      console.error("Failed to send Bitcoin:", error);
      throw error;
    }
  };

  return {
    wallet,
    isConnecting,
    connect,
    disconnect,
    signMessage,
    sendBitcoin,
  };
}
