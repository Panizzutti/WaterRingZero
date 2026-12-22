# WaterRingZero

[**Play in your browser**](https://panizzutti.github.io/WaterRingZero/) · [Physics](#physics) · [Training and results](#training-and-results) · [Robot interface](#robot-interface)

Two pumps, six rings, two pegs. Land all six on either peg or split them between the two. The rings have to stay threaded together for half a second. A strong jet can knock a ring back off.

| Control | Phone | Keyboard |
| --- | --- | --- |
| Left / right | Press the orange buttons, separately or together | A / D or ← / → |
| Fixed power | One full stroke per tap | Press once |
| Variable power | Tap higher for more power or lower for less. The jet fires on contact. | Press a pump for medium power, add ↑ for full or ↓ for gentle |
| Restart | Circular arrow | R |

**Shuffle** generates a new tank with sloping walls, two independently positioned jets and a different peg layout. Each restart rolls another layout until you tap **Classic**. The original toy is the default.

**Watch agent** runs the [planner](#agent-comparison) for the selected mode. Tap a pump to take over. The agent hands control back after 45 seconds if it has not won. Each power mode has a separate local best time for unassisted Classic play. Switching modes starts a new round. The first screen is a paused display pose. Subsequent rounds start with the rings near the bottom. The clock runs from the first input and pauses while help is open or the page is hidden.

## Run locally

Use Node.js 22 or newer. The game, training and numerical tests have no external runtime dependencies.

```sh
npm start
# Open http://127.0.0.1:8174/
```

```sh
npm test
# Optional browser checks with Google Chrome installed and the server running
npm ci
npm run test:browser
```

GitHub Pages serves the full game from `main/docs`. The rendering, physics and policy all run on the device. No uploads, camera access or inference server are needed.

## Physics

The model represents one upright toy with two bottom jets. [TOMY's bellows design, Figs. 1–3](https://patents.google.com/patent/US4032141A/en) illustrates the pump, return and jet. [A two-button design, Figs. 1–2](https://patents.google.com/patent/CN210612882U/en) has separate pump paths entering from the sides. The designs differ. [Handheld footage at 5m08s](https://www.youtube.com/watch?v=bBhNIbGceUk&t=308s) shows free rings facing the camera, and [the same toy at 6m51s](https://www.youtube.com/watch?v=bBhNIbGceUk&t=411s) shows a stack with other rings moving around it. These are qualitative references. The tank dimensions, forces and timing coefficients below are model assumptions.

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

[Shuffled tanks](docs/layout.js) use the same polygon for the glass outline and wall contacts. The solver redirects the flow near the sloping walls. The left and right nozzles sit 20–36 mm from their respective outer edges. Peg spacing varies from 50 to 62 mm and tip height from 72 to 81 mm. For reproducible experiments, pass the output of `shuffle(layoutSeed)` as the second argument to `create(ringSeed, options)`.

## Agent comparison

**Watch agent** uses the trained weights and a [planner](docs/planner.js). The policy proposes a stroke and the planner simulates the consequences of waiting or pressing. It scores positions after 0.7 and 1.7 seconds, evaluates follow-up presses for the three most promising starts and reconsiders at the next observation. A stalled ring can trigger a two-stroke recovery. Normal decisions are 400 ms apart, recovery strokes 250 ms apart. A wall-clock check enforces at least 200 ms between any two agent presses.

**How it learns → Watch policy only** plays directly from the front-view positions. Every 200 ms it chooses to wait or press one button. This is the model used by the robot adapter. The planner also sees the simulated velocities, orientations, depths and pump state. A robot would need to estimate these and calibrate the physics to use it.

## Training and results

The two [policies](docs/policy.js) learned through reinforcement learning using the cross-entropy method. Fixed and Variable started from [previous weights](rl/start/). Each ran 24 generations × 16 variants × 12 episodes, or **9,216 training rounds** across both modes. Within a generation each variant sees four shared seeds and eight of its own. This gives 6,336 distinct training seeds. The best four variants guide the mean and spread of the next generation. The reward charges the fraction of unthreaded rings integrated over time and 0.06 per press. A win earns 10 points plus 0.5 per second left out of 24.

Training varies pump strength, imbalance, drag, gravity, inclination, jet and peg positions, tracking noise and latency. Half the episodes use shaped tanks. A separate set of 32 validation seeds per mode selects the best checkpoint, generation 22 for Fixed and 16 for Variable. The training counts exclude validation and testing. [Run logs and individual test results](rl/results/) are included.

| Controller | Wins | Mean time | Mean presses |
| --- | ---: | ---: | ---: |
| Previous policy alone | 209/256 | 25.81 s | 53.50 |
| New policy alone | 221/256 | 21.09 s | 46.44 |
| New policy with planning | 251/256 | 8.01 s | 12.58 |

Each controller faced seeds 320001–320064 in Classic and Shuffle, in both modes. Shuffle uses the ring seed multiplied by 7919 as its layout seed. Each run starts near the floor and allows one stroke at a time. Times are simulated seconds, excluding computation. All means include timeouts at 45 seconds. These results cover simulated play only.

To reproduce the runs, use Node.js 24. Training replaces the corresponding weights and validation logs. The comparison writes all four test groups. The report builds the website table.

```sh
npm run train -- fixed
npm run train -- variable
node rl/compare.js
node rl/report.js
```

## Robot interface

[Replay a synthetic stream of detections](robot/example.jsonl) through the same controller.

```sh
node robot/replay.js variable < robot/example.jsonl
node robot/replay.js fixed < robot/example.jsonl
```

Supply one JSON object per line. Use a rectified view cropped to the water chamber, in pixels from the top left. Provide capture time `t` in milliseconds, image `width` and `height`, the two `posts` x coordinates in ascending order, the shared `tip` y coordinate and six `rings` centre pairs. The [adapter](robot/adapter.js) allows only one pump per decision, at least 200 ms apart across both sides. If the policy proposes both, it keeps the stronger one and uses recent stroke history to break ties. A zero means no stroke. Missing tracks, malformed geometry, frames less than 200 ms apart and an external `complete` flag give no stroke.

The adapter only prints proposals. No camera detector, motor driver or physical robot is included. For a hardware trial, measure the target toy's geometry and fit the pump response to isolated left, right and combined strokes. Track free-fall time, peak rise, sideways drift and refill time. Compare held-out trajectories and win rates on each physical model before claiming transfer. Side-fed and air-bubble toys need their own flow models. A physical implementation also needs independent completion detection, stroke limits and a stop on stale observations.

Barlow fonts are distributed under the [SIL Open Font License](docs/assets/OFL.txt).
