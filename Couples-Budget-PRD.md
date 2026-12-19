# Couples Budget
## Product requirements for a browser-only web app

**Draft 1.2 for the initial release, December 19, 2026**

Two partners should be able to sit down with their pay information, agree on monthly expenses and savings, and leave knowing **what each person owes, what each keeps, and whether their retirement plan works**. They should be able to revisit that agreement after a raise, a move or a change in benefits without logging transactions.

### 1. The decision the app supports

The home screen answers three questions in order.

1. **What can we spend?** Show each partner’s calculated take-home pay, their employer match and the resulting percentage used for shared expenses.
2. **Can each of us cover the plan?** Show monthly contributions by category and each person’s unallocated cash, called *slosh*. A shortfall for either partner deserves attention even if the household has money left.
3. **What does this mean for retirement?** Show the household target, projected balance and monthly savings required to stop contributing at each chosen age. Let the couple test how much sooner they could stop saving by investing more each month.

**Primary audience.** Two California W-2 earners who combine some expenses and manage others separately. One partner may have zero wages. Either partner can operate the app while both review the same screen.

**Release boundary.** The couple chooses how to automate the resulting amounts. Exclude direct-deposit routing, account linking, money movement, transaction imports, expense tracking, tax filing, user accounts, cloud sync and simultaneous editing across devices.

### 2. What a couple sees

Illustrative monthly plan. Alex takes home $5,000.00 and receives a $250.00 employer match. Sam takes home $3,500.00 and receives no match. Their split bases are $5,250.00 and $3,500.00, so a proportional bill divides 60/40.

| Monthly plan | Split | Alex | Sam | Household |
|---|---|---:|---:|---:|
| Rent | Proportional | $1,800.00 | $1,200.00 | $3,000.00 |
| Groceries | Equal | $400.00 | $400.00 | $800.00 |
| Student loan | Alex only | $300.00 | $0.00 | $300.00 |
| Emergency fund | Proportional | $300.00 | $200.00 | $500.00 |
| **Planned from cash** | | **$2,800.00** | **$1,800.00** | **$4,600.00** |
| Take-home pay | | $5,000.00 | $3,500.00 | $8,500.00 |
| **Personal slosh** | | **$2,200.00** | **$1,700.00** | **$3,900.00** |

Selecting the 60% figure shows the calculation. Selecting the rent amount opens its split control. Switching rent to equal immediately changes slosh to $2,500.00 and $1,400.00. The household remainder stays $3,900.00. No bank or payroll actions occur.

### 3. User journey and required screens

The first visit offers **Start blank**, **Explore an example** and **Restore backup**. The example uses invented data in a separate, disposable session. Opening it never replaces a saved plan. Returning users land on their monthly summary.

| Screen | Required behavior |
|---|---|
| Household | Enter two display names, current ages, California residency and household filing status. Offer two single filers or married filing jointly. Show the tax year. |
| Income | Enter each job, benefits, contributions and match. Expand gross-to-net details for either partner. Explain why their cash share and expense share may differ. |
| Monthly plan | Add recurring costs and goals, select who pays each, and see both partners’ remaining cash while editing. Keep retirement setup optional. |
| Summary | Show funding status, category totals, each partner’s dollars and percentages, slosh and a cash-allocation pie chart. Expand any category to see its line items. Show payroll investments separately. |
| Retirement | Enter balances and assumptions. Compare the current plan with an extra monthly investment in a live Coast FIRE simulation pane. Keep the saved plan unchanged. |
| Data & privacy | Show local save status, the last successful save, the last backup download initiated and controls for export, restore and deletion. |

On mobile, stack the two income forms and show both partners’ amounts together for each expense. Keep the two slosh figures visible while editing. On larger screens, use a side-by-side comparison. Support keyboard navigation, explicit labels, visible focus, text alongside warning colors and an accessible table containing all chart values.

### 4. Income and monthly allocation

#### Pay and deductions

- Support one annual salary or one hourly job per person. Hourly gross equals wage × average paid hours per week × paid weeks per year. Require explicit zero income for a nonworking partner.
- Capture qualifying pre-tax insurance, other after-tax deductions, payroll HSA, traditional 401(k), Roth 401(k) and employer HSA contributions. Support annual dollars or dollars per paycheck. For employee savings, also allow a percentage of gross wages.
- Allow exactly one entry method per amount. For per-check inputs, use the earner’s annual pay count, with 12, 24, 26 and 52 as presets. Show the annual equivalent before applying changes.
- Annual employer match equals the match rate times the lesser of combined employee 401(k) contributions and gross wages times the plan’s match ceiling. Show both fields with an example. A 50% match on the first 5% of $100,000.00 pays $2,500.00 when the employee contributes $6,000.00.
- Flag contributions above the selected year’s base limits and explain which inputs to review. Preserve entered values. Eligibility, catch-up contributions and multi-tier matches are outside the initial estimate.

