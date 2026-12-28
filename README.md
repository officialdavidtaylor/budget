# Tandem

[**Open Tandem**](https://budget.emfsoft.com) to build a monthly budget together. See how much each partner contributes, how much each keeps, and how monthly deposits affect your retirement plans.

You might split groceries evenly, divide rent in proportion to income, and keep a student loan separate. Tandem lets you choose a split for each item. If one partner comes up short, you’ll see the gap even when the household has money left over.

- **Compare paychecks.** Estimate take-home pay for two California W-2 earners using 2026 tax rules. See how an employer match affects your share of bills without adding cash to your paycheck.
- **Try a different split.** Change who pays for an expense or savings goal and watch both partners’ remaining cash update.
- **Explore retirement.** Expand either partner or Joint to see which accounts and deposits make up their share. Use **Edit accounts** to choose who owns each investment. The monthly plan split still controls who pays. In **Assumptions**, set retirement ages and optionally choose when each person stops contributing.
- **Simulate a new timeline.** Adjust the extra monthly brokerage deposit and drag **Stop deposits** or **Retire** on the chart. Arrow keys move a date by one year. Linked changes preserve the gap between partners’ dates. **Adjust individually** gives each person their own extra funding slider and pair of dates. A blank contribution cutoff follows retirement until you move it separately. **Reset** clears the experiment. Your saved plan stays unchanged.
- **Compare the two paths.** The dashed line follows your current plan. The adjusted line shows saving, coasting without new deposits, then withdrawals once both partners retire. Both lines end in the same calendar year so you can compare balances even if you move retirement. **End year** defaults to 30 years after your saved household retirement date.
- **Compare purchasing power.** The chart starts in **Future dollars**. Choose **Today’s dollars** to see what the projected balances and withdrawals would buy today, using the inflation rate in **Assumptions**. The retirement target, owner and account breakdowns, and monthly chart data follow the same setting. Switching views keeps the selected month and leaves your saved plan unchanged.
- **Follow the drawdown.** The withdrawal rate sets the savings target. Each month, the projection draws inflation-adjusted spending proportionally from available accounts, then applies investment returns. In **Assumptions**, set **Post-retirement return** to model one annual rate for all accounts during drawdown, or leave it blank to keep each account’s return. The chart flags the first month spending falls short, even if other accounts become available later.
- **Try different contributions.** Adjust monthly plan deposits, add a brokerage deposit or compare 401(k) contributions at the full employer match and employee limit. Move the projection slider to compare deposits and balances by owner at any month. Expand the early retirement estimate to check brokerage coverage until 59½. Experiments leave your saved budget unchanged.
- **Compare independent retirement ages.** Each estimate uses that person’s own accounts and share of joint assets, including a check for money available before restricted accounts open. In **Edit splits**, set joint ownership and retirement spending separately. Both default to 50/50 and save with your plan. Final shares use each scenario’s household retirement date before withdrawals.

Start with the example or choose **Start blank**. You don’t need an account, a bank connection or a transaction history. Your plan stays in this browser profile. Download an unencrypted backup under **Data & privacy** before clearing site data or switching devices.

---

## Development

Tandem uses Vite, React, TypeScript and CSS Modules with [design tokens](./src/tokens.css). The app stores money in integer cents in IndexedDB and caches public files for offline use. A Cloudflare Worker serves the static build from `dist/`.

With Node.js 24 and npm, run `npm ci` and `npm run dev`. Run `npm test` for the calculation and hook tests, then `npm run build` and `npm run test:browser` for the production browser checks. Install Chromium once with `npx playwright install chromium` if needed.

`npm ci` enables the [pre-push hook](./.githooks/pre-push). It checks every outgoing commit title against [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example `feat(budget): add shared goals`.
