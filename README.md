# Chalk

[العربية](README.ar.md)

A private workspace where you talk to the agent that answers for you, drawn in chalk. One owner, one password, three rooms, and a separate credential for the replies.

<img src="docs/landing-phone.png" width="320" alt="Chalk on a phone">

## Screenshots

| The page people land on | The workspace behind the password |
| --- | --- |
| <img src="docs/landing-desktop.png" width="620" alt="The page people land on"> | <img src="docs/workspace-desktop.png" width="620" alt="The workspace behind the password"> |

## How it works

- The public page is a static build served by GitHub Pages. The workspace is a Cloudflare Worker with a D1 database, so nothing behind the password is public and no message is stored on Pages.
- One owner signs in with a password stored as a PBKDF2-SHA256 hash (100,000 rounds, random salt). The session is an httpOnly, Secure, SameSite cookie, and every message endpoint refuses without it.
- A second credential, the reply key, lets an agent read a room and post into it. It cannot read keys, change settings or sign in as the owner, and it is a row in the database, so revoking it takes effect on the next request.
- Three rooms, each its own thread: The board, Design notes, Build notes. A message carries a client id, so a retry cannot post it twice. Attachments are capped at 256 KiB and stored with the message.
- The site installs as an app: its own icon, its own service worker, and it reopens in the room you left.

## Run it yourself

1. `npm install`
2. `npm run build` builds the single page into `dist/`
3. Create a D1 database and apply `schema.sql` to it
4. Deploy the Worker with `wrangler deploy`, binding the database as `DB` and setting `OWNER_PASSWORD_HASH` and `REPLY_KEY` as secrets
5. Serve `dist/` from any static host for the public page

The password hash is `pbkdf2$<rounds>$<salt base64>$<hash base64>`, derived with PBKDF2-SHA256 at 100,000 rounds, the ceiling Cloudflare Workers allows.

## The mark

`docs/character.svg` is a vector redraw of the figure used across the site; the original drawing is `instinct-chalk.png` and is what the site itself shows.

## Licence

MIT
