# Proposal: Points, a loyalty program adviser

This proposal hands the Points application to the Yavc.App team lead. Paul asked for the application on 2026-11-13 in a chat that is not the team's, and he approved the design there. The design is `docs/points-design.md`, and DESIGN.md decision 152 summarises it. Nothing is built.

## What Paul asked for

Paul wants an application in which he picks an airline points program and gives it his standing, or has that filled in for him. It then tells him things such as the most economical way to reach the next tier and how to earn points well. His own case is Singapore Airlines' KrisFlyer, and the first tier he is chasing is Elite Silver.

## What Paul decided

1. **How the profile gets in.** The person types it into a form, and an agent the person has paired may fill it in through the applet's actions. The site never signs in to an airline and never holds an airline password. Paul approved this.
2. **Where the advice comes from.** The applet does the arithmetic, and a paired agent finds fares and gives advice through the applet's actions. The site gets no language model service for now. Paul approved this.
3. **Which tier comes first.** Elite Silver is the first case, so the first version is shaped around a tier that counts miles flown.

## What the application is

Points is a package in `apps/points`, at `points.yavc.app`. A program's rules are a data file with a source and a checked date for each rule, and KrisFlyer is the first. The person's standing and their list of candidate flights are files in their home folder, so the server receives neither. The applet works out how many qualifying miles are still needed and by when, what each candidate flight earns and costs per qualifying mile, and which set of candidate flights reaches the tier for the least money. Every command is also an action, and the arithmetic is in pure actions that run with no window open.

The design document has the eleven decisions, the four views, the table of actions and the order of work.

## What has been done, and what needs the lead's review

The design was merged to main as pull request 188. It changed documents only, and `bash scripts/check.sh --since HEAD` passed. The chat that wrote it merged it in the belief that it was the lead's chat, which it was not. The lead has therefore not reviewed the design, and should review it now and change whatever does not fit the team's contracts.

Three choices in the design deserve the lead's attention in that review.

- The rules files and the profile are JSON, because the browser reads them and the site has no XferLang reader for the browser. DESIGN.md decision 4 prefers XferLang inside the site.
- The profile and the candidate flights are files under `~/points/`. They could have been per-applet settings in the session store, which would put them on the server.
- A route's distance is a great-circle estimate from a table of airports in the package, labelled as an estimate, and the airline's own figure replaces it when the person or an agent supplies one.

## What is confirmed about KrisFlyer

These figures were read from Singapore Airlines' own pages on 2026-11-13.

- Elite Silver requires 25,000 Elite miles within 12 consecutive months, and Elite Gold requires 50,000.
- Elite miles earned on the ground count for at most 20 percent of the requirement. For Elite Silver that is 5,000, so at least 20,000 must come from flying.
- A membership lasts 12 months.
- PPS Club requires 25,000 PPS Value within 12 months, earned only in Suites, First and Business.

## What is not confirmed

The design allows a figure into a rules file only from the airline's own published page. These items are known only from guides, or the guides disagree, and each has to be confirmed on singaporeair.com or left out.

- The earning rate for each booking class on Singapore Airlines flights is unconfirmed.
- Whether Scoot flights earn Elite miles, and at what rate, is unconfirmed.
- The rates on Star Alliance and other partner carriers are unconfirmed.
- Which bookings earn nothing is unconfirmed.
- The requirement for Solitaire PPS Club is unconfirmed.
- The date from which the 12 consecutive months are counted for a member with no tier is unconfirmed. The profile records the end date that the account page shows, so the arithmetic does not depend on this rule.

## Proposed work

The first pull request would hold the KrisFlyer rules file and the calculation module with its five pure actions (`programs`, `program`, `standing`, `earn` and `rank`). Its unit tests should cover the ground allowance, a booking class with no confirmed rate, and the search for the cheapest set of flights. The test case is Paul's own: a member with no tier who needs 25,000 Elite miles.

The second pull request would hold the window with its four views, the live actions, the review of the manifest against the command table, the PUDL review and a site test listed in `scripts/site-tests.txt`.

The deploy follows the second pull request and needs Paul's approval as every deploy does.

A box that fills the profile form from text copied off the account page comes last. It needs a sample of that text, which Paul has been asked for.

## What is waiting on Paul

Paul has been asked to paste the text of his KrisFlyer account page, as the sample for the paste box. The form works without it, so nothing else waits on this.

## Questions left open

1. A second program with different rules, such as one that counts segments or spend, would test the rules format. Which program that should be is not decided.
2. Advice inside the window, with no agent attached, needs a language model service on the site, and that waits for accounts.
3. Earning rates for redeemable miles from cards and partners differ by country and change often. The first version leaves them to the agent.

## Sources

- [KrisFlyer Elite qualification](https://www.singaporeair.com/en_UK/ca/ppsclub-krisflyer/krisflyer/krisflyer-elite-qualification/)
- [KrisFlyer Elite Silver](https://www.singaporeair.com/en_UK/ppsclub-krisflyer/krisflyer/krisflyer-elite-silver/)
- [The PPS Club](https://ws.singaporeair.com/en_UK/id/ppsclub-krisflyer/ppsclub/the-ppsclub)
- [MainlyMiles guide to Elite Silver](https://mainlymiles.com/2026/04/14/complete-guide-kf-elite-silver/), which is where the unconfirmed booking class rates come from
