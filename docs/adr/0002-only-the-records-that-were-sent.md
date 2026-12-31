# 0002: The service uses only the records that were sent along

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
The standard gives a service two ways to get records: they come with the request, or the service fetches them with an address and a pass from the request.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| Only what was sent along | Fast, and no address from outside is ever called | A record system that sends less gets a 412 from the rule that needs more |
| Fetch what is missing | Works with more systems | Slower than half a second on a bad day. The service has to hold a pass, and it calls addresses it was given |
| Both | Most complete | Both sets of problems, and twice the tests |

## Decision
Only what was sent along. The three rules need the draft order, active medicines, allergies and one kind of result, and all of it fits.

## What follows
- 412 is a normal answer, and the clinician sees “Advice wasn’t available”.
- A new rule has to say which records it needs before it’s written.

## When to look again
When a real record system can’t send one of the four.
