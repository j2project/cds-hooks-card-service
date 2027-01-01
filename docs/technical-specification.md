# Technical specification: CDS Hooks Card Service

Version 0.1.0. A prototype on made-up data. Not for clinical use.

Status: built, version 0.1.0. December 31, 2026.

## 1. Purpose and scope

Show advice that arrives inside the work, with a reason, in time, and that stays silent when it has nothing to say.

**In scope**
- A server that follows CDS Hooks 2.0.1: the list of services, the hooks `patient-view` and `order-sign`, and feedback.
- Three rules on made-up data (section 4). Each is a service with its own address.
- A simulator of a record system: open a chart, sign an order, answer a card.
- A panel with the number of cards for 100 orders, and how people answered.

**Out of scope:** a real record system, an AI model, actions that apply themselves (`systemActions`), calling the record server for more data, opening another app from a card, and any claim that a rule is right for patients.

## 2. Requirements

Each number stands in the title of the test that checks it. Tests in `test/` run in Node, tests in `e2e/` in a browser.

| ID | The service and simulator must | Checked by |
|---|---|---|
| R1 | List the services at `GET /cds-services`, each with `id`, `hook`, `title`, `description` and `prefetch`. The list needs no signature, because it says nothing about a person | `service.test.ts`, `node.test.ts` |
| R2 | Answer 200 with a `cards` list for every request it could handle, also when the list is empty | `service.test.ts` |
| R3 | Refuse a request without a valid signature: ES384 or RS384, a known sender, the exact address that was called as its only receiver, not over its end time. The same goes for feedback | `sender.test.ts`, one case for each way to be wrong |
| R4 | Refuse a second request with the same `jti` before the first one’s end time | `sender.test.ts`, `node.test.ts` |
| R5 | Refuse a signature that lasts longer than five minutes, or that says it was made more than five seconds from now. The standard sets no limit, so this one is ours. The five seconds are for clocks that differ | `sender.test.ts` |
| R6 | Check the shape of each request, and answer 400 with one sentence when it’s wrong. A list with another kind of record is wrong too: it would look like “nothing found” | `service.test.ts` |
| R7 | Answer 412 when the request has no entry for records the rule needs, when the entry holds an error, or when it’s only the first page of a list. An entry with `null` or an empty list means “looked, nothing there”, and the rule goes on | `service.test.ts`, for each rule |
| R8 | Refuse records that belong to another patient than the one named in the request | `service.test.ts` |
| R9 | Never call an address that a request contains | `boundaries.test.ts` reads the code of `service/`, and fails on any outgoing connection |
| R10 | Keep each card’s `summary` under 140 characters and give it a `uuid`, an `indicator` and a named source | `service.test.ts`, over all rules |
| R11 | Give each suggestion a `uuid` and each action a description, and say how many suggestions may be chosen. A card that only tells something has no suggestion | `service.test.ts`, over all rules, and `flow.spec.ts` |
| R12 | Offer reasons for turning a card with a suggestion down, in words the clinician would use | `service.test.ts`, `flow.spec.ts` |
| R13 | Answer 95 of 100 requests within 100 ms, measured in the service, on the GitHub runner | `clinic.test.ts`, with 500 requests for each service |
| R14 | Let the simulator wait 500 ms at most. Then the order can be signed, and the screen says that advice was missing. A card that still comes before the signature is shown and marked “late”. After the signature it’s thrown away. An answer with an error, such as 412, gets the same line at once, with the name of the check that is missing. The check of the chart works the same way | `simulator.test.ts`, `answering.test.ts` and `flow.spec.ts`, with a clock that the test moves |
| R15 | Never change an order by itself. A suggestion is applied when the clinician accepts it, and can be undone until the clinician goes on to something else | `simulator.test.ts`, `flow.spec.ts` |
| R16 | Never stop anyone from signing, also not after a critical card. One limit: a press doesn’t sign when it began less than half a second after something new appeared beside the order, because nobody could have seen it by then. The next press signs | `simulator.test.ts`, `answering.test.ts`, `flow.spec.ts`, and `hands.spec.ts` with Enter, the space bar, a mouse and touch |
| R17 | Take feedback at each service’s own address, with the card’s number, the answer, the suggestions that were accepted, the reason and the time when the person answered, and check its shape. Drop free text (`userComment`) that another system may send | `feedback.test.ts`, `answering.test.ts` |
| R18 | Show a card’s text as text. Links in it only go to addresses on a list | `rules.test.ts` and `cards.test.ts`, with a planted script and link |
| R19 | Write one log line for each request: time, service, number of cards, duration, answer code. No record content | `clinic.test.ts` searches the log for the patients’ data |
| R20 | Show the number of cards for 100 orders and how often each rule was turned down, on 200 made-up orders, marked as made up | `clinic.test.ts`, `flow.spec.ts` |
| R21 | Run the same request handler in the browser demo and in the server | `boundaries.test.ts`, `node.test.ts`, `flow.spec.ts` |
| R22 | Refuse a request larger than 1 MB, and one that takes longer than 5 seconds to arrive | `node.test.ts` |
| R23 | Pass automated WCAG 2.2 AA checks in every view, light and dark. A new card, a late one and a line about missing advice are announced, beside the order and in the chart, and don’t take the focus away | `answering.test.ts`, and in the browser `quality.spec.ts` with axe and `flow.spec.ts` |
| R24 | Answer browsers from listed addresses only, also their question before the request (CORS) | `pages.test.ts`, `node.test.ts` |
| R25 | Say “One piece of advice couldn’t be shown” when a card comes back in the wrong form | `cards.test.ts`, `flow.spec.ts` |
| R26 | Say “Not checked: no code we know” when an order, an active medicine or an allergy has no code that the ingredient table knows, and when kidney tests were sent and none has the code the rule knows. Say “Not checked: no clear status” when the same ingredient is on file and the record doesn’t say whether it’s still active. Name which one. Never treat it as “nothing found”. When there is nothing on file to compare with, there is nothing to say | `rules.test.ts`, `newer-result.test.ts` |
| R27 | Take the senders’ keys from its settings, never from an address in the signature (`jku`) | `sender.test.ts`, with a planted address |

