//! The outside world. Each module fulfils one or more ports of the application
//! and nothing outside this crate knows which library does the work.

pub mod encoding;
pub mod kafka;
pub mod live;
pub mod mapping;
mod neighbours;
pub mod operations;
pub mod redis;
pub mod system;
pub mod tokens;
