# ShelfCount

ShelfCount is a stock app for shops, made to be used on a phone. You count what is on the shelves, it works out what runs out next. The sample data is a small supermarket, but you can swap in your own products and categories.

| Home | Stock | Stock count | Charts |
| --- | --- | --- | --- |
| ![Home screen with total stock and products that run out first](docs/home.jpg) | ![Stock list with plus and minus buttons](docs/stock.jpg) | ![Guided stock count with a number pad](docs/count.jpg) | ![Stock history with units sold and received](docs/charts.jpg) |

## Try it

The demo runs in your browser with made-up data. It has no server behind it, so nothing you type leaves your computer.

```bash
npm run demo
```

Open the address it prints and pick a role on the sign-in page. Or sign in yourself with `admin`, `editor` or `viewer` and the password `demo1234`.

## Roles

| | Admin | Stock editor | Viewer |
| --- | :---: | :---: | :---: |
| See stock, sales and charts, share the stock | ✓ | ✓ | ✓ |
| Change quantities, do a stock count | ✓ | ✓ | |
| Bulk edit stock and daily sales | ✓ | | |
| Manage products, categories and users, reset the stock | ✓ | | |

The server checks these rules on every request. The app also hides the buttons you can't use, but that is only to keep the screen clean.

| Bulk edit | Users |
| --- | --- |
| ![Changing many products in one step](docs/bulk-edit.jpg) | ![List of users with their roles](docs/users.jpg) |

## What it does

The home screen shows which products run out first, based on current stock and daily sales.

A stock count walks you through the products one at a time. You can stop halfway and pick it up later, and you see every difference before anything is saved. If you need to change a lot at once, bulk edit can add to, subtract from or set the values of a whole category in one go.

Charts show stock, units sold and units received for the last week, month or year, or since the beginning.

Several phones can work on the same stock. Each one sends only what it changed, and if the connection drops it keeps your edits and tries again.

The admin adds people, changes their role, gives them a new password or turns off their access. It takes effect right away, even if they are signed in.

## How it is built

Plain JavaScript, HTML and CSS. There is no framework and no build step. The back end is a Cloudflare Worker with a SQLite-backed Durable Object.

```text
public/js/shared/   stock rules, roles, passwords and the back-end service, used by both versions below
public/js/demo/     runs that service in the browser, with sample data in localStorage
public/js/views/    one file per screen
worker/             runs the same service on Cloudflare
tests/              automated tests for the rules above
```

The demo and the Worker run the same service code. The demo behaves like the real app because it is the same code, and the tests cover both.

All the stock lives in one Durable Object. Changes from different phones go through it one at a time, so nobody overwrites anybody else.

Passwords are stored as salted PBKDF2 hashes. Session tokens are signed and carry a version number, which means a new password or a disabled account ends every open session. After five wrong passwords, that address is blocked for 15 minutes.

One thing the charts get wrong: sales are worked out from how much the stock drops. If a category gets a delivery, part of that day's sales is hidden.

## Tests

```bash
npm test
```

## Deploy to Cloudflare

Set `DEMO_MODE` to `false` in `public/js/config.js`, then:

```bash
npm install
npx wrangler secret put ADMIN_PASSWORD
npm run deploy
```

Sign in as `admin` with that password. You add everyone else from inside the app.

For local development, copy `.dev.vars.example` to `.dev.vars`, choose a password and run `npm run dev`.

### Configuration

| Name | Where it is set | Purpose |
| --- | --- | --- |
| `ADMIN_PASSWORD` | Cloudflare secret, or `.dev.vars` locally | Password of the first admin account |
| `DEMO_MODE` | `public/js/config.js` | `true` runs in the browser with sample data, `false` uses the Worker |
| `BACKUPS` | `wrangler.toml` | KV namespace for daily stock backups, kept for 35 days |

There are no secrets in this repository. `ADMIN_PASSWORD` is marked as required in `wrangler.toml`. The server reads it only while there are no users yet, and saves a salted hash of it. It also generates its own key for signing sessions.

## About this project

I already use a stock app like this one. ShelfCount is the general version, with made-up data. I decided what it should do, chose the features and tested it.
