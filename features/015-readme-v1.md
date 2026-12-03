# 015: README for version 1

**Status:** In progress

## Goal

Someone who has never seen the project, such as a recruiter or an interviewer, opens the repository and within **2 minutes** understands four things: the problem, what the system does, the live demo with a GIF, and the numbers. The README also says why each choice was made and where it stops, without overselling it.

## Scope

`README.md` is rewritten in this order:

1. **Opening:** one sentence on the problem, then the live links (Vercel app, Swagger on Railway), then the **demo GIF**.
2. **The problem:** the current section, kept short. Its time figures change from 5–10 min per invoice to **~15 min**, so the "per day" and "per month" rows are recalculated.
3. **What it does:** the flow, from order to draft to human approval to signed XML and DANFE, plus the C4 diagram.
4. **Decisions:** one sentence each, tied to the rice mill's problem, with links to the ADRs:
   - NestJS and Prisma;
   - the approval transaction with `UPDATE … WHERE balance >= quantity`;
   - the simulated issuer ([ADR 002](../docs/adr/002-simulated-issuer.md));
   - xmllint-wasm for XSD validation;
   - human approval ([ADR 003](../docs/adr/003-human-approval.md));
   - asking instead of guessing ([ADR 005](../docs/adr/005-ambiguous-customer-ask-dont-guess.md)).
5. **Numbers:**
   - eval accuracy per field (the current table);
   - time per invoice before (estimated) and after (measured);
   - LLM cost per order;
   - which tests cover the stock rule.
6. **How to run:** Docker Compose, `prisma generate`, `migrate`, `seed`, the test certificate, `start:dev`, the web app, and the tests.
7. **Where AI helped and what I corrected:** at least 3 real cases from this project.
8. **Limits:** what it does not do.
9. **Stack** and **Repository layout**, kept and updated. The layout still says "added in later steps".
10. **Status:** version 1 complete. The link to `roadmap.md` goes away, and so does the file.

Also:

- `docs/demo.gif`: about 20–40 seconds of the flow on the live app.
  1. Paste an order.
  2. The draft appears next to the original text.
  3. Open the preview.
  4. Approve.
  5. Open the DANFE.

## Engineering rules

- **Exact wording about NF-e.** The system **generates, signs and validates the NF-e XML against the official schema and simulates the authorization**. It never says "issues NF-e at SEFAZ".
- **Every choice has a reason.** No technology appears without one sentence on why, tied to the problem.
- **Honest numbers.**
  - Each number says where it came from: measured, estimated or eval.
  - "After" times are measured on the live app, not guessed.
  - The eval keeps its "small sample" warning.
- **Real AI cases only.** The "Where AI helped" section lists only things that happened in this project, each with the symptom, the cause and the fix.
- **GIF size:** under ~5 MB, so GitHub renders it inline.

## Non-goals

- New features or code changes.
- Translating the README. It stays in English.
- A full fiscal rules reference.

These are done outside the repository, and are not tracked here:

- The LinkedIn post.
- Rehearsing the 2-minute pitch.

## Contract

**Candidate cases for "Where AI helped and what I corrected".** You pick 3 or more:

| Case | Symptom → fix |
|---|---|
| ICMS totals | The NF-e library didn't sum ICMS into the totals, so we sum them ourselves before building the XML |
| `.nullable()`, never `.optional()` | Strict structured output requires every key to be present, so every field of the AI schema is required and nullable |
| `system` deprecated in AI SDK 7 | The AI suggested `system:`; AI SDK 7 uses `instructions:` |
| Ambiguous customer | The eval showed "Zé" being assigned to "Zé Carlos"; the prompt now asks instead of guessing (ADR 005) |
| PDF in Supertest | `res.text` is undefined for binary responses; the test reads `res.body` as a Buffer |
| DANFE watermark | The suggested overlay never reached the PDF, because the library flushes pages first; the preview mark went into the protocol field instead |
| Dark-mode CSS | The generated `globals.css` made the text light on a light background; the dark block was removed |
| CORS in production | A trailing slash in `WEB_ORIGIN` blocked every request from the Vercel app |

**Numbers to collect before writing:**

| Number | How |
|---|---|
| Time per invoice | **Before: ~15 min** in the company's current process (estimated by the billing clerk). **After: ~2 min** on the live app, from pasting the order to opening the DANFE (measured). At 20 invoices/day: ~5 h/day → ~40 min/day, ≈ 95 hours saved per month (22 working days) |
| LLM cost per order | **Under US$ 0.001** per order (OpenRouter → Activity, `openai/gpt-4.1-mini`) |
| Tests on the stock rule | BR-11, BR-12 (two approvals at once), BR-13, BR-9 (drafts never touch stock) |

**GIF on Linux:**

1. Record with GNOME's recorder (`Ctrl+Shift+Alt+R`, or the Screenshot UI), which produces a `.webm`.
2. Convert it:
   ```bash
   ffmpeg -i demo.webm -vf "fps=10,scale=960:-1" -loop 0 docs/demo.gif
   ```

`ffmpeg` is not installed yet: `sudo apt install ffmpeg`.

## Acceptance criteria

All manual:

- [ ] Opened in a private window, the README shows the problem, the live link, the GIF and the numbers without scrolling past the first screens.
- [ ] Every decision in "Decisions" has a one-sentence reason and, where one exists, a link to its ADR.
- [ ] "Numbers" has the eval, the before and after time (with its source), the cost per order and the stock-rule tests.
- [ ] "How to run" works from a clean clone. Following it from scratch brings up the API, the web app and the tests.
- [ ] "Where AI helped" has at least 3 real cases.
- [ ] "Limits" says it doesn't transmit to SEFAZ without the company's certificate and that the tax rules are examples.
- [ ] No sentence says the system issues NF-e at SEFAZ.
- [ ] `docs/demo.gif` renders on GitHub.

## Notes

- `roadmap.md` is removed: it described an older plan, not what was built. The README's Status section and the specs in `features/` say what version 1 is.
- The README links to the live app. With Neon asleep, the first load is slow, and the README already says so.