#### Money and precision

**Store and settle money in integer cents.** A user types `500.00`, the model stores `50000`, and the UI shows **$500.00**. Use signed safe integers for monetary inputs, finalized amounts, running totals and slosh. Format every USD amount with two decimal places and grouping separators.

- **Input.** Parse dollar text directly into digits for dollars and cents. Accept zero to two fractional digits. Pad missing digits and reject extra precision, scientific notation and invalid separators. Never parse money as a float and multiply by 100. Preserve blank fields separately from explicit zero. Reject negative pay, deductions, balances and expense inputs.
- **Calculation types.** Use TypeScript `number` with distinct types for cents, rates and weights. Add and subtract settled cents exactly. Allow floating-point intermediates for fractional hours, rates, taxes, proportional weights and projections. Keep full precision until a defined rounding step. Check that finalized cents and sums are safe integers.
- **Nearest cent.** Round annual gross, each annual payroll deduction, employer match and each tax component once to the nearest cent. Sum the marginal brackets before rounding the tax. Resolve exact half-cent ties away from zero. Use a shared rounding helper and test decimal boundary cases. For shared taxes, apply the partner remainder rule below.
- **Annual bills and savings goals.** Round each annual funding target **up** to a whole monthly cent before splitting it. Use `monthlyCents = Math.ceil(annualCents / 12)`. For a $1,000.00 annual bill, set aside $83.34 per month. Twelve deposits fund $1,000.08, leaving a $0.08 cushion. Show the original target and cushion in the item detail. The cushion stays assigned to the goal and is counted only once. A whole-cent quotient stays unchanged.
- **Income and payroll averages.** Convert annual take-home and payroll savings to monthly averages using nearest-cent rounding. Retain the original annual values for tax calculations. Never apply the funding ceiling to income or multiply a rounded monthly amount back into an annual input. Sum the monthly cents shown on each line to produce totals.
- **Display.** Show percentages to one decimal place. Calculate allocations using unrounded weights. The budget, chart and cash reconciliation all read the same finalized amounts.
- **Retirement projections.** Use decimal or floating-point math for compounding, inflation and projections. Keep fractional cents internally until reporting. Round required minimum contributions up to the next whole cent when fractional and forward-check the plan. Keep simulated results separate from saved budget inputs.

#### Budget calculations

| Measure | Rule |
|---|---|
| Annual take-home | Gross wages less estimated taxes, employee benefits, other deductions, employee HSA and both employee 401(k) contributions |
| Liquid funds | Annual take-home divided by 12 |
| Split basis | Liquid funds plus monthly employer 401(k) match. Exclude employer HSA dollars. |
| Proportional share | Each basis divided by the sum of both bases |
| Net compensation | Liquid funds plus employee and employer HSA and 401(k) savings, all expressed monthly |
| Personal slosh | Liquid funds less that person’s assigned cash expenses and goals |
| Investment share | Payroll savings including employer dollars plus cash invested, divided by combined net compensation |

**Cash is the affordability constraint.** Employer matching increases a partner’s proportional share without increasing their spending money. Changing voluntary payroll contributions can also change the split. Show the before-and-after monthly effect on both partners before applying an income change.

#### Expenses and chart groups

Each expense has a label, amount, monthly or annual cadence, chart group and one of four split rules. Use the entered monthly amount or the monthly funding target calculated above. Then split it exactly once.

1. Use 1/2 for equal, `basisA / (basisA + basisB)` for proportional, 1 for A only or 0 for B only. A zero combined basis blocks proportional calculations.
2. Round A’s portion of the monthly amount to the nearest cent, half up. Calculate B’s share as `monthlyCents − aCents`. Never round both shares independently. Preserve the partner order regardless of which name appears first on screen.
3. For the $83.34 monthly target, a 60/40 split assigns $50.00 to A and $33.34 to B. The two shares must always sum to the displayed monthly amount. Apply the same rule to shared simulation amounts.

