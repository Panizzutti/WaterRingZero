# WaterRingZero

[**Play in your browser**](https://panizzutti.github.io/WaterRingZero/) · [Wide side-jet demo](https://panizzutti.github.io/WaterRingZero/?v=6&toy=wide) · [Test a real toy](#camera-test) · [Physics](#physics) · [Training and results](#training-and-results) · [Robot interface](#robot-interface)

Classic has two pumps, six rings and two pegs. Land every ring on either peg or split them between the two. The rings have to stay threaded together for half a second. A strong jet can knock a ring back off.

| Control | Phone | Keyboard |
| --- | --- | --- |
| Left / right | Press the orange buttons, separately or together | A / D or ← / → |
| Fixed power | One full stroke per tap | Press once |
| Variable power | Tap higher for more power or lower for less. The jet fires on contact. | Press a pump for medium power, add ↑ for full or ↓ for gentle |
| Restart | Circular arrow | R |

Tap the **palette** for [Duck & cover](https://panizzutti.github.io/WaterRingZero/?v=6&scene=duck), [Purrbit](https://panizzutti.github.io/WaterRingZero/?v=6&scene=space), [Sushi on the run](https://panizzutti.github.io/WaterRingZero/?v=6&scene=sushi) or the original reef. Random backgrounds rotate independently of tank shape. A personal photo stays local and lasts for the page session.

**Tank & tilt** lets you set 2–12 rings where they fit, change pump strength from 70% to 135% and hold the toy at up to 90° on either axis. **Keep this toy on restart** preserves the configuration while resetting the rings. Changing the background leaves the current game intact. Custom physics settings are excluded from Classic best times.

Expand **Position jets & pegs** to place each outlet on the floor or side wall, set its position and direction, and adjust both peg locations, shelves and tips. Angles start at vertical and rotate toward the other pump. Turn on **Show water currents** to see samples of the velocity field driving the rings. Rotate a phone sideways on a shallow tank to put the buttons beside the glass.

**Shuffle** generates a new tank with sloping walls, two independently positioned jets and a different peg layout. By default, each shuffled restart rolls another layout until you tap **Classic**. The original toy is the default.

**Watch agent** runs the [planner](#agent-comparison) for the selected mode. Tap a pump to take over. The agent hands control back after 45 seconds if it has not won. Each power mode has a separate local best time for unassisted upright Classic play. Switching modes starts a new round. The first screen is a paused display pose. Subsequent rounds start with the rings near the bottom. The clock runs from the first input and pauses while help is open or the page is hidden.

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
node tests/scenes.js
node tests/camera.js
```

GitHub Pages serves the full game from `main/docs`. The rendering, physics and policy all run on the device. The separate camera test requests camera permission only when you choose Open camera.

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

The tank walls use analytic ring extents. Contacts with the post, shelf and other rings sample the rim at 20 points. Sequential impulses handle impacts, with a separation constraint for stacked rings. Scoring tests where the peg axis intersects the ring's disc in 3D. A ring in front of a peg does not score merely by overlapping it on screen.

This is a reduced-order water model. It omits fluid feedback from moving rings, resolved turbulence, air-pocket motion and detailed valve hydraulics. Angular damping, settling torque, a rim speed limit and finite contact iterations are approximations. The model can have small contact penetrations. The real-time clock is tested across refresh rates. Absolute timing and transfer to hardware are still unverified.

[Shuffled tanks](docs/layout.js) use the same convex polygon for the glass outline, wall contacts and flow deflection. Ten families vary the width, height, cuts and curvature independently of the two buttons. Physical references include [rectangular](https://onlinepartysupplies.com.au/products/assorted-design-dinosaur-handheld-water-ring-game), [rounded](https://alnasser.eg/collections/accessories-toys/products/dinosaur-water-ring-toss-game-1004318558) and [gamepad-style](https://www.kapruka.com/buyonline/dino-water-game-controller-dou/kid/ef_pc_kids0v4625p00041) toys. The generated polygons are experimental variations. Retail case outlines do not establish internal hydraulic geometry.

The shallow Console and Arcade chambers explore wide formats such as [Legami Space, 15.2 × 7 cm](https://www.legami.com/it-it/mini-gioco-ad-acqua-space-VMWG0002.html) and [KidiQ, 16 × 6 cm](https://kidiq.eu/catalogue/sand-and-water-toys/water-ring-toss-game-space-dinosaur/). These measurements describe the cases. The channel positions, angles and flow rates in the model are estimates. The game has no calibration against a specific retail unit.

Shuffle varies 3–12 rings, size, individual peg bases and tips, positions and directions of both jets, gain, pump imbalance and two-axis inclination. The gravitational direction and settling torque change with inclination. The solver assumes static tilt between adjustments and omits the inertia of shaking the toy. All rings in a round share the same dimensions. The two upright posts, uniform depth, and convex outline remain constraints. High tilts and some jet layouts can make the game impossible to finish.

For reproducible trials call `create(ringSeed, shuffle(layoutSeed))`. The [wide demo](https://panizzutti.github.io/WaterRingZero/?v=6&toy=wide) uses `create(10, shuffle(10, 'Console'))`. It is a selected example outside the benchmark. For a custom chamber, supply `chamber(points)` in the layout field with counterclockwise convex boundaries in the 160 × 134 mm frame. Keep the floor at y = 0. Use `outlet(layout, sideIndex, onWall, fraction, angleDegrees, widthMM)` to intersect each jet with the outline. The [flow model](docs/hydraulics.js) takes the curl of a stream function in the nozzle frame on a 2 mm grid and blends two circulation patterns with pressure. Rings sample this field at four points and bubbles follow it. The renderer uses depth-tested surfaces, contact shading and lens reflections. It remains a visual approximation.

## Agent comparison

**Watch agent** runs the hybrid by default. **How it learns** lets you replay the same initial conditions with each player.

- **Neural** uses two projected sets of ring centres and measured geometry. It sees neither depth nor contact flags. It considers waiting or one full stroke on either pump. Variable adds a 70% stroke per pump.
- **Physics** copies the simulation, tests waiting and strokes and scores the outcomes after 0.7 and 1.7 seconds. It also examines follow-up strokes. It has access to 3D velocities, orientations, depth and pump state.
- **Hybrid** adds the network’s predicted action values to those physical predictions. Both planners sample extra powers on stalled rounds. They can try a pair of strokes to free a stuck ring.
- **Deep search** pauses before play. It keeps four promising sequences, tests up to 24 choices at 400 ms intervals and charges 140 ms per stroke. It falls back to the hybrid when it cannot find a complete solution.

Normal decisions are 400 ms apart and recovery strokes 250 ms apart. A wall-clock check enforces at least 200 ms between any two agent presses. The game runs planning in a worker while the main thread continues at 180 physics ticks per second. A slow device can miss a planned deadline.

## Training and results

The [simulation teacher](rl/teacher-wide.js) ran 2,048 trajectories with up to nine decisions each. It varied the ten hull families, both pumps, ring and peg geometry, tilt, drag, net gravity, position noise and observation latency. Some training rounds reach about ±46° roll and ±34° pitch. The editor allows more extreme conditions than the training distribution.

At each of 18,426 decision points the teacher evaluated five actions over 1.4 seconds, for **92,130 simulated alternatives**. The target rewards threading, height, alignment and finishing, with a stroke cost. Mirroring the views yielded 36,852 examples. The [network](docs/strategy.js) is a 113 → 256 → 256 → 5 ReLU model with 96,261 parameters. It combines ring densities, changes between frames, stack and jet proximity, individual peg and outlet measurements, hull cross sections and tilt. [PyTorch training](rl/distill-wide.py) uses AdamW and smooth L1 loss over 36 epochs. This stage is supervised distillation of simulated returns.

A [reinforcement learning stage](rl/refine.js) then optimized 13 shared adjustments to the neural player's action scores using the cross-entropy method. The readout sees projected movement, stack and jet proximity and stroke history. The fixed network stays frozen. Each of 12 generations evaluated 16 candidates on 12 rollouts apiece, giving 2,304 episode evaluations. Candidates share eight starting conditions per generation. Rewards charge time spent with loose rings and each stroke, with a bonus for finishing. [Generation 2](rl/results/readout.json) earned the highest return on 32 validation starts. The hybrid uses the original network scores to guide physical planning.

On the same test set, the network before refinement finished 15/48 games and averaged 45.58 strokes and 34.43 seconds. After refinement it won 18/48, including two side-fed trials. This second comparison reuses the benchmark. A larger independent test would be needed to confirm the improvement.

The [test log](rl/results/general.json) contains 24 held-out starts, each in both power modes for every player. Each column covers six starts played twice. The 18 shuffled starts cover all ten hull families. Time and stroke means include 45-second timeouts. Time measures simulation, excluding computation.

| Player | Classic | Two floor jets | Mixed | Two side jets | Mean time | Mean strokes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Neural with RL | 12/12 | 3/12 | 1/12 | 2/12 | 34.53 s | 40.69 |
| Physics | 12/12 | 6/12 | 8/12 | 6/12 | 21.48 s | 28.06 |
| Hybrid | 12/12 | 9/12 | 8/12 | 6/12 | 20.39 s | 21.88 |

This small paired test measures simulated play. Six distinct side-fed starts are insufficient to establish broad generalization. There is no human comparison or real robot win rate. [Earlier experiments](https://github.com/Panizzutti/WaterRingZero/tree/bf99805) trained linear and small residual controllers on 15,360 episodes with floor jets. Their results describe that revision.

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

## Camera test

[Open on a phone](https://panizzutti.github.io/WaterRingZero/camera.html?v=4). Capture a straight-on photo, select **Crop** and drag around the water chamber. Yellow circles mark rings and cyan squares mark peg tips. Tap to correct misses or remove false detections. Choose the model and power mode, then **Suggest move**. Take a new image after the stroke. The camera stops on capture or when the page is hidden. Images and inference stay in the browser.

The [visual detector](vision/train.py) learned from 14,400 synthetic tank crops with varied backgrounds, pose, overlap, blur, color and lighting. It predicts two heatmaps from 96 × 80 RGB pixels. On [256 separate synthetic images](vision/metrics.json), 1,521 of 1,671 rings matched within five pixels and the exact ring count was correct in 140 images. There were 1,527 ring predictions. Raw peg detections matched 476 of 512 tips. The UI displays at most two tips. Overlaps and busy backgrounds remain difficult.

The default camera model has two 192-unit hidden layers and 47,237 parameters. It learned to estimate the relative outcomes of five choices from front-view detections. A [simulation teacher](rl/teacher.js) tested waiting, either full stroke and either 70% stroke at 28,382 decision points from 2,048 additional trajectories. Mirroring yielded 56,764 training examples. Fixed mode only considers the first three choices. On [256 new simulated decisions](rl/results/values.json), a single choice left 1.18 rings on pegs after 1.5 seconds on average, compared with 0.96 for uniform random choices and 1.35 for perfect foresight over the same choices. This test supplied noisy positions directly. It excludes detector errors.

The alternate RL policy thresholds its press probability at 0.5 for a single photo. Neither camera model gets simulator state. They assume an upright toy with standard bottom jets. A snapshot lacks depth, velocity and prior strokes. This prototype offers individual suggestions, with no physical win-rate claim or motor control.

To reproduce the camera models, install the pinned Python dependencies in a local virtual environment using Python 3.12. Run from the repository root.

```sh
python3.12 -m venv .local/vision
.local/vision/bin/python -m pip install -r vision/requirements.txt
.local/vision/bin/python vision/train.py
.local/vision/bin/python vision/check.py
for split in 0 1 2 3; do node rl/teacher.js "$split"; done
.local/vision/bin/python rl/distill.py
node rl/check-values.js
```

## Robot interface

Replay a [calibrated side-fed toy](robot/console.json) with [synthetic observations](robot/console.jsonl) through the web neural player.

```sh
node robot/replay.js fixed robot/console.json < robot/console.jsonl
```

The [tracked adapter](robot/tracked.js) takes a measured outline, ring scale, two outlets and two pegs once. Rectify the camera to the 160 × 134 reference field with bottom-left origin and preserve the empty space above shallow chambers. Send ring centres, timestamp in milliseconds, tilt and pitch in radians. A change in count, invalid geometry or frames less than 400 ms apart suppress a stroke. Completion stops the session. This is a dry run for an external tracker.

The [older adapter](robot/adapter.js) also supports a [pixel-coordinate stream](robot/example.jsonl) for the original residual controller.

```sh
node robot/replay.js variable < robot/example.jsonl
node robot/replay.js fixed < robot/example.jsonl
```

Supply one JSON object per line. Use a rectified view cropped to the water chamber, in pixels from the top left. Provide capture time `t` in milliseconds, image `width` and `height`, the two `posts` x coordinates in ascending order, the shared `tip` y coordinate and one `rings` centre pair per ring. The first valid frame establishes the expected count. The [adapter](robot/adapter.js) allows only one pump per decision, at least 200 ms apart across both sides. If the policy proposes both, it keeps the stronger one and uses recent stroke history to break ties. A zero means no stroke. Missing tracks, malformed geometry, frames less than 200 ms apart and an external `complete` flag give no stroke.

The adapter only prints proposals. The separate camera test processes stills. Connecting continuous tracking to a motor driver remains hardware work. For a hardware trial, measure the target toy's geometry and fit the pump response to isolated left, right and combined strokes. Track free-fall time, peak rise, sideways drift and refill time. Compare held-out trajectories and win rates on each physical model before claiming transfer. Air-bubble toys would need another flow model. A physical implementation also needs independent completion detection, stroke limits and a stop on stale observations.

Barlow fonts are distributed under the [SIL Open Font License](docs/assets/OFL.txt).
