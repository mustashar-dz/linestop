# Linestop

**Quality control for AI agents.** A factory does not wait for customers to find its bad parts. Linestop checks a sample of what your agent does, knows how many mistakes are normal, and stops the agent when it gets worse.

![Linestop in 22 seconds](media/linestop.gif)

```
$ npx github:mustashar-dz/linestop demo
working  invoice-reader
         defects 2.1% (between 1.1% and 4%), 420 checked of 426, 6 waiting
STOPPED  support-replies
         defects 5.9% (between 4.2% and 8.4%), 489 checked of 489, 0 waiting
         10 defects in one lot of 50: more than chance explains
```

The demo uses invented data. You need Node 20 or newer, and nothing else.

## How it works

1. **Record.** Your agent reports each finished piece of work.
2. **Sample.** A share is drawn at random for a person to check: more of the risky work, less of the rest.
3. **Check.** People say *good* or name the defect, on a page that only their computer can open.
4. **Stop.** After 100 checks Linestop knows what is normal. From then on it stops the agent when the mistakes are more than chance explains.
5. **Restart.** A person writes down the cause and the change. Then the line runs again.

## Put it around your agent

```
npm install github:mustashar-dz/linestop
```

```js
import { Linestop } from 'linestop';
const line = new Linestop();

const answer = await line.guard('support-replies', question,
  q => myAgent(q),             // while the line is open
  q => sendToColleague(q));    // when it is stopped
```

Calling `guard` is what makes a stop real. Linestop cannot stop an agent that does not ask.

The commands below then start with `npx`, for example `npx linestop review`.

Or take the steps one by one: `line.gate(agent)` before the work, `line.record({ agent, input, output, risk })` after it.

**Python, PHP or anything else:** run `linestop review` and use the same address, with the key from `LINESTOP_TOKEN`:

```
curl localhost:4747/v1/gate?agent=support-replies -H "Authorization: Bearer $LINESTOP_TOKEN"
curl localhost:4747/v1/record -H "Authorization: Bearer $LINESTOP_TOKEN" \
  -d '{"agent":"support-replies","input":"...","output":"...","risk":"high"}'
```

**Only want to measure old work?** `linestop import work.jsonl`, then `linestop review`.

![The quality page](preview.png)

## Nothing leaves your computer

There is no account, no telemetry and no call to a model. Everything is in a `.linestop` folder in your project. Email addresses, phone numbers, card numbers, IBANs and common keys are taken out before a text is written. This catches the usual forms, not names or addresses, so treat the folder as confidential. Texts are deleted after 90 days, each time you open the desk, or with `linestop forget --expired`.

## When does it stop?

| | |
| :- | :- |
| **Critical** | a person marks one defect as critical, or a critical automatic check fails |
| **Jump** | a lot of 50 checks has more defects than chance explains (exact test, 0.135%, the classic three-sigma risk) |
| **Drift** | 8 lots in a row are worse than normal |
| **Maximum** | the rate is clearly above the maximum you set, 10% unless you change it |

If the record is damaged, the gate closes too.

## How good is it?

We ran the stop rules on simulated agents, 200 times for each line. Repeat it with `node tests/simulate.mjs 200`.

| Defects go from | Checks until the stop (median) | Stopped within 200 checks |
| :- | -: | -: |
| 2% to 20% | 31 | 100% |
| 5% to 25% | 36 | 99.5% |
| 2% to 10% | 134 | 61% |
| 5% to 15% | 148 | 67% |
| 2% to 6% | 400 | 32% |
| 5% to 10% | 450 | 21% |

A big change is found fast. **A small one takes hundreds of checks.** That is a limit of sampling, not of this tool. Checking more shortens the wait.

It also stops without cause now and then: within 1,000 checks of an agent that never changed, in 1% of the runs at a defect rate of 1%, and in up to 14.5% at 5%.

## For auditors

`linestop report` writes one page for each agent: defect rate with its range, the chart, what goes wrong, every stop with its cause and change, and whether two reviewers agree. It has no text from the agent's work.

Every line of the record carries the hash of the line before it, and `linestop verify` finds a changed one. Someone who can write to the folder could rebuild the whole record, so keep the seal from the report somewhere else and check it with `linestop verify --seal`.

This can serve as evidence of monitoring and corrective action, which management systems such as ISO/IEC 42001 ask for. It does not make you compliant and it is not a certificate.

## Settings

`linestop init` writes `linestop.json`:

| | |
| :- | :- |
| `sample` | share to check by risk: `low` 5%, `normal` 20%, `high` 100% |
| `baseline`, `lot` | checks to learn what is normal (100), checks per point (50) |
| `maxDefectRate` | never acceptable (0.1) |
| `secondReview` | share that a second person checks without knowing it (0.1) |
| `defects` | your own names for what can go wrong |
| `checks` | patterns tested on every answer, for example `{"name": "no guarantee", "mustNotMatch": "guarantee", "critical": true}` |

`linestop help` lists all commands.

## What it does not do

- It does not judge the work itself. A person does, or your own pattern checks. If people check carelessly, the numbers are wrong.
- It learns "normal" from the first 100 checks. If the agent was bad from the start, only the maximum will tell you.
- An answer sent before it was checked has already gone out. Give work that must never go wrong to a person first.
- It is made for one computer or one server and a small team. The names of reviewers are typed, not proven by a login.
- It is a first version: tested on macOS and, by the automatic tests, on Linux. Windows is untested. We know of no company using it yet.

Need logins, several sites or a shared server? That does not exist yet. [Open an issue](https://github.com/mustashar-dz/linestop/issues) and tell us what you need.

## Licence

MIT. Made by [Mustashar](https://mustashar.org).
