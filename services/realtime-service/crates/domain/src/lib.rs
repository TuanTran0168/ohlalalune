//! The rules of the live room. Everything here is a plain function or type: the
//! current time is an argument and nothing performs I/O, so every rule can be
//! tested without waiting.

pub mod attendance;
pub mod chat;
pub mod gestures;
pub mod load;
pub mod moments;
pub mod playback;
pub mod room;
pub mod timeline;

use std::sync::Arc;

/// Milliseconds since the Unix epoch, or a length of time.
pub type Milliseconds = i64;

/// Identifiers are cloned on every delivery, which an `Arc` makes cheap.
pub type Identifier = Arc<str>;
