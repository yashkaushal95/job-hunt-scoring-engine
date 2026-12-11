# job-hunt-scoring-engine

An explainable, config-driven job search you run on your own machine. It routes each posting to **apply today**, **review**, **monitor** or **ignore**, scores it out of 100, checks pay and work permits, plans the next step for every application, and drafts outreach within each channel's limits. Every result says why, and nothing is sent for you.

Nothing about one person's search is built into the code. The roles you want, the words that signal them, your sectors, companies, funding stages, locations, languages, years of experience, pay and permits all live in files you edit. Three example personas show the range: climate strategy in Delhi, product in Berlin, and backend engineering in fintech in Bengaluru.

Scoring runs locally, with no network or model calls; the optional connectors read public job boards. The method behind it ran a real job search across India and Europe, and this repository is a cleaned, generalised copy of its rules. Companies, people and postings here are fictional. [The playbook](docs/playbook.md) explains the method in plain words; you can use it without the code.

## Quick start

Requires Node.js 20 or later.

```bash
npm install
npm run demo               # 40 fictional postings for the Delhi persona, with contacts and your own calls
npm run demo:berlin        # the same postings for a Berlin persona
npm run demo:engineering   # a backend engineer in fintech: a different search, different sectors and stages
npm run demo:pay           # the pay and permit checks
npm run explain -- --profile profiles/delhi-strategy.json --job j09 --contacts examples/contacts.json --calls examples/calls.json
npm run pipeline           # today's plan from an example tracker
npm run outreach -- --template referral_ask --row r01
npm run watch              # funded companies worth approaching before a role is posted
npm run deals              # the same pattern applied to deal screening
npm run eval               # agreement with hand labels (see Evaluation)
npm test
```

## What it does

| Step | What happens | Where you change it |
| --- | --- | --- |
| Route | Your search definition names each job's function and track; your profile sets what you want; fit rules route the posting | `searches/`, your profile |
| Score | A 100-point opportunity score ranks postings within each route | `config/opportunity.json` |
| Gate | A company type or stage you rule out, or stated pay below your walk-away, routes a role to ignore; pay below a permit floor moves a role abroad to monitor | your profile |
| Plan | Each tracker row gets its next step and date; today's plan stays within daily caps | `config/pipeline.json` |
| Draft | Templates fill from your contacts, the tracker and your profile; a checker flags problems | `config/outreach.json` |
| Watch | Funded companies with no posted role are scored for a direct approach, using your profile's sectors, places, roles and exclusions | `config/company-watch.json` |

## Define your own search

The example files are starting points. Most people copy one of each and edit.

**1. A search definition** (`searches/climate-strategy.json` or `searches/software-engineering.json`). This is the vocabulary of your field:

- `functions.rules`: ordered title rules that name a job's function, for example `backend_engineering` from "software engineer" or "platform engineer". The first rule that matches wins.
- `functions.roles`: what each function means for you: `target`, `adjacent`, `monitor` (never above monitor) or `ignore`. An engineer sets engineering functions to `target` and strategy roles to `ignore`; a strategist does the reverse.
- `tracks.rules`: clusters of role and domain you care about, matched on the title, the text, the company type or the function's role, for example "Payments and fintech".
- `seniority`: title words that signal a senior or junior role when a posting states no years.
- `keywords`: words worth flagging in a posting.

**2. A profile** (`profiles/*.json`). This is you:

- `search`: the path to your search definition, and `target_tracks` and `primary_tracks` from its tracks.
- `experience.years`: your years of relevant experience. A posting's stated years are read against it. "6 to 9 years" is on target for someone with 7, a stretch for 5 and too senior for 3.
- Functions, first- and second-choice sectors, sectors you rule out, locations, languages, and the titles you count as too junior or too senior.
- Companies: the `target_company_types` you want, `preferred_stages` and `avoid_stages` (for example `"series b"`, `"growth"`, `"seed"`), and `avoid_company_types`.
- `immigration_rules`, `pay`, `permits`, and an `outreach` section with your blurb and one proof point.
- Optionally `opportunity_config`: a different weighting of the 100 points.

A profile that targets a track its search does not define, or a search that leaves a function without a role, fails at load with a message saying what to fix.

**3. Your sources** (`data/sources.json` shows the shape). These are the companies you track: their type, sector, stage, priority, and optionally headquarters and hiring setup. Specific companies you want get `"priority": "High"`.

**4. The rest:** a contacts file (`examples/contacts.json`), your own 0-to-10 calls on postings (`examples/calls.json`), and your tracker (`examples/tracker.csv`). The watch list reads your profile, so it needs no changes.

