use std::fs;
use std::time::Duration;

use anyhow::Context;
use ohlalalune_shared::configuration::EnvironmentReader;
use realtime_domain::playback::CorrectionPolicy;
use realtime_domain::Milliseconds;

pub struct Configuration {
    pub instance_id: String,
    pub address: String,
    pub operations_address: String,
    pub kafka_brokers: String,
    pub redis_url: String,
    /// Pairs of key identifier and PEM text.
    pub admission_keys: Vec<(String, String)>,
    pub maximum_connections: u64,
    pub drain_within: Duration,
    pub corrections: CorrectionPolicy,
    pub blocked_words: String,
}

const DEFAULT_BLOCKED_WORDS: &str = include_str!("../../../blocked-words.txt");

impl Configuration {
    pub fn read() -> anyhow::Result<Self> {
        let mut reader = EnvironmentReader::new(|name| std::env::var(name).ok());
        let hostname = std::env::var("HOSTNAME").unwrap_or_else(|_| "realtime".to_owned());
        let defaults = CorrectionPolicy::default();
        let key_files = reader.required("ADMISSION_PUBLIC_KEY_FILES");
        let blocked_words_file = reader.parsed("BLOCKED_WORDS_FILE", String::new());
        let configuration = Self {
            instance_id: reader.parsed("INSTANCE_ID", hostname),
            address: reader.parsed("LIVE_ADDRESS", "0.0.0.0:8081".to_owned()),
            operations_address: reader.parsed("OPERATIONS_ADDRESS", "0.0.0.0:9090".to_owned()),
            kafka_brokers: reader.required("KAFKA_BROKERS"),
            redis_url: reader.required("REDIS_URL"),
            admission_keys: Vec::new(),
            maximum_connections: reader.parsed("MAXIMUM_CONNECTIONS", 10_000),
            drain_within: reader.milliseconds("DRAIN_WITHIN_MILLISECONDS", Duration::from_secs(10)),
            corrections: CorrectionPolicy {
                tolerance: reader.parsed::<Milliseconds>("DRIFT_TOLERANCE_MILLISECONDS", defaults.tolerance),
                ..defaults
            },
            blocked_words: DEFAULT_BLOCKED_WORDS.to_owned(),
        };
        reader.finish()?;
        let blocked_words = if blocked_words_file.is_empty() {
            configuration.blocked_words
        } else {
            fs::read_to_string(&blocked_words_file)
                .with_context(|| format!("reading {blocked_words_file}"))?
        };
        Ok(Self {
            admission_keys: read_keys(&key_files)?,
            blocked_words,
            ..configuration
        })
    }
}

/// `current=/keys/current.pem,previous=/keys/previous.pem`
fn read_keys(list: &str) -> anyhow::Result<Vec<(String, String)>> {
    let pairs = list.split(',').map(|pair| {
        let (id, path) = pair
            .trim()
            .split_once('=')
            .context("ADMISSION_PUBLIC_KEY_FILES needs `key-id=path` pairs")?;
        Ok((
            id.to_owned(),
            fs::read_to_string(path).with_context(|| format!("reading {path}"))?,
        ))
    });
    pairs.collect()
}
