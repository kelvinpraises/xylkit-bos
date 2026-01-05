/**
 * Streaming Math - Core vesting calculations
 * Extracted from Streams.sol for linear vesting
 */

import type { Stream } from "@/types";

// Bitcoin block constants
export const BLOCKS_PER_HOUR = 6; // ~10 min per block
export const BLOCKS_PER_DAY = 144;
export const BLOCKS_PER_WEEK = 1008;
export const BLOCKS_PER_MONTH = 4320; // 30 days

/**
 * Calculate claimable amount for a stream
 */
export function calculateClaimable(
  stream: Stream,
  currentBlock: number
): number {
  if (!stream.active) return 0;
  if (currentBlock < stream.startBlock) return 0;

  // How many blocks have passed
  const elapsed = currentBlock - stream.startBlock;

  // Calculate rate per block
  const amtPerBlock = stream.totalAmount / stream.duration;

  // Total streamed so far (capped at totalAmount)
  const streamed = Math.min(elapsed * amtPerBlock, stream.totalAmount);

  // Claimable = streamed - already claimed
  const claimable = streamed - stream.claimedAmount;

  return Math.max(claimable, 0);
}

/**
 * Check if stream is complete
 */
export function isStreamComplete(
  stream: Stream,
  currentBlock: number
): boolean {
  return currentBlock >= stream.startBlock + stream.duration;
}

/**
 * Get stream progress percentage
 */
export function getStreamProgress(
  stream: Stream,
  currentBlock: number
): number {
  if (currentBlock < stream.startBlock) return 0;

  const elapsed = currentBlock - stream.startBlock;
  return Math.min((elapsed / stream.duration) * 100, 100);
}

/**
 * Get end block for stream
 */
export function getEndBlock(stream: Stream): number {
  return stream.startBlock + stream.duration;
}

/**
 * Convert days to blocks
 */
export function daysToBlocks(days: number): number {
  return Math.floor(days * BLOCKS_PER_DAY);
}

/**
 * Convert blocks to days
 */
export function blocksToDays(blocks: number): number {
  return blocks / BLOCKS_PER_DAY;
}

/**
 * Validate stream parameters
 */
export function validateStreamParams(params: {
  amount: number;
  duration: number;
  startBlock: number;
  currentBlock: number;
}): { valid: boolean; error?: string } {
  if (params.amount <= 0) {
    return { valid: false, error: "Amount must be positive" };
  }

  if (params.duration < 1) {
    return { valid: false, error: "Duration must be at least 1 block" };
  }

  if (params.startBlock < params.currentBlock) {
    return { valid: false, error: "Start block cannot be in the past" };
  }

  // Check minimum rate (at least 1 sat per block)
  const ratePerBlock = params.amount / params.duration;
  if (ratePerBlock < 0.00000001) {
    // 1 satoshi
    return { valid: false, error: "Rate too low (minimum 1 sat/block)" };
  }

  return { valid: true };
}

/**
 * Calculate remaining balance for sender
 */
export function calculateRemainingBalance(
  stream: Stream,
  currentBlock: number
): number {
  const claimable = calculateClaimable(stream, currentBlock);
  const unclaimed = stream.totalAmount - stream.claimedAmount;
  return unclaimed - claimable;
}
