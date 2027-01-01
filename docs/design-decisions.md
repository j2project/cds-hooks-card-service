# Design decisions: CDS Hooks Card Service

Choices about the screens of version 0.1.0, December 31, 2026. No clinician has clicked through them yet, and they can change when somebody does. Choices about how it’s built are in the [decision records](adr/README.md).

| # | Decision | Turned down | Why | What it gives up |
|---|---|---|---|---|
| 1 | The card stands beside the order | A window over the page | The clinician has to see the order to judge the card | On a phone it stands below. The page then moves just far enough to show it |
| 2 | “Keep my order” and “Take it back” have the same size | One large button | The card is advice. The clinician decides | No nudge toward the safer click |
| 3 | Turning a card down takes “Keep my order” and one tap on a reason. When no other card waits, that tap also signs the order | A text field, and a third tap to sign | People type “.” into a required field. A reason without a signature would be half an answer | Reasons nobody thought of end up under “Something else”. A wrong tap signs, so the line above the reasons says it |
| 4 | A critical card has a sign, a word and a color, but no lock | Blocking the signature | A lock on a wrong rule can hurt somebody too | A critical card can be ignored |
| 5 | When advice wasn’t available, a quiet line says so | Silence | Silence would look like “checked, all fine” | One more line in a busy screen |
| 6 | Next to the simulator, a strip shows what was sent and what came back | Only the clinician’s screen | Half the visitors are engineers | The screen looks more technical. The strip starts closed |
| 7 | The count of cards for 100 orders is on the first page | Under “Statistics” | It’s the number that decides whether people still read cards | Somebody may take it for a number from a real clinic, so “made-up orders” stands beside it |
| 8 | The first press of “Sign” asks for advice. Without any, the order is signed at once | A separate button “Check” | Nobody presses a second button on a busy day | The same button means two things, so its name changes to “Sign now” |
| 9 | “Take it back” can be undone until the clinician goes on. The service hears about it only then | Telling the service at once | The standard has no way to take feedback back | The number arrives a little later |
| 10 | When a check met something it can’t compare, the card names it and asks the clinician to look | Leaving it out | Silence would look like “checked, all fine” | More cards. About half of all cards in the count are of this kind |
| 11 | A press doesn’t sign when it began less than half a second after something new appeared beside the order. The same goes for a reason that would sign, and for “Take it back”. The button looks the same all the time and keeps the focus | A gray button, or a second question | A second press of Enter signed past a critical card before anybody could have seen it. A gray button would look like a lock | Somebody very quick has to press once more, and nothing on the screen says why |
| 12 | A card says what stands in the record: “An allergy record names amoxicillin” | “An allergy to amoxicillin” | The record can be about a combination, or about an intolerance. The shorter sentence claims more than anybody wrote down | Drier sentences, and a longer card when two tests can’t be put in order |
