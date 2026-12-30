# Hearth — user guide

A shared dashboard for a household. Today it handles who is in the household
and what each person can see. Money, Marriage and Family are placeholders for
now — the navigation is real, the pages behind most of it are not built yet.

---

## Starting it up

```bash
make dev      # starts everything, keeps the logs on screen
make seed     # creates the household and prints your sign-in details
```

Then open **http://localhost:5173**.

`make seed` prints something like:

```
Seeded the household "Andreas & Christine".
  Andreas:            andreas@hearth.family / hearth-dev-password
  Christine's invite: http://localhost:5173/invite/hearth-dev-invite-token
```

Stop everything with `make down`. Your data survives; the database lives in a
Docker volume. To start genuinely fresh, remove that volume:

```bash
make down
docker volume rm hearth_hearth-pgdata
make up && make seed
```

---

## Signing in

Use the email and password `make seed` printed.

**If you would rather not type a password**, choose *Email me a one-time
sign-in link*. In development all mail is caught by **Mailpit** at
**http://localhost:8025** — open it, find the message, click the link. The link
lasts 15 minutes and works once. You can request three per hour. If you have
forgotten your password, this is how to get back in: after the link signs you
in, a banner lets you set a new password without typing the old one, for 15
minutes. Only an **emailed** link does this: a link the Telegram bot sends
signs you in but still asks for the current password, because a chat can be
connected by anyone already signed in to your account.

**Three wrong passwords locks the household for 15 minutes.** Not just that
account — everyone's password sign-in. The screen counts down as you go: "Two
tries left", then "One try left".

A magic link still works while the household is locked. That is deliberate — it
is the way back in. If you would rather not wait or use email:

```bash
make unlock-household
```

**Forgotten the password entirely:**

```bash
make reset-password EMAIL=andreas@hearth.family
```

It asks for the new password on screen without showing it, and signs out
everywhere that account was logged in.

---

## Adding people

Two kinds of people live in a household.

**Adults** get an email address, a password and full access. They are *owners* —
equals, with no hierarchy between them.

**Children** are members without accounts. They appear in the household, they
can be given or denied access to specific areas, but they cannot sign in. The
kids' view is not built yet.

### Inviting someone

Go to **Settings → Members → + Invite**. Give a name, choose a role, and pick
what they can access. For an adult, add their email; they get an invite link.
For a child, the email is optional — leave it out and they are simply added.

An invite lasts **7 days** and works once. The person opening it chooses their
own password, between 12 and 256 characters.

If you are already signed in when you open someone else's invite link, Hearth
warns you first — accepting it will sign you out and sign them in. That matters
on a shared laptop.

### What each person can access

Four switches, per person, in **Settings → Members**:

| | |
|---|---|
| **Calendar** | the shared family calendar |
| **Chores & allowance** | chores and pocket money |
| **Money & balances** | accounts, budget, bills — **off for children by default** |
| **Marriage** | the parents' private space — **never available to a child** |

Owners always hold all four. Turning one off for an owner is not possible;
demote them first if that is really what you want.

**The household must always keep at least one owner.** Removing or demoting the
last one is refused, with an explanation.

Changing someone's access signs them out of any other device, so the change
takes effect immediately rather than whenever they next reload.

---

## Spaces

The sidebar is built from *spaces* — groups of related pages.

| Space | Who sees it |
|---|---|
| **Money** | anyone given the Money access switch, adults or children |
| **Marriage** | parents only, always |
| **Family** | everyone in the household |

You can add your own in **Settings → Spaces → + New space**, choosing whether it
is visible to **Everyone** or **Parents only**. A third option, *Custom*, is
shown but not yet available — per-space membership is not built.

Each person only ever sees the spaces they are entitled to. A child with only
Calendar access sees Family and nothing else.

---

## Settings

**Members** — everyone in the household, their role, and their four access
switches. Children show their age. Email addresses are visible to owners only.

**Spaces** — the spaces in the sidebar and who each is for. Money reads
"Parents" until a child is given the Money switch in **Members**; then it
counts them: "Parents and 1 kid", "Parents and 2 kids".

**Currency & region** — your primary currency, whether to show a second currency
alongside it, how the exchange rate is obtained, and your household's **time
zone**.

