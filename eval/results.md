# Evaluation: Delhi: climate and technology strategy

Labelled postings: 40 (as of 2026-12-11). One reviewer labelled each posting apply, review, monitor or ignore without seeing the engine's output.

| Measure | Result |
| --- | --- |
| Exact agreement (4 labels) | 50% |
| Shortlist agreement (apply or review, against monitor or ignore) | 68% |
| Cohen's kappa (4 labels) | 0.31 |
| Time per scoring pass (40 postings, mean of 200 runs) | 18.45 ms |
| Time per 1,000 postings | 461.2 ms |

No network or model calls are made while scoring, so a run costs local compute only.

## Opportunity score by the reviewer's label

The routes are what the agreement figures test. The opportunity score ranks postings within a route; it should fall from apply to ignore.

| Reviewer's label | Postings | Mean opportunity score |
| --- | --- | --- |
| apply | 21 | 74.1 |
| review | 11 | 58.9 |
| monitor | 1 | 58.0 |
| ignore | 7 | 51.3 |

## Confusion matrix

| Reviewer \ Engine | apply | review | monitor | ignore |
| --- | --- | --- | --- | --- |
| apply | 16 | 2 | 2 | 1 |
| review | 0 | 1 | 7 | 3 |
| monitor | 0 | 0 | 0 | 1 |
| ignore | 0 | 0 | 4 | 3 |

## Disagreements

