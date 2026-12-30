# Misclick

**Project timeline.** Development began in late October 2026 and continued through November and December. Model training and testing ran alongside development.

**Find out where people get stuck on your website, before they leave.**

![Two AI visitors tried to buy a keyboard from a practice shop. Both gave up, because "Add to cart" does nothing.](docs/misclick.png)

Misclick sends AI visitors to use a website the way customers would. It shows the exact spot where they get stuck, tells you what went wrong, and can write a fix and test it again.

- **Different kinds of visitors.** Someone in a hurry, a careful reader, someone on a phone, someone using only a keyboard, and more.
- **Proof, not just opinions.** Misclick checks for itself whether a click did anything. It also catches visitors who think they're done when they aren't.
- **Real visitors too.** Add one line to your own site to see where real people struggle.

The picture is from a real test: a small free AI model chose every step, and nobody told it the button was broken. [See every test so far, including what it got wrong.](results/first-live-tests/README.md)

You need Node 20 or newer.

## 1. Set it up (once)

    npm run setup

This installs one package and a browser for the visitors to use.

**Give the visitors a brain.** Either:

- **Claude:** copy `.env.example` to `.env` and paste an API key from https://platform.claude.com after `ANTHROPIC_API_KEY=`. This is paid separately from a Claude subscription. A visitor costs roughly a cent or less with the default small model. Drafting a fix uses a bigger model and costs a few cents.
- **Free:** install Ollama (https://ollama.com), download a model, and leave it running. It's slower, and small models make weaker visitors. `gemma3:4b` was the best small one tried so far: `ollama pull gemma3:4b`, then set `OLLAMA_MODEL=gemma3:4b` in `.env`.

Never put your key in a chat, in the code or on GitHub. `.env` is already kept out of git.

## 2. Test a website

    npm start

Open http://localhost:4000, choose a password, and press one of the practice sites, or paste your own.

- **Eight visitors to choose from.** Some really are different: "On a phone" gets a phone-sized touch screen, "Zoomed in" sees a small part of the page at 200%, and "Keyboard only" can't use anything the keyboard can't reach.
- **Two kinds of evidence.** Misclick measures what happened (the click did nothing, an error appeared) and separately records what the visitor said. The report tells you which is which.
- **Only test sites you own or have permission to test.** Misclick follows robots.txt, never types passwords or card numbers, and stops before the final button on real orders. Other forms can really be submitted, so tell the site's owner first.

## 3. Fix what they find

Open "Draft fixes too" and give the folder with the site's code. Then press **Draft a fix** on any problem.

1. The AI reads the code around the problem and suggests a small change. The parts it reads are sent to your AI model.
2. The change is applied to a **copy**. Your files aren't touched. Edits that don't match the code exactly are refused.
3. **Send the visitors back in** runs the same people on the copy and shows before and after.
4. **Open a draft pull request** puts it on its own branch on GitHub, if the folder is a git repository and you're signed in with `gh auth login`. Nothing is merged.

To save tests as a readable folder, run `node report.js results/my-test RUN_ID`. The ID is at the end of the test's address.

Step 3 works for sites made of plain HTML, CSS and JavaScript files. For React, Next.js and similar, apply the change yourself and run the test again.

## 4. Find out if AI visitors are right

This is what sets the project apart. People and AI visitors do the same six tasks, each with a version that works, one that's confusing and one that's broken.

1. `npm run share` prints a link ending in `/try`. Send it to friends on computers. Keep the window open while they do it.
2. Press **Send the AI visitors through the test** on the "AI vs people" page. That's 36 visits.
3. The page then says "AI visitors found X of the Y problems that stopped people". A part only counts once 3 people have tried it, so aim for at least 10 friends.

To delete someone's results, stop Misclick and run `node forget.js THEIR-CODE`.

## 5. Watch real visitors

    <script src="http://localhost:4000/misclick.js" data-site="my-site" async></script>

Add this to your own site and "Real visitors" shows people live. It never records typed text. With `data-consent="wait"` it records nothing until your cookie banner calls `misclick.start()`. **Scoring rules** is where you decide what counts as stuck, and `npm run train` teaches a small model from your friends' test, saved only if it beats your rules on people it hasn't seen.

## Files

| File | What it does |
|---|---|
| `ai/visit.js` | One AI visitor: what it sees, how it decides, how it moves the mouse |
| `ai/people.js` | Who the visitors are. Add your own here |
| `ai/run.js` | Runs a group, and works out where people get stuck |
| `ai/fix.js` | Drafts a fix, tries it on a copy, opens a draft pull request |
| `public/faces.js` | Draws the visitors' pixel faces and their moods |
| `ai/compare.js` | Sends AI visitors through the friend test |
| `ai/brain.js` | Talks to Claude or Ollama |
| `public/misclick.js`, `public/engine.js` | Notices behaviour on a page, and scores it |
| `public/style.css` | The look. Colours and fonts are at the top |
| `report.js` | Saves finished tests as a folder |
| `train.js`, `share.js`, `login.js`, `server.js` | Training, public link, password, server |

`test/sample.jsonl` is simulated. Don't quote numbers from it.
