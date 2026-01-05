# Token Streaming Contract

A [Charms](https://charms.dev) app for token streaming/vesting on Bitcoin.

## Features

- **Token Minting**: Create fungible tokens controlled by an NFT
- **Stream Creation**: Lock tokens in a stream NFT for linear vesting
- **Token Claiming**: Recipients claim vested tokens over time

## Data Structures

### NftContent (Token Minting Control)
```rust
struct NftContent {
    ticker: String,      // Token symbol
    remaining: u64,      // Tokens remaining to mint
}
```

### StreamContent (Token Streaming)
```rust
struct StreamContent {
    recipient: String,      // Bitcoin address of recipient
    sender: String,         // Bitcoin address of sender
    token_app_id: String,   // App ID of token being streamed
    total_amount: u64,      // Total tokens to stream
    start_block: u32,       // Block height when streaming starts
    duration: u32,          // Duration in blocks
    claimed_amount: u64,    // Amount already claimed
}
```

## Vesting Formula

```
claimable = min(elapsed × rate, total_amount) - claimed_amount
where:
  elapsed = current_block - start_block
  rate = total_amount / duration
```

## Prerequisites

You may need to install Wasm WASI P1 support:
```sh
rustup target add wasm32-wasip1
```

## Building

```bash
# Update dependencies
cargo update

# Build the contract
app_bin=$(charms app build)
# Output: ./target/wasm32-wasip1/release/my-token.wasm

# Get verification key
charms app vk "$app_bin"
# Example output: 8e877d70518a5b28f5221e70bd7ff7692a603f3a26d7076a5253e21c304a354f

# Generate app_id from UTXO
export in_utxo_0="<your_utxo_txid:vout>"
export app_id=$(echo -n "${in_utxo_0}" | sha256sum | cut -d' ' -f1)
```

## Spell Examples

### 1. Mint NFT (Token Controller)
```bash
export app_vk=$(charms app vk "$app_bin")
export in_utxo_0="<funding_utxo>"
export app_id=$(echo -n "${in_utxo_0}" | sha256sum | cut -d' ' -f1)
export addr_0="<your_address>"

# Example prev_txs (replace with your actual previous transaction hex)
prev_txs=02000000000101...

cat ./spells/mint-nft.yaml | envsubst | charms spell check --prev-txs=${prev_txs} --app-bins=${app_bin}
```

### 2. Mint Tokens
```bash
export in_utxo_1="<nft_utxo>"
export addr_1="<token_recipient>"
export addr_2="<nft_holder>"

cat ./spells/mint-token.yaml | envsubst | charms spell check --prev-txs=${prev_txs} --app-bins=${app_bin}
```

### 3. Create Stream
```bash
export stream_utxo="<utxo_for_stream_id>"
export stream_app_id=$(echo -n "${stream_utxo}" | sha256sum | cut -d' ' -f1)
export stream_app_vk=${app_vk}
export addr_recipient="<recipient_address>"
export addr_sender="<sender_address>"
export total_amount=10000
export start_block=100000
export duration=1000

cat ./spells/create-stream.yaml | envsubst | charms spell check --prev-txs=${prev_txs} --app-bins=${app_bin}
```

### 4. Claim from Stream
```bash
export in_utxo_stream="<stream_nft_utxo>"
export claim_amount=500
export remaining_locked=9500
export new_claimed_amount=500
export previous_claimed_amount=0
export locked_tokens=10000

cat ./spells/claim-stream.yaml | envsubst | charms spell check --prev-txs=${prev_txs} --app-bins=${app_bin}
```

## Client Integration

The client generates Spell JSON programmatically using:
- `app_id`: SHA256 hash of the UTXO being spent to create the charm
- `app_vk`: Verification key from `charms app vk`
- App spec format: `t/<app_id>/<app_vk>` for tokens, `n/<app_id>/<app_vk>` for NFTs

## License

MIT