## 3. Which part of the standard is where

| Standard | Here |
|---|---|
| Discovery | R1. Three services, two of them for `order-sign` |
| Prefetch | R7, R8. Only records sent along are used. A missing entry and `null` mean different things |
| Card and suggestion attributes | R10, R11, R12 |
| Feedback | R17, at `/cds-services/{id}/feedback`. The standard says a service may offer it |
| Trusting clients (signed requests) | R3, R4, R5, R27 |
| Browser clients | R24 |
| `systemActions` | Not used, on purpose. Each action needs a person |
| Access to the record server (`fhirServer`, `fhirAuthorization`) | Ignored, on purpose (R9) |

## 4. The three rules

| Rule and service | Hook | When | Card | Offers |
|---|---|---|---|---|
| C1 Same medicine twice, `same-medicine-twice` | `order-sign` | The order has the same ingredient as an active one | Warning | Take this order back |
| C2 Recorded allergy, `recorded-allergy` | `order-sign` | An allergy or intolerance record names the same ingredient, and isn’t ruled out | Critical | Take this order back |
| C3 Newer result not final, `newer-result-not-final` | `patient-view` | The newest kidney test (creatinine, LOINC 2160-0) isn’t final, or the dates don’t show which one is the newest | Info | Nothing to press, only the dates |

C1 and C2 compare ingredients. An order names a product, so a small table leads from product codes to ingredients, with its source (RxNorm) and the date it was read. What isn’t in the table gets an info card (R26). Names are never compared. The rules look at what is on file, and give no advice about doses or treatment. Their source line says “Example rule for this demonstration”.

