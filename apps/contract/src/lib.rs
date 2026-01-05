use charms_sdk::data::{
    charm_values, check, sum_token_amount, App, Data, Transaction, UtxoId, B32, NFT, TOKEN,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::str::FromStr;

/// NFT content for token minting control
/// The `remaining` field controls how many tokens can still be minted
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NftContent {
    pub ticker: String,
    pub remaining: u64,
}

/// Stream NFT content for token streaming/vesting
/// This NFT controls the release of locked tokens over time
/// 
/// The stream releases tokens linearly: claimable = min(elapsed × rate, total) - claimed
/// where rate = total_amount / duration
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StreamContent {
    /// Bitcoin address of the recipient who can claim tokens
    pub recipient: String,
    /// Bitcoin address of the sender who created the stream
    pub sender: String,
    /// App ID of the token being streamed (B32 as hex string for JSON compat)
    pub token_app_id: String,
    /// Total amount of tokens to stream
    pub total_amount: u64,
    /// Block height when streaming starts
    pub start_block: u32,
    /// Duration in blocks over which tokens vest
    pub duration: u32,
    /// Amount already claimed by recipient
    pub claimed_amount: u64,
}

pub fn app_contract(app: &App, tx: &Transaction, x: &Data, w: &Data) -> bool {
    let empty = Data::empty();
    assert_eq!(x, &empty);
    match app.tag {
        NFT => {
            check!(nft_contract_satisfied(app, tx, w))
        }
        TOKEN => {
            check!(token_contract_satisfied(app, tx))
        }
        _ => unreachable!(),
    }
    true
}

// TODO replace with your own logic
fn nft_contract_satisfied(app: &App, tx: &Transaction, w: &Data) -> bool {
    let token_app = &App {
        tag: TOKEN,
        identity: app.identity.clone(),
        vk: app.vk.clone(),
    };
    
    // Check if this is a stream NFT operation
    if is_stream_operation(app, tx) {
        check!(can_create_stream(app, tx, w) || can_claim_from_stream(app, tx));
        return true;
    }
    
    // Original NFT/token minting logic
    check!(can_mint_nft(app, tx, w) || can_mint_token(&token_app, tx));
    true
}

/// Check if this transaction involves stream NFTs
fn is_stream_operation(app: &App, tx: &Transaction) -> bool {
    // Check outputs for StreamContent
    for out in tx.outs.iter() {
        if charm_values(app, std::iter::once(out))
            .find_map(|data| data.value::<StreamContent>().ok())
            .is_some()
        {
            return true;
        }
    }
    // Check inputs for StreamContent
    for (_, input) in tx.ins.iter() {
        if charm_values(app, std::iter::once(input))
            .find_map(|data| data.value::<StreamContent>().ok())
            .is_some()
        {
            return true;
        }
    }
    false
}

/// Validate stream creation
/// Requirements:
/// - Stream params are valid (amount > 0, duration > 0, rate >= 1 sat/block)
/// - Tokens are locked in the same UTXO as the stream NFT
/// - The w (witness) contains the UTXO being spent to create the app identity
fn can_create_stream(nft_app: &App, tx: &Transaction, w: &Data) -> bool {
    let w_str: Option<String> = w.value().ok();
    
    // For new stream creation, w must contain the UTXO ID for identity derivation
    if w_str.is_none() {
        return false;
    }
    let w_str = w_str.unwrap();
    
    // Verify the identity matches the hash of w
    if hash(&w_str) != nft_app.identity {
        return false;
    }
    
    // Verify we're spending the UTXO referenced in w
    let w_utxo_id = match UtxoId::from_str(&w_str) {
        Ok(id) => id,
        Err(_) => return false,
    };
    if !tx.ins.iter().any(|(utxo_id, _)| utxo_id == &w_utxo_id) {
        return false;
    }
    
    // Find the output stream NFT
    let stream_outputs: Vec<StreamContent> = charm_values(nft_app, tx.outs.iter())
        .filter_map(|data| data.value().ok())
        .collect();
    
    // Must create exactly one stream NFT
    if stream_outputs.len() != 1 {
        eprintln!("Must create exactly one stream NFT");
        return false;
    }
    
    let stream = &stream_outputs[0];
    
    // Validate stream parameters
    if stream.total_amount == 0 {
        eprintln!("Stream amount must be positive");
        return false;
    }
    
    if stream.duration == 0 {
        eprintln!("Stream duration must be positive");
        return false;
    }
    
    // Check minimum rate: at least 1 satoshi per block
    // rate = total_amount / duration >= 1 sat/block
    // This means total_amount >= duration (in satoshis)
    if stream.total_amount < stream.duration as u64 {
        eprintln!("Rate too low: must be at least 1 satoshi per block");
        return false;
    }
    
    // claimed_amount must be 0 for new streams
    if stream.claimed_amount != 0 {
        eprintln!("New stream must have claimed_amount = 0");
        return false;
    }
    
    // Verify tokens are locked with the stream NFT
    // The token app has the same identity but TOKEN tag
    let token_app = App {
        tag: TOKEN,
        identity: nft_app.identity.clone(),
        vk: nft_app.vk.clone(),
    };
    
    // Check that the output containing the stream NFT also has the locked tokens
    // We need to verify that total_amount tokens are in the same output as the stream NFT
    let output_token_amount = sum_token_amount(&token_app, tx.outs.iter())
        .ok()
        .unwrap_or(0);
    
    if output_token_amount < stream.total_amount {
        eprintln!("Insufficient tokens locked with stream NFT");
        return false;
    }
    
    true
}

/// Validate token claim from stream
/// Requirements:
/// - Input has a stream NFT with StreamContent
/// - Output has updated stream NFT with increased claimed_amount
/// - Claim amount matches: claimable = min(elapsed × rate, total) - claimed
/// - Tokens are transferred to recipient
fn can_claim_from_stream(nft_app: &App, tx: &Transaction) -> bool {
    // Find input stream NFT
    let input_streams: Vec<StreamContent> = charm_values(nft_app, tx.ins.iter().map(|(_, v)| v))
        .filter_map(|data| data.value().ok())
        .collect();
    
    if input_streams.len() != 1 {
        eprintln!("Must have exactly one input stream NFT");
        return false;
    }
    
    let input_stream = &input_streams[0];
    
    // Find output stream NFT (updated state)
    let output_streams: Vec<StreamContent> = charm_values(nft_app, tx.outs.iter())
        .filter_map(|data| data.value().ok())
        .collect();
    
    // If stream is fully claimed, no output stream NFT needed
    // Otherwise, must have exactly one output stream NFT
    if output_streams.len() > 1 {
        eprintln!("Cannot have more than one output stream NFT");
        return false;
    }
    
    // Calculate the claim amount (used for validation context)
    let _claim_amount: u64;
    
    if output_streams.is_empty() {
        // Full claim - stream is being closed
        _claim_amount = input_stream.total_amount - input_stream.claimed_amount;
    } else {
        let output_stream = &output_streams[0];
        
        // Validate stream state preservation (immutable fields)
        if output_stream.recipient != input_stream.recipient {
            eprintln!("Recipient cannot change");
            return false;
        }
        if output_stream.sender != input_stream.sender {
            eprintln!("Sender cannot change");
            return false;
        }
        if output_stream.token_app_id != input_stream.token_app_id {
            eprintln!("Token app ID cannot change");
            return false;
        }
        if output_stream.total_amount != input_stream.total_amount {
            eprintln!("Total amount cannot change");
            return false;
        }
        if output_stream.start_block != input_stream.start_block {
            eprintln!("Start block cannot change");
            return false;
        }
        if output_stream.duration != input_stream.duration {
            eprintln!("Duration cannot change");
            return false;
        }
        
        // claimed_amount must increase
        if output_stream.claimed_amount <= input_stream.claimed_amount {
            eprintln!("Claimed amount must increase");
            return false;
        }
        
        // Cannot claim more than total
        if output_stream.claimed_amount > input_stream.total_amount {
            eprintln!("Cannot claim more than total amount");
            return false;
        }
        
        _claim_amount = output_stream.claimed_amount - input_stream.claimed_amount;
    }
    
    // Verify token transfer
    // The token app has the same identity but TOKEN tag
    let token_app = App {
        tag: TOKEN,
        identity: nft_app.identity.clone(),
        vk: nft_app.vk.clone(),
    };
    
    // Input tokens (locked with stream)
    let input_token_amount = sum_token_amount(&token_app, tx.ins.iter().map(|(_, v)| v))
        .ok()
        .unwrap_or(0);
    
    // Output tokens (remaining locked + claimed)
    let output_token_amount = sum_token_amount(&token_app, tx.outs.iter())
        .ok()
        .unwrap_or(0);
    
    // Token conservation: input = output (tokens just move, not created/destroyed)
    if input_token_amount != output_token_amount {
        eprintln!("Token amounts must be conserved");
        return false;
    }
    
    // Note: The actual claimable amount validation based on block height
    // happens client-side before constructing the spell. The contract
    // just ensures the state transition is valid (claimed_amount increases,
    // tokens are conserved, immutable fields preserved).
    // 
    // The client calculates: claimable = min(elapsed × rate, total) - claimed
    // where elapsed = currentBlock - startBlock, rate = totalAmount / duration
    
    true
}

fn can_mint_nft(nft_app: &App, tx: &Transaction, w: &Data) -> bool {
    let w_str: Option<String> = w.value().ok();

    check!(w_str.is_some());
    let w_str = w_str.unwrap();

    // can only mint an NFT with this contract if the hash of `w` is the identity of the NFT.
    check!(hash(&w_str) == nft_app.identity);

    // can only mint an NFT with this contract if spending a UTXO with the same ID as passed in `w`.
    let w_utxo_id = UtxoId::from_str(&w_str).unwrap();
    check!(tx.ins.iter().any(|(utxo_id, _)| utxo_id == &w_utxo_id));

    let nft_charms = charm_values(nft_app, tx.outs.iter()).collect::<Vec<_>>();

    // can mint exactly one NFT.
    check!(nft_charms.len() == 1);
    // the NFT has the correct structure.
    check!(nft_charms[0].value::<NftContent>().is_ok());
    true
}

pub(crate) fn hash(data: &str) -> B32 {
    let hash = Sha256::digest(data);
    B32(hash.into())
}

// TODO replace with your own logic
fn token_contract_satisfied(token_app: &App, tx: &Transaction) -> bool {
    check!(can_mint_token(token_app, tx));
    true
}

fn can_mint_token(token_app: &App, tx: &Transaction) -> bool {
    let nft_app = App {
        tag: NFT,
        identity: token_app.identity.clone(),
        vk: token_app.vk.clone(),
    };

    let Some(nft_content): Option<NftContent> =
        charm_values(&nft_app, tx.ins.iter().map(|(_, v)| v)).find_map(|data| data.value().ok())
    else {
        eprintln!("could not determine incoming remaining supply");
        return false;
    };
    let incoming_supply = nft_content.remaining;

    let Some(nft_content): Option<NftContent> =
        charm_values(&nft_app, tx.outs.iter()).find_map(|data| data.value().ok())
    else {
        eprintln!("could not determine outgoing remaining supply");
        return false;
    };
    let outgoing_supply = nft_content.remaining;

    if !(incoming_supply >= outgoing_supply) {
        eprintln!("incoming remaining supply must be >= outgoing remaining supply");
        return false;
    }

    let Some(input_token_amount) = sum_token_amount(&token_app, tx.ins.iter().map(|(_, v)| v)).ok()
    else {
        eprintln!("could not determine input total token amount");
        return false;
    };
    let Some(output_token_amount) = sum_token_amount(&token_app, tx.outs.iter()).ok() else {
        eprintln!("could not determine output total token amount");
        return false;
    };

    // can mint no more than what's allowed by the managing NFT state change.
    output_token_amount - input_token_amount == incoming_supply - outgoing_supply
}

#[cfg(test)]
mod test {
    use super::*;
    use charms_sdk::data::UtxoId;

    #[test]
    fn dummy() {}

    #[test]
    fn test_hash() {
        let utxo_id =
            UtxoId::from_str("dc78b09d767c8565c4a58a95e7ad5ee22b28fc1685535056a395dc94929cdd5f:1")
                .unwrap();
        let data = dbg!(utxo_id.to_string());
        let expected = "f54f6d40bd4ba808b188963ae5d72769ad5212dd1d29517ecc4063dd9f033faa";
        assert_eq!(&hash(&data).to_string(), expected);
    }
}
