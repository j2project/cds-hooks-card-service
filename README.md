<img src="public/favicon.svg" width="56" alt="">

# CDS Hooks Card Service

[![Check and publish](https://github.com/j2project/cds-hooks-card-service/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/j2project/cds-hooks-card-service/actions/workflows/check.yml)

A clinician signs an order, and a small service may have one thing to say about it. The order waits half a second at most, and then it can be signed with or without advice.

**[Try it](https://j2project.github.io/cds-hooks-card-service/)** · [Technical specification](docs/technical-specification.md) · [Architecture](docs/architecture.md) · [Threat model](docs/threat-model.md) · [Design decisions](docs/design-decisions.md) · [Release notes](docs/releases/0.1.0.md)

![A made-up health record. Beside a new order for metformin stands a card: metformin is already on the active list. Under it are two buttons of the same size, “Keep my order” and “Take it back”.](docs/images/card-beside-the-order.png)

> Demonstration with made-up data. The rules are examples, not medical guidance. Not for clinical use.

## The problem

It’s 4 pm, and the clinician signs the fortieth order of the day. A window opens over the page. It’s the ninth one today, it doesn’t say where it comes from, and it wants a reason in a text field. So the clinician types “.” and clicks it away, as they did with the other eight.

Advice in a health record comes too late, too often, or without a reason. People learn to click it away, and one day they click away the one that mattered.

## What I designed

![An order is being signed. Half a second later there is either one card with a reason and two equal answers, or nothing at all.](docs/images/architecture.svg)

When a chart opens and when an order is signed, the record system asks three small services, one for each rule. The answer is a card beside the order, or nothing. The card says why it’s there. Keeping the order takes one tap on a reason, taking it back can be undone, and both buttons have the same weight. Nothing ever stops the signature, not even a critical card. Only a press in the first half second after a card appears doesn’t count, because nobody could have seen the card by then.

It says what it doesn’t know. When a check didn’t answer in time, a quiet line names it. When a medicine has no code the service knows, the card says “Not checked” instead of staying silent, because silence would look like “all fine”.

And it shows its own price: how many cards people get for 100 orders, and how often they turn a rule down.

![The same order while the service is slow. A quiet line says that advice wasn’t available, names both checks, and the order can be signed.](docs/images/no-advice-in-time.png)

## See it in two minutes

1. Press **Sign**. A card says that metformin is already on the list. Choose **Keep my order** and tap a reason, or choose **Take it back** and then **Undo**.
2. Open the chart of **Tomas R.** and sign. The card is critical, and **Sign now** still works.
3. Open the chart of **Walter B.** and sign. The allergy on file has no code the service knows, so the card says that it wasn’t checked.
4. Under the record, choose **Slow** and sign again. After half a second the order goes on without advice. Wait a moment, and the card comes and is marked “Late”.
5. Open **What was sent, and what came back** to see the requests, the answers and the log.

## What this shows

| Skill | Where to look |
|---|---|
| Fitting advice into the work | Half a second, beside the order, two equal answers. See [design decisions](docs/design-decisions.md) |
| Being honest about gaps | “Not checked” and “Advice wasn’t available” are designed as carefully as the warning. See `service/rules/` and `src/desk.ts` |
| Working from a health standard | CDS Hooks 2.0.1 with FHIR R4, RxNorm and LOINC. The [specification](docs/technical-specification.md) says which part is where, and what was left out on purpose |
| Trying it with somebody else’s software | The public CDS Hooks test page found, called and showed the service. What came out of it is in [section 7](docs/technical-specification.md#7-what-we-tried-before-anything-else-and-what-we-found) |
| Checking who asks | Signed requests, each one valid once and for one address only. See `service/sender.ts` and the [threat model](docs/threat-model.md) |
| One set of rules, two places | The same handler runs in the page and in Node. `test/boundaries.test.ts` keeps the service apart from the demo |
| Learning from mistakes | [What was wrong while it was built](docs/defects.md), what an AI reviewer found, and the test that would catch it now |

## Run it

You need Node 22 or newer. There’s no account to create and no key to add.

```console
npm ci
npm run dev
```

`npm run serve` starts the service alone on this computer. It makes a key pair, sends itself one signed request and prints the card.

`npm run check` runs everything: formatting, types, lint, unit tests, the build and the browser tests. The browser tests look for WCAG 2.2 AA problems in light and dark, and they check the layout at five widths from 320 to 1440 px. They use the Chrome on your computer.

## Limits

- Everybody in the charts is made up, and so are the orders. “31 cards for 100 orders” says nothing about a real clinic.
- The three rules are examples. No clinician has reviewed them, and nobody from the field has tried the screens.
- The service knows ten products. About half of the cards in the count only say “Not checked”. A real version needs a complete medicine list.
- It compares ingredients. It doesn’t know groups, so an allergy to penicillins gives “Not checked” and no critical card.
- An empty answer means that a rule didn’t apply. It doesn’t mean that an order is safe.
- Plain code finds the matches. No AI model is running.
- Online, the service runs in your own tab. There is no network between the two sides. The tests run it over HTTP.
- Only the light or dark theme is kept. Reloading the page starts everything else again.
- Automated accessibility checks pass, but nobody has gone through it with a screen reader yet.

## Related work

The parts come from [Healthcare AI Components](https://github.com/j2project/healthcare-ai-components). See more at [j2pro.net/portfolio](https://j2pro.net/portfolio/).

## Credits

Designed and directed by Julian Gutierrez, built with AI coding tools, reviewed and tested. MIT license. Fonts: Inter and Space Grotesk, under the SIL Open Font License.
