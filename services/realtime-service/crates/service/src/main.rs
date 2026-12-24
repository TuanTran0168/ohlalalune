use std::sync::Arc;
use std::time::Duration;

use anyhow::Context;
use axum::serve::ListenerExt;
use axum::Router;
use ohlalalune_shared::{logging, shutdown};
use realtime_adapters::encoding::JsonEncoder;
use realtime_adapters::kafka::{KafkaJournal, StateReader};
use realtime_adapters::live::LiveServer;
use realtime_adapters::operations::Operations;
use realtime_adapters::system::{SystemClock, TimeOrderedIdentifiers};
use realtime_adapters::tokens::PublicKeyVerifier;
use realtime_adapters::{mapping, redis};
use realtime_application::ports::{Clock, IdentifierGenerator};
use realtime_application::{Lounge, Services};
use realtime_domain::chat::ModerationChain;
use tokio::net::TcpListener;

use crate::configuration::Configuration;

mod configuration;

/// Longer than the load balancer needs to notice that this instance is leaving.
const TELL_THE_LOAD_BALANCER_FOR: Duration = Duration::from_secs(3);
/// How long guests may take to leave after they were asked to.
const EXTRA_TIME_TO_LEAVE: Duration = Duration::from_secs(3);
const CHECK_WHO_IS_LEFT_EVERY: Duration = Duration::from_millis(100);
const FLUSH_WITHIN: Duration = Duration::from_secs(4);

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let configuration = Configuration::read()?;
    logging::initialise("realtime-service", &configuration.instance_id);
    run(configuration)
        .await
        .inspect_err(|error| tracing::error!(?error, "the service stopped"))
}

async fn run(configuration: Configuration) -> anyhow::Result<()> {
    let clock: Arc<dyn Clock> = Arc::new(SystemClock);
    let identifiers: Arc<dyn IdentifierGenerator> = Arc::new(TimeOrderedIdentifiers);
    let instance_id = configuration.instance_id.as_str().into();
    let journal = Arc::new(KafkaJournal::new(
        &configuration.kafka_brokers,
        clock.clone(),
        identifiers.clone(),
    )?);
    let (store, redis_tasks) = redis::connect(&configuration.redis_url, Clone::clone(&instance_id))?;
    let store = Arc::new(store);
    let verifier =
        PublicKeyVerifier::new(configuration.admission_keys).context("reading the admission keys")?;

    let services = Services {
        instance_id,
        clock: clock.clone(),
        identifiers,
        encoder: Arc::new(JsonEncoder),
        pulse: store.clone(),
        presence: store.clone(),
        journal: journal.clone(),
        archive: store.clone(),
        reporter: store.clone(),
        gestures: mapping::gesture_catalogue()?,
        moderation: ModerationChain::new(&lines(&configuration.blocked_words)),
        corrections: configuration.corrections,
    };
    let lounge = Lounge::new(services, configuration.maximum_connections);
    let reader = Arc::new(StateReader::new(configuration.kafka_brokers, lounge.clone()));
    let live = LiveServer::new(lounge.clone(), Arc::new(verifier), clock);
    let operations = Operations {
        lounge: lounge.clone(),
        live: live.clone(),
        reader: reader.clone(),
        redis: store,
        deliveries: journal.report.clone(),
    };

    let live_listener = TcpListener::bind(&configuration.address)
        .await
        .context("opening the live port")?;
    let operations_listener = TcpListener::bind(&configuration.operations_address)
        .await
        .context("opening the operations port")?;
    tracing::info!(address = configuration.address, "listening");

    tokio::select! {
        result = serve(live_listener, live.router()) => result.context("serving guests")?,
        result = serve(operations_listener, operations.router()) => result.context("serving operations")?,
        // These run until the process ends. Reaching one of them means it broke.
        () = reader.run() => anyhow::bail!("the state reader stopped"),
        () = redis_tasks.run() => anyhow::bail!("the Redis tasks stopped"),
        () = async { lounge.run().await } => anyhow::bail!("the housekeeping stopped"),
        () = say_goodbye(&lounge, &live, configuration.drain_within) => {}
    }
    // Blocking is fine now: nobody is left to wait.
    journal
        .flush(FLUSH_WITHIN)
        .context("delivering the last messages")?;
    tracing::info!("stopped");
    Ok(())
}

async fn serve(listener: TcpListener, router: Router) -> std::io::Result<()> {
    // A cue is a small message that must leave at once.
    let listener = listener.tap_io(|connection| _ = connection.set_nodelay(true));
    axum::serve(listener, router).await
}

/// Waits for the signal to stop, then empties the room gently.
async fn say_goodbye(lounge: &Arc<Lounge>, live: &LiveServer, within: Duration) {
    shutdown::requested_by_system().await;
    live.stop_advertising();
    tokio::time::sleep(TELL_THE_LOAD_BALANCER_FOR).await;
    tracing::info!(
        guests = lounge.statistics.connections.value(),
        "asking everybody to move to another instance"
    );
    live.drain();
    lounge.ask_to_reconnect(within);
    let everybody_left = async {
        while lounge.statistics.connections.value() > 0 {
            tokio::time::sleep(CHECK_WHO_IS_LEFT_EVERY).await;
        }
    };
    if tokio::time::timeout(within + EXTRA_TIME_TO_LEAVE, everybody_left)
        .await
        .is_err()
    {
        tracing::warn!(
            guests = lounge.statistics.connections.value(),
            "some guests did not leave in time"
        );
    }
}

fn lines(text: &str) -> Vec<&str> {
    text.lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'))
        .collect()
}
