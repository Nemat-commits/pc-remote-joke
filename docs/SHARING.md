# 👥 Sharing access with someone else — plainly

Short answer: **yes, you send them the link and a key.** But there's a right
way and a wrong way to do it.

---

## What the two things are

| Thing | What it's for | Analogy |
|---|---|---|
| The **link** (`https://....trycloudflare.com`) | Where to connect | The address of your house |
| Your **key** | Who is allowed in | The front-door key |

Your PC is the house. Nobody can get in without both.

## ⚠️ Don't give away *your* key

If you send your personal key, that person can:

- get in **any time** while the tunnel is up,
- and you have **no way to know** which of you is connected — and no way to
  revoke just them, short of changing the key and re-sending it to everyone.

## ✅ Give each person their own key (one command)

The app supports **up to 3 keys — one per person.** In a terminal in this
folder:

```
npm run key new brother
```

It prints a brand-new key for that person. Then:

1. **Restart the agent** (close `START.bat`, open it again).
2. Send them **two things**: the tunnel link + *their* key.

When they no longer need access, cut them off alone:

```
npm run key            # shows 1. ... 2. ...
npm run key remove 2   # removes the 2nd key
```

Then restart. Everyone else keeps working; that person is locked out.

## The full recipe

1. **On your PC:** double-click `START.bat` → your PC is serving
   `http://localhost:3000`, and prints the keys it accepts.
2. **In a terminal:** `npm run key new <name>` → get their key. Restart the
   agent.
3. **Double-click `TUNNEL.bat`** → it prints a public address like
   `https://three-random-words.trycloudflare.com`.
4. **Send that person:** the link + their key.
5. **They:** open the link in a browser, paste the key, press Connect. They
   see your screen and can move the mouse and type.
6. **To stop sharing:** close the tunnel window. Public access ends
   immediately. (Closing `START.bat` stops everything.)

## The AI agent case

An AI agent (or a script) is just another client. Give it:

- the same link, and
- **its own key** (so you can revoke it without disturbing anyone), and
- the API docs: `docs/AI-AGENT.md` (REST endpoints or the MCP server).

It does not need your personal key.

## Who can control at once?

- Up to **3 people/agents** can be *connected* at the same time.
- Only **one** of them holds the controls at any moment (the app shows who).
  Others see the screen but their clicks are ignored until control is free.
  This is the "one-to-one control" behaviour.

## Rules of thumb

- **The link changes every time** you start the tunnel. Send the current one,
  not an old one from yesterday.
- **The link is temporary.** Close the tunnel and the address is dead — even
  for someone who saved it.
- **Treat a key like a password.** Send it in a private message, not a public
  group.
- **Turn it off when done.** Closing the tunnel is your off switch. Do that
  after every session; opening it again is one double-click.
- **Anyone with the link + a valid key has full control of your PC** — they can
  open your files, your browser, your email. Only share with people you'd let
  sit at your keyboard.

---

## "It connected but the screen is black"

That's a capture problem, not an access problem — the key worked. See
**`docs/BLACK-SCREEN.md`**. Short version: unlock the PC, wake the monitor,
and check `blackFrames` in `/api/status`.
