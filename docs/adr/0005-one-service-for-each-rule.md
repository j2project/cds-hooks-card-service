# 0005: One service for each rule

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
A CDS Hooks server can put all its rules behind one service for each hook, or give each rule a service of its own. The standard allows both: a record system may ask several services for the same hook.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| One service for each rule | A missing entry stops only the rule that needs it. Feedback goes to the rule’s own address, so it can be counted. A hospital can switch off one rule | Two requests at `order-sign`, and two signatures |
| One service for each hook | One request | If allergies are missing, the check for the same medicine is lost too. Feedback names a card, and the service would have to remember which rule made it |
| One service, with a list of what couldn’t be checked in the answer | One request, and still honest | The standard has no place for such a list, so another client wouldn’t show it |

## Decision
One service for each rule. The service keeps nothing about cards it has sent, and the address of the feedback says which rule was turned down.

## What follows
- The simulator asks both `order-sign` services at once, and each has the same half second.
- “Receiver” in a signature is the address of the one service that was called.

## When to look again
When there are more than about five rules for one hook.
