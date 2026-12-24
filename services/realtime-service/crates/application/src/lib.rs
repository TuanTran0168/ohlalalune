//! The live room as a program: one task per guest, a few per room, and no lock
//! held while waiting. The application talks to the world through `ports`.

pub mod events;
pub mod load;
pub mod lounge;
pub mod ports;
pub mod session;
pub mod statistics;

mod activity;
mod chat;
mod delivery;
mod pulse;
mod room;
mod stage;

pub use lounge::{JoinError, Lounge, Services, ShowState};
pub use session::Session;
