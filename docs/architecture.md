# Architecture: CDS Hooks Card Service

Status: built, version 0.1.0. December 31, 2026.

![A signed order, half a second, then one card with a reason, or nothing.](images/architecture.svg)

A small service that a record system asks at two moments, and a simulator that plays the record system. The idea that shapes it: **the order waits half a second at most.** Nobody has to wait for us, and no advice is a normal answer.

## What drove the design

| # | Quality | Target | Measured by | State |
|---|---|---|---|---|
| Q1 | Speed | 95 of 100 answers within 100 ms, for each of the three services. The standard’s guide for a whole call is 500 ms | `clinic.test.ts`, 500 requests for each service | Measured, 2026-12-31: 95 of 100 within a few milliseconds on a laptop. Checked on every push |
| Q2 | Never in the way | 0 orders that can’t be signed, with the service slow, broken or gone | `flow.spec.ts`, with four kinds of failure and after a critical card | Measured, 2026-12-31: 0. Checked on every push |
| Q3 | The count is right | The panel shows the same number of cards for 200 made-up orders as a count by hand. It says nothing about real clinics | `clinic.test.ts` counts again with the service, and a second time by medicine names, without the service’s code | Measured, 2026-12-31: 62 cards both ways, or 31 for 100 orders. Checked on every push |
| Q4 | No data left behind | 0 pieces of patient data in the log, in all tests | `clinic.test.ts` searches the log of 200 orders and six charts for more than 250 names, codes and dates from the records | Measured, 2026-12-31: 0. Checked on every push |
| Q5 | Accessibility | 0 findings in automated WCAG 2.2 AA checks, in every view | `quality.spec.ts`, with axe | Checked on every push |

**Limits we were given:** GitHub Pages only for the demo, so no service is online. Made-up data. CDS Hooks 2.0.1. React 19.3, Vite 8.4, TypeScript 6.0: the lint tools don’t accept TypeScript 7 yet. No cost.

**The three choices with the highest price**
1. In the online demo, the service runs inside the visitor’s page. It shows the rules and the cards, but no network and no real distance. [0001](adr/0001-the-service-runs-in-the-page-online.md)
2. The service uses only what was sent along. A rule that needs one more record can’t have it. [0002](adr/0002-only-the-records-that-were-sent.md)
3. Plain rules, no AI. They catch only what somebody thought of. [0003](adr/0003-plain-rules-and-no-model.md)

**What this doesn’t solve**
- Whether the rules are right for patients. They are examples.
- Too many cards from other services. A clinician sees the sum, and we only see ours.
- A clinician who turns every card down. The panel shows it. Somebody has to act on it.
- A record system that behaves differently from the standard.

## Context

```mermaid
flowchart TB
  %% view: context
  accTitle: Who and what is around the card service
  accDescr: A clinician works in a health record system. The system asks the card service at two moments and shows the cards that come back. The clinician’s answer goes back to the service. A rule owner looks at the counts and changes the rules.
  clinician([Clinician]) -->|opens a chart, signs an order| ehr([Health record system])
  ehr -->|the moment, and records| service[Card service]
  service -->|cards, or an empty list| ehr
  owner([Owner of the rules]) -->|rules, with a source| service
  service -->|cards for 100 orders, reasons for no| owner
```

Rounded ends are people and systems that aren’t ours. Rectangles are our code. Cylinders are stored data. In this repo a simulator plays the record system.

## Parts

```mermaid
flowchart TB
  %% view: parts
  accTitle: The parts of the service and the simulator
  accDescr: The simulator screens show what the simulator’s logic decides. The logic uses the hook client, which signs requests. The count of 200 orders uses it too, and its numbers are kept in the repo for the screens. The hook client reaches the request handler either through the Node server or directly in the page. The handler checks the sender, then the shape, then asks the one rule that was called. Two rules use a table that leads from products to ingredients. Counts are kept by the tally, and the count of 200 orders reads them there.
  sim[Simulator screens] -->|a chart opens, an order is signed| logic[Simulator logic]
  logic -->|the moment, for each service| client[Hook client]
  count[Count of 200 orders] -->|numbers, kept in the repo| sim
  count -->|made-up orders and answers| client
  patients[(Made-up patients)] -->|records to send along| client
  client -->|HTTP, in the checks| node[Node server]
  client -->|function call, online| handler[Request handler]
  node -->|the same request| handler
  handler -->|signature| sender[Sender check]
  handler -->|body| shape[Shape check]
  handler -->|checked records| rules[Three rules]
  ingredients[(Ingredient table)] -->|product to ingredient| rules
  handler -->|numbers| tally[Tally]
  count -->|reads the counts| tally
```

