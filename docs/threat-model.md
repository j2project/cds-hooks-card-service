# Threat model: CDS Hooks Card Service

Status: built, version 0.1.0. December 31, 2026. Scope: the service, its answers and the simulator’s client. Out of scope: a real record system, the network of a hospital, GitHub. This is not a claim of security, compliance or certification.

## What needs protecting

1. The clinician’s attention. It’s used up by every card.
2. The records that are sent along.
3. The right card for the right patient.

## Threats

“How bad, how likely” is a judgment, not a measurement. It’s made for a real version, because made-up patients can’t be hurt.

| ID | Flow | What could go wrong | Kind | How bad, how likely | Control | Tested by | What remains |
|---|---|---|---|---|---|---|---|
| T1 | F1 | Somebody else pretends to be the record system and tries out patients | Spoofing | High, possible | Signed requests from known senders only, with the called service named as the receiver. Keys come from the settings | R3, R27 | A stolen key works until somebody notices |
| T2 | F1 | A request is caught and sent again | Spoofing | Medium, unlikely | Each `jti` works once, and signatures end within five minutes. Five seconds are left for clocks that differ | R4, R5 | After a restart the service has forgotten the used numbers |
| T3 | F1 | A request names an address, and the service calls it | Elevation of privilege | High, possible | The service never calls out. It ignores `fhirServer`, the pass that comes with it, and any address for keys | R9, R27 | Nothing known, as long as the rule holds |
| T4 | F1 | Records of two patients are mixed, and the card is about the other one | Tampering | High, unlikely | Every record has to name the patient of the request | R8 | A mix-up that happened before, in the record system |
| T5 | F1 | A huge or slow request stops the service for others | Denial of service | Medium, possible | Limits on size and time in the server, and a time limit at the client | R14, R22 | Many small requests, and many open connections. A real version needs a limit for each sender |
| T6 | F4 | A card holds code, or a link to a false page | Tampering | High, unlikely | Shown as text, links only to listed addresses. The service lets only letters, digits and a few signs through from a record | R18 | Another record system may show the same text differently |
| T7 | F4 | So many cards that the important one is clicked away | Too much advice | High, likely | Few rules, a source on each card, a count for 100 orders, reasons for no | R20 | We don’t see the cards of other services |
| T8 | F4 | No card appears, and the clinician takes that for “checked, all fine” | A gap nobody sees | High, likely | When a service didn’t answer, or met a code it doesn’t know, the screen says so | R14, R25, R26 | An empty answer means “this rule didn’t apply”. The page says it under “About”, and few people read that |
| T9 | F5 | A clinician types a patient’s name into the reason | Information disclosure | Medium, likely | Reasons to choose from. Free text isn’t taken, and a reason that isn’t on our list is counted as “other” | R12, R17 | A real system may send free text anyway. Then it’s dropped |
| T10 | F6 | The log fills with patient data | Information disclosure | High, likely in general | The log line has five fixed fields, and the tally never gets a record | R19 | Logs of the server software in front of it |
| T11 | F1 | A web page that nobody listed calls the service from a visitor’s browser | Spoofing | Medium, possible | Only listed addresses get an answer that a browser may read, and a signature is needed all the same | R3, R24 | A program outside a browser isn’t bound by this. That is what the signature is for |
| T12 | F2 | An ingredient is wrong or missing in the table, so a card is missing | A gap nobody sees | High, possible | Unknown codes are said out loud. The table names its source and date | R26 | A wrong entry looks like a right one. A real version needs a kept-up source |

## Did we do a good enough job?

**For a demonstration, yes.** Each control has a test. We took 86 checks out of the service, the rules and the client, one at a time, and each time a test failed. For ten of them the test had to be written first ([defects](defects.md)). We tried the service with a client that isn’t ours, the public CDS Hooks test page.

**Not solved:**
- T7 and T8 can’t be solved in these services alone. In our 200 made-up orders, about half of all cards only say “Not checked”. With a table of ten products and real charts it would be far more, and people would learn to ignore that card too. A complete medicine table is the first thing a real version needs.
- T2: a known sender who sends the same feedback again with a new signature is counted twice. The counts are a hint and no evidence.
- T5: this service counts nobody’s requests. One known sender can keep it busy.
- T12: nobody from the field has looked at the table or the rules.

**Not looked at:** attacks on the keys, a dishonest rule owner, and what two services do to each other. Nobody outside of the project has tried to break it. Do it again when the service gets a real sender, a fourth rule or an AI.
