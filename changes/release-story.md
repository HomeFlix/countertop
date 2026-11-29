This release focuses on keeping Echo Show and other always-on displays up without dropping back to the home screen. It stops the Photo frame tile from redrawing its blurred backdrop every second, makes the keep-alive audio restart itself if Silk pauses or drops it (for example after Alexa speaks or a brief network blip), cleans up the screen-drop logs so real stops stand out, and adds an optional webhook that can reopen the dashboard automatically if your screen still goes away.

## Reopening your screen automatically (Echo Show / Home Assistant)

If an Echo Show drops Silk back to the home screen after an update, a power cut, or a browser reset, **Controls → Screen → Reopen the screen if it closes** can call a webhook whenever no dashboard screen has checked in for 3 minutes.

### Echo Show with Voice Monkey + an Alexa Routine

1. In [Voice Monkey](https://voicemonkey.io/), create a trigger (for example `reopen-dashboard`) and copy its **GET** trigger URL.
2. In the **Alexa app**, create a Routine triggered when that Voice Monkey trigger is pressed:
   - **Action 1 (Custom):** `open Silk` — or `open <your bookmark name>` (such as `open dashboard`) if you open Countertop by bookmark or Silk home page.
   - **Action 2 (Wait):** `5` to `10` seconds, to give the dashboard time to load.
   - **Action 3 (Custom):** `Alexa, select` — Countertop treats this as a screen tap, so Silk goes back to full screen and arms keep-alive audio hands-free.
   - Set **Respond from** to your Echo Show.
3. In Countertop, open **Controls → Screen → Reopen the screen if it closes**, paste the Voice Monkey URL, leave **Request type** on **GET**, press **Send test now** to confirm it opens the dashboard, then turn on **Reopen automatically** and press **Save reopen settings**.

> **Tip:** Alexa routines can behave slightly differently across Echo Show models and Fire OS versions, so use **Send test now** while your Echo is on its home screen to verify both opening Silk and going full screen.

### Home Assistant (or other automations)

1. In Home Assistant, create an automation with a **Webhook** trigger (e.g. `http://<home-assistant-ip>:8123/api/webhook/<your-webhook-id>`) whose action reopens your display — for instance triggering an Alexa routine, calling Fully Kiosk Browser on a tablet, or waking a wall screen.
2. In **Controls → Screen → Reopen the screen if it closes**, paste that webhook URL, set **Request type** to **POST**, press **Send test now**, then turn on **Reopen automatically** and save.

### Built-in guardrails

- **Won't misfire from a laptop tab:** Countertop only calls the webhook when *no* screen is checking in and at least one quiet screen was a real display session (full screen, keep-alive audio, or open for at least 3 minutes). Closing a preview tab on your computer while your display is running won't trigger it.
- **Retries with backoff:** It tries once when the screen goes quiet, then up to two more times with longer pauses (e.g. 15 min, then 30 min), and stops until the screen comes back — so it won't keep interrupting if someone intentionally closed the dashboard or is watching a video.
- **Overnight quiet hours:** Turn on **Pause overnight** to skip reopening during hours you pick.
- **Private by default:** Your webhook link (and any token inside it) stays on your server and is never shown again in the browser, shared in layouts, or included in diagnostics.
