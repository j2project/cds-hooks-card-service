# 0001: Online, the service runs inside the page

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
The demo is hosted on GitHub Pages, which runs no server code. A service without an address can’t be shown. Julian Gutierrez decided on December 31, 2026 that the demo stays on GitHub Pages with a simulator, and that the server runs locally and in the checks. How the simulator reaches the rules is described here.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| The same request handler, called inside the page | The real rules and answers, free, for any visitor | No network to see. The two sides aren’t really apart |
| A second, simplified copy for the demo | Easy | The demo would show something that isn’t the service |
| A small host for the service | The real thing | An account, and something open to the world that has to be looked after |

## Decision
One request handler, written as a function from `Request` to `Response`. Node and browsers both know these two types, so it runs in both without a change.

## What follows
- The page says that the service runs in the visitor’s own tab.
- The checks run it over real HTTP, because only that proves the answer codes and headers.
- `service/` can use only what Node and browsers share. The one exception is `service/node.ts`, which the page never loads.

## When to look again
When the handler needs something that only one of the two has.
