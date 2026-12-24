//! Who may say what. Each rule of the chain is one small type.

use std::collections::VecDeque;

use unicode_normalization::UnicodeNormalization;

use crate::Milliseconds;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rejection {
    TooFast,
    NotAllowed,
    Muted,
    ContainsLink,
    BlockedWord,
    Repeated,
    InvalidText,
    NoTable,
    Unavailable,
}

pub const LONGEST_TEXT: usize = 200;

/// Removes invisible characters and repeated spaces. `None` when nothing that
/// can be read is left, or when the text is too long.
pub fn clean_text(raw: &str) -> Option<String> {
    let visible: String = raw
        .chars()
        .map(|character| if character.is_whitespace() { ' ' } else { character })
        .filter(|character| !character.is_control() && !is_invisible(*character))
        .collect();
    let text = visible
        .split(' ')
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    (!text.is_empty() && text.chars().count() <= LONGEST_TEXT).then_some(text)
}

/// Zero-width characters hide words from the filter; direction marks let a text
/// pretend to come from somebody else.
fn is_invisible(character: char) -> bool {
    matches!(character,
        '\u{00AD}' | '\u{200B}'..='\u{200F}' | '\u{202A}'..='\u{202E}' | '\u{2060}'..='\u{206F}' | '\u{FEFF}')
}

/// What a rule may look at.
pub struct Draft<'draft> {
    pub text: &'draft str,
    pub previous_texts: &'draft VecDeque<String>,
}

pub trait ModerationRule: Send + Sync {
    fn check(&self, draft: &Draft<'_>) -> Result<(), Rejection>;
}

/// Stops at the first rule that objects.
pub struct ModerationChain(Vec<Box<dyn ModerationRule>>);

impl ModerationChain {
    pub fn new(blocked_words: &[&str]) -> Self {
        Self(vec![
            Box::new(NoRepetition),
            Box::new(NoLinks),
            Box::new(NoBlockedWords::new(blocked_words)),
        ])
    }

