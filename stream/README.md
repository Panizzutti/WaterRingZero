# Run the WaterRingZero arena

The [public preview](https://panizzutti.github.io/WaterRingZero/?v=12.1#arena) plays new rounds in each browser using saved training results. The server mode below runs one shared sequence with a public challenge queue. Video encoding is optional. The same Watch section works in both modes.

## Start small

Use a maintained Linux or macOS installation with Node.js 22 or newer. From the repository root, run the following commands. The server has no npm runtime dependencies.

```sh
npm run benchmark:arena
npm run arena
```

Open [Watch](http://127.0.0.1:8174/#arena) in two browsers. Check the same tank and clock appear in both. Send a custom design or choose **Request boss**. Watch for your number at the start of a future round. The server continues when all browsers close. To run the isolated end-to-end checks with Chrome installed, use `npm ci` and then `npm run test:arena`.

A [2012 Mac mini](https://support.apple.com/en-us/111926) running lightweight Linux is a candidate for the channel alone. Try its existing RAM first. The benchmark reports the speed of 24 headless rounds, including the slowest. Leave headroom for traffic. It excludes drawing, video encoding, HTTP and training. Apple lists [Catalina as the last supported macOS](https://support.apple.com/en-us/102852) for this model. [Current OBS for Mac](https://obsproject.com/download) needs macOS 13 or later.

The server plays the shared round once. Clients fetch the layout, clock, recent results and selected checkpoint, then simulate locally. Joining midway may take a moment. The same round starts on each device, but timing, floating point differences between browsers and network delays can affect individual frames. The server decides round transitions and records the last 20 outcomes. The first round runs with the bundled player. Later rounds check for a selected checkpoint before starting. The server pins its weights through each game.

## Keep the channel running

The [example systemd unit](waterringzero.service) runs the channel independently of a terminal, with automatic restart. It assumes the checkout is readable at `/opt/WaterRingZero`, Node is at `/usr/bin/node` and a dedicated unprivileged user named `waterringzero` exists. Adjust those paths to suit the server. Store settings in `/etc/waterringzero.env` as one `NAME=value` per line. The service uses `/var/lib/waterringzero` for the queue and cursor.

```sh
sudo install -m 0644 stream/waterringzero.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now waterringzero.service
systemctl status waterringzero.service
```

The HTTP listener binds to `127.0.0.1` on port 8174 by default. Change it with `PORT`. For remote viewers, proxy the whole site from the root of one HTTPS origin. Forward the browser's Origin header. Set `WRZ_ORIGIN` to that exact origin, without a path. Run one Node instance per queue. Set request size, rate and timeout limits at the proxy. The built-in origin and shape checks do not authenticate users. Keep access logs free of personal data.

Example settings for a shared deployment follow. Replace the sample origin. Omit the support link unless a public funding page is ready.

```sh
WRZ_CHANNEL=1
WRZ_ORIGIN=https://arena.example.org
WRZ_SUPPORT_URL=https://example.org/your-fund
```

**Funding.** The optional HTTPS link appears under **Help build the real robot**. Use a public donation page with no credentials or private tokens. The app handles no payments. Requests and custom games are free.

**Requests.** Recent viewer designs alternate with ordinary arena rounds. Every third director round after warmup can favor combinations of tank, peg count and jet placement that defeated the player. A boss request ranks 20 layouts for side jets, tilt, staggered pegs and crowding. Ranking is a heuristic. Difficulty and solvability vary. The generator learns from exhibition outcomes separately from the neural trainer.

- `POST /challenges` accepts a JSON design such as `{"seed":1,"family":"Dome","pegs":1,"rings":2,"tilt":0}` or `{"kind":"boss","seed":123}`. Each seed is a positive 32-bit unsigned integer. The server checks peg capacity and ring placement. The limit is 512 bytes and one accepted design per 10 seconds across all viewers. Success returns HTTP 201 and a numeric ID. A 429 response includes the wait in the `Retry-After` header.
- `GET /challenges?after=0` returns the retained designs and optional support link. Reads leave the queue intact. The newest 32 submissions survive, so older entries can expire before appearing. The app stores public designs and IDs in `challenges.json` and saves the last accepted playback ID in `channel-cursor.json`. Set `WRZ_DATA_DIR` to move these from `.local`. Restarting clears the on-screen history and the generator’s estimates.

## Tiers, records and free tickets

The arena plays one real-time round at a time. PPO proposes strokes. The server and every viewer run the same deterministic physics checks for stalls and final landings. Deploy the server and browser files together so their forecasts match. Variable power is always on here. The player can wait or fire either pump at 70% or 100% strength. The most recent stroke on each side stays visible for up to 1.65 seconds. Late arrivals catch up off screen. Training runs independently at whatever speed the hardware supports.

The frame around the water follows a separate random draw. The same physics and policy apply to all eight themes. A ticket request pairs the chosen artwork with a boss tank. Free boss requests and custom designs still receive a random theme.

| Tier | Natural chance | Free tickets to request |
| --- | ---: | ---: |
| Plastic | 45% | 1 |
| Wood | 26% | 2 |
| Copper | 14% | 3 |
| Silver | 8% | 4 |
| Gold | 4% | 5 |
| Diamond | 2% | 8 |
| Rainbow | 0.8% | 12 |
| Spinning Monkey | 0.2% | 20 |

The tier strip counts completed exhibitions, including requested tanks. Tap a tier for games, win rate, wins, rings landed, average time, presses and reward. The active tier shows a compact summary in the broadcast. The shared server saves totals in `arena-tally.json` in the same directory as the queue. The static preview uses local browser storage. Neither set of numbers belongs to the trainer's validation set.

When channel mode is enabled, `GET /channel.json` creates a random HttpOnly, SameSite=Strict session cookie and returns a ticket balance. Each session starts with five free tickets. Two polls at least five seconds apart during the same round and a confirmed finish earn one ticket. This is a lightweight participation estimate. The server keeps up to 4,096 sessions in memory. An idle day, eviction, clearing the cookie or a server restart can reset the balance. Tickets have no cash value. No purchase, account or payment credentials are involved.

Use the same queue endpoint with `{"kind":"tier","tier":"gold","seed":123}` to request a themed boss. Unknown tiers and extra fields are rejected. The server checks the balance before accepting a request, deducts after saving it, and returns the new balance. All submissions share the same cooldown and 32-entry limit. Requests may expire before airing. Issuing more tickets or exchanging them for cash is outside this system.

## Connect a trainer

The [trainer guide](../rl/long/README.md) explains how to start or resume training. Run it independently, with `--workers 1` on constrained hardware. Use `WRZ_RUN` on the arena server to point at a trusted, readable run directory. The default is `.local/million`. For a separate training host, mirror only the selected `best-N.bin` and `status.json` into that directory. Copy the actor first, then replace the status file atomically. Keep optimizer state, credentials and logs private. Checkpoints and metrics served by the arena are public to anyone who can reach the site.

- `GET /channel.json` provides the shared clock, round, checkpoint number, recent outcomes and optional support link. Episode 0 here selects the bundled preview. `GET /channel.bin?episode=N` provides the pinned actor for a nonzero episode.
- `GET /arena.json` exposes the training start count, phase, last update in Unix seconds, baseline, validation history and best checkpoint metrics. An active phase becomes stale after five minutes without a new saved batch. Missing or incomplete data returns 503. With no trainer the channel uses the saved preview.
- `GET /arena.bin?episode=N` serves the current training selection. A 409 response means the browser needs to refresh its snapshot. The dynamic endpoints disable caching.

**What improves.** Validation compares the same games every 2,048 training starts. The larger chart shows win rate. The two small charts show mean time and strokes over up to eight recent checks. The separate reward trace follows the on-screen player for the last 12 seconds. The +1 and chime mark each individual stable landing. Reward uses the change in ring fraction. Press and time costs also affect the total. Only completed exhibitions enter the recent reward bars. A gold bar marks a clear.

Exhibition games and audience submissions never update PPO directly. The trainer stops at its configured cap or plateau. The channel keeps playing and labels stale, paused or finished runs. Starting a new training experiment requires a separate run directory.

## Optional video stream

In OBS add a Browser Source for [broadcast view](http://127.0.0.1:8174/?broadcast=1). When the arena runs on another machine, use its HTTPS origin instead of localhost. Start at 1280 × 720, 30 fps. Try 1920 × 1080 at 30 fps after checking dropped frames and CPU load. [Lightweight view](http://127.0.0.1:8174/?broadcast=1&lite=1) draws at up to 20 fps with a smaller tank buffer. Both advance physics at 180 Hz.

For a vertical stream, choose **1080 × 1920** or **720 × 1280** in both the OBS canvas and the browser source. The same URL switches automatically between a stacked 9:16 layout and a two-column 16:9 layout. Adjust the browser source dimensions to match the canvas so neither side is cropped. The broadcast hides interactive controls. Direct viewers to the regular Watch section for requests.

Broadcasts start muted. Append `&sound=1` for chimes, then interact with the source once if browser autoplay is blocked. Test a local recording and a reconnect before going live. Configure the stream destination and key inside OBS. Running the arena alone sends no video. For a video-only broadcast, the server can stay on loopback. Audience requests require the shared site to be reachable.