```bash
npx tsx src/cli.ts queue --profile profiles/you.json --jobs data/live.json --sources data/my-sources.json --contacts my-contacts.json
```

## Routing and the opportunity score

Excerpt of `npm run demo`:

```text
APPLY TODAY (16)
   94 high    j01  Strategy and BizOps Associate | Terrapulse Analytics | New Delhi, India
               + Track fit: Climate Startup Strategy / BizOps; Target function fit; warm path: Kabir Mehta (former colleague)
   92 high    j09  Consultant, Climate Strategy | Northwind Advisory | New Delhi, India · foreign employer
               + Track fit: Climate Strategy / Consulting; Target function fit; warm path: Nandini Rao (alum)
  ...
```

The route comes from fit rules. Hard stops come first: a function your search ignores or your profile excludes, a hard local-language requirement, an internship or executive title, a role far below or above your experience, or a work-permit blocker. Score thresholds come after. The number is the opportunity score, which ranks postings within a route. A high score under monitor or ignore means the rules, or a gate, stopped a role your rubric likes: open it with `explain`.

The same postings route differently under a different search. For the engineer, the one backend role among the 40 climate postings is the only one to reach apply today. On the engineering postings:

```text
APPLY TODAY (2)
   85 high    e01  Backend Engineer, Payments | Paysurf | Bengaluru, India
   85 high    e02  Senior Software Engineer, Ledger | Ledgerline Payments | Bengaluru, India
REVIEW TODAY (1)
   83 high    e03  Data Engineer, Credit Platform | Kreditcove | Bengaluru, India
...
IGNORE (1)
   78 gated   e06  Backend Engineer, APIs | Northstack | Pune, India
               - company_stage_excluded, low_track_fit, outside_target_track
```

The opportunity score splits 100 points. Its default weights:

| Component | Home market | Foreign company, role at home | Role abroad |
| --- | --- | --- | --- |
| Function | 25 | 20 | 25 |
| Seniority | 15 | 10 | 15 |
| Sector (first and second choice) | 15 | 15 | 15 |
| Your call (0 to 10, set by you) | 15 | 10 | 15 |
| Location | 10 | 10 | 10, scored by the permit route |
| Bridge to a later move | | 15 | |
| Warm path (from your contacts) | 10 | 10 | 10 |
| Freshness | 10 | 10 | 10 |

`config/opportunity-with-company.json` adds 10 points for company stage and type against your preferences, taken from your call and freshness; the engineering persona uses it. Weights are yours to change, as long as each column adds up to 100.

`explain` shows every component and why:

```text
j09  Consultant, Climate Strategy | Northwind Advisory | New Delhi, India
Route: apply today (fit rules score 100)
Opportunity: 92 of 100, high · Foreign company, role in your home market
  Function                   20 of 20  preferred function for this profile
  Seniority                  10 of 10  target seniority
  Sector                     15 of 15  first-choice sector (climate, decarbonisation)
  Your call                   7 of 10  your call: 7 of 10
  Location                   10 of 10  preferred location
  Bridge to a later move     15 of 15  United Kingdom headquarters, local entity, works with headquarters
  Warm path                   5 of 10  Nandini Rao (alum)
  Freshness                  10 of 10  posted 4 days ago
Pay: Pay not stated: ask for the band before you give a number.
```

The bridge component is for people building a path abroad from home. A role on a foreign company's own local entity, at a company headquartered where you may move later, counts for more than a contractor or employer-of-record role.

## Pay and work permits

Set your walk-away and target in the profile, and a rule for each country you would move to:

```json
"pay": { "currency": "INR", "period": "year", "walk_away": 2000000, "target": 2800000 },
"permits": [
  { "name": "Netherlands", "match": ["netherlands", "amsterdam"], "route": "highly skilled migrant permit",
    "salary_floor": 5000, "currency": "EUR", "period": "month", "sponsor_list_required": true, "verified_on": "YYYY-MM-DD" }
]
```

The checks use the top of a stated range and never convert currencies. Most postings state no pay, so most results read "ask for the band before you give a number". Floors without a `verified_on` date, or checked more than a year ago, are flagged. **The floors in the example profiles are example values, not current thresholds.** Look yours up on the official site. Permit rules record your own reading of the rules; they are not legal advice.

Excerpt of `npm run demo:pay`:

