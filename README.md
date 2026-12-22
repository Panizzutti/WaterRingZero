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

The browser combines a trained policy with [short-horizon planning](docs/planner.js). The policy proposes strokes. A web worker predicts what would happen after waiting or pressing either button, scores ring placement at 0.7 and 1.7 seconds, and penalizes unnecessary presses. If progress stalls, it also tests pairs of presses and tries to dislodge stationary rings. It normally decides every 400 ms. A recovery pair can be 250 ms apart. A wall-clock check enforces a 200 ms minimum across both buttons even during slow frames. Manual play supports simultaneous taps.

Run `node rl/compare.js 20` to compare against the original 2D policy on identical starting states. Each row has 20 trials with seeds 44001–44020 and the 4.4 mm rims. Shuffle uses the ring seed multiplied by 7919 as its layout seed. Means include all trials, counting timeouts at 45 seconds. Times are simulated game seconds, excluding computation time. The original controller could press both pumps together.

| Tank | Power | Controller | Wins | Mean time | Mean presses |
| --- | --- | --- | ---: | ---: | ---: |
| Classic | Fixed | Original | 14/20 | 27.89 s | 64.10 |
| Classic | Fixed | Planner | 19/20 | 9.39 s | 14.90 |
| Classic | Variable | Original | 18/20 | 21.11 s | 43.25 |
| Classic | Variable | Planner | 18/20 | 10.66 s | 15.50 |
| Shuffle | Fixed | Original | 13/20 | 36.38 s | 81.75 |
| Shuffle | Fixed | Planner | 19/20 | 9.34 s | 14.55 |
| Shuffle | Variable | Original | 20/20 | 23.65 s | 48.15 |
| Shuffle | Variable | Planner | 20/20 | 6.83 s | 10.75 |

The planner has access to the full 3D simulated state, including motion, depth and pump history. A physical robot would need state estimation and a calibrated model for these predictions. The camera adapter below uses the simpler trained policy.

## Training and results

```sh
npm run train -- fixed
npm run train -- variable
npm run evaluate -- 80
```

The included policies were trained with 3.6 mm rims. The results below test those same weights with 4.4 mm rims. Running training again uses the current geometry and replaces the corresponding weights in `docs/`. Both policies learn by episodic reinforcement learning using the cross-entropy method. The name is a nod to game-playing agents. The algorithm uses direct policy search. Each generation scores 14 candidates on five common seeds and updates a Gaussian search distribution from the top four. The best validation mean over 20 generations is saved. The reward penalizes the time-integrated fraction of unthreaded rings, charges a small cost per press and rewards early completion.

The [policy](docs/policy.js) receives normalized 2D ring centres, peg locations and tip height at 5 Hz. It shares parameters across mirrored sides and keeps a decaying history of its own strokes. It has no access to ring IDs, depth, contact flags, pump state or the true score. Fixed mode samples two binary actions. Variable mode also chooses a normalized stroke strength between 0.35 and 1 for each fired pump. The physical mapping of strength to a motor stroke needs calibration.

**Original policies without planning** from Node.js 24 on 80 seeds per row and a 45-second cutoff. Median time includes wins only. The capped mean counts every timeout as 45 seconds. Each random baseline fires each side independently with probability 0.43 per decision and samples variable strengths uniformly. This is a simple baseline with a different press rate.

| Setup | Power | Controller | Wins | Median win | Capped mean |
| --- | --- | --- | ---: | ---: | ---: |
| Default | Fixed | Trained | 72/80 | 21.94 s | 25.69 s |
| Default | Fixed | Random | 27/80 | 32.55 s | 40.18 s |
| Default | Variable | Trained | 72/80 | 16.77 s | 20.06 s |
| Default | Variable | Random | 36/80 | 27.53 s | 37.67 s |
| Varied | Fixed | Trained | 69/80 | 22.87 s | 26.35 s |
| Varied | Fixed | Random | 22/80 | 32.05 s | 41.51 s |
| Varied | Variable | Trained | 71/80 | 16.37 s | 20.70 s |
| Varied | Variable | Random | 31/80 | 31.67 s | 40.25 s |

[Training and varied trials](rl/env.js) randomize pump gain, left/right imbalance, gravity, drag, tilt, nozzle offset, peg spacing, tip height, observation noise and command latency. Evaluation uses seeds 11001–11080, distinct from training and validation. All trials use the near-floor reset. These results cover a family of simulated bottom-jet toys. Six rings, two posts and the same aspect ratio are common to all trials.

## Robot interface

[Replay a synthetic stream of detections](robot/example.jsonl) through the same controller.

```sh
node robot/replay.js variable < robot/example.jsonl
node robot/replay.js fixed < robot/example.jsonl
```

Supply one JSON object per line. Use a rectified view cropped to the water chamber, in pixels from the top left. Provide capture time `t` in milliseconds, image `width` and `height`, the two `posts` x coordinates in ascending order, the shared `tip` y coordinate and six `rings` centre pairs. The [adapter](robot/adapter.js) allows only one pump per decision, at least 200 ms apart across both sides. If the policy proposes both, it keeps the stronger one and uses recent stroke history to break ties. A zero means no stroke. Missing tracks, malformed geometry, frames less than 200 ms apart and an external `complete` flag give no stroke.

The adapter only prints proposals. No camera detector, motor driver or physical robot is included. For a hardware trial, measure the target toy's geometry and fit the pump response to isolated left, right and combined strokes. Track free-fall time, peak rise, sideways drift and refill time. Compare held-out trajectories and win rates on each physical model before claiming transfer. Side-fed and air-bubble toys need their own flow models. A physical implementation also needs independent completion detection, stroke limits and a stop on stale observations.

Barlow fonts are distributed under the [SIL Open Font License](docs/assets/OFL.txt).
