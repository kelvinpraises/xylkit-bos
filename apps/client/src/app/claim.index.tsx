import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowRight } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/atoms/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/atoms/card";
import { Input } from "@/components/atoms/input";
import { Label } from "@/components/atoms/label";

export const Route = createFileRoute("/claim/")({
  component: ClaimIndex,
});

function ClaimIndex() {
  const navigate = useNavigate();
  const [streamId, setStreamId] = useState("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (streamId.trim()) {
      navigate({ to: "/claim/$streamId", params: { streamId: streamId.trim() } });
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="mb-8">
        <h1 className="text-3xl font-bold mb-2">Claim Tokens</h1>
        <p className="text-muted-foreground">
          Enter the stream ID you received to claim your tokens
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Stream ID</CardTitle>
          <CardDescription>
            Paste the ID shared by the sender
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="streamId">Stream ID</Label>
              <Input
                id="streamId"
                type="text"
                placeholder="Enter stream ID..."
                value={streamId}
                onChange={(e) => setStreamId(e.target.value)}
                className="font-mono"
              />
            </div>

            <Button
              type="submit"
              className="w-full"
              size="lg"
              disabled={!streamId.trim()}
            >
              Continue
              <ArrowRight className="ml-2 h-5 w-5" />
            </Button>
          </form>

          <div className="mt-6 pt-6 border-t text-sm text-muted-foreground">
            <p>
              The sender should have shared a stream link or ID with you. 
              Once you enter it, you'll see your vested tokens and can claim them.
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
