# The playbook

The engine encodes a way of running a job search. The code helps, but the method matters more, and you can use it without the code. Each rule below comes with its reason and the place where the engine applies it.

## 1. Channels beat volume

In the search this method came from, the processes that reached interviews came through warm or specialist channels, not cold portal applications. Spend your effort where a person can move your application: people who know your work, people on the team, and people who posted the role.

*In the engine:* warm paths earn points in the opportunity score, and the pipeline starts every lead with a referral hunt.

## 2. Score every role the same way, and keep points for your own call

A fixed rubric stops you chasing whatever arrived last. The default splits 100 points: function 25, seniority 15, sector 15, your own call 15, location 10, warm path 10, freshness 10. Roles abroad score location by the work-permit route. Roles at a foreign company in your home market trade some points for a "bridge" component: a role on the company's own local entity, at a company headquartered where you may move later, builds a path there.

Your own call is 15 points that only you can give: how much you want the role, judged from the posting and what you know. Until you set it, it sits at the midpoint.

*In the engine:* `config/opportunity.json`; set your calls in a calls file.

## 3. Check pay and permits before you spend time

- Set your walk-away and your target before the first call. The walk-away is the least you would accept, worked out from what you need each month; the target is what you ask for.
- Ask for the band before you give a number. Do not anchor on pay from another country or an old figure.
- If you state your last pay, use the figure on your last pay letter, exactly.
- Stated pay below your walk-away: skip the role, however good it looks.
- Roles abroad: check the permit route's salary floor, and whether the employer must be on a sponsor list. Floors change, often each January, so record the date you checked.
- Foreign companies hiring in your home market: prefer roles on the company's own local entity. Contractor and employer-of-record setups often do not count as time with the company for transfer routes. Check the rules for your case: this is a reading of common rules, not legal advice.

*In the engine:* the `pay` and `permits` sections of a profile; pay below your walk-away routes a role to ignore; pay below a permit floor moves a role abroad to monitor; floors without a recent check are flagged.

## 4. Before applying: a 48-hour referral hunt

- Look for one warm contact first and ask them. Apply after 48 hours either way.
- One referrer per role. Two people referring you for the same role looks disorganised.
- Your referrer must submit against the email address you apply with, or the system may not link the two.
- At a small firm, write to one person at a time.
- A referral carries more weight when the referrer also mentions you to the hiring contact directly.

*In the engine:* `pipeline` proposes the ask, then the application after the hunt, and stops proposing referral asks once a referrer is set.

## 5. Sequence: the warm route, then the form, then the hiring manager

Never all at once. After you apply, send the hiring manager or the person who posted the role a short note with one thing your application does not say. No CV in that first message.

*In the engine:* `pipeline` schedules the note the day after you apply; the `hiring_manager_note` template.

## 6. First messages ask for views, not jobs

- Open with what you share: a former team, a school, a talk you heard.
- Give one specific reason for writing and make a small ask: 15 minutes, or their view of the team.
- A referral or a CV comes after a good conversation, or when it is offered.
- Stay within the channel's limit, and avoid lines that could go to anyone ("pick your brain", "any opportunity").
- Senior people, such as founders and chief executives, are best approached once you have work to show.

*In the engine:* the `connection_note` and `views_ask` templates; `check` flags generic lines, job asks in a first note, and messages over the limit.

## 7. Follow-ups add something

Wait about a week. Each follow-up carries something new: an update, an insight, a sharper question. "Just checking in" adds nothing. After two follow-ups without a reply, set the role to dormant or try one new person.

*In the engine:* `follow_up_after_days` and `max_follow_ups` in `config/pipeline.json`.

## 8. Watch funded companies before roles appear

Companies that have just raised money hire before they post. Score them on likely role fit, ability to pay, whether data or AI sits at the core of the product, sector, how recent the round is, location, whether a relevant role is already posted, and whether you know someone there. Approach the best through a founder or a warm contact, asking for views.

*In the engine:* `watch`, with `config/company-watch.json`.

## 9. Keep the tracker honest

- Every application and lead gets a row with a next step and a date.
- When more than 15 rows are overdue, sort the tracker out before starting new work: confirm, re-date or close each one.
- Close a row, or set it to dormant, only on real information, never on a guess.

*In the engine:* `pipeline` lists overdue rows and asks for a reconcile pass past the threshold.

## 10. A person sends every message

The engine drafts and checks; you read and send. Referral goodwill is hard to rebuild, especially in small sectors, so nothing goes out without a person reading it.

## A daily rhythm

A workable default: up to 10 applications, 5 new outreach messages and 5 follow-ups a day, highest score first, at most one new message per company a day. Quality comes before the numbers.

*In the engine:* `daily_caps` in `config/pipeline.json`.