Seed **Housing, Transport, Groceries, Dining & dates, Travel, Investing, Savings, Debt payments and Other**. Offer editable starter rows for rent, utilities, internet, individual vehicles and insurance, groceries, restaurants, dates, vacations, brokerage contributions, an emergency fund and student loans. Leave amounts blank in a new plan.

**One category list drives every view.** Use stable IDs for partners and categories. Allow users to add, rename, reorder and archive categories. Prevent duplicate names after trimming and case normalization. Require reassignment before removing an in-use group. Preserve assigned costs and splits when names change. Never impose the spreadsheet’s row limit.

Each category has an explicit setting for whether its cash contributions count toward retirement. Only Investing starts enabled. Renaming a group preserves this setting. Show how much will enter or leave the retirement projection before changing it. An emergency fund under Savings stays outside the projection by default.

#### Funding states

| State | Trigger and response |
|---|---|
| Incomplete | A required field is missing or invalid, a started row has no valid category or split, or combined liquid income is zero. Identify the field and withhold affected results. Ignore untouched optional rows. |
| Shortfall | Either person has negative slosh. Name the person and amount, link to their assigned costs and keep the signed remainder visible. Never transfer the gap automatically. |
| Covered | Both partners have nonnegative slosh and each person’s assigned cash plus slosh equals their take-home to the cent. |

The pie shows cash expenses and goals plus positive combined slosh. Exclude payroll savings. If planned costs exceed household cash, show the dollar gap separately and label percentages as shares of planned costs. Never draw a negative slice. Keep individual shortfalls visible even when the household total is positive.

### 5. Tax estimates

Start with the workbook’s 2026 California resident W-2 model. Bundle versioned tax rules with the application. Display the year, standard deductions, brackets, payroll charges, limits, assumptions and links to official sources in an expandable calculation view. Label results as planning estimates. Do not imply that annual liability predicts exact withholding.

- Use the workbook’s separate federal, California and payroll wage bases. Federal wages exclude qualifying premiums, employee payroll HSA and traditional 401(k) contributions. California wages exclude qualifying premiums and traditional deferrals, include employer HSA and retain employee HSA. FICA wages exclude qualifying premiums and employee payroll HSA. Roth contributions never reduce these bases.
- Apply the appropriate standard deduction and progressive schedules. Include the modeled California personal credit and surtax, Social Security capped per earner, Medicare, Additional Medicare and California SDI. For joint returns, allocate each shared tax by the partners’ respective shares of its wage base before standard deductions. A zero combined base produces zero liability for that component.
- Keep the workbook’s limitations visible. Exclude self-employment, itemized deductions, dependent credits, credit phaseouts, age adjustments and non-wage income. Warn when circumstances fall outside the model.
- Pin each plan to a rule version. When a new year becomes available, preview changes in take-home, expense shares and slosh before updating. Never silently apply a new tax year. Require independent review against official sources and boundary tests before activating any rule set.

### 6. Retirement and coast simulation

**Decision.** How much must each partner contribute each month to stop saving at a chosen age and still meet one household target when both have retired?

Require inflation and returns greater than −100%. Collect monthly retirement spending in today’s dollars, annual inflation, nominal annual return on new savings, a withdrawal rate above zero and at most 4%, and whether to include future HSA contributions. For each partner, collect current age, latest retirement age, desired stop-saving age and any number of balances with optional return overrides. Enter shared assets once. Require current age ≤ stop age ≤ retirement age.

Show today’s target, target at retirement, projected assets, surplus or gap, funded percentage and each partner’s current, required and incremental monthly savings. Clearly distinguish today’s purchasing power from future dollars.

1. Set the household horizon to the longer of the partners’ remaining times to retirement. Today’s target equals monthly spending × 12 ÷ withdrawal rate. Compound that target by annual inflation through the horizon.
2. Grow each existing balance to the household horizon at its own nominal annual return, defaulting to the new-savings rate. A zero override is valid.
3. For the baseline, include employee deferrals, match, optional HSA savings and each partner’s assigned retirement investments. Each partner contributes through their own retirement date. Balances continue growing after contributions stop.
4. For coast, end each partner’s contributions and match at their selected stop age. Hold the current contribution proportions fixed among partners with time remaining. If their current savings total zero, divide equally among eligible savers. A partner stopping today contributes zero. When one partner stops, the other continues at their own calculated amount.
5. Solve for the starting household monthly amount that covers the target after existing balances grow. Allocate it using those proportions. Report the difference from current contributions, including employer dollars. Show any increase exceeding that partner’s slosh. Do not assume the employer will increase its match.

