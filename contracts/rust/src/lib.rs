//! Mirrors `contracts/schemas` for Rust. The JSON Schemas are the source of
//! truth; `tests/fixtures.rs` proves these types read and write every published
//! fixture without losing or inventing a field.

pub mod envelope;
pub mod gestures;
pub mod kafka;
pub mod pulse;
pub mod redis;
pub mod stage;
pub mod token;
pub mod websocket;
