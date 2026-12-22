# WaterRingZero

[**Play in your browser**](https://panizzutti.github.io/WaterRingZero/) · [Test a real toy](#camera-test) · [Physics](#physics) · [Training and results](#training-and-results) · [Robot interface](#robot-interface)

Classic has two pumps, six rings and two pegs. Land every ring on either peg or split them between the two. The rings have to stay threaded together for half a second. A strong jet can knock a ring back off.

| Control | Phone | Keyboard |
| --- | --- | --- |
| Left / right | Press the orange buttons, separately or together | A / D or ← / → |
| Fixed power | One full stroke per tap | Press once |
| Variable power | Tap higher for more power or lower for less. The jet fires on contact. | Press a pump for medium power, add ↑ for full or ↓ for gentle |
| Restart | Circular arrow | R |

Tap the **palette** for [Duck & cover](https://panizzutti.github.io/WaterRingZero/?v=5&scene=duck), [Purrbit](https://panizzutti.github.io/WaterRingZero/?v=5&scene=space), [Sushi on the run](https://panizzutti.github.io/WaterRingZero/?v=5&scene=sushi) or the original reef. Random backgrounds rotate independently of tank shape. A personal photo stays local and lasts for the page session.

**Tank & tilt** lets you set 2–8 rings (up to 6 in Pocket), change pump strength from 70% to 135% and hold the toy at up to 35° on either axis. **Keep this toy on restart** preserves the configuration while resetting the rings. Changing the background leaves the current game intact. Custom physics settings are excluded from Classic best times.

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
| Solver | 180 fixed ticks per second, up to two contact substeps per tick |
| Minimum time between strokes per pump | 200 ms |

[The shared solver](docs/physics.js) evolves each ring's 3D centre, velocity, plane normal and angular velocity. A pump delivers a short pulse to a time-varying combination of two precomputed stream functions. Depth modifies the local flow. Linear and quadratic drag at four rim points produce forces and torques. Gravity acts vertically by default. Set `tilt` in radians when creating an environment to rotate it in the front plane.

The tank walls use analytic ring extents. Contacts with the post, shelf and other rings sample the rim at 20 points. Sequential impulses handle impacts, with a separation constraint for stacked rings. Scoring tests where the peg axis intersects the ring's disc in 3D. A ring in front of a peg does not score merely by overlapping it on screen.

This is a reduced-order water model. It omits fluid feedback from moving rings, resolved turbulence, air-pocket motion and detailed valve hydraulics. Angular damping, settling torque, a rim speed limit and finite contact iterations are approximations. The model can have small contact penetrations. The real-time clock is tested across refresh rates. Absolute timing and transfer to hardware are still unverified.

[Shuffled tanks](docs/layout.js) use the same convex polygon for the glass outline, wall contacts and flow deflection. Eight families vary the width, height, cuts and curvature independently of the two buttons. Physical references include [rectangular](https://onlinepartysupplies.com.au/products/assorted-design-dinosaur-handheld-water-ring-game), [rounded](https://alnasser.eg/collections/accessories-toys/products/dinosaur-water-ring-toss-game-1004318558) and [gamepad-style](https://www.kapruka.com/buyonline/dino-water-game-controller-dou/kid/ef_pc_kids0v4625p00041) toys. The generated polygons are experimental variations. Retail case outlines do not establish internal hydraulic geometry.

Shuffle varies 4–8 rings, peg spacing and base height, position and direction of each jet, gain, pump imbalance and two-axis inclination. The gravitational direction and settling torque change with inclination. The solver assumes static tilt between adjustments and omits the inertia of shaking the toy. For a reproducible state, call `create(ringSeed, shuffle(layoutSeed))`. The result is structured-cloneable. Supply `chamber(points)` in the layout field for custom counterclockwise convex boundaries in the 160 × 134 mm frame. Keep the floor at y = 0 and fit both nozzles, the two pegs and rings inside. The model still assumes a common ring size, uniform depth, shared peg heights and two bottom-fed jets.

## Agent comparison

**Watch agent** uses the trained weights and a [planner](docs/planner.js). The policy proposes a stroke and the planner simulates the consequences of waiting or pressing. It scores positions after 0.7 and 1.7 seconds, evaluates follow-up presses for the three most promising starts and reconsiders at the next observation. A stalled ring can trigger a two-stroke recovery. Normal decisions are 400 ms apart, recovery strokes 250 ms apart. A wall-clock check enforces at least 200 ms between any two agent presses.

**How it learns → Watch policy only** plays directly from the front-view positions. Every 200 ms it chooses to wait or press one button. This is the model used by the robot adapter. The planner also sees the simulated velocities, orientations, depths and pump state. A robot would need to estimate these and calibrate the physics to use it.

## Training and results

The first stage trained two linear controllers on [9,216 simulated episodes](https://github.com/Panizzutti/WaterRingZero/tree/f8406e4/rl/results). The [current policies](docs/policy.js) add a residual neural network with 19 inputs and eight tanh units per mirrored view. The inputs describe ring positions, changes in aggregate height, peg and nozzle geometry, inclination and previous strokes. Each network predicts a press probability, and Variable adds a power output. Both restrict decisions to a single stroke.

Starting with the [linear weights](rl/linear/), each power mode ran 16 generations × 16 variants × 12 episodes. That adds **6,144 neural training episodes**, bringing the two stages to **15,360**. Within each generation each variant sees four shared seeds and eight of its own. The cross-entropy method uses the best four variants to update the mean and spread of the next generation. The reward charges the fraction of unthreaded rings integrated over time and 0.06 per press. A win earns 10 points plus 0.5 per second left out of 24.

Training varies pump strength, imbalance, drag, gravity, inclination, jet and peg positions, tracking noise and latency. Half the episodes use shaped tanks. A separate set of 32 validation seeds per mode selected generation 14 for Fixed and 1 for Variable. All counts exclude validation and testing. [Run logs and individual test results](rl/results/) are included.

| Controller | Classic wins | Shuffle wins | Mean time | Mean presses |
| --- | ---: | ---: | ---: | ---: |
| Linear | 114/128 | 22/128 | 29.60 s | 83.42 |
| Neural | 112/128 | 32/128 | 29.22 s | 71.36 |
| Neural with planning | 126/128 | 77/128 | 17.27 s | 23.49 |

Each controller faced seeds 320001–320064 in Classic and Shuffle, in both modes. Shuffle multiplies the ring seed by 7919 to generate the layout. Times are simulated seconds, excluding computation. Both means cover all 256 trials, including timeouts at 45 seconds. The neural policy gained ten Shuffle wins and lost two Classic wins. The planner still times out often on the wider distribution of shapes and inclinations. Solvability is not guaranteed.

**Deep search** pauses before play. It keeps four promising sequences, tests up to 24 choices at 400 ms intervals, and adds a 140 ms cost per press. When it cannot find a solution the live planner takes over. The [search alone](rl/results/search.json) found 31/32 solutions in Classic and 11/32 in Shuffle. Solved runs averaged 5.11 and 7.11 game seconds respectively. Mean planning time across all attempts was another 1.45 and 2.91 seconds on the development VM under load. These are exact-model simulations and will vary with device speed.

To reproduce the neural stage and benchmarks use Node.js 24. Training replaces the corresponding weights and validation logs. The report builds the website table.

```sh
npm run train -- fixed
npm run train -- variable
node rl/compare.js
node rl/report.js
node rl/search.js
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

[Replay a synthetic stream of detections](robot/example.jsonl) through the same controller.

```sh
node robot/replay.js variable < robot/example.jsonl
node robot/replay.js fixed < robot/example.jsonl
```

Supply one JSON object per line. Use a rectified view cropped to the water chamber, in pixels from the top left. Provide capture time `t` in milliseconds, image `width` and `height`, the two `posts` x coordinates in ascending order, the shared `tip` y coordinate and one `rings` centre pair per ring. The first valid frame establishes the expected count. The [adapter](robot/adapter.js) allows only one pump per decision, at least 200 ms apart across both sides. If the policy proposes both, it keeps the stronger one and uses recent stroke history to break ties. A zero means no stroke. Missing tracks, malformed geometry, frames less than 200 ms apart and an external `complete` flag give no stroke.

The adapter only prints proposals. The separate camera test processes stills. Connecting continuous tracking to a motor driver remains hardware work. For a hardware trial, measure the target toy's geometry and fit the pump response to isolated left, right and combined strokes. Track free-fall time, peak rise, sideways drift and refill time. Compare held-out trajectories and win rates on each physical model before claiming transfer. Side-fed and air-bubble toys need their own flow models. A physical implementation also needs independent completion detection, stroke limits and a stop on stale observations.

Barlow fonts are distributed under the [SIL Open Font License](docs/assets/OFL.txt).
