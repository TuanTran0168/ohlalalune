use tracing_subscriber::EnvFilter;

/// JSON logs on standard output, filtered by `RUST_LOG`.
pub fn initialise(service: &'static str, instance_id: &str) {
    let filter = EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info"));
    tracing_subscriber::fmt()
        .json()
        .flatten_event(true)
        .with_env_filter(filter)
        .init();
    tracing::info!(service, instance_id, "starting");
}
