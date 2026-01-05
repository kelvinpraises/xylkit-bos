# XylKit - Token Streaming Platform on Bitcoin

A trustless token streaming platform built natively on Bitcoin using [Charms](https://charms.dev). Stream tokens to recipients over time with progressive claiming - no bridges, no wrapped assets, just pure Bitcoin.

## Features

- **Create Tokens** - Deploy custom Charms tokens directly on Bitcoin
- **Stream Tokens** - Lock tokens in streaming contracts with configurable vesting schedules
- **Claim Progressively** - Recipients claim unlocked tokens as they vest
- **Trustless** - Cryptographic guarantees, no custodians or intermediaries
- **Great UX** - Browse streams without wallet connection; connect only to sign

## Use Cases

- **Payroll** - Stream employee salaries per Bitcoin block
- **Vesting** - Token unlock schedules for investors
- **Subscriptions** - Pay-per-block service access
- **Grants** - Progressive fund distribution

## Project Structure

```
xylkit-bos/
├── apps/
│   ├── client/          # React + Vite frontend
│   │   ├── src/
│   │   │   ├── app/           # Route pages
│   │   │   ├── components/    # UI components
│   │   │   ├── services/      # Bitcoin, Charms, PSBT services
│   │   │   ├── hooks/         # React hooks
│   │   │   └── stores/        # Zustand state management
│   │   └── public/            # Static assets & shared components
│   │
│   └── contract/        # Charms smart contract (Rust)
│       ├── src/               # Contract logic
│       └── spells/            # Spell YAML definitions
```

## Tech Stack

**Frontend:**
- React 19 + Vite
- TanStack Router & Query
- Tailwind CSS + Radix UI
- Zustand for state management
- bitcoinjs-lib for Bitcoin operations

**Smart Contract:**
- Rust + Charms SDK
- YAML spell definitions

## Getting Started

### Prerequisites

- Node.js 18+
- Rust + Cargo
- [Charms CLI](https://docs.charms.dev/guides/charms-apps/pre-reqs/)

### Installation

```bash
# Install frontend dependencies
cd apps/client
npm install

# Build the contract
cd ../contract
cargo build --release
```

### Development

```bash
# Start the frontend dev server
cd apps/client
npm run dev

# Build contract and get verification key
cd apps/contract
app_bin=$(charms app build)
charms app vk "$app_bin"
```

## How It Works

### Linear Vesting Formula

```typescript
elapsed = currentBlock - startBlock
streamed = min(elapsed * amtPerBlock, totalAmount)
claimable = streamed - claimedAmount
```

### User Flow

1. **Create Token** - Deploy a new Charms token on Bitcoin
2. **Create Stream** - Lock tokens with recipient, amount, and duration
3. **Claim Tokens** - Recipients claim vested tokens progressively

## Spells

The platform uses Charms spells for on-chain operations:

- `mint-token.yaml` - Create new tokens
- `create-stream.yaml` - Initialize a token stream
- `claim-stream.yaml` - Claim vested tokens

## License

MIT
