# Google Chat Agent Status Bot

A real-time **agent status tracker** built as a Google Chat bot. Agents can update their shift status directly from a Google Chat space, and all status changes are logged to a Supabase database for historical reporting.

---

## Features

- **Interactive Status Dashboard** — Agents use a `/status` slash command to get a card with one-click status buttons. Their current status is highlighted and disabled to prevent duplicate entries.
- **Real-time Status Logging** — Every status change is recorded in a Supabase database with a timestamp, building a full shift history per agent.
- **Auto Agent Registration** — New agents are automatically added to the database on their first status update (no manual setup needed).
- **Admin Log Reports** — Admins can use a `/logs` command to pull a filtered report for any agent over a custom date range, directly inside Chat.
- **Private Messages** — All bot responses are sent as private messages visible only to the requesting user.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Bot Runtime | Google Apps Script |
| Chat Platform | Google Chat (Cards v2 API) |
| Database | Supabase (PostgreSQL) |
| Auth | Supabase API Key via Script Properties |

---

## How It Works

```
Agent sends /status in Google Chat
        ↓
Google Chat triggers onAppCommand()
        ↓
Bot queries Supabase for agent's current status
        ↓
Bot returns an interactive card with status buttons
        ↓
Agent clicks a status button
        ↓
handleStatusUpdate() fires:
  - Upserts agent record in `agents` table
  - Inserts a new row in `status_updates` table
  - Returns a refreshed dashboard card
```

---

## Database Schema

### `agents`
| Column | Type | Description |
|---|---|---|
| `id` | uuid | Primary key |
| `agent_name` | text | Agent's display name |
| `agent_email` | text | Agent's Google Workspace email (unique) |
| `agent_status` | text | Current status label |

### `status_updates`
| Column | Type | Description |
|---|---|---|
| `id` | uuid | Primary key |
| `agent_id` | uuid | Foreign key → `agents.id` |
| `status` | text | Status label at time of log |
| `logged_at` | timestamptz | Timestamp of the status change |

---

## Available Statuses

| Status | Icon |
|---|---|
| Login | 🟢 |
| Online | 🎧 |
| Quick Bio Break | 🚻 |
| Lunch | 🍴 |
| Break | ☕ |
| Net Outage | 📶 |
| Power Outage | 🔌 |
| Logout | 🔴 |

---

## Setup & Deployment

### Prerequisites
- A Google Workspace account
- A Supabase project with the schema above
- Access to [Google Apps Script](https://script.google.com)

### Steps

1. **Create a new Google Apps Script project** and paste the contents of `appscript.gs`.

2. **Set Script Properties** (Project Settings → Script Properties):
   - `SUPABASE_URL` — your Supabase project URL (e.g. `https://xxxx.supabase.co`)
   - `SUPABASE_KEY` — your Supabase `anon` or `service_role` API key

   > ⚠️ Never hardcode credentials in the script. Always use Script Properties.

3. **Configure Slash Commands** in the Google Chat API console:
   - `/status` → Command ID `2`
   - `/logs` → Command ID `3`

4. **Deploy as a Google Chat App** from the Apps Script editor (Deploy → New Deployment → Google Chat App).

5. **Add the bot to a Google Chat Space** and test with `/status`.

---

## Project Structure

```
appscript.gs   ← Main bot logic (event handlers, UI cards, DB calls)
```

---

## Notes

- Credentials are stored securely in Google Apps Script's `PropertiesService` and are never committed to source control.
- The admin list for `/logs` access is defined directly in the script and should be updated to match your organization's admin emails before deployment.