**The edges of each rule**
- **C1** says what the record says: “already on the active list, ordered July 7, 2026”. It doesn’t say that the patient takes it. An order that is stopped, cancelled, a mistake or only a plan doesn’t count. Neither does one that is on hold or not signed yet: the card speaks about the active list, and these two aren’t on it. The rule asks for active medicines only, so it sees the others just when a sender ignores that. The status “unknown”, or a word that FHIR doesn’t have, gets “Not checked”. When the same signature changes or stops a medicine on file, that one isn’t a second one.
- **C2** takes an allergy as ruled out when it’s marked as refuted, entered in error, inactive or resolved. A status that is missing or unknown rules nothing out, and the card repeats it as it stands. The card says “An allergy record names amoxicillin”: a record of a combination doesn’t say which part was the trouble, so the card names the other part too. An intolerance is called an intolerance, and when the record doesn’t say which of the two it is, neither does the card. “No known allergies” is an answer and not an allergy, as a SNOMED CT code or in exactly these words.
- **C3** goes by the moment when a test was taken, and for a period by its start. When two tests can’t be put in order, the card says exactly that and names both: two on the same day, a month without a day, a test without a date, or a day without a time zone close to a moment with one. A status that is neither final nor preliminary is repeated as it stands. A test that was cancelled, was a mistake or has no result yet doesn’t count.

**What the rules don’t see**
- Two new orders that are signed together aren’t compared with each other.
- An allergy to a group, such as penicillins, or to a related medicine gives no critical card. It gives “Not checked”.
- A kidney test with another code, when one with the right code was sent too. A card about the right one says that there were others. Without a card, nothing says it.

## 5. Data

Six made-up patients and 200 made-up orders, written by `scripts/make-data.mjs` with a fixed seed. FHIR R4 shapes, RxNorm and LOINC codes. `scripts/count.mjs` sends the orders through the service, and the page shows the numbers it wrote down. A test counts again on every push. The ingredient table has ten products, read from RxNorm on December 31, 2026. The service keeps counts, and the numbers of used signatures until they end. Both are gone when it stops.

Of 100 made-up answers to a card, 34 take the order back, 50 keep it with a reason and 16 sign without a word. Those shares are invented.

## 6. Tests

| Layer | Tool | Covers |
|---|---|---|
| Rules | Vitest | Each rule: applies, doesn’t apply, `null`, a missing entry, an unknown code, each status |
| The service | Vitest, as a function and over real HTTP in Node | Every answer code, signatures, limits |
| The simulator’s logic | Vitest, with a clock that the test moves | The half second, late answers, errors, undo, feedback and its time |
| Whole tasks | Playwright | Sign with and without a card, accept, turn down, a service that is too slow, gone or wrong, and hands that are quicker than the screen |
| Accessibility | Playwright with axe | Each view, light and dark |
| The public test page of the standard | By hand, before each release, with the date in the notes | That another client understands the cards |

## 7. What we tried before anything else, and what we found

1. **One function for both.** The request handler runs in Node and in a browser page without a change. Decision [0001](adr/0001-the-service-runs-in-the-page-online.md) holds.
2. **The public CDS Hooks test page**, `sandbox.cds-hooks.org`, against a service on this computer, on December 31, 2026. It read the list of services, signed each request, sent the records the rules asked for, showed a “Not checked” card with its source, and sent feedback when the card was dismissed. We saw no warning and no critical card there, because its patients take medicines that our table of ten doesn’t know. Two things came out of it:
   - It rounds seconds up and signs for exactly five minutes. Our first limit would have refused about half of its requests, so R5 now leaves five seconds.
   - The trial used a test browser that lets a public page reach this computer. A normal Chrome asks first.
3. **`null` or no entry?** Neither. For a patient with nothing on file the test page sends an empty search result. The service reads it like `null`.

To repeat it: `npm run serve -- --sender sender.json --page https://sandbox.cds-hooks.org`. `sender.json` holds the page’s name and public key. Its private key is public too, so a signature from there proves nothing. Never list it as a sender of a real service.

## 8. What a real version would need

- Rules written, reviewed and owned by clinicians, with a date when each is checked again.
- A complete medicine table that is kept up, and allergy groups.
- Registration with the record system, and its keys.
- A legal view on whether it’s a medical device where it’s used.
- Watching: which cards are turned down, and what happened to those patients.