| Box | File | Job | May use |
|---|---|---|---|
| Simulator screens | `src/main.tsx`, `src/App.tsx`, `src/screens/`, `src/system/` | Chart, order, cards, numbers, traffic. They show, and decide nothing | Simulator logic, the numbers of the count |
| Simulator logic | `src/record-system.ts`, `src/desk.ts` | One order from “being written” to “signed”. Which answers belong to an older order, which press came too early to count, and what is announced | Hook client |
| Count of 200 orders | `src/count.ts`, `scripts/count.mjs` | Sends 200 made-up orders through the service and reads its tally. Counts the cards that nobody answered. The result is kept in `src/data/figures.ts`, because counting on each visit took eleven seconds in a browser that was slowed down four times, about like an older phone | Hook client, Tally |
| Hook client | `src/client.ts`, `src/answers.ts`, `src/records.ts`, `src/tab.ts`, `src/start.ts`, `src/behavior.ts` | Makes a key pair in the tab, collects the records a service asks for, signs, waits 500 ms, checks the cards that come back. The demo control changes the way to the service, never the service | Made-up patients, `jose`, Zod, Request handler (online) |
| Made-up patients | `src/data/` | Six patients, 200 orders, made by `scripts/make-data.mjs` | Nothing |
| Node server | `service/node.ts` | Turns HTTP into `Request` and back. Limits on size and time. `npm run serve` starts it on this computer | Request handler |
| Request handler | `service/handler.ts` | From `Request` to `Response`: addresses, listed browsers, answer codes, order of the checks | Sender check, Shape check, Three rules, Tally |
| Sender check | `service/sender.ts` | The signature, the sender’s key from the settings, the end time. One receiver only. Remembers each `jti` until it ends | `jose` |
| Shape check | `service/shape.ts` | Request and feedback, records of one patient only | Zod |
| Three rules | `service/rules/` | One file and one service for each rule: when, card, source, reasons for no. No network, no clock | Ingredient table |
| Ingredient table | `service/ingredients.ts` | Product codes and their ingredients, with source and date | Nothing |
| Tally | `service/tally.ts` | Counts and the log line. Never sees a record | Nothing |

**The rule that holds it together:** `service/` never imports from `src/`, so the simulator can’t help the service along. A unit test, `test/boundaries.test.ts`, reads the imports and fails when one leads out. The same test makes sure that only `service/node.ts` uses Node, that nothing in `service/` calls out, and that there is one handler.

`service/` is built and checked together with the page. For Node, `scripts/serve.mjs` loads it through Vite, so no second set of build settings is needed.

## Data flow

```mermaid
flowchart TB
  %% view: data-flow
  accTitle: What travels, and where trust ends
  accDescr: Two trust zones that matter: the record system and the card service. Requests, cards and feedback cross the line between them. The third zone, the log, gets counts only.
  subgraph ehr [Trust zone: the record system, here a simulator]
    client[Hook client]
    screen[Card on the screen]
  end
  subgraph service [Trust zone: the card service]
    handler[Request handler]
    rules[Rules]
  end
  subgraph ops [Trust zone: the log]
    log[(Log lines)]
  end
  client -->|F1 signed hook request| handler
  handler -->|F2 checked records| rules
  rules -->|F3 cards| handler
  handler -->|F4 cards or an empty list| screen
  client -->|F5 signed feedback| handler
  handler -->|F6 service, count, time| log
```

| Flow | From, to | What travels | How | About a person? | Crosses a line? |
|---|---|---|---|---|---|
| F1 | Hook client to request handler | Hook, context, records sent along, a signature | HTTPS, JSON | Yes | Yes |
| F2 | Request handler to rules | Records of one patient, checked | Function call | Yes | No |
| F3 | Rules to request handler | Cards | Function call | Yes, a medicine’s name | No |
| F4 | Request handler to the screen | Cards, or an empty list | HTTPS, JSON | Yes, a medicine’s name | Yes |
| F5 | Hook client to request handler | Card number, answer, accepted suggestions, reason, time | HTTPS, JSON | No. Reasons are chosen from a list | Yes |
| F6 | Request handler to the log | Service, number of cards, duration, answer code | A line of text | No | Yes |

**In the online demo both zones are in one browser tab,** and F1, F4 and F5 are function calls. The checks on GitHub run them over HTTP. The table describes a real version.

## Main path

```mermaid
sequenceDiagram
  %% view: main-path
  accTitle: An order with a card that is turned down
  accDescr: The clinician presses Sign. The record system sends the draft order and the active medicines. The service “same medicine twice” checks sender and shape, asks its rule and answers with one card. The clinician turns it down with a reason, the order is signed, and the reason goes back.
  participant C as Clinician
  participant E as Record system
  participant S as Same medicine twice
  C->>E: Sign this order
  E->>S: order-sign, with draft order and active medicines
  S->>S: Sender known? Shape right? One patient?
  S->>S: Same ingredient as an active one?
  S-->>E: One card: already on the active list, ordered July 7
  E-->>C: The card, beside the order
  C->>E: Keep my order. Reason: changing the dose
  E->>E: Sign the order
  E->>S: Feedback: overridden, reason, time
```

