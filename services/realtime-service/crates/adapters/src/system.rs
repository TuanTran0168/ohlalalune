use std::time::{SystemTime, UNIX_EPOCH};

use realtime_application::ports::{Clock, IdentifierGenerator};
use realtime_domain::{Identifier, Milliseconds};
use uuid::Uuid;

pub struct SystemClock;

impl Clock for SystemClock {
    fn now(&self) -> Milliseconds {
        let since_epoch = SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default();
        Milliseconds::try_from(since_epoch.as_millis()).unwrap_or(Milliseconds::MAX)
    }
}

/// Identifiers that sort by the moment they were made.
pub struct TimeOrderedIdentifiers;

impl IdentifierGenerator for TimeOrderedIdentifiers {
    fn new_id(&self) -> Identifier {
        Uuid::now_v7().to_string().into()
    }
}
