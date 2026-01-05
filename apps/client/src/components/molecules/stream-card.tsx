import {
  calculateClaimable,
  getStreamProgress,
  blocksToDays,
} from "@/services/streaming-math";
import type { Stream } from "@/types";

interface StreamCardProps {
  stream: Stream;
  currentBlock: number;
  mode: "sender" | "recipient";
  onClaim?: (streamId: string) => void;
}

export function StreamCard({
  stream,
  currentBlock,
  mode,
  onClaim,
}: StreamCardProps) {
  const claimable = calculateClaimable(stream, currentBlock);
  const progress = getStreamProgress(stream, currentBlock);
  const durationDays = blocksToDays(stream.duration);

  return (
    <div className="border rounded-lg p-6 space-y-4">
      <div className="flex items-start justify-between">
        <div>
          <h3 className="text-lg font-semibold">
            Stream #{stream.id.slice(-8)}
          </h3>
          <p className="text-sm text-muted-foreground">
            {mode === "sender" ?
              <>
                To: {stream.recipient.slice(0, 8)}...
                {stream.recipient.slice(-6)}
              </>
            : <>
                From: {stream.sender.slice(0, 8)}...{stream.sender.slice(-6)}
              </>
            }
          </p>
        </div>
        <div
          className={`px-2 py-1 rounded text-xs font-medium ${
            stream.active ?
              "bg-green-100 text-green-800"
            : "bg-gray-100 text-gray-800"
          }`}
        >
          {stream.active ? "Active" : "Inactive"}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 text-sm">
        <div>
          <div className="text-muted-foreground">Total Amount</div>
          <div className="font-medium">
            {stream.totalAmount.toLocaleString()} tokens
          </div>
        </div>
        <div>
          <div className="text-muted-foreground">Duration</div>
          <div className="font-medium">{durationDays.toFixed(1)} days</div>
        </div>
        <div>
          <div className="text-muted-foreground">Claimed</div>
          <div className="font-medium">
            {stream.claimedAmount.toLocaleString()} tokens
          </div>
        </div>
        <div>
          <div className="text-muted-foreground">Available</div>
          <div className="font-medium text-green-600">
            {claimable.toLocaleString()} tokens
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex justify-between text-sm">
          <span className="text-muted-foreground">Progress</span>
          <span className="font-medium">{progress.toFixed(1)}%</span>
        </div>
        <div className="w-full bg-gray-200 rounded-full h-2">
          <div
            className="bg-primary h-2 rounded-full transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>

      {mode === "recipient" && claimable > 0 && (
        <button
          onClick={() => onClaim?.(stream.id)}
          className="w-full px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 transition-colors"
        >
          Claim {claimable.toLocaleString()} Tokens
        </button>
      )}
    </div>
  );
}
