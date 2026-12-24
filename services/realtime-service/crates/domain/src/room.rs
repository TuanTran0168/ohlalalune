//! Tables, and what moderation decided about guests.

use std::collections::{HashMap, HashSet};
use std::sync::Arc;

use crate::{Identifier, Milliseconds};

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Table {
    pub show_id: Identifier,
    pub id: Identifier,
    pub revision: i64,
    pub number: u32,
    pub position: Identifier,
    pub area_id: Identifier,
    pub seats: Vec<Seat>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Seat {
    pub chair_number: u32,
    pub guest_id: Identifier,
    pub display_name: Identifier,
}

/// The tables of one show, and where every guest sits.
///
/// Changes of two tables may arrive in either order. While a guest moves they
/// can therefore be at two tables for a moment; the later arrival counts.
#[derive(Debug, Default)]
pub struct Seating {
    tables: HashMap<Identifier, Arc<Table>>,
    tables_of_guest: HashMap<Identifier, Vec<Identifier>>,
}

impl Seating {
    /// Returns everybody whose view changed. An older revision changes nothing.
    pub fn apply(&mut self, table: Table) -> HashSet<Identifier> {
        if self
            .tables
            .get(&table.id)
            .is_some_and(|known| known.revision >= table.revision)
        {
            return HashSet::new();
        }
        let mut affected = self.remove(&table.id);
        for seat in &table.seats {
            affected.insert(seat.guest_id.clone());
            self.tables_of_guest
                .entry(seat.guest_id.clone())
                .or_default()
                .push(table.id.clone());
        }
        self.tables.insert(table.id.clone(), Arc::new(table));
        affected
    }

    pub fn remove(&mut self, table_id: &Identifier) -> HashSet<Identifier> {
        let Some(table) = self.tables.remove(table_id) else {
            return HashSet::new();
        };
        for seat in &table.seats {
            if let Some(tables) = self.tables_of_guest.get_mut(&seat.guest_id) {
                tables.retain(|id| id != table_id);
                if tables.is_empty() {
                    self.tables_of_guest.remove(&seat.guest_id);
                }
            }
        }
        table.seats.iter().map(|seat| seat.guest_id.clone()).collect()
    }

    pub fn table_of(&self, guest_id: &str) -> Option<Arc<Table>> {
        let table_id = self.tables_of_guest.get(guest_id)?.last()?;
        self.tables.get(table_id).cloned()
    }

    pub fn table(&self, table_id: &str) -> Option<Arc<Table>> {
        self.tables.get(table_id).cloned()
    }

    pub fn is_empty(&self) -> bool {
        self.tables.is_empty()
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Moderation {
    pub revision: i64,
    pub muted_until: Milliseconds,
    pub blocked_guest_ids: HashSet<Identifier>,
}

impl Moderation {
    pub fn is_muted(&self, now: Milliseconds) -> bool {
        now < self.muted_until
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn table(id: &str, revision: i64, guests: &[&str]) -> Table {
        let seats = guests.iter().zip(1..).map(|(guest, chair_number)| Seat {
            chair_number,
            guest_id: (*guest).into(),
            display_name: (*guest).into(),
        });
        Table {
            show_id: "show".into(),
            id: id.into(),
            revision,
            number: 1,
            position: "middle".into(),
            area_id: "area-1".into(),
            seats: seats.collect(),
        }
    }

    fn seated_at(seating: &Seating, guest: &str) -> Option<Identifier> {
        seating.table_of(guest).map(|table| table.id.clone())
    }

    #[test]
    fn moving_back_and_forth_ends_at_the_right_table_in_any_order() {
        // The guest goes from A to B and back to A. Only the order within one
        // table is guaranteed.
        let a = [
            table("a", 1, &["guest"]),
            table("a", 2, &[]),
            table("a", 3, &["guest"]),
        ];
        let b = [table("b", 1, &["guest"]), table("b", 2, &[])];
        for mask in 0_u32..32 {
            if mask.count_ones() != 2 {
                continue;
            }
            let (mut a, mut b) = (a.iter(), b.iter());
            let mut seating = Seating::default();
            for step in 0..5 {
                let next = if mask >> step & 1 == 1 { b.next() } else { a.next() };
                seating.apply(next.unwrap().clone());
            }
            assert_eq!(seated_at(&seating, "guest"), Some("a".into()), "order {mask:05b}");
        }
    }

    #[test]
    fn everybody_at_the_table_is_told_and_old_news_is_ignored() {
        let mut seating = Seating::default();
        seating.apply(table("a", 5, &["one", "two"]));
        let affected = seating.apply(table("a", 6, &["two", "three"]));
        assert_eq!(
            affected,
            HashSet::from(["one".into(), "two".into(), "three".into()])
        );
        assert!(seating.apply(table("a", 6, &["one"])).is_empty());
        assert_eq!(seated_at(&seating, "one"), None);
        assert_eq!(seating.remove(&"a".into()).len(), 2);
        assert!(seating.is_empty() && seating.tables_of_guest.is_empty());
    }
}
