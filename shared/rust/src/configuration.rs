//! Reads configuration from the environment and reports every problem at once,
//! so an operator fixes one deploy instead of five.

use std::fmt::Display;
use std::str::FromStr;
use std::time::Duration;

#[derive(Debug, thiserror::Error)]
#[error("invalid configuration: {}", .0.join("; "))]
pub struct ConfigurationError(Vec<String>);

pub struct EnvironmentReader<Lookup: Fn(&str) -> Option<String>> {
    lookup: Lookup,
    problems: Vec<String>,
}

impl<Lookup: Fn(&str) -> Option<String>> EnvironmentReader<Lookup> {
    pub fn new(lookup: Lookup) -> Self {
        Self {
            lookup,
            problems: Vec::new(),
        }
    }

    pub fn required(&mut self, name: &str) -> String {
        match self.value(name) {
            Some(value) => value,
            None => {
                self.problems.push(format!("{name} is required"));
                String::new()
            }
        }
    }

    pub fn parsed<Value: FromStr>(&mut self, name: &str, default: Value) -> Value
    where
        Value::Err: Display,
    {
        match self.value(name).map(|text| text.parse()) {
            None => default,
            Some(Ok(value)) => value,
            Some(Err(problem)) => {
                self.problems.push(format!("{name}: {problem}"));
                default
            }
        }
    }

    pub fn milliseconds(&mut self, name: &str, default: Duration) -> Duration {
        let fallback = u64::try_from(default.as_millis()).unwrap_or(u64::MAX);
        Duration::from_millis(self.parsed(name, fallback))
    }

    pub fn reject(&mut self, problem: impl Into<String>) {
        self.problems.push(problem.into());
    }

    pub fn finish(self) -> Result<(), ConfigurationError> {
        if self.problems.is_empty() {
            Ok(())
        } else {
            Err(ConfigurationError(self.problems))
        }
    }

    fn value(&self, name: &str) -> Option<String> {
        (self.lookup)(name).filter(|value| !value.trim().is_empty())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reports_every_problem_together() {
        let mut reader = EnvironmentReader::new(|name| (name == "PORT").then(|| "many".to_owned()));
        assert_eq!(reader.required("KAFKA_BROKERS"), "");
        assert_eq!(reader.parsed("PORT", 8080_u16), 8080);
        let message = reader.finish().unwrap_err().to_string();
        assert!(message.contains("KAFKA_BROKERS") && message.contains("PORT"));
    }

    #[test]
    fn blank_values_count_as_missing() {
        let mut reader = EnvironmentReader::new(|_| Some("  ".to_owned()));
        assert_eq!(
            reader.milliseconds("DELAY", Duration::from_secs(1)),
            Duration::from_secs(1)
        );
        assert!(reader.finish().is_ok());
    }
}