```text
MONITOR (2)
  ...
   69 gated   p04  Associate, Climate Finance | Tidewater Impact Capital | Amsterdam, Netherlands · abroad
               - salary_below_permit_floor, sponsorship_uncertain
IGNORE (1)
   74 gated   p02  Strategy Associate | Ledgerline Payments | Bengaluru, India
               - pay_below_walk_away, low_track_fit, outside_target_track
```

## The pipeline

Keep your applications in a CSV (see `examples/tracker.csv` for the columns). `pipeline` proposes each row's next step from the playbook:

- **Lead:** a 48-hour referral hunt. Ask someone who knows your work for a referral; anyone else, ask for their view. Apply when the 48 hours are up, contact or not.
- **Referral in:** apply with the email the referral used, and ask nobody else for this role.
- **Applied:** a note to the hiring manager the next day, then up to two follow-ups a week apart that each add something, then dormant.
- **Watch:** ask a contact how the team hires, or find one first.

Today's plan works on the highest score first, within daily caps (10 applications, 5 new messages, 5 follow-ups by default), with at most one new message per company a day. If more than 15 rows are overdue, it asks you to sort the tracker out first.

```text
TODAY
  Applications (2 of 10)
    r02  Northwind Advisory, Consultant, Climate Strategy · score 81
         Apply. If a referral came through, apply with the email it used; if not, apply directly and tell your contact.  [48 hours passed]
  New outreach (3 of 5)
    r01  Terrapulse Analytics, Strategy and BizOps Associate · score 84
         Ask Kabir Mehta (former colleague) for a referral or an introduction, with a two-line note they can forward. Apply after 48 hours either way.  [48-hour referral hunt]
...
HELD FOR ANOTHER DAY
    r12  Terrapulse Analytics, Product Strategy Manager · score 68 · one new message per company a day; Terrapulse Analytics already has one
```

`--out <file>` writes a copy of the tracker with the proposed next steps and dates; your own file is never changed.

## Outreach

```bash
npm run outreach -- --list
npm run outreach -- --template hiring_manager_note --row r05 --set "new_point=I modelled blended finance for rooftop solar loans"
npm run check -- --channel linkedin_note --first-note --text "Hi Priya, could I pick your brain?"
```

Templates fill from the contact (first name and what you share), the tracker row (company, role, link) and the `outreach` section of your profile (your blurb and one proof point). The checker treats an unfilled placeholder or a message over the channel's limit as an error. It warns on lines that could go to anyone ("pick your brain", "any opportunity") and on a job, referral or CV ask in a first note. Channel limits are settings: check your own account's limits.

## Watch list

Companies that have just raised money hire before they post. `watch` scores them out of 100: hiring momentum 25, ability to pay 15, technology at the core 15, sector 10, funding freshness 10, location 10, a relevant role already posted 10, warm path 5. Sectors, places, roles and the sectors and stages you rule out come from your profile, so the same rubric works for any search. Companies at 55 or more go on the watch list with a suggested first step.

```bash
npm run watch -- --profile profiles/bengaluru-engineering.json
```

## Evaluation

`npm run eval` compares the engine's routes with one reviewer's labels in `eval/labels.csv` and writes [`eval/results.md`](eval/results.md). It reports exact agreement across the four labels, shortlist agreement (apply or review, against monitor or ignore), Cohen's kappa, a confusion matrix, every disagreement with the engine's reasons and the reviewer's note, the mean opportunity score for each label, and the time per scoring pass.

The reviewer labelled the 40 postings for the Delhi persona without seeing the engine's output.

| Run | Exact agreement | Shortlist agreement | Cohen's kappa |
| --- | --- | --- | --- |
| First build, labels collected blind | 35% | 63% | 0.14 |
| After generalising, with the labels already seen | 50% | 68% | 0.31 |

Between the two runs, experience began to be read against the persona's own years (seven) instead of fixed bands, and roles far below that level stopped reaching apply today. Six postings moved into agreement and none moved out. The second run came after the labels were seen, so treat it as optimistic.

What the remaining disagreements show:

- **The engine is stricter than the reviewer.** It shortlists 18 of the 21 postings the reviewer would apply to, but sends most postings the reviewer marked "review" to monitor.
- **In places the reviewer relaxed the persona's written rules:** an internship worth it for access, a US onsite role, a head-of role and a sales role. The engine follows the profile as written.
- **Real gaps in the climate search's vocabulary.** "Senior Manager, Sustainability Practice" matches no function rule. Payments strategy sits outside the persona's climate tracks, which is the persona's choice but not the reviewer's.
- **The ranking agrees in order.** The mean opportunity score falls from 74 for postings labelled apply to 59 for review and 51 for ignore.

