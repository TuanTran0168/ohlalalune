use serde::Deserialize;

/// The catalogue is compiled in, so a service can never run with a different
/// list of gestures than the contracts it was built against.
const CATALOGUE: &str = include_str!("../../gestures.json");

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Aggregation {
    Rate,
    Share,
    Burst,
    Table,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GestureLimit {
    pub count: u32,
    pub per_milliseconds: u32,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GestureDefinition {
    pub key: String,
    pub aggregations: Vec<Aggregation>,
    pub limit: GestureLimit,
    pub available_in: Vec<String>,
}

pub fn catalogue() -> Result<Vec<GestureDefinition>, serde_json::Error> {
    #[derive(Deserialize)]
    struct Catalogue {
        gestures: Vec<GestureDefinition>,
    }
    serde_json::from_str::<Catalogue>(CATALOGUE).map(|catalogue| catalogue.gestures)
}