**Calculation contract.** With household horizon H months, contribution duration n months and effective monthly return r = (1 + annual return)^(1/12) − 1, the future value multiplier for each cent deposited at month-end is

```text
factor(n) = ((1 + r)^n − 1) / r × (1 + r)^(H − n)
factor(n) = n when r = 0

remaining target = max(0, future target − grown existing balances)
required monthly total = remaining target / sum(partner weight × factor(partner saving months))
```

If existing assets suffice, report “Can coast now” and zero required. If a gap remains and both stop today, report “No saving time” and the unfunded amount. Keep a valid baseline visible when only coast inputs are invalid. Show the target alone if the monthly plan is incomplete or underfunded.

**Assumptions to surface.** Contributions stay flat in nominal dollars. The working partner covers living costs until both retire. The model assumes no early withdrawals, fixed returns and no market volatility. Users include anticipated taxes and healthcare in spending and subtract reliable outside income in today’s dollars.

#### Coast FIRE simulation pane

**Question.** “If I invest another $500.00 each month, when could we both stop contributing, and would we have enough by our preferred stop date?”

Place the pane next to the retirement results on desktop and directly below them on mobile. Start at $0.00 extra. Offer an editable monthly amount, a keyboard-accessible slider, a **+$500.00** shortcut and **Reset**. The field accepts exact cents even when the slider moves in larger steps. The shortcut adds 50,000 cents to the current extra amount. Reset restores the unchanged baseline.

1. **Choose who funds it.** Offer either partner or a shared allocation using the plan’s proportional split. Default to shared and show the resulting dollars per person. Treat the amount as one household total invested from after-tax cash, starting at the next month-end. Hold wages, tax estimates, employer match and split weights fixed.
2. **Check affordability.** Preview each partner’s remaining slosh after the proposed investment. If one would go negative, show their exact shortfall beside the scenario. Keep the projection visible as hypothetical. Never assume the other partner covers a gap, silently reduce the amount or change a saved expense.
3. **Compare side by side.** Use columns for Current, With extra and Change. Lead with the earliest household coast age for each partner and months gained. Also show the Coast FIRE number today, the required balance at the selected stop date, the projected balance and gap there, and the projected retirement balance if contributions stop as planned. Show all dollar amounts with two decimals. Label future dollars with their date or age.
4. **Show the crossing.** Plot the required balance and both projected paths over time. Mark the selected stop date and each first crossing. A keyboard-accessible month selector and data table must expose the same values. If the plan already qualifies, show “Can coast now.” If there is no crossing, show “Not reached by retirement” and the remaining gap. When only one path reaches the target, show the new age without inventing months gained.
5. **Keep it temporary.** Recalculate on valid edits. Reset, closing the pane or reloading discards the experiment. Keep scenario changes out of autosave, exports and the monthly plan. A change to the underlying budget refreshes the baseline and rechecks affordability. Do not build a second saved plan.

**What changes with an extra contribution?** For fixed spending, return assumptions and retirement date, the amount required to coast at a given date stays fixed. Extra savings raise the projected balance and may bring the first qualifying date forward. The balance needed on that earlier date can be smaller because it has longer to grow.

**Two comparisons use different stopping rules.**

- **Earliest possible coast.** Start at month zero. At each month through the household retirement date, test whether stopping all deposits immediately would meet the target. Until the first crossing, each person contributes at their current rate plus any assigned extra through their own retirement date. This calculation solves for a stop date, so the preferred stop ages are reference markers, not hard limits. Show both partners’ ages at the first passing month.
- **Preferred stop ages.** Keep each person’s chosen stop age fixed. End that person’s contributions, match and extra at their cutoff. Continue growing existing assets. Compare balances at the later of the two cutoffs, when both have stopped, and at retirement. If someone has already stopped, flag their assigned extra as inactive and do not redirect it.

**Monthly calculation.** Let T be the future retirement target, H the months to retirement, m the month under review and r the effective monthly return on new savings. With a common rate, the Coast FIRE number at m is `T / (1 + r)^(H − m)`. For each path, grow the prior balance by one month, then add active contributions. Month zero includes no new deposits. Compare unrounded values with a tolerance below half a cent.

When existing accounts have different returns, keep their individual rates. Let E(m) be their combined value at m without any new deposits. Future savings all use r. For a positive remaining target, the combined balance needed at m while retaining those holdings is `E(m) + (T − E(H)) / (1 + r)^(H − m)`. If existing holdings already suffice, label the result “Can coast now” and show zero additional savings needed. Verify every crossing by projecting each holding and all deposits already made to H with no further deposits. Never infer eligibility from a rounded chart label.

