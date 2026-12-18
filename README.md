# Use Case Lab

A static proof of concept: one banking use case, blocking a lost or stolen card, built end to end on a simulated conversational AI platform. The bank (Musterbank), the customer (Max Mustermann) and all data are fictional. Nothing calls a real API or LLM.

Live site: https://ved1211.github.io/use-case-lab/

## What is on the page

| Section | What it shows |
|---|---|
| Live demo | A working assistant (DE/EN) with an inspector: intent and confidence, dialogue state, slots and every mock API call with request, response and cURL. |
| Requirements | User story, six acceptance criteria, the platform design for each, and the tests that prove it. |
| Boards and APIs | Mock sprint board (drag or arrow keys), API catalogue with live "Try it", and a wiki page. |
| Workflow | A low-code style pipeline that really runs the test suite and branches on the result. |
| Tests | 32 tests running in the browser against the same engine. 30 pass, 2 are documented known gaps. |
| Tickets | Two support tickets: report, reproduce in the demo, root cause with diff, fix, regression tests. |
| Docs | A how-to guide, five rules for banking assistants and a glossary. |

## Run locally

No build step. Serve the folder with any static server:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Run the tests headless

```bash
node scripts/run-tests.mjs
```

It prints one line per test and a summary: `32 tests: 30 passed, 2 known gaps, 0 failed`. The exit code is non-zero only when a test that is not a known gap fails.

## Files

```
index.html          page
css/styles.css      design tokens and layout
js/engine.js        intent detection and dialogue state machine (pure, runs in Node too)
js/mockApi.js       in-browser fake bank API with latency and error injection
js/runner.js        test runner shared by the browser and Node
js/robot.js         three.js assistant robot, reacts to scroll and chat events
js/drawer.js        shared drawer for all detail views
js/main.js          chrome, intro typing (real engine output), Inside strip
js/demo.js          chat UI and inspector
js/tests.js         test counter and full test table
js/handover.js      live handover summary
js/analytics.js     Google Analytics 4, loaded only after consent
js/trace.js         requirement traceability
js/board.js         sprint board, API catalogue, wiki
js/workflow.js      automation pipeline
js/tickets.js       support tickets
data/*.json         intents, bot copy, tests, tickets, board
scripts/run-tests.mjs
```

## Optional screen recording

To show a recording under the workflow, add `assets/recording.mp4` and set `"recording": "assets/recording.mp4"` in `assets/manifest.json`.
