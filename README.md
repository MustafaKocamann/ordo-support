# Accountable Support

The starting point for the optional Claude Code Projects lesson at the end of Week 2 Day 4. Accountable Support is a ticket system for the support team behind [Accountable](https://github.com/ed-donner/accountable).

Make your own copy with **Use this template** rather than a fork. The steps are in [course/instructions.md](course/instructions.md).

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