The primary currency can be changed until you add your first investment
holding. From then on it is shown as text with the line "Can't be changed
while you hold investments": every holding records what it cost in the
currency you kept books in at the time, and Hearth cannot restate that in
another one. Archiving the holding does not unlock it.

A household has a second currency only if one was set for it; there is no
control to choose one yet. Without one, the row reads "Second currency: None
set" and there is no switch.

The time zone decides which day is "today" for everyone in the household. It
is set from your browser when you create the household, and an owner can
change it here; the line under the control shows today's date in the zone you
have picked, so you can check it before you save. Every date Hearth works out
follows it: the date a new transaction or payment starts on, which month the
ledger and the budget open on, which bills count as paid this month, which
month a retro is for. A member who is travelling sees the household's date,
not their own: one household, one calendar. Changing the zone does not alter
anything already saved.

**Notifications** — four reminders: bills due, overspending, the monthly
check-in, and the weekly summary.

Only owners can change any of these. Everyone can see them.

**Your sign-in** — yours alone, for anyone in the household. Nothing here
changes anyone else's access.

- **Change password**: type your current password and a new one (at least 12
  characters). You stay signed in on this browser. Every other device is
  signed out, your API tokens stop working and your Telegram chat is
  disconnected, so re-create the tokens your scripts need and connect the
  bot again from **Access**. Three wrong current passwords lock this check
  until 15 minutes pass with no more wrong tries; signing in is not
  affected (for an operator, the admin password prompt is locked too).
- **Sign out everywhere**: signs you out on every device, this one included,
  deletes your API tokens and disconnects your Telegram chat. It asks for no
  password, so it works even if you have forgotten yours. Use it if a phone
  or laptop is lost, or you think someone else has been using your account.

If you signed up through Telegram and have no email address, you have no
password yet, so the password form is not shown (signing up through Telegram
does not ask for one), and Sign out everywhere keeps your Telegram chat
connected, because it is how you sign in. To get a password, add an email
(below): you choose the password while finishing.

### Add an email to a Telegram account

If you signed up through Telegram (or were let in through a Telegram invite),
your account has no email address, so Telegram is the only way in. You can add
an email and a password so you can also sign in on the web.

1. Go to **Settings → Your sign-in**. Under "Add an email so you can sign in
   without Telegram", type the email and press **Add email**. You don't choose
   a password yet: that comes in step 3.
2. Hearth's bot sends a link to your Telegram chat. Open it, check the address
   it shows, and press **Approve**. The link works for 15 minutes. If you did
   not ask for this, ignore the message and use **Sign out everywhere**, which
   cancels the request.
3. Hearth emails that address a second link. Open it, check the address and the
   account name it shows, type a new password (12 to 256 characters) and press
   **Finish**. It works for an hour. If you type a password that is too short,
   fix it and press **Finish** again: the link still works. If the address
   already belongs to another account, the email says so instead of giving you
   a link; nothing has changed.
4. The bot tells your chat the email was added. Every browser is signed out
   (including the one you started in) and your API tokens stop working, but your
   Telegram chat stays connected. Sign in with your email and the new password.

The panel in Settings shows where you are: waiting for Telegram, waiting for
your email, done or expired. "Start again" is always there. You can start three
times an hour. Anyone who steals your browser session cannot do this: the chat
has to approve the address, and the password is only chosen from the emailed
link, so a thief can't add their own address and can't choose the password for
yours.

---

## Setting a budget

**Money → Budget.** Only the household's owners can see it. The arrows beside
the month change the month. There is no Save button: each number saves itself.

A **cap** is the most you plan to spend on a category in a month.

### Set a cap

1. Find the category's row and type in its **Cap** box. An empty box says
   "Set cap".
2. Press **Enter**. The cap is saved and the cursor moves to the next one.
   Clicking anywhere else saves it too. **Escape** puts the old number back.

An empty box and `0` are different. **Empty** means no cap: the category is not
part of your budget. **0** means "spend nothing here", so any spending shows as
over.

If a number cannot be saved, it stays in the box with the reason under it. If
you try to leave the page then, Hearth asks "Leave this page?". **Stay** takes
you back to it; **Leave without saving** drops it.