#### Worked example for the simulation

Both partners are 35 and plan to retire at 60. They have $100,000.00 invested and save $2,500.00 per month together. They want $4,000.00 per month in today’s spending power at a 4% withdrawal rate. Assume 2.5% annual inflation, 7% effective annual return for all balances, and a preferred stop age of 50. These are illustrative inputs.

| Household result | Current | With $500.00 extra |
|---|---:|---:|
| Monthly investment | $2,500.00 | $3,000.00 |
| Coast FIRE number today | $409,905.21 | $409,905.21 |
| Earliest coast age if saving continues until eligible | 52 years 11 months | 48 years 0 months |
| Balance needed at age 50 | $1,130,941.40 | $1,130,941.40 |
| Projected balance if saving until 50 | $1,053,665.05 | $1,209,217.43 |
| Surplus or (gap) at 50 | ($77,276.35) | $78,276.03 |
| Projected assets at 60 if saving stops at 50 | $2,072,718.64 | $2,378,713.71 |

The extra $500.00 moves the first qualifying month from 215 to 156, **4 years and 11 months earlier**. In the separate fixed-date comparison, the couple crosses from a shortfall to a surplus at age 50.

### 7. Browser-only storage and privacy

**Product promise.** “Your plan stays in this browser profile. Anyone using this profile can open it. Clearing site data may erase it. Save a backup before changing devices.”

- Deliver a static HTTPS app with calculations and tax tables bundled locally. No sign-in, financial-data API, server database, analytics, external fonts, session replay or remote error reporting. Keep financial data out of URLs, logs, request bodies, page titles and cache keys. The host serves public app files only.
- Use IndexedDB for one saved household per browser profile and site origin. Store validated inputs, stable IDs, schema and tax versions, revision number and edit time. Name monetary fields with the suffix `Cents`. Persist and export them as safe integer JSON numbers. Reject unsafe integers or fractional cents before saving or importing. Use a versioned, unit-explicit migration for any earlier dollar data. Never guess units from magnitude. Recompute derived results on load. Keep the production origin stable. Cache only public app assets for reopening offline after the first successful load.
- Save a coherent draft locally after edits, including incomplete fields. Show “Saving”, “Saved on this device” or “Unsaved changes” based on the transaction result. Retry failed writes and allow backup from memory. If storage is unavailable, clearly label temporary mode before data entry. Request persistent storage where supported. Never promise immunity from browser cleanup.
- Prevent stale tabs from overwriting a newer revision. Compare revisions inside the write transaction. On conflict, retain unsaved edits in memory, offer export of the draft and allow reloading the current plan. Migrate old schemas transactionally. On failure, preserve the original and offer recovery.
- A user-initiated backup downloads a versioned JSON file containing private inputs. Warn that the file is unencrypted. Import locally, validate shape, ranges, references and versions, then show a preview. Offer a backup of the current plan and require explicit confirmation before replacement. Reject damaged or unsupported files without changing stored data. Explicitly confirm deletion and clear local plan data across open tabs.
- Sharing the app URL opens the recipient’s own local workspace. To work on another device, export and restore a snapshot. Copies diverge. There is no automatic merge, cloud recovery or shared editing. Never claim browser storage provides encryption or protection from a person using the same profile.

**Suggested implementation.** Use TypeScript with a pure calculation module independent of UI and storage. Persist a household record with two partners, compensation inputs, categories, expenses, retirement assumptions and balances. Reference partners and categories by ID. Derive the summary, chart and retirement projection from a single computed plan. Keep display labels out of financial logic. Use a restrictive content security policy and render imported strings as text.

### 8. Release acceptance

All fixtures use synthetic data. Run calculation tests independently of the UI and confirm the same outputs in desktop and mobile browsers.

