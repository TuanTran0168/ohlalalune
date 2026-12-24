//! Technical building blocks shared by the Rust services. Nothing here may know
//! what a show, a seat or a song is.

pub mod circuit_breaker;
pub mod configuration;
pub mod logging;
pub mod retry;
pub mod shutdown;