| Posting | Reviewer | Engine | Score | Engine's main reasons and risks | Reviewer's note |
| --- | --- | --- | --- | --- | --- |
| j02: Business Development Representative, Terrapulse Analytics | review | ignore | 0 | ignore: track classification: Other; function fit: sales development (ignore in this search); profile function preference: excluded; profile: Delhi: climate and technology strategy. Risks: low_track_fit, sales_development, profile_excluded_function, route_ignore |  |
| j04: Senior Software Engineer, Charging Platform, Voltway Mobility | ignore | monitor | 39 | monitor: track classification: Climate VC / Investment; function fit: pure engineering (monitor in this search); profile function preference: adjacent; profile: Delhi: climate and technology strategy. Risks: pure_engineering, language_unclear, route_monitor |  |
| j05: Product Analyst, MRV, Carbonledger | review | monitor | 38 | monitor: track classification: Product / Commercial Analytics; function fit: target function (target in this search); profile function preference: adjacent; profile: Delhi: climate and technology strategy. Risks: language_risk, language_and_immigration_friction, hard_local_language_requirement, route_monitor | Need to also review whether the company sponsors visa and immigration hurdles and hiring timeline (whether immigration process would go through in that timeline) |
| j08: Executive Assistant to the CEO, Gridharbor Energy | monitor | ignore | 0 | ignore: track classification: Other; function fit: executive assistant admin (ignore in this search); profile function preference: excluded; profile: Delhi: climate and technology strategy. Risks: low_track_fit, executive_assistant_admin, profile_excluded_function, route_ignore |  |
| j10: Senior Manager, Sustainability Practice, Northwind Advisory | review | ignore | 11 | ignore: track classification: Climate Strategy / Consulting; function fit: irrelevant other (ignore in this search); profile function preference: preferred; profile: Delhi: climate and technology strategy. Risks: irrelevant_other, uk_sponsorship_uncertain, route_ignore | Need to also understand whether the experience is enough to apply to this role |
| j14: Investment Intern, Solstice Climate Ventures | review | ignore | 44 | ignore: track classification: Climate VC / Investment; function fit: target function (target in this search); profile function preference: preferred; profile: Delhi: climate and technology strategy. Risks: sponsorship_uncertain, internship_low_value, language_unclear, route_ignore | Worth applying to get into the ecosystem, and definitely apply if it can be converted into a full time opportunity |
| j16: Strategy Analyst, Payments, Ledgerline Payments | apply | monitor | 62 | monitor: track classification: Other; function fit: target function (target in this search); profile function preference: preferred; profile: Delhi: climate and technology strategy. Risks: low_track_fit, outside_target_track, language_unclear, route_monitor |  |
| j17: Customer Success Manager, Ledgerline Payments | review | monitor | 9 | monitor: track classification: Other; function fit: customer success (monitor in this search); profile: Delhi: climate and technology strategy; seniority: target seniority. Risks: low_track_fit, customer_success, outside_target_track, language_unclear, route_monitor |  |
| j18: Product Manager, Seller Analytics, Brightcart | apply | review | 64 | review today: track classification: Product / Commercial Analytics; function fit: adjacent function (adjacent in this search); profile function preference: adjacent; profile: Delhi: climate and technology strategy. Risks: language_unclear, route_review_today |  |
| j19: Category Manager, Home Appliances, Brightcart | apply | ignore | 4 | ignore: track classification: Other; function fit: irrelevant other (ignore in this search); profile: Delhi: climate and technology strategy; seniority: target seniority. Risks: low_track_fit, irrelevant_other, route_ignore |  |
| j20: Strategy and Operations Lead, Hollowell Labs | apply | monitor | 50 | monitor: track classification: Climate Startup Strategy / BizOps; function fit: target function (target in this search); profile function preference: preferred; profile: Delhi: climate and technology strategy. Risks: profile_avoid_onsite_location, office_requirement, immigration_blocker, us_onsite_work_authorization_friction, language_unclear, route_monitor |  |
| j21: Product Operations Manager, Hollowell Labs | apply | review | 67 | review today: track classification: Product / Commercial Analytics; function fit: adjacent function (adjacent in this search); profile function preference: adjacent; profile: Delhi: climate and technology strategy. Risks: remote_employment_setup_to_confirm, route_review_today |  |
| j24: Analyste strategie, Aurelia Energie | ignore | monitor | 11 | monitor: track classification: Other; function fit: target function (target in this search); profile: Delhi: climate and technology strategy; seniority: junior but possible. Risks: low_track_fit, language_risk, language_and_immigration_friction, hard_local_language_requirement, route_monitor | French would be a challenge |
| j28: Associate, Infrastructure Investments, Pinegate Infrastructure Partners | review | monitor | 48 | monitor: track classification: Infrastructure / Sustainable Finance; function fit: target function (target in this search); profile function preference: preferred; profile: Delhi: climate and technology strategy. Risks: work_authorization_blocker, immigration_blocker, language_unclear, route_monitor | Visa requirement would be a hurdle - need to understand if visa can be procured on own |
| j30: Partnerships Lead, Southeast Asia, Monsoonmetric | review | monitor | 32 | monitor: track classification: Other; function fit: adjacent function (adjacent in this search); profile function preference: adjacent; profile: Delhi: climate and technology strategy. Risks: low_track_fit, local_sponsorship_uncertain, outside_target_track, language_unclear, route_monitor |  |
| j31: Research Scientist, Remote Sensing, Monsoonmetric | ignore | monitor | 0 | monitor: track classification: Other; function fit: deep science (monitor in this search); profile: Delhi: climate and technology strategy; seniority: deep specialist. Risks: low_track_fit, deep_science, local_sponsorship_uncertain, outside_target_track, deep_specialist, language_unclear, route_monitor |  |
| j33: Associate Consultant, Civicstack Consulting | ignore | monitor | 77 | monitor: track classification: Climate Strategy / Consulting; function fit: target function (target in this search); profile function preference: adjacent; profile: Delhi: climate and technology strategy. Risks: too_junior, language_unclear, route_monitor | too junior |
| j34: Head of Strategy, Terrapulse Analytics | review | monitor | 49 | monitor: track classification: Other; function fit: target function (target in this search); profile function preference: preferred; profile: Delhi: climate and technology strategy. Risks: low_track_fit, outside_target_track, executive_level, language_unclear, route_monitor | Sounds very senior |
| j38: Operations Manager, Charging Network, Voltway Mobility | review | monitor | 63 | monitor: track classification: Other; function fit: adjacent function (adjacent in this search); profile: Delhi: climate and technology strategy; seniority: target seniority. Risks: low_track_fit, outside_target_track, language_unclear, route_monitor | Sounds very ops heavy |
| j39: Solutions Consultant, Hollowell Labs | review | monitor | 60 | monitor: track classification: Climate Strategy / Consulting; function fit: target function (target in this search); profile function preference: adjacent; profile: Delhi: climate and technology strategy. Risks: us_work_authorization_risk, language_unclear, route_monitor |  |