A scoring pass over the 40 postings takes about 20 ms, with no network or model calls. The postings were written for this demo, so treat these figures as a sanity check, not a benchmark.

## Deal-screening demo

`src/rubric.ts` is a small, generic version of the same pattern: weighted signals, hard gates and plain-language reasons, read from a config file. The watch list uses it, and so does this demo. `deals/climate-seed-thesis.json` describes a seed-stage climate fund investing in India and Southeast Asia, and `deals/startups.json` holds 16 fictional companies.

```text
ADVANCE (7)
  100  Feederline
         +25 Thesis sector (grid)
         +15 Software- or data-led (software)
  ...
PASS (6)
   80  Brightbarn
         gate: Headquartered in India or Southeast Asia: not found
```

A high score does not override a gate: Brightbarn fits the sector but sits outside the fund's geography. This is a demo of the pattern, not a screening tool in use.

## Pulling live postings

Connectors read public boards on Greenhouse, Lever, Ashby, Teamtailor and Personio:

```bash
npm run fetch -- --provider greenhouse --board <board-slug> --name "<Company>" --out data/live.json
```

Add a matching entry for each company to your sources file before scoring.

## Known limitations

- Function and track rules match phrases, so they only know the words you give them. The bundled searches cover climate strategy and backend engineering; another field needs its own lists. Some rules still match parts of words: "Platform" in an engineering title reads as an investment signal in the climate search (posting j04).
- Language detection covers English plus local-language requirements in German, French, Dutch, Polish, Spanish, Portuguese and Italian.
- Pre-sales roles with "consultant" in the title read as consulting in the climate search (j39).
- A posting older than 60 days loses points but can still reach apply today (j36).
- The opportunity score's weights are starting defaults from one search, not fitted to data.
- Pay and permit checks run only when a posting states pay, and most do not.
- Your call sits at the midpoint until you set it.

## Changes from the original

Version 2 carries the rules the original search added after its first version, and takes everything specific to that search out of the code:

- Search definitions: functions, their roles, tracks and seniority words in editable files, with two examples.
- Experience read against your own years, and roles far below your level kept out of apply today.
- Company stage and type preferences, as a gate and an optional score component.
- The 100-point opportunity score, with variants for roles abroad and for foreign companies hiring at home.
- Pay and permit gates, with flags for floors that need checking.
- Contacts and warm paths.
- The pipeline planner: next steps by stage, the 48-hour referral hunt, one referrer per role, the follow-up cadence, daily caps and the reconcile rule.
- Outreach templates and a message checker.
- A funded-company watch list that follows your profile.
- The playbook, and a third example persona in a different field.

Version 1 changes, kept:

- Branches written for one person's profile now read profile fields: primary tracks, pedigree signals, seniority titles and immigration country rules.
- Countries and seniority titles match whole words. Before, "Australia" read as the US and "Partnerships Lead" as a partner-level role.
- A remote role tied to another country is no longer treated as remote from home.
- A function the profile excludes now routes to ignore.
- "Founder's office" and "chief of staff" titles count as strategy roles; "engagement manager" and "programme manager" titles are recognised.
- Freshness uses an explicit reference date, so runs are reproducible.

## Project layout

| Path | Contents |
| --- | --- |
| `searches/` | Search definitions: functions and their roles, tracks, seniority words |
| `profiles/` | Example personas |
| `config/` | Opportunity score, pipeline, outreach and watch-list settings |
| `src/scoring.ts`, `src/search.ts` | Fit classifiers and routing; reading search definitions |
| `src/opportunity.ts` | The 100-point opportunity score |
| `src/money.ts`, `src/assess.ts` | Pay and permit checks; fit rules, gates and score for one posting |
| `src/queue.ts` | Scores a batch and groups it by route |
| `src/contacts.ts`, `src/pipeline.ts`, `src/outreach.ts` | Warm paths; tracker, next steps and today's plan; templates and the message checker |
| `src/watch.ts`, `src/rubric.ts` | Watch list and the generic rubric scorer |
| `src/evaluate.ts`, `src/connectors.ts`, `src/profile.ts`, `src/cli.ts` | Evaluation, job-board connectors, profile loading, command line |
| `examples/`, `data/`, `deals/`, `eval/` | Contacts, tracker and calls; fictional postings and companies; deal demo; labels and results |
| `docs/playbook.md` | The method in plain words |
| `test/` | Unit tests (`npm test`) |

## Licence

MIT. See `LICENSE`.
