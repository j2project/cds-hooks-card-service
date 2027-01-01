# Changelog

Notable changes to CDS Hooks Card Service. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [0.1.0] - 2026-12-31

The first release: a proof of concept on made-up data.

### Added

- A service for CDS Hooks 2.0.1 with three example rules: same medicine twice, recorded allergy, and newer result not final. Each rule is a service of its own.
- Signed requests: known senders only, each signature valid once, for one address and for five minutes at most.
- A made-up record system with six charts: sign an order, keep it with a reason, take it back, undo.
- A line that names each check that didn’t answer within half a second, and a card that names what couldn’t be compared.
- Half a second to see a new card. A press that began before that doesn’t sign.
- A demo control that makes the service slow, incomplete, unreachable or wrong.
- A strip with the requests, the answers and the log.
- The number of cards for 100 made-up orders, and how each rule was answered.
- `npm run serve`, which starts the service alone on this computer.

### Known limits

- The three rules are examples. No clinician has reviewed them.
- The service knows ten products, and it doesn’t know groups of medicines.
- Two new orders that are signed together aren’t compared with each other.
- An AI reviewer checked the code and the screens before the release. No person from the field has.
- Nobody has gone through it with a screen reader yet.