The allergy service is asked in the same moment, in its own request. Both have the same half second.

## When it fails

The most likely failure is a slow answer. Then the order goes on.

```mermaid
sequenceDiagram
  %% view: failure-path
  accTitle: The service is too slow
  accDescr: The record system asks and starts a clock of 500 milliseconds. No answer comes. The order can be signed, and the screen says that advice was missing. A card that comes before the signature is shown and marked late. A card that comes after it is thrown away.
  participant C as Clinician
  participant E as Record system
  participant S as Card service
  C->>E: Sign this order
  E->>S: order-sign
  Note over E,S: 500 ms, no answer
  E-->>C: Ready to sign. Advice wasn’t available
  alt it comes before the signature
    S-->>E: One card, late
    E-->>C: The card, marked “late”
  else it comes after
    C->>E: Sign
    S-->>E: One card, too late
    E->>E: Throw it away
  end
```

| What happens | What the record system gets | What the clinician sees | Requirement |
|---|---|---|---|
| Nothing to say | 200 and an empty list | Nothing. The order is signed right away | R2 |
| The entry for the records is missing, holds an error or is only a first page | 412, from this service only | “Advice wasn’t available: Recorded allergy”. The other service still answers | R7, R14 |
| The entry is there and says `null` | 200. Nothing on file is an answer | Nothing | R7 |
| No code we know, on the order, a medicine, an allergy or every kidney test | 200 and an info card | “Not checked: no code we know” | R26 |
| Records of two patients, or another kind of record | 400 | “Advice wasn’t available”, and an entry in the log | R6, R8 |
| An unknown sender | 401 | The same | R3 |
| A card in the wrong form | The client leaves it out | The other cards, and “One piece of advice couldn’t be shown” | R25 |
| An answer to a card doesn’t arrive | No 200 | “Your answer didn’t reach the service”, beside the signed order. When the clinician has already gone on, nothing says so. A real version has to keep the answer and send it again | R17 |

## States

```mermaid
stateDiagram-v2
  %% view: states
  accTitle: What can happen to one card
  accDescr: A card is shown. It is accepted, turned down with a reason, or it disappears because the order changed. An accepted suggestion takes the order back, and that can be undone until the clinician goes on to something else. A card that was turned down is reported when the order is signed, and also when the clinician goes on without signing it.
  [*] --> Shown
  Shown --> Accepted: takes the suggestion
  Shown --> TurnedDown: gives a reason
  Shown --> Gone: the order changed
  Accepted --> Shown: undo
  Accepted --> Reported: the clinician goes on
  TurnedDown --> Reported: the order is signed, or the clinician goes on
  Gone --> [*]
  Reported --> [*]
```

A card that was turned down can be opened again while another card holds the order. Feedback goes out only when an answer can’t change anymore, and it holds the time of the answer. “Turned down” is `overridden` in the standard. That word is about the card: the person [dismissed it, with or without a reason](https://cds-hooks.hl7.org/#overridden-guidance). It doesn’t say that the order was signed, so it’s also sent when the order was changed or taken back after that. A card that only tells something has no answer. A card that is ignored stays “shown” until the order is signed. The standard calls such a card “ignored” and sends no feedback for it. So the screens count it, not the service. The last line of each card follows the order: signed, taken back, or still open. When the order is left, its cards go with it.

## Where it runs

```mermaid
flowchart TB
  %% view: deployment
  accTitle: Where each part runs in the demo, in the checks and in a real version
  accDescr: Online, simulator and request handler run in one browser tab from GitHub Pages. In the checks the handler runs in Node and is reached over HTTP. A real version, not built, puts the service behind HTTPS and a hospital record system in front.
  subgraph demo [Online demo, one browser tab]
    direction TB
    a[Simulator] -->|function call| b[Request handler]
  end
  subgraph checks [Checks on GitHub]
    direction TB
    c[Tests and simulator] -->|HTTP| d[Node server]
  end
  subgraph real [A real version, not built]
    direction TB
    e([Hospital record system]) -->|HTTPS, signed| f[Service on a server]
  end
```

| Part | Online demo | Checks on GitHub | A real version (not built) |
|---|---|---|---|
| Record system | Simulator, GitHub Pages | Simulator and tests | The hospital’s |
| Service | In the same tab | Node 24, over HTTP | A server with watching and a second copy |
| Sender’s key | Made new in the tab | Made new for each run | Published by the record system |
| Log | On the page, to look at | Read by the tests | A log service with rules for deletion |

## If it had to grow

| Pressure | First change |
|---|---|
| A rule needs more records | Ask for them in `prefetch`. Only if that isn’t enough, a new decision about calling the record server |
| Many rules | An owner, a source and an end date for each. A limit on cards for one order |
| Two copies of the service, or a restart in the middle of a day | The list of used `jti` numbers has to be shared and kept |
| An AI that writes cards | A new design, starting with test cases and a pass mark. Not a new rule file |
