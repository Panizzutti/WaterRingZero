# WaterRingZero

[**Play in your browser**](https://panizzutti.github.io/WaterRingZero/) · [Watch the arena](https://panizzutti.github.io/WaterRingZero/?v=13#arena) · [How the project works](https://panizzutti.github.io/WaterRingZero/?v=13#project) · [Wide side-jet demo](https://panizzutti.github.io/WaterRingZero/?v=13&toy=wide) · [Test a real toy](#camera-test) · [Physics](#physics) · [Training and results](#training-and-results) · [Robot interface](#robot-interface)

The [single-page site](https://panizzutti.github.io/WaterRingZero/?v=13) includes the playable game, an interactive explanation, [training history](https://panizzutti.github.io/WaterRingZero/?v=13#learning) and [camera tool](https://panizzutti.github.io/WaterRingZero/?v=13#camera). Scroll back to resume the same game.

**Toy demos** · [Flying Fish](https://panizzutti.github.io/WaterRingZero/?v=13&toy=fish#arena) · [Pocket Arcade](https://panizzutti.github.io/WaterRingZero/?v=13&toy=console#arena) · [Ring Hotline](https://panizzutti.github.io/WaterRingZero/?v=13&toy=phone#arena) · [Walnut Cove](https://panizzutti.github.io/WaterRingZero/?v=13&toy=wood#arena)

These links open selected demonstration rounds outside the arena totals. Choose Play to control the same layout. The palette switches between toys, water and illustrated inserts. On a shaped toy, the two buttons on the case and the larger thumb controls below it operate the same pumps. Shuffle generates a new layout.

Try [one peg](https://panizzutti.github.io/WaterRingZero/?v=13&pegs=1), [three pegs](https://panizzutti.github.io/WaterRingZero/?v=13&pegs=3) or [five pegs](https://panizzutti.github.io/WaterRingZero/?v=13&pegs=5). Classic starts with two pumps, six rings and two pegs. Distribute all rings across any of the available pegs. Empty pegs are allowed. The rings have to stay threaded together for half a second. A strong jet can knock a ring back off.

| Control | Phone | Keyboard |
| --- | --- | --- |
| Left / right | Press the orange buttons, separately or together | A / D or ← / → |
| Fixed power | One full stroke per tap | Press once |
| Variable power | Tap higher for more power or lower for less. The jet fires on contact. | Press a pump for medium power, add ↑ for full or ↓ for gentle |
| Restart | Circular arrow | R |

Tap the **palette** for [Duck & cover](https://panizzutti.github.io/WaterRingZero/?v=13&scene=duck), [Purrbit](https://panizzutti.github.io/WaterRingZero/?v=13&scene=space), [Sushi on the run](https://panizzutti.github.io/WaterRingZero/?v=13&scene=sushi) or the original reef. Random backgrounds rotate independently of tank shape. A personal photo stays local and lasts for the page session.

**Tank & tilt** lets you set 2–12 rings where they fit, change pump strength from 70% to 135% and hold the toy at up to 90° on either axis. **Keep this toy on restart** preserves the configuration while resetting the rings. Changing the background leaves the current game intact. Custom physics settings are excluded from Classic best times.

Expand **Position jets & pegs** to place each outlet on the floor or side wall, set its position and direction, and adjust each peg’s position, shelf and tip. Use **Pegs** to choose 1–5 targets, **Mix** to rearrange them, and the numbered tabs to edit each one. The diagram highlights the selected peg. Changing the count can resize the rings and reduce their number to fit.

Use **My toys** in Tank & tilt to save several named configurations in the current browser. Choose one later in the game or [camera test](https://panizzutti.github.io/WaterRingZero/?v=13#camera). **Download robot profile** exports a JSON calibration for the tracked adapter. This is a geometric model of your settings. No images are saved with it. Angles start at vertical and rotate toward the other pump. Turn on **Show water currents** to see samples of the velocity field driving the rings. Rotate a phone sideways to put the buttons beside the glass.

**Shuffle** generates a new tank with sloping walls, two independently positioned jets and one to five pegs with randomized spacing and heights. Two and three are twice as likely as each other count. By default, each shuffled restart rolls another layout until you tap **Classic**. The original toy is the default.

**Watch AI** runs the [planner](#agent-comparison) for the selected mode. Tap a pump to take over. The agent hands control back after 45 seconds if it has not won. Each power mode has a separate local best time for unassisted upright Classic play. Switching modes starts a new round. The first screen is a paused display pose. Subsequent rounds start with the rings near the bottom. The clock runs from the first input and pauses while help is open, the page is hidden or the toy is off screen.

## Watch the arena

The [arena](https://panizzutti.github.io/WaterRingZero/?v=13#arena) shows the same rounds on a two-minute delay while the Mac host is broadcasting. Your browser replays the selected PPO player with short physics forecasts at normal speed. The Mac trains independently in batches of 128 games. The total steps forward when a batch finishes. Check the smaller count for progress in the current run. When training pauses or finishes, the page labels the last report and can keep playing exhibitions. Each newly settled ring gets a +1 and a chime after the browser allows audio. The speaker remembers your mute setting. The reward graph follows the current attempt, while the learning curve compares the same validation games over training. The small time and press charts show up to eight recent checks. The bar strip tracks up to 20 completed exhibitions, including defeats.

Try **Build a challenge** to pick a tank, pegs, rings, tilt and randomized jets. **Boss tank** picks a crowded, tilted layout from 20 candidates. Regular challenge rounds adapt to earlier losses. Neither a boss request nor a viewer design changes the neural weights. GitHub Pages runs these personal challenges on your device. Choose **Rejoin** to resume the broadcast.

Every exhibition runs at normal speed with variable power. Each pump shows **Boost! 70%** or **Blast! 100%** for up to 1.65 seconds after a stroke. Eight visual tiers range from Plastic to Spinning Monkey. Tap an icon to inspect the record or spend free watch tickets on a boss with that theme. Tiers have distinct artwork and a shared set of physics rules.

The network proposes a stroke every 400 ms. During the simulated camera and motor delay the arena checks whether a final ring can coast into place or a stuck ring can be freed. After 2.4 seconds of little movement it tries to preserve all landed rings. Persistent stalls can trigger a forecast of up to three strokes, risking one or two landed rings. The controller only presses the two pumps. Physically wedged rings can still time out.

Run `node stream/compare.js` for the paired arena comparison. It uses the shipped 53,248-game checkpoint, two starts per combination of ten chamber families and five peg counts, variable power and 120 ms nominal delay. Both players use the updated contact model. The same layouts run with and without access to the simulator for forecasts.

| Player | Clears / 100 | Final rings / 578 | Mean time incl. timeouts | Mean presses |
| --- | ---: | ---: | ---: | ---: |
| PPO alone | 11 | 297 | 42.70 s | 47.32 |
| PPO with forecasts | 17 | 308 | 41.49 s | 46.55 |

This small comparison is separate from PPO validation. Hardware would need camera-based estimates of the hidden 3D state.

For a shared channel with viewer requests, run `npm run arena` and open [Watch](http://127.0.0.1:8174/#arena). The [setup guide](stream/README.md) covers a low-power Linux server, live training updates, the free queue, optional hardware funding and [broadcast view](https://panizzutti.github.io/WaterRingZero/?v=13&broadcast=1).

## Run locally

Use Node.js 22 or newer. The game, cross-entropy training and numerical tests have no external runtime dependencies.

```sh
npm start
# Open http://127.0.0.1:8174/
```

```sh
npm test
# Optional browser checks with Google Chrome installed and the server running
npm ci
npm run test:browser
node tests/tank.js
node tests/wide.js
node tests/multi.js
node tests/scenes.js
node tests/camera.js
node tests/about.js
node tests/portal.js
```

GitHub Pages serves the full game from `main/docs`. The rendering, physics and policy all run on the device. The camera section requests camera permission only when you choose Open camera.

## Physics

The reference model represents an upright toy with two bottom jets. [TOMY's bellows design, Figs. 1–3](https://patents.google.com/patent/US4032141A/en) illustrates the pump, return and jet. [A two-button design, Figs. 1–2](https://patents.google.com/patent/CN210612882U/en) has separate pump paths entering from the sides. The designs differ. [Handheld footage at 5m08s](https://www.youtube.com/watch?v=bBhNIbGceUk&t=308s) shows free rings facing the camera, and [the same toy at 6m51s](https://www.youtube.com/watch?v=bBhNIbGceUk&t=411s) shows a stack with other rings moving around it. These are qualitative references. The tank dimensions, forces and timing coefficients below are model assumptions.

| Quantity | Default |
| --- | --- |
| Tank interior | 160 × 134 × 25 mm |
| Ring outer diameter / tube diameter | 21.6 / 4.4 mm |
| Peg spacing / base height / tip height | 54 / 41 / 77 mm |
| Net downward acceleration after buoyancy | 520 mm/s² |
| Solver | 180 fixed ticks per second, up to three contact substeps per tick |
| Minimum time between strokes per pump | 200 ms |

[The shared solver](docs/physics.js) evolves each ring's 3D centre, velocity, plane normal and angular velocity. A pump delivers a short pulse to a time-varying combination of two precomputed stream functions. Depth modifies the local flow. Linear and quadratic drag at four rim points produce forces and torques. Gravity acts vertically by default. Set `tilt` in radians when creating an environment to rotate it in the front plane.

The tank walls use analytic ring extents. Contacts with the post and shelf use 20 rim samples. Ring pairs use the same samples to locate a nearby arc, refine the closest points on both rim circles and apply impulses at those two points. This includes tilted rings on the same peg. The solver runs up to 20 constraint sweeps per substep, exiting early for loose rings. Scoring tests where the peg axis intersects the ring's disc in 3D. A ring in front of a peg does not score merely by overlapping it on screen.

This is a reduced-order water model. A visual surface model conserves the projected area of trapped air and responds to tilt, pressure and flow. Its waves do not feed back into the ring forces. The flow field omits fluid feedback from moving rings, resolved turbulence and detailed valve hydraulics. Angular damping, settling torque, a rim speed limit and finite contact iterations are approximations. The model can have small contact penetrations. The real-time clock is tested across refresh rates. Absolute timing and transfer to hardware are still unverified.

[Shuffled tanks](docs/layout.js) use the same convex polygon for the glass outline, wall contacts and flow deflection. Ten families vary the width, height, cuts and curvature independently of the two buttons. Physical references include [rectangular](https://onlinepartysupplies.com.au/products/assorted-design-dinosaur-handheld-water-ring-game), [rounded](https://alnasser.eg/collections/accessories-toys/products/dinosaur-water-ring-toss-game-1004318558) and [gamepad-style](https://www.kapruka.com/buyonline/dino-water-game-controller-dou/kid/ef_pc_kids0v4625p00041) toys. The generated polygons are experimental variations. Retail case outlines do not establish internal hydraulic geometry.

The shallow Console and Arcade chambers explore wide formats such as [Legami Space, 15.2 × 7 cm](https://www.legami.com/it-it/mini-gioco-ad-acqua-space-VMWG0002.html) and [KidiQ, 16 × 6 cm](https://kidiq.eu/catalogue/sand-and-water-toys/water-ring-toss-game-space-dinosaur/). These measurements describe the cases. The channel positions, angles and flow rates in the model are estimates. The game has no calibration against a specific retail unit.

[Toysmith Aqua Arcade](https://www.toysmith.com/collections/toysmith-all/products/aqua-arcade-s-4) illustrates Fish Food with two buttons and three pegs. Its basketball version uses balls. The current simulator models rings threading onto upright shafts. Basketball would require sphere contacts and a hoop scoring rule. The 1–5 range is a design choice for testing generalization across toys.

Shuffle varies 3–12 rings, size, individual peg bases and tips, positions and directions of both jets, gain, pump imbalance and two-axis inclination. The gravitational direction and settling torque change with inclination. The solver assumes static tilt between adjustments and omits the inertia of shaking the toy. All rings in a round share the same dimensions. Peg axes are vertical in the toy frame, depth is uniform and the outline is convex. High tilts and some jet layouts can make the game impossible to finish.

For reproducible trials call `create(ringSeed, shuffle(layoutSeed))`. The [wide demo](https://panizzutti.github.io/WaterRingZero/?v=13&toy=wide) uses `create(10, shuffle(10, 'Console', 2))`. The optional third parameter fixes the peg count. The linked Arcade demonstrations use seed 85 for both layout and ring placement, except the single-peg version which uses seed 5. They are selected examples outside the benchmark. For a custom chamber, supply `chamber(points)` in the layout field with counterclockwise convex boundaries in the 160 × 134 mm frame. Keep the floor at y = 0. Use `outlet(layout, sideIndex, onWall, fraction, angleDegrees, widthMM)` to intersect each jet with the outline. The [flow model](docs/hydraulics.js) takes the curl of a stream function in the nozzle frame on a 2 mm grid and blends two circulation patterns with pressure. Rings sample this field at four points and bubbles follow it. The renderer uses depth-tested surfaces, contact shading and lens reflections. It remains a visual approximation.

## Agent comparison

**Watch AI** runs the hybrid by default. **Agent settings** lets you replay the same initial conditions with each player.

- **Neural** uses two projected sets of ring centres and measured geometry. It sees neither depth nor contact flags. It considers waiting or one full stroke on either pump. Variable adds a 70% stroke per pump.
- **Physics** copies the simulation, tests waiting and strokes and scores the outcomes after 0.7 and 1.7 seconds. It also examines follow-up strokes. It has access to 3D velocities, orientations, depth and pump state.
- **Hybrid** adds the network’s predicted action values to those physical predictions. Both planners sample extra powers on stalled rounds. They can try a pair of strokes to free a stuck ring.
- **Deep search** pauses before play. It keeps four promising sequences, tests up to 24 choices at 400 ms intervals and charges 140 ms per stroke. It falls back to the hybrid when it cannot find a complete solution.

Normal decisions are 400 ms apart and recovery strokes 250 ms apart. A wall-clock check enforces at least 200 ms between any two agent presses. The game runs planning in a worker while the main thread continues at 180 physics ticks per second. A slow device can miss a planned deadline.

## Training and results

The training and validation numbers below were measured before the revised stacked-ring solver. For results on the current solver, see the paired arena comparison above. Use a fresh run directory for training with changed physics.

The [simulation teacher](rl/teacher-wide.js) ran 2,048 trajectories with up to nine decisions each. It varied the ten hull families, both pumps, ring and peg geometry, tilt, drag, net gravity, position noise and observation latency. Some training rounds reach about ±46° roll and ±34° pitch. The editor allows more extreme conditions than the training distribution.

At each of 18,420 decision points the teacher evaluated five actions over 1.4 seconds, for **92,100 simulated alternatives**. The target rewards threading, height, alignment and finishing, with a stroke cost. Mirroring the views yielded 36,840 examples. The [network](docs/strategy.js) is a 144 → 256 → 256 → 5 ReLU model with 104,197 parameters. It combines ring densities, changes between frames, stack and jet proximity, individual peg and outlet measurements, hull cross sections and tilt. [PyTorch training](rl/distill-wide.py) uses AdamW and smooth L1 loss over 36 epochs. This stage is supervised distillation of simulated returns.

A [reinforcement learning stage](rl/refine.js) then optimized 13 shared adjustments to the neural player's action scores using the cross-entropy method. The readout sees projected movement, stack and jet proximity and stroke history. The network weights stay frozen. Each input includes an ordered list of up to five targets, padded with zeros, the target count and local ring features for each target. Each of 12 generations evaluated 16 candidates on 12 rollouts apiece, giving 2,304 episode evaluations. Candidates share eight starting conditions per generation. Rewards charge time spent with loose rings and each stroke, with a bonus for finishing. [Generation 2](rl/results/readout.json) earned the highest return on 32 validation starts. The hybrid uses the original network scores to guide physical planning.

The [test log](rl/results/general.json) contains 36 held-out starts, each in both power modes for every player. Classic and each shuffled peg count have six starts apiece. The shuffled starts cover all ten chamber families, two layouts per hydraulic arrangement per peg count. Win counts are out of 12 per column. Times and stroke counts cover all 72 attempts, including 45-second timeouts. Time measures simulation, excluding computation.

| Player | Classic | 1 peg | 2 pegs | 3 pegs | 4 pegs | 5 pegs | Wins | Mean time | Mean strokes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Neural with RL | 11 | 2 | 3 | 1 | 0 | 1 | 18/72 | 37.76 s | 42.50 |
| Physics | 11 | 6 | 5 | 10 | 5 | 7 | 44/72 | 25.02 s | 32.93 |
| Hybrid | 12 | 4 | 5 | 8 | 10 | 8 | 47/72 | 25.05 s | 29.44 |

The hybrid won 14/20 shuffled floor-jet trials, 11/20 mixed and 10/20 with two side outlets. This small paired test measures simulated play. Geometry, tilt and ring count vary between layouts, so differences between columns cannot be attributed solely to the peg count. There is no human comparison or real robot win rate. [Earlier experiments](https://github.com/Panizzutti/WaterRingZero/tree/fa0a0db) used two pegs.

To retrain, use Node.js 24 and install the Python dependencies as shown below. The following commands overwrite the generated models and results. Run the four data splits concurrently or one at a time.

```sh
for i in 0 1 2 3; do node rl/teacher-wide.js "$i" & done
wait
.local/vision/bin/python rl/distill-wide.py
node rl/refine.js
for i in 0 1 2 3; do node rl/benchmark.js "$i" & done
wait
node rl/benchmark.js
```

## Testing camera delay

Try the [interactive timing example](https://panizzutti.github.io/WaterRingZero/?v=13#project) or set **Neural player delay** in **Agent settings**. The game applies a fixed delay to clean positions. The [training and evaluation tools](rl/long/README.md) also simulate noise, missed observations and variable processing and actuator times. The recorded [timing study](rl/results/latency.json) compares the released neural player on the same 1,000 starts in each row.

| Simulated observation | Classic /100 | Floor /300 | Mixed /300 | Side /300 | Total /1,000 | Mean time | Mean strokes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Clean | 97 | 46 | 43 | 21 | 207 | 39.50 s | 46.56 |
| Position noise and frame loss | 94 | 39 | 43 | 18 | 194 | 39.70 s | 45.04 |
| Noise, loss and delay | 96 | 61 | 39 | 29 | 225 | 39.37 s | 45.71 |

Time and strokes include 45-second timeouts. The third row averages 120.64 ms of simulated delay. A change in the timing of a single jet can affect many rings. The observed difference does not establish a general advantage for lag. All observations here use generated coordinates. Hardware and visual tracking error remain unmeasured.

The first run stopped at 92,160 games. Its selected policy at game 67,584 won 263 out of 1,000 separate test games, compared with 225 for the original network on the same starts. The [archive](docs/validation.json) includes all 46 validation checks. The new run starts from the selected weights, resets the optimizer and measures a fresh baseline with the revised collision solver. Its validation curve starts at 140 wins in 600 games. Compare results within each run because the physics and layouts changed.

The PPO experiment trains the entire neural policy for up to one million distinct games. It checks progress on 600 validation games every 2,048 starts and stops after 12 checks without a qualifying improvement. [Run and resume instructions](rl/long/README.md) cover checkpoints, the reward and separate test games.

[Watch PPO with physics checks and 120 ms delay](https://panizzutti.github.io/WaterRingZero/?v=13&agent=ppo). This is a fixed checkpoint after 53,248 training games. On the [600 validation starts](docs/validation.json) the preview won 157 and averaged 39.74 strokes. The released neural policy won 131 and averaged 45.52 strokes. These games inform checkpoint selection. The final test uses a separate set of starts. Hybrid remains the default. The browser splits the slider delay evenly between frame age and motor travel, rounded to the nearest physics tick.

## Camera test

[Open on a phone](https://panizzutti.github.io/WaterRingZero/?v=13#camera). Capture a straight-on photo, select **Crop** and drag around the water chamber. Yellow circles mark rings and cyan squares mark peg tips. Tap to correct misses or remove false detections. Choose the model and power mode, then **Suggest move**. Take a new image after the stroke. The camera stops on capture, when the preview leaves the screen or when the page is hidden. Images and inference stay in the browser.

The [visual detector](vision/train.py) learned from 21,600 synthetic crops with 1–5 pegs, independent tip and shelf heights, 2–12 rings and varied backgrounds, pose, overlap, blur, color and lighting. On [256 separate synthetic images](vision/metrics.json), 1,587 of 1,786 rings and 773 of 806 peg tips matched within five pixels. The raw detector returned 1,592 ring and 805 peg predictions. Exact counts were correct on 135 images for rings and 225 for pegs. The browser shows up to five tips. Correct mistakes before using any suggestion.

The default camera model uses the web neural player with one frame. Select a saved configuration to supply chamber geometry, tilt, nozzle and shelf measurements. The camera checks counts against that profile and uses the marked tip and ring positions in the cropped glass. Without a profile it estimates size and shelf heights and assumes an upright tank with two bottom jets. A snapshot lacks depth, velocity and prior strokes. The two older policies in the dropdown require exactly two tips. None of the camera suggestions have been validated on physical toys.

To reproduce the detector, install the pinned Python dependencies in a local virtual environment using Python 3.12. Run from the repository root.

```sh
python3.12 -m venv .local/vision
.local/vision/bin/python -m pip install -r vision/requirements.txt
.local/vision/bin/python vision/train.py
.local/vision/bin/python vision/check.py
```

## Robot interface

Replay a [calibrated side-fed toy](robot/console.json) with [synthetic observations](robot/console.jsonl) through the web neural player.

```sh
node robot/replay.js fixed robot/console.json < robot/console.jsonl
```

The [tracked adapter](robot/tracked.js) takes a measured outline, ring scale, two outlets and one to five ordered pegs once. Rectify the camera to the 160 × 134 reference field with bottom-left origin and preserve the empty space above shallow chambers. Send ring centres, timestamp in milliseconds, tilt and pitch in radians. A change in count, invalid geometry or frames less than 400 ms apart suppress a stroke. Completion stops the session. This is a dry run for an external tracker.

For timing-aware replay, supply capture time `t` and decision time `now` on the same monotonic millisecond clock. Put the estimated travel time `motorMs` on the profile or frame. Without these optional fields replay assumes zero delay. Observations over 200 ms old, predicted total delays over 300 ms and proposed contacts less than 200 ms apart suppress a stroke. Pass a local PPO actor file to use the timing features.

```sh
node robot/replay.js variable robot/console.json .local/million/current.bin < robot/console.jsonl
```

The [older adapter](robot/adapter.js) also supports a [pixel-coordinate stream](robot/example.jsonl) for the original residual controller.

```sh
node robot/replay.js variable < robot/example.jsonl
node robot/replay.js fixed < robot/example.jsonl
```

Supply one JSON object per line. Use a rectified view cropped to the water chamber, in pixels from the top left. Provide capture time `t` in milliseconds, image `width` and `height`, the two `posts` x coordinates in ascending order, the shared `tip` y coordinate and one `rings` centre pair per ring. The first valid frame establishes the expected count. The [adapter](robot/adapter.js) allows only one pump per decision, at least 200 ms apart across both sides. If the policy proposes both, it keeps the stronger one and uses recent stroke history to break ties. A zero means no stroke. Missing tracks, malformed geometry, frames less than 200 ms apart and an external `complete` flag give no stroke.

The adapter only prints proposals. The camera section processes stills. Connecting continuous tracking to a motor driver remains hardware work. For a hardware trial, measure the target toy's geometry and fit the pump response to isolated left, right and combined strokes. Track free-fall time, peak rise, sideways drift and refill time. Compare held-out trajectories and win rates on each physical model before claiming transfer. Air-bubble toys would need another flow model. A physical implementation also needs independent completion detection, stroke limits and a stop on stale observations.

Barlow fonts are distributed under the [SIL Open Font License](docs/assets/OFL.txt).
