# First tests with a real AI

The 18 runs took place on 24 December 2026 UTC (25 December in India, UTC+05:30). Both round reports show start times in UTC.

18 tests, 32 visits, 158 steps. Nothing was scripted: a free model on an ordinary computer (`gemma3:4b`, and `qwen2.5:3b` at the start) saw each page and chose every step itself. It wasn't told that anything was broken. Two visitors were used: "In a hurry" and "Careful reader".

- [Round 2: every step](round-2/RUNS.md), after fixing what round 1 showed. This is the one to read.
- [Round 1: every step](round-1/RUNS.md), including the runs that went wrong.

## Round 2

| Site | Goal | What happened | Was Misclick right? |
|---|---|---|---|
| Practice shop, button broken | Add a keyboard to the cart | Both pressed "Add to cart" 4 to 6 times, then left | Yes. The button does nothing |
| Practice shop, after the fix | Same | Both added it once and stopped | Yes. No false alarm |
| demo.playwright.dev/todomvc | Add milk to the list, then mark it as done | Both typed "Milk", never pressed Enter, and left thinking it was saved | Yes. The page has no "Add" button |
| demoblaze.com | Add a phone to the cart | One added it, but was annoyed that the page showed no sign of it | Partly. The other visitor was already on the cart page and kept pressing "Cart", so "Cart does nothing" is a false alarm |
| sweetshop.netlify.app | Add sweets to the basket | One kept pressing the basket link. One quit after opening the shop, and Misclick noticed that nothing had been added | No. Both were the AI's own mistakes, not the site's |
| webscraper.io test shop | Find the price of a tablet | One wandered onto the company's own pricing page. One read a laptop's price and said it was a tablet's | No. Misclick believed the second one |

Read by hand, 7 of the 12 visits made sense and 5 were the AI's own mistakes, all of them on busier pages. That's the main limit right now. A stronger model should do better, but that hasn't been tested.

## What round 1 broke, and what changed

| Problem | Change |
|---|---|
| Visitors kept adding the keyboard after it was already in the cart | They're now asked whether they're done before each step |
| Visitors pressed the same dead button up to 15 times | They leave after a few failed tries, depending on their patience |
| A store's "Product added" pop-up was invisible, so a working button was reported as broken | Pop-ups are read, and count as a reaction |
| "I'm done" was believed without checking | A second look compares the goal with what really happened |
| Clean visits were marked "got stuck" because the AI said so | It needs evidence: a failed click or real confusion |

## Keep in mind

- These are small numbers: two visitors per site and one run each. Don't turn them into percentages.
- "The practice shop" was built for this project. The other four are public sites made for people to practise testing on.
- AI visitors aren't people. The comparison with real people (`/try`) hasn't been run yet.
