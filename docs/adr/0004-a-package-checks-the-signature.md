# 0004: A maintained package checks the signature

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
The standard wants each request to carry a signed token. Checks like this are a well-known place for mistakes that nobody sees.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| `jose` | Runs in Node and in browsers, knows ES384 and RS384, one job | One more package to update |
| Our own code on the browser’s crypto functions | No package | About 100 lines where one wrong comparison opens the door |
| No check in a demo | Less work | The part that people in this field look at first would be missing |

## Decision
`jose`. The service uses it in one file, the sender check. The simulator, the tests and `npm run serve` use it to make keys and to sign. The check gets a fixed list of allowed algorithms, never the one that the token itself asks for.

## What follows
The tests try each way to be wrong: another algorithm, another receiver, an end time in the past, no signature, a signature from a stranger, the same number twice, and a signature that says where to fetch its own key.

## When to look again
When the package has had no update for a year.