| Test | Expected result |
|---|---|
| Monthly example in section 2 | Weights are 60/40. Cash totals $8,500.00. Slosh is $2,200.00 and $1,700.00. Removing the match leaves cash unchanged and changes weights. |
| Hourly pay and benefits | $30.00 × 40 hours × 50 weeks yields $60,000.00 gross. $125.00 per check over 24 checks equals $3,000.00 annually. Switching entry methods never double-counts. |
| Integer money | Parse $0.10 and $0.20 as 10 and 20 cents. Their sum is exactly 30 cents and renders as $0.30. Round-trip 50000 cents through storage and JSON as $500.00. Reject 1.005 dollars, unsafe amounts and fractional cents in backups. |
| Annual funding | $1,000.00 per year becomes $83.34 per month, with a $0.08 annual cushion. $1,200.00 stays at $100.00 per month. For every annual target, 12 monthly deposits cover the target by 0 to 11 cents per line. |
| Round once, then split | The $83.34 target splits into $50.00 and $33.34 at 60/40. At 50/50, a $2.01 monthly bill splits into $1.01 and $1.00. For generated amounts and weights, both shares must sum exactly to the monthly target in cents. |
| Rate precision | With bases of 1 and 2, $100.00 divides into $33.33 and $66.67 even when the UI displays 33.3% and 66.7%. Test exact half-cent boundaries and values on either side. |
| Odd cent and individual gap | A $10.01 equal bill assigns $5.01 and $5.00. A $100.00 gap for one person and $500.00 left for the other still shows Shortfall. |
| Category regression | Assign $1,000.00 to Savings and $200.00 to Debt payments. Both count exactly once in cash and the pie. Neither enters retirement. Renaming either preserves every assignment. |
| Tax parity | Compare two synthetic single filers and a joint household with the reference rules. Test immediately below, at and above each bracket and wage cap. Joint allocations sum to the household tax. |
| Retirement target | $5,000.00 monthly spending at 4% yields $1,500,000.00 today. Zero inflation leaves the nominal target unchanged. A 4.1% withdrawal rate is rejected. |
| Different stop dates | At zero return and inflation, a $180,000.00 remaining target, equal weights and 60 versus 120 saving months require $1,000.00 each per month until each stops. Forward simulation reaches the target. |
| Coast FIRE shortcut | Reproduce the section 6 example. One press adds exactly 50000 cents per household per month, advances coast by 59 months and leaves the age-50 threshold unchanged. Verify the preceding month fails for each crossing. |
| Affordability and reset | Give the selected partner $350.00 of slosh and add $500.00. Show a $150.00 shortfall, preserve the other partner’s slosh and leave saved inputs unchanged. Reset reproduces the baseline exactly. |
| Projection boundaries | Test zero return, mixed account returns, a partner stopping today, both already eligible, and a scenario that never qualifies. Independently grow balances from the reported coast month to retirement without additional deposits. |
| Storage and recovery | Reopen offline after a successful save. Restore an export in a fresh profile and reproduce the same results. Simulate quota failure, a stale tab, corrupt JSON and a failed migration. No case silently loses the last saved plan. |
| Privacy | Inspect network traffic while entering, editing, exporting, importing and deleting a plan. No household values leave the browser. Opening the URL in a fresh profile reveals no prior plan. |

**Usability target.** In moderated testing, at least four of five couples with pay information ready should build a covered plan or identify a shortfall within 15 minutes, explain why the match affects their split and locate the backup control without prompting. Collect feedback by consent outside the app. Target visible recalculation within 100 ms for 100 expenses on a representative midrange phone.

### 9. Proposed delivery order

1. **Monthly plan.** Implement the local data model, save and restore, pay and tax calculations, splits, editable categories, funding status and summary. Verify the monthly example end to end.
2. **Retirement.** Add existing investments, baseline and coast calculations, the interactive comparison pane and a forward check of required contributions and crossing dates.
3. **Release review.** Validate tax rules, offline recovery, privacy, accessibility and small-screen usability. Run the category regression and moderated tests before sharing the app.

**Deferred choices.** Start with one household, manual setup and plain JSON backups. Consider encrypted backups, importing the existing spreadsheet and saved alternative scenarios after testing. A shareable app link always excludes household data.

### Implementation references

The functional baseline is the six-tab Couples Budget workbook revised December 18, 2026. Keep the private workbook and real household figures out of the repository, demos and automated tests.

- [IRS 2026 tax schedules and deductions](https://www.irs.gov/pub/irs-drop/rp-25-32.pdf), [payroll taxes](https://www.irs.gov/taxtopics/tc751) and [Additional Medicare](https://www.irs.gov/taxtopics/tc560)
- [California tax schedules](https://www.ftb.ca.gov/forms/2026/2026-540-tax-rate-schedules.pdf), [indexed deductions and credits](https://www.ftb.ca.gov/about-ftb/newsroom/tax-news/2026/10.html) and [EDD payroll rates](https://edd.ca.gov/en/payroll_taxes/rates_and_withholding/)
- [MDN IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API) and [browser storage persistence and eviction](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)