    pub fn check(&self, draft: &Draft<'_>) -> Result<(), Rejection> {
        self.0.iter().try_for_each(|rule| rule.check(draft))
    }
}

struct NoRepetition;

impl ModerationRule for NoRepetition {
    fn check(&self, draft: &Draft<'_>) -> Result<(), Rejection> {
        let text = fold(draft.text, Marks::Removed);
        let is_repeated = draft
            .previous_texts
            .iter()
            .any(|previous| fold(previous, Marks::Removed) == text);
        if is_repeated {
            Err(Rejection::Repeated)
        } else {
            Ok(())
        }
    }
}

struct NoLinks;

const LINK_ENDINGS: [&str; 12] = [
    "com", "net", "org", "vn", "io", "me", "gg", "ly", "xyz", "info", "link", "shop",
];

impl ModerationRule for NoLinks {
    fn check(&self, draft: &Draft<'_>) -> Result<(), Rejection> {
        let text = draft.text.to_lowercase();
        let has_link =
            text.contains("://") || text.contains("www.") || text.split_whitespace().any(looks_like_domain);
        if has_link {
            Err(Rejection::ContainsLink)
        } else {
            Ok(())
        }
    }
}

fn looks_like_domain(word: &str) -> bool {
    let host = word.split(['/', '?', '#']).next().unwrap_or(word);
    let host = host.trim_matches(|character: char| !character.is_alphanumeric());
    host.rsplit_once('.')
        .is_some_and(|(name, ending)| !name.is_empty() && LINK_ENDINGS.contains(&ending))
}

struct NoBlockedWords(Vec<String>);

impl NoBlockedWords {
    fn new(words: &[&str]) -> Self {
        Self(
            words
                .iter()
                .map(|word| fold(word, Marks::Kept))
                .filter(|word| !word.is_empty())
                .collect(),
        )
    }
}

impl ModerationRule for NoBlockedWords {
    fn check(&self, draft: &Draft<'_>) -> Result<(), Rejection> {
        let words = fold(draft.text, Marks::Kept);
        // Whole words only, because short Vietnamese syllables are part of many
        // innocent ones. Letters written apart ("x y z") are joined for a second look.
        let padded = format!(" {words} ");
        let spelled = join_single_letters(&words);
        let is_blocked = self.0.iter().any(|blocked| {
            padded.contains(&format!(" {blocked} "))
                || format!(" {spelled} ").contains(&format!(" {blocked} "))
        });
        if is_blocked {
            Err(Rejection::BlockedWord)
        } else {
            Ok(())
        }
    }
}

fn join_single_letters(words: &str) -> String {
    let mut joined = String::new();
    let mut was_single = false;
    for word in words.split(' ') {
        let is_single = word.chars().count() == 1;
        if !joined.is_empty() && !(was_single && is_single) {
            joined.push(' ');
        }
        joined.push_str(word);
        was_single = is_single;
    }
    joined
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Marks {
    /// "các" and a vulgar word differ only in their marks, so words are
    /// compared with them.
    Kept,
    Removed,
}

/// Lower case, with look-alike digits turned back into letters and stretched
/// letters shortened: "Baaadw0rd" and "badword" become the same.
fn fold(text: &str, marks: Marks) -> String {
    let mut folded = String::with_capacity(text.len());
    let mut previous = None;
    for character in text.to_lowercase().nfc() {
        let Some(plain) = plain_letter(character) else {
            continue;
        };
        let letter = if marks == Marks::Kept && character.is_alphabetic() {
            character
        } else {
            plain
        };
        if previous == Some(letter) && letter != ' ' && !letter.is_ascii_digit() {
            continue;
        }
        previous = Some(letter);
        folded.push(letter);
    }
    folded
        .split(' ')
        .filter(|word| !word.is_empty())
        .collect::<Vec<_>>()
        .join(" ")
}

/// `None` for marks that stand alone, so decomposed text folds the same way.
fn plain_letter(character: char) -> Option<char> {
    Some(match character {
        '\u{0300}'..='\u{036F}' => return None,
        'à' | 'á' | 'ả' | 'ã' | 'ạ' | 'ă' | 'ằ' | 'ắ' | 'ẳ' | 'ẵ' | 'ặ' | 'â' | 'ầ' | 'ấ' | 'ẩ' | 'ẫ'
        | 'ậ' | '4' | '@' => 'a',
        'è' | 'é' | 'ẻ' | 'ẽ' | 'ẹ' | 'ê' | 'ề' | 'ế' | 'ể' | 'ễ' | 'ệ' | '3' => 'e',
        'ì' | 'í' | 'ỉ' | 'ĩ' | 'ị' | '1' => 'i',
        'ò' | 'ó' | 'ỏ' | 'õ' | 'ọ' | 'ô' | 'ồ' | 'ố' | 'ổ' | 'ỗ' | 'ộ' | 'ơ' | 'ờ' | 'ớ' | 'ở' | 'ỡ'
        | 'ợ' | '0' => 'o',
        'ù' | 'ú' | 'ủ' | 'ũ' | 'ụ' | 'ư' | 'ừ' | 'ứ' | 'ử' | 'ữ' | 'ự' => 'u',
        'ỳ' | 'ý' | 'ỷ' | 'ỹ' | 'ỵ' => 'y',
        'đ' => 'd',
        other if other.is_alphanumeric() => other,
        _ => ' ',
    })
}

/// How long a guest waits between two messages. It grows when an area is busy,
/// so that a crowd stays readable.
#[derive(Debug, Default)]
pub struct SlowMode {
    recent: VecDeque<Milliseconds>,
}

const BUSY_WINDOW: Milliseconds = 10_000;
/// More messages than this within the window, and the wait that follows.
const PACES: [(usize, Milliseconds); 3] = [(60, 10_000), (30, 5_000), (0, 2_000)];

impl SlowMode {
    pub fn record(&mut self, now: Milliseconds) {
        self.recent.push_back(now);
        self.forget(now);
    }

    pub fn pause(&mut self, now: Milliseconds) -> Milliseconds {
        self.forget(now);
        let count = self.recent.len();
        PACES
            .iter()
            .find(|(above, _)| count >= *above)
            .map_or(BUSY_WINDOW, |(_, pause)| *pause)
    }

    fn forget(&mut self, now: Milliseconds) {
        while self.recent.front().is_some_and(|at| now - at > BUSY_WINDOW) {
            self.recent.pop_front();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn check(text: &str, previous: &[&str]) -> Result<(), Rejection> {
        let previous = previous.iter().map(ToString::to_string).collect();
        ModerationChain::new(&["badword", "xấu"]).check(&Draft {
            text,
            previous_texts: &previous,
        })
    }

    #[test]
    fn text_is_cleaned_before_anything_else() {
        assert_eq!(
            clean_text("  Bài\tnày \n hay\u{200B} quá ").as_deref(),
            Some("Bài này hay quá")
        );
        assert_eq!(clean_text("\u{202E}abc").as_deref(), Some("abc"));
        assert_eq!(
            clean_text(&"ơ".repeat(200)).map(|text| text.chars().count()),
            Some(200)
        );
        for refused in ["", " \n ", "\u{200B}\0", &"a".repeat(201)] {
            assert_eq!(clean_text(refused), None);
        }
    }

    #[test]
    fn disguised_words_are_found_and_innocent_ones_are_not() {
        for text in [
            "BadWord",
            "b a d w o r d",
            "baaadword!!",
            "b4dw0rd",
            "đồ xấu",
            "đồ xâ\u{0301}u",
        ] {
            assert_eq!(check(text, &[]), Err(Rejection::BlockedWord), "{text}");
        }
        for text in ["Bài này hay quá", "xâu chuỗi", "xau"] {
            assert_eq!(check(text, &[]), Ok(()), "{text}: other marks make another word");
        }
        assert_eq!(check("badwords", &[]), Ok(()), "only whole words are blocked");
    }

    #[test]
    fn links_are_refused_but_ordinary_punctuation_is_not() {
        for text in [
            "https://a.b",
            "xem www.trang",
            "vào abc.com nha",
            "(bit.ly/abc)",
            "ABC.VN",
        ] {
            assert_eq!(check(text, &[]), Err(Rejection::ContainsLink), "{text}");
        }
        for text in ["hay quá...", "10.5 điểm", "ừ.vậy nha"] {
            assert_eq!(check(text, &[]), Ok(()), "{text}");
        }
    }

    #[test]
    fn the_same_message_is_refused_even_when_it_is_dressed_up() {
        assert_eq!(check("Hay quáaaa!!", &["hay qua"]), Err(Rejection::Repeated));
        assert_eq!(check("Hay thật", &["hay qua"]), Ok(()));
    }

    #[test]
    fn a_busy_area_slows_down_and_recovers() {
        let mut slow_mode = SlowMode::default();
        assert_eq!(slow_mode.pause(0), 2_000);
        (0..30).for_each(|_| slow_mode.record(1_000));
        assert_eq!(slow_mode.pause(1_000), 5_000);
        (0..30).for_each(|_| slow_mode.record(2_000));
        assert_eq!(slow_mode.pause(2_000), 10_000);
        assert_eq!(slow_mode.pause(20_000), 2_000);
    }
}
