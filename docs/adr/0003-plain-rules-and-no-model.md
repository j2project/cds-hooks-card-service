# 0003: Plain rules and no AI model

- Status: Accepted
- Date: 2026-12-31
- Decided by: Julian Gutierrez

## Situation
Other repos in this series are about AI. This one is about the moment when advice arrives. People will ask why there is no model in it.

## Options
| Option | What it gives | What it costs |
|---|---|---|
| Three rules in plain code | The same answer each time, a reason that can be read, milliseconds | They find only what somebody thought of |
| A model that writes the cards | Could notice more | Too slow for half a second, a different answer each time, and it needs its own test cases and pass mark |
| Rules decide, a model writes the text | Friendlier words | A sentence about a medicine that nobody has read before |

## Decision
Plain rules. A clinician who asks “why do I see this?” gets the rule, not a guess about a model.

## What follows
Each rule is one file with its condition, card, source and reasons for no. A person who doesn’t program can read it with a little help.

## When to look again
When there is a question that rules can’t answer, and somebody who can say what a right answer looks like.