Under a category with no cap you may see "You usually spend about S$75.00."
Press **Use it** to take that number. It is the average of your last three full
months.

Type your **Expected income** at the top to see what is **Left to budget**. The
income is optional.

### Add, rename or archive a category

- **Add:** press **+ New category** under the list, type a name and press
  **Add**. The cursor goes to the new category's cap.
- **Rename or archive:** press **⋯** at the end of the row. Archiving hides a
  category from new spending and keeps its history. To bring it back, open
  **Archived categories** at the bottom and press **Restore**.

You can also make a category while adding a transaction or a bill. Type its
name in the category box and choose **+ Create "…"**. A line above the list
reminds you.

### Start a new month

A new month starts empty. Hearth never fills it by itself. While the month has
no caps, the page offers three ways to start:

- **Copy October** copies the caps of the last month that had any. The button
  names that month.
- **Use my usual spending** sets a cap for each category from what you usually
  spend.
- **Templates** opens your templates (below).

The first two never change a number you have already typed. You can also ignore
all three and type.

### Use a template

A template is a set of caps with a name, such as "Normal month", that you can
use for any month. **Family of four** and **50 / 30 / 20** come with Hearth.

- **Make one:** set the month up the way you like it, press **Templates**, then
  **Save January as a template…**, and give it a name.
- **Use one:** press **Templates**, then **Use** beside it. You see every cap it
  would set, and nothing has changed yet. **Use for January 2027** replaces that
  month's caps with these.
- **Change one:** press **Edit** beside it. You can change the income and the
  caps, remove a category, or add one, and a name you have not used before
  becomes a new category. The template changes only when you press **Save
  template**. A new category is different: it is added to your household straight
  away, even if you then cancel. Leaving with unsaved changes asks you first.
- **Add a new category to your months too:** if you gave the template a new
  category, Hearth then asks whether to add the same cap to this month and the
  later ones that already have caps. Untick any month you want to leave out, or
  press **No, only the template**. A month that already has a cap for that
  category keeps its own number. Past months and empty months are never changed.
- **Rename or delete:** in the same list.

Each month keeps its own copy of the numbers. Changing or deleting a template
never changes a month by itself: only a new category can be added to your
months, and only when you say yes.

### Sort uncategorised spending

If some spending has no category, the list ends with an **Uncategorised** row.
Press **Sort these** and pick a category for each expense. Each choice is saved
straight away. When none are left it says "All sorted".

---

## Logging spending from Telegram

If the install has a bot and you signed in through Telegram at least once,
the same chat takes commands. Only an owner with Money can use them.

```
/spend 84.50 groceries #Groceries
/spend 12 coffee and cake #"Dining out" @"DBS Savings"
/income 6500 salary
/balance
/recent
/help
```

