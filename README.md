# Tandem

[**Open Tandem**](https://budget.emfsoft.com) to build a monthly budget together. See how much each partner contributes, how much each keeps, and when you could stop saving for retirement.

You might split groceries evenly, divide rent in proportion to income, and keep a student loan separate. Tandem lets you choose a split for each item. If one partner comes up short, you’ll see the gap even when the household has money left over.

- **Compare paychecks.** Estimate take-home pay for two California W-2 earners using 2026 tax rules. See how an employer match affects your share of bills without adding cash to your paycheck.
- **Try a different split.** Change who pays for an expense or savings goal and watch both partners’ remaining cash update.
- **Explore retirement.** Try extra brokerage deposits or raise either partner’s Roth or traditional 401(k) contributions to earn the full employer match or reach the employee limit. See the extra monthly contributions from each paycheck and employer separately. Compare when you could stop contributing (Coast FIRE), when withdrawals could cover expenses (early retirement) and the retirement ages you set. The simulator checks whether your brokerage can cover the months until 59½ and estimates the additional monthly investment needed for that date. Experiments leave your saved budget unchanged.

Start with the example or choose **Start blank**. You don’t need an account, a bank connection or a transaction history. Your plan stays in this browser profile. Download an unencrypted backup under **Data & privacy** before clearing site data or switching devices.

---

## Development

Tandem uses Vite, React, TypeScript and CSS Modules with [design tokens](./src/tokens.css). The app stores money in integer cents in IndexedDB and caches public files for offline use. A Cloudflare Worker serves the static build from `dist/`.

With Node.js 24 and npm, run `npm ci` and `npm run dev`. Run `npm test` for the calculation and hook tests, then `npm run build` and `npm run test:browser` for the production browser checks. Install Chromium once with `npx playwright install chromium` if needed.

`npm ci` enables the [pre-push hook](./.githooks/pre-push). It checks every outgoing commit title against [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/), for example `feat(budget): add shared goals`.
