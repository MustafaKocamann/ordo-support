# Ordo Support

**A ticket system for the support team behind Ordo, the CRM.** Customers raise tickets by email or phone, the team logs and answers them in one place, and everyone can see what is waiting, what is late and whether customers are happy with the answers.

Ordo Support is a companion app in the Ordo suite. It has its own repository and its own database, and it does not read Ordo's data. This first version runs on one computer, with no sign-in, for a support team of four.

[![CI](https://github.com/MustafaKocamann/ordo-support/actions/workflows/ci.yml/badge.svg)](https://github.com/MustafaKocamann/ordo-support/actions/workflows/ci.yml)
[![E2E](https://github.com/MustafaKocamann/ordo-support/actions/workflows/e2e.yml/badge.svg)](https://github.com/MustafaKocamann/ordo-support/actions/workflows/e2e.yml)
![Node.js 24+](https://img.shields.io/badge/Node.js-24%2B-073B4C)
![Python 3.12](https://img.shields.io/badge/Python-3.12-073B4C)

## Contents

- [Why it exists](#why-it-exists)
- [Features](#features)
- [Running the app](#running-the-app)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [API overview](#api-overview)
- [Configuration](#configuration)
- [Testing and CI](#testing-and-ci)
- [Scope of this version](#scope-of-this-version)
- [Contributing](#contributing)
- [Documentation](#documentation)
- [Credits](#credits)

## Why it exists

The business behind Ordo builds and supports software and IT systems for small and mid-sized companies: booking systems, online ordering, patient portals, networks and support plans. Before Ordo Support, the team tracked customer problems in a shared inbox and a spreadsheet. Nobody could see which tickets were waiting, which were late, what a customer was told last, or how satisfied customers were.

Ordo Support answers those four questions on every screen.

## Features

| Area | What the team gets |
|---|---|
| **Ticket list** | Search over subject, customer, organization and ticket number. Filters for status, priority, organization, assignee and SLA state. Sortable columns, 25 tickets to a page, and filters kept in the address so a refresh keeps them. |
| **Ticket detail** | The full conversation, oldest first: customer messages, replies, internal notes and an entry for every status, priority or assignee change. Reply, add a note, record the customer's answer, and change status, priority or assignee from one page. |
| **SLA targets** | First-reply and solve targets per priority, with time left, a "close to target" mark and a breached flag in the list and on the ticket. |
| **Knowledge base** | Help articles with title, category and body. Search, write and edit articles, link them to tickets, and see which tickets use each article. |
| **Customer satisfaction** | A rating page for solved tickets (1 to 5, with an optional comment), one rating per solve cycle, shown on the ticket and in the list. |
| **Dashboard** | Summary tiles and weekly charts: ticket volume, satisfaction over time, median first reply, median time to solve and SLA breaches by priority. |

SLA targets are counted in calendar hours from creation, with no pauses:

| Priority | First reply | Solve |
|---|---|---|
| Urgent | 1 hour | 4 hours |
| High | 4 hours | 1 day |
| Normal | 8 hours | 3 days |
| Low | 1 day | 1 week |

The app ships with realistic sample data: about 150 tickets from the past three months across 24 customer organizations, about 15 knowledge base articles, and ratings on most solved tickets. Dates are relative to today, so a fresh copy always looks current. All names are made up and email addresses use the reserved `.example` domain.

## Running the app

You need [Node.js](https://nodejs.org) 24 or later and [uv](https://docs.astral.sh/uv/) installed. Google Chrome is needed for the end-to-end tests only.

```
npm run dev
```

The first run fetches the frontend and backend packages, then starts both and prints the address. Open <http://localhost:5180> (the API is on port 8780). The database is a SQLite file at `data/support.db`, created and filled with the sample data on first start. Press Ctrl+C to stop.

What it does so far:

- A sidebar with Tickets, Knowledge base and Dashboard.
- The ticket list is the landing page. It shows about 150 sample tickets, 25 to a page, with a search box over subject, customer, organization and ticket number, filters for status, priority, organization and assignee, and columns you can sort. The filters are kept in the address, so a refresh keeps them.
- New ticket adds a ticket on behalf of a customer. It is saved to the database and is still there after a refresh or a restart.
- The knowledge base lists about 15 help articles as cards, with a search box over title, category and text, and a category filter. New article and Edit article open a form with a title, category and body. An article page shows the tickets linked to it. On a ticket page, the Knowledge base box lists linked articles, lets you unlink one, and searches the articles to link another.
- The dashboard shows five summary tiles and five charts by week (at least the last 13 weeks, and back to the oldest ticket): ticket volume by week and satisfaction over time (line charts), and median first reply, median time to solve and SLA breaches by priority (bar charts). The numbers are computed from the tickets in the database by `GET /api/dashboard`.
- Clicking a ticket opens its page: the conversation oldest first (customer messages, replies, internal notes shown in yellow, and an entry for every status, priority or assignee change). From there you can reply, add an internal note, record the customer's answer, and change status, priority or assignee. The first reply sets the first answered time; a note does not. Replies and notes are written as the ticket's assignee.
- SLA targets: each priority has a first-reply and a solve target (Urgent 1 h and 4 h, High 4 h and 1 day, Normal 8 h and 3 days, Low 1 day and 1 week), counted in calendar hours from creation with no pauses. The list shows the time left on each, marks a target as close when a quarter of it is left, and flags a ticket as breached when a target is past or was missed. Filter the list to breached or close-to-target tickets with the SLA filter. The ticket page shows the same two targets in an SLA panel, with the due time of each, and updates after a reply or a status or priority change. The list and the ticket page also refresh every minute so the countdowns stay current.
- Customer satisfaction: a solved ticket has a satisfaction page at `/satisfaction/<ticket number>` where the customer rates the answer from 1 to 5 and can leave a comment. It has no team navigation and takes one rating per solve cycle: if the ticket is reopened and solved again, the customer can rate it again. The old rating is kept as history, and the list, the dashboard and the ticket page use the rating for the current solve. The ticket page shows the link (or the rating and comment once given), and the ticket list has a sortable Rating column. No email is sent, so open the link from the ticket to try it.

Other commands:

- `npm run seed` resets the database to the sample data, after asking.
- `npm test` runs the type checks, the frontend and backend unit tests and the end-to-end tests. The end-to-end tests start the app themselves on ports 5190 and 8790 with a database of their own.
- `npm run check:quick` runs the same without the end-to-end tests. CI runs it on every push, and runs the end-to-end tests too on pull requests into `main`.

## Architecture

```mermaid
flowchart LR
    Browser["Browser<br/>React + Vite<br/>:5180"] -- "/api (Vite proxy)" --> API["FastAPI backend<br/>uvicorn<br/>:8780"]
    API -- "SQLAlchemy Core" --> DB[("SQLite<br/>data/support.db")]
    Seed["Sample data<br/>(first start or npm run seed)"] --> DB
```

| Layer | Technology | Notes |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, React Router, Recharts | In `frontend/`, an npm workspace. Talks to the backend only through its JSON API. |
| Backend | Python 3.12, FastAPI, SQLAlchemy Core, Pydantic, uvicorn | In `backend/`, managed by uv (`pyproject.toml` and `uv.lock` at the repo root). |
| Database | SQLite | One file, created and seeded on first start. Every change survives a refresh and a restart. |
| Tooling | npm scripts in `scripts/` | The same commands on Mac, Linux and Windows. |

Design choices worth knowing:

- **One process pair, no infrastructure.** SQLite and a local API keep setup to two prerequisites (Node and uv), which fits a single-team trial on one computer. A move to a server database would sit behind SQLAlchemy Core.
- **SLA and dashboard numbers are computed on the backend** from the tickets in the database, so the list, the ticket page and the dashboard always agree.
- **Ports of its own.** Support runs alongside Ordo and Ordo Status on the same computer, so it uses 5180 and 8780, and the tests use 5190 and 8790.

## Project structure

```
ordo-support/
├── backend/
│   ├── support/            FastAPI app: API, database, SLA, dashboard, search, seed
│   └── tests/              pytest unit and API tests
├── frontend/
│   └── src/
│       ├── pages/          Ticket list, ticket detail, knowledge base, dashboard, satisfaction
│       └── components/     Badges, timeline, dialogs, SLA and satisfaction panels
├── e2e/                    Playwright end-to-end tests, one spec per feature
├── scripts/                dev, seed and test runners used by the npm scripts
├── docs/                   Intent (what to build) and tech stack (how to build it)
├── .github/workflows/      CI (quick checks) and E2E (browser tests)
├── package.json            Root npm scripts and workspace
└── pyproject.toml          Backend package and Python dependencies
```

## API overview

All endpoints are under `/api` and return JSON. The frontend reaches them through the Vite proxy.

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/meta` | Agents, organizations, contacts and other lookup data for the forms and filters |
| `GET` | `/api/tickets` | Ticket list with search, filters, sorting and paging |
| `POST` | `/api/tickets` | Create a ticket |
| `GET` | `/api/tickets/{id}` | One ticket with its conversation and events |
| `PATCH` | `/api/tickets/{id}` | Change status, priority or assignee |
| `POST` | `/api/tickets/{id}/messages` | Add a reply, an internal note or a customer answer |
| `GET`, `POST` | `/api/tickets/{id}/satisfaction` | Read or submit the customer's rating |
| `GET`, `POST` | `/api/articles` | List and search articles, or create one |
| `GET`, `PUT` | `/api/articles/{id}` | Read or edit an article |
| `GET` | `/api/tickets/{id}/articles` | Articles linked to a ticket |
| `PUT`, `DELETE` | `/api/tickets/{id}/articles/{article_id}` | Link or unlink an article |
| `GET` | `/api/dashboard` | Summary tiles and weekly chart data |

While the app is running, FastAPI's interactive API docs are at <http://localhost:8780/docs>.

## Configuration

The defaults need no setup. These environment variables change them, mainly for the tests:

| Variable | Default | Purpose |
|---|---|---|
| `SUPPORT_FRONTEND_PORT` | `5180` | Port for the web app |
| `SUPPORT_BACKEND_PORT` | `8780` | Port for the API |
| `SUPPORT_DB` | `data/support.db` | Path to the SQLite database file |
| `SUPPORT_NO_RELOAD` | unset | Set to any value to turn off backend auto-reload |

## Testing and CI

| Level | Tool | Location |
|---|---|---|
| Frontend unit tests | Vitest and Testing Library | `frontend/src/**/*.test.tsx` |
| Backend unit and API tests | pytest | `backend/tests/` |
| End-to-end tests | Playwright Test with Google Chrome | `e2e/` |

Commands:

```
npm test               # everything: type checks, unit tests and end-to-end tests
npm run check:quick    # type checks and unit tests only
npm run test:backend   # backend tests only
npm run test:frontend  # frontend tests only
npm run test:e2e       # end-to-end tests only
```

The end-to-end tests start the app themselves with a database of their own, so they never touch `data/support.db`.

GitHub Actions runs two workflows:

- **CI** (`.github/workflows/ci.yml`) runs `npm run check:quick` on every push to any branch.
- **E2E** (`.github/workflows/e2e.yml`) runs the Playwright suite on pull requests into `main`. It is a required check before merge, and test results are uploaded when it fails.

## Scope of this version

Not included in this version, by design: sign-in or permissions, email or phone integration, a customer portal beyond the satisfaction page, attachments, business hours or holidays in the SLA clocks, AI features, dark mode, and a layout for phones.

## Contributing

- Work on a branch of your own and open a pull request into `main`. Nobody pushes to `main` directly, and the lead reviews and merges every pull request.
- Keep each pull request to one feature, add tests for what you build, and make sure `npm test` passes before you open it.
- Follow `.claude/skills/brand/SKILL.md` for any screen, so Support matches the rest of the Ordo suite.
- Keep the "Running the app" section of this file up to date with what the app does.

## Documentation

- [`docs/intent.md`](docs/intent.md): what to build, feature by feature, with the sample customers
- [`docs/TECH_STACK.md`](docs/TECH_STACK.md): how to build it, with the commands and the ports
- [`.claude/skills/brand/SKILL.md`](.claude/skills/brand/SKILL.md): Ordo's fonts, colors and tone
- [`CLAUDE.md`](CLAUDE.md): working rules for coding agents in this repository

## Credits

Ordo Support grew out of the [Accountable](https://github.com/ed-donner/accountable) course project.
