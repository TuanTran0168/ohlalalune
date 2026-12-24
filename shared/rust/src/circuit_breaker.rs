//! Stops calling a dependency that keeps failing, so that a slow neighbour does
//! not become everybody's problem.

use std::future::Future;
use std::sync::Mutex;
use std::time::Duration;

use tokio::time::Instant;

#[derive(Debug, thiserror::Error)]
pub enum CircuitError<Failure> {
    #[error("the circuit is open")]
    Open,
    #[error("the call took too long")]
    TimedOut,
    #[error(transparent)]
    Failed(Failure),
}

#[derive(Debug, Clone, Copy)]
pub struct CircuitSettings {
    pub failures_to_open: u32,
    pub stay_open_for: Duration,
    pub call_timeout: Duration,
}

#[derive(Debug, Clone, Copy)]
enum State {
    Closed {
        failures: u32,
    },
    Open {
        until: Instant,
    },
    /// One trial call is in flight; everybody else is still turned away.
    Trying,
}

#[derive(Debug)]
pub struct CircuitBreaker {
    settings: CircuitSettings,
    state: Mutex<State>,
}

impl CircuitBreaker {
    pub fn new(settings: CircuitSettings) -> Self {
        Self {
            settings,
            state: Mutex::new(State::Closed { failures: 0 }),
        }
    }

    pub fn is_open(&self) -> bool {
        !matches!(*self.lock(), State::Closed { .. })
    }

    pub async fn call<Output, Failure>(
        &self,
        operation: impl Future<Output = Result<Output, Failure>>,
    ) -> Result<Output, CircuitError<Failure>> {
        let permit = self.enter().ok_or(CircuitError::Open)?;
        match tokio::time::timeout(self.settings.call_timeout, operation).await {
            Ok(Ok(output)) => {
                permit.succeed();
                Ok(output)
            }
            Ok(Err(failure)) => Err(CircuitError::Failed(failure)),
            Err(_) => Err(CircuitError::TimedOut),
        }
    }

    fn enter(&self) -> Option<Permit<'_>> {
        let mut state = self.lock();
        match *state {
            State::Closed { .. } => {}
            State::Open { until } if Instant::now() >= until => *state = State::Trying,
            State::Open { .. } | State::Trying => return None,
        }
        Some(Permit {
            breaker: self,
            succeeded: false,
        })
    }

    fn lock(&self) -> std::sync::MutexGuard<'_, State> {
        self.state
            .lock()
            .unwrap_or_else(std::sync::PoisonError::into_inner)
    }
}

/// Counts a failure when dropped without success. A call abandoned halfway is a
/// failure too, otherwise a cancelled trial would leave the circuit stuck.
struct Permit<'breaker> {
    breaker: &'breaker CircuitBreaker,
    succeeded: bool,
}

impl Permit<'_> {
    fn succeed(mut self) {
        self.succeeded = true;
        *self.breaker.lock() = State::Closed { failures: 0 };
    }
}

impl Drop for Permit<'_> {
    fn drop(&mut self) {
        if self.succeeded {
            return;
        }
        let settings = self.breaker.settings;
        let open = State::Open {
            until: Instant::now() + settings.stay_open_for,
        };
        let mut state = self.breaker.lock();
        *state = match *state {
            State::Closed { failures } if failures + 1 < settings.failures_to_open => State::Closed {
                failures: failures + 1,
            },
            State::Closed { .. } | State::Trying => open,
            State::Open { until } => State::Open { until },
        };
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SETTINGS: CircuitSettings = CircuitSettings {
        failures_to_open: 2,
        stay_open_for: Duration::from_secs(5),
        call_timeout: Duration::from_millis(100),
    };

    async fn fail(breaker: &CircuitBreaker) -> CircuitError<&'static str> {
        breaker.call(async { Err::<(), _>("broken") }).await.unwrap_err()
    }

    #[tokio::test(start_paused = true)]
    async fn opens_after_repeated_failures_and_recovers() {
        let breaker = CircuitBreaker::new(SETTINGS);
        assert!(matches!(fail(&breaker).await, CircuitError::Failed("broken")));
        assert!(!breaker.is_open());
        assert!(matches!(fail(&breaker).await, CircuitError::Failed("broken")));
        assert!(matches!(fail(&breaker).await, CircuitError::Open));
        tokio::time::advance(SETTINGS.stay_open_for).await;
        assert!(breaker.call(async { Ok::<_, &str>(1) }).await.is_ok());
        assert!(!breaker.is_open());
    }

    #[tokio::test(start_paused = true)]
    async fn a_failed_trial_opens_again() {
        let breaker = CircuitBreaker::new(SETTINGS);
        fail(&breaker).await;
        fail(&breaker).await;
        tokio::time::advance(SETTINGS.stay_open_for).await;
        assert!(matches!(fail(&breaker).await, CircuitError::Failed("broken")));
        assert!(matches!(fail(&breaker).await, CircuitError::Open));
    }

    #[tokio::test(start_paused = true)]
    async fn a_hanging_or_abandoned_call_counts_as_a_failure() {
        let breaker = CircuitBreaker::new(SETTINGS);
        let hanging = breaker.call(std::future::pending::<Result<(), &str>>()).await;
        assert!(matches!(hanging, Err(CircuitError::TimedOut)));
        let abandoned = breaker.call(std::future::pending::<Result<(), &str>>());
        assert!(tokio::time::timeout(Duration::from_millis(1), abandoned)
            .await
            .is_err());
        assert!(breaker.is_open());
    }
}