Write the amount in the account's currency, as you would say it: `84.50`
for dollars, `1200` for yen. Put the category after `#` and the account
after `@`; quote a name with spaces. Leave `@account` out and the bot uses
your only cash account — if you have more than one it asks which. The bot
answers with what it saved, and the row appears in Transactions dated today
(by your household's time zone, see Settings) with you as the payer.

If the install has a language model configured (an open-weight model
through OpenRouter), you can also just say it —
"spent 84.50 on groceries at DBS" — and the bot reads it back: "Log expense
84.50 — groceries #Groceries @DBS Savings? Reply /yes or /no." Nothing is
saved until you answer `/yes`, and the offer expires after five minutes.
Without a key the bot understands the slash commands only.

## The bot speaks first: the daily digest

If the install has the digest turned on, each morning the bot sends every
owner with Money one short message per household: bills overdue or due in
the next three days (bills on autopay are left out), and budget categories
at or past 80% of their cap. On a day with nothing to say it stays quiet.

```
Bills due soon:
• Electricity SGD 88.50, Thu 10 Sep

Budget running hot:
• Dining out 84% used (420.00 of 500.00)
```

Send `/nudges off` in the chat to stop it for that phone, and `/nudges on`
to start again. It reaches only owners with Money, because it carries
money.

## How much a household can store

Hearth keeps a generous ceiling on what one household stores, so one family
can never crowd out another on the shared server. No real family is near
any of these; they are there so the service stays quick for everyone.

- **Transactions** — 3,000 in any one month, 100,000 in all.
- **Accounts, categories, goals, bills, holdings, spaces, agreement
  sections** — 200 of each. **Archived ones count**, since these are
  archived rather than deleted.
- **Records** — 20,000 each of goal contributions, bill payments, holding
  buys and sells, valuations, income and retro actions, and of agreement
  proposals.
- **People** — 30 members, 20 invites waiting at once, 20 API tokens in use.
- **Text** — names up to 80 characters, a transaction description up to 200,
  notes up to 500. The boxes stop you typing past the limit.
- **Budgets** — any month from January 2000 to two years ahead. Other months
  open to look at only, and say so at the top.
- **Budget templates** — 200 of your own. Deleting one frees its place.

At a limit the form says which one, for example "This household has reached
Hearth's limit of 200 accounts. Archived accounts count towards it." The
Telegram bot says the same instead of "try again". Remove something to make
room.

### If Hearth says the household is sending too many requests

Each household can send a generous number of requests at a time. The whole
household shares that allowance: every member's browser, the household's API
tokens and `hearthctl`. Normal use never comes near it. If you see "This
household is sending too many requests. Wait a few seconds and try again.",
wait a few seconds and it clears by itself; nothing was lost. `hearthctl
transaction import` slows itself to half the allowance, so the app keeps
working while an import runs.

If Hearth says it "took too long to answer", try again in a moment.

## What is not built yet

- **Family** — the shared calendar
- **Kids' view** — a limited view for children
- **Connected accounts** — linking a bank. Note that automatic bank sync is not
  possible for an app like this; accounts will be added manually or by
  importing a file.

---

## When something goes wrong

**Locked out.** Use a magic link — it works while locked. Or `make
unlock-household`.

**No email arrived.** In development, mail never leaves your machine: check
Mailpit at http://localhost:8025. In production, check your spam folder, then
ask the operator to look at Resend's dashboard. If it is not there, the link
genuinely was not sent — request another. Hearth deliberately never tells you whether an address
belongs to a member, so a request for an unknown address looks exactly the same
as one for a real one.

**Signed out unexpectedly.** Someone changed your access, or an invite was
accepted on this browser. Sign in again.

**"That name is already taken"** when adding a space — space names must be
unique within a household.

**An invite will not send.** If the address already belongs to a member, Hearth
refuses rather than sending a link that could never be accepted.

**"That date is in the future."** Anything that has already happened cannot be
dated after today: a transaction, a bill payment ("paid on"), a contribution
to a goal, a holding purchase, sale, price or dividend, and an account's
starting balance. Plans can be dated ahead: a bill's next due date, a goal's
target month, a budget for a coming month. "Today" is your household's, by
the time zone in Settings. If today's date is being refused, the time zone is
probably wrong: check the date shown under it.

An entry saved earlier with a later date is left as it is, and you can still
correct its description or amount. Only changing its date to another future
day is refused.

**"That would make this holding worth more than Hearth can record."** A
holding's worth is how many units you hold times the price of one. Hearth
records at most 1,000,000,000,000 (a trillion) of any currency for one
holding, counting the most you have ever held of it against every price you
have recorded for it. You can meet this message when saving a price, when
recording a purchase, or when removing a sale (removing a sale puts those
units back). It almost always means extra digits: check whether the price is
for one unit rather than the whole holding, and whether the quantity is
right. Nothing was saved, so there is nothing to undo. To correct a price
that is already saved, save that same day's price again with the right
figure.

**The Retros page has no "Start retro" button.** There is no month left to
start. A retro can be started for last month or this month, whichever is
earlier and has none yet, and never for a month before your household was
created. A household created in October starts with October's retro; once
that exists, the next one is November's.

**Overview shows last month's retro.** That is on purpose. When this month has
no retro yet and last month's is still unfinished, the "Next retro" card shows
last month's as "In progress" with a link to it, because finishing it comes
first. The Retros page still lets you start this month's.

**Nothing loads at all.** Check the stack is up with `make ps`, and the logs with
`make logs`.
