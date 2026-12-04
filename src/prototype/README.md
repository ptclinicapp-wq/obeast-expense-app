# กระเป๋าเรา prototype

Double-click `Open-Prototype.cmd` in the project root, or run `npm.cmd run prototype` from its terminal. This starts Vite at `http://localhost:5173/prototype` and opens the browser. Keep that terminal window open while using the prototype; closing it stops the server. This launcher runs on the user's desktop, so the browser and server share the same local environment.

If port 5173 is already in use, Vite reports the conflict instead of moving the prototype to another port (a different port would have a different localStorage origin). Use the existing server if it belongs to this project, or close its terminal before restarting the launcher.

The prototype keeps its data under `krapao-rao-ux-prototype-v1` in this browser's localStorage. Its records are separate from the original application's `paoTimMoney` IndexedDB database. Use the import link in the footer on an untouched new ledger, in the same browser and origin as the original app. It previews a read-only snapshot and offers a JSON backup before copying supported THB transactions, categories, projects and savings. Source records remain unchanged. Ambiguous payer, share or saving records block the copy with their IDs. JPY records and projects, recurring rules, monthly budgets, archive status and times are not transferred; they remain accessible in the original app at `/`. The copy does not synchronize with the original app. Check totals after importing. A new ledger starts without example financial records; an unreadable existing ledger is not overwritten.

## Transactions and history

- Add or edit personal and shared expenses, income, categories, savings goals and projects.
- Shared expenses support half, percentage and custom amount splits, rounded to satang while preserving the bill total.
- Open an entry and choose **ลบรายการ** to delete it after confirmation. Existing payment records remain in the ledger.
- Project cards open history for **ทุกเดือน**. History filters can then restrict the month, payer, project, type and search text. Opening history from the overview follows the overview's selected month.

## Payments

- Payments reduce debt without creating additional income or expenses.
- A payment assigned to a project updates both that project's balance and the overall balance.
- **ทุกโปรเจกต์ + ทั่วไป** applies a transfer to general expenses first, followed by projects in stored order, considering only outstanding balances in the transfer's direction. The form previews each allocation before saving.
- Opposite-direction balances remain assigned to their projects. The sum of all scope balances always equals the overall balance, even when that overall balance is zero.
- Allocations share a `transferId` and display as one transfer in the overall payment history. Cancelling a transfer reverses all its allocations after confirmation; the dialog shows the full transfer amount even when opened from one project's history.
- Older payment records without `transferId` remain supported.

## Verification

`npm.cmd test` includes calculation, payment allocation, cancellation, validation and history regression tests in `tests/prototype.test.mts`. `npm.cmd run build` checks TypeScript and creates the production build.
