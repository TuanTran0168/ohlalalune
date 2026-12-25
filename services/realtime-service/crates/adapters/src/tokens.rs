use std::collections::HashMap;

use jsonwebtoken::{decode, decode_header, Algorithm, DecodingKey, Validation};
use ohlalalune_contracts::token::{AdmissionClaims, ADMISSION_AUDIENCE};
use realtime_application::ports::Admission;

#[derive(Debug, thiserror::Error)]
#[error("the admission token is not valid")]
pub struct InvalidAdmission;

pub trait AdmissionVerifier: Send + Sync {
    fn verify(&self, token: &str) -> Result<Admission, InvalidAdmission>;
}

/// Checks admissions with public keys only: this service cannot let anybody in
/// by itself. Several keys may be valid while the Director replaces its key.
pub struct PublicKeyVerifier {
    keys: HashMap<String, DecodingKey>,
    validation: Validation,
}

const CLOCK_LEEWAY_SECONDS: u64 = 5;

impl PublicKeyVerifier {
    /// Takes pairs of key identifier and PEM text.
    pub fn new(
        keys: impl IntoIterator<Item = (String, String)>,
    ) -> Result<Self, jsonwebtoken::errors::Error> {
        let keys = keys
            .into_iter()
            .map(|(id, pem)| Ok((id, DecodingKey::from_ed_pem(pem.as_bytes())?)));
        let mut validation = Validation::new(Algorithm::EdDSA);
        validation.set_audience(&[ADMISSION_AUDIENCE]);
        validation.set_required_spec_claims(&["exp", "aud", "sub"]);
        validation.leeway = CLOCK_LEEWAY_SECONDS;
        Ok(Self {
            keys: keys.collect::<Result<_, jsonwebtoken::errors::Error>>()?,
            validation,
        })
    }
}

impl AdmissionVerifier for PublicKeyVerifier {
    fn verify(&self, token: &str) -> Result<Admission, InvalidAdmission> {
        let header = decode_header(token).map_err(|_| InvalidAdmission)?;
        let key = header
            .kid
            .and_then(|id| self.keys.get(&id))
            .ok_or(InvalidAdmission)?;
        let claims = decode::<AdmissionClaims>(token, key, &self.validation)
            .map_err(|_| InvalidAdmission)?
            .claims;
        Ok(Admission {
            show_id: claims.show_id.into(),
            guest_id: claims.sub.into(),
            display_name: claims.display_name.into(),
            area_id: claims.area_id.into(),
            can_chat: claims.can_chat,
            is_companion: claims.is_companion,
        })
    }
}

#[cfg(test)]
mod tests {
    use jsonwebtoken::{encode, EncodingKey, Header};

    use super::*;

    // Made for this test only.
    const PRIVATE_KEY: &str = include_str!("../tests/keys/private.pem");
    const PUBLIC_KEY: &str = include_str!("../tests/keys/public.pem");

    fn token(change: impl FnOnce(&mut AdmissionClaims, &mut Header)) -> String {
        let now = std::time::UNIX_EPOCH.elapsed().unwrap().as_secs();
        let mut claims = AdmissionClaims {
            aud: ADMISSION_AUDIENCE.into(),
            sub: "guest".into(),
            iat: now,
            exp: now + 60,
            show_id: "show".into(),
            display_name: "Trăng".into(),
            area_id: "area-1".into(),
            can_chat: true,
            is_companion: false,
        };
        let mut header = Header::new(Algorithm::EdDSA);
        header.kid = Some("current".into());
        change(&mut claims, &mut header);
        encode(
            &header,
            &claims,
            &EncodingKey::from_ed_pem(PRIVATE_KEY.as_bytes()).unwrap(),
        )
        .unwrap()
    }

    #[test]
    fn only_a_fresh_token_for_this_service_opens_the_door() {
        let verifier = PublicKeyVerifier::new([("current".to_owned(), PUBLIC_KEY.to_owned())]).unwrap();
        let admission = verifier.verify(&token(|_, _| {})).unwrap();
        assert_eq!(
            (&*admission.guest_id, &*admission.display_name),
            ("guest", "Trăng")
        );

        assert!(!admission.is_companion);
        let companion = token(|claims, _| claims.is_companion = true);
        assert!(verifier.verify(&companion).unwrap().is_companion);

        let mut tampered = token(|_, _| {});
        let middle = tampered.len() / 2;
        tampered.replace_range(
            middle..=middle,
            if &tampered[middle..=middle] == "A" {
                "B"
            } else {
                "A"
            },
        );
        let refused = [
            token(|claims, _| claims.exp = claims.iat - 60),
            token(|claims, _| claims.aud = "ohlalalune-director".into()),
            token(|_, header| header.kid = Some("retired".into())),
            token(|_, header| header.kid = None),
            tampered,
            "not.a.token".into(),
            String::new(),
        ];
        for token in refused {
            assert!(verifier.verify(&token).is_err(), "{token}");
        }
    }
}
