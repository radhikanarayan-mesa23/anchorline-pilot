# Cron jobs

Every job is an HTTP request to the deployed app. Authenticate with **either** the header `Authorization: Bearer <CRON_SECRET>` **or** put the secret in the URL as `?key=<CRON_SECRET>` (easiest on cron-job.org: no header needed). Use any scheduler. All times are **UTC**. IST = UTC + 5:30.

Replace `APP` with the deployed URL, e.g. `https://anchorline.vercel.app`. Example URL for the cron form: `https://anchorline.vercel.app/api/exits?key=YOUR_CRON_SECRET`. Keep that URL private, since it works as the password.

| Job | URL | Schedule (UTC) | Meaning |
|---|---|---|---|
| Evening report | `APP/api/report` | `45 13 * * *` | 7:15 PM IST, every day |
| Trade cycle | `APP/api/cycle` | `*/15 14-20 * * 1-5` | every 15 min from 14:00 to 20:45; the route skips itself when Alpaca says the market is closed |
| Exits | `APP/api/exits` | `*/5 14-20 * * 1-5` | every 5 min in market hours |
| Inbox | `APP/api/inbox` | `*/5 * * * *` | every 5 min, all day |

Notes
- The trade cycle may fire a few times before 14:35 or after 20:45; those runs exit early (market closed) and cost nothing. If your scheduler allows only one pattern, `*/15 14-20 * * 1-5` is fine.
- Vercel Hobby only allows daily cron jobs, so the 5 and 15 minute jobs need an external scheduler or Vercel Pro.
- Each route accepts GET or POST. A missing or wrong secret returns 401.
- Check a job by calling it once by hand:

```bash
curl -s -H "Authorization: Bearer $CRON_SECRET" "$APP/api/exits"
```
