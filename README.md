# WaterRingZero

[**Play in your browser**](https://panizzutti.github.io/WaterRingZero/) · [Physics](#physics) · [Training and results](#training-and-results) · [Robot interface](#robot-interface)

Two pumps, six rings, two pegs. Land all six on either peg or split them between the two. The rings have to stay threaded together for half a second. A strong jet can knock a ring back off.

| Control | Phone | Keyboard |
| --- | --- | --- |
| Left / right | Press the orange buttons, separately or together | A / D or ← / → |
| Fixed power | One full stroke per tap | Press once |
| Variable power | Hold for up to 510 ms, release to fire | Hold and release |
| Restart | Circular arrow | R |

**Watch agent** gives the controls to the policy for the selected mode. Tap a pump to take over. Each mode has a separate local best time for unassisted play. Switching modes starts a new round. The first screen is a paused display pose. Subsequent rounds start with the rings near the bottom. The clock runs from the first input and pauses while help is open or the page is hidden.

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
| Ring outer diameter / tube diameter | 21.6 / 3.6 mm |
| Peg spacing / base height / tip height | 54 / 41 / 77 mm |
| Net downward acceleration after buoyancy | 520 mm/s² |
| Solver | 180 fixed ticks per second, up to two contact substeps per tick |
| Minimum time between strokes per pump | 200 ms |

[The shared solver](docs/physics.js) evolves each ring's 3D centre, velocity, plane normal and angular velocity. A pump delivers a short pulse to a time-varying combination of two precomputed stream functions. Depth modifies the local flow. Linear and quadratic drag at four rim points produce forces and torques. Gravity acts vertically by default. Set `tilt` in radians when creating an environment to rotate it in the front plane.

The tank walls use analytic ring extents. Contacts with the post, shelf and other rings sample the rim at 20 points. Sequential impulses handle impacts, with a separation constraint for stacked rings. Scoring tests where the peg axis intersects the ring's disc in 3D. A ring in front of a peg does not score merely by overlapping it on screen.

This is a reduced-order water model. It omits fluid feedback from moving rings, resolved turbulence, air-pocket motion and detailed valve hydraulics. Angular damping, settling torque, a rim speed limit and finite contact iterations are approximations. The model can have small contact penetrations. The real-time clock is tested across refresh rates. Absolute timing and transfer to hardware are still unverified.

## Training and results

```sh
npm run train -- fixed
npm run train -- variable
npm run evaluate -- 80
```

Training replaces the corresponding weights in `docs/`. Both policies learn by episodic reinforcement learning using the cross-entropy method. The name is a nod to game-playing agents. The algorithm uses direct policy search. Each generation scores 14 candidates on five common seeds and updates a Gaussian search distribution from the top four. The best validation mean over 20 generations is saved. The reward penalizes the time-integrated fraction of unthreaded rings, charges a small cost per press and rewards early completion.

The [policy](docs/policy.js) receives normalized 2D ring centres, peg locations and tip height at 5 Hz. It shares parameters across mirrored sides and keeps a decaying history of its own strokes. It has no access to ring IDs, depth, contact flags, pump state or the true score. Fixed mode samples two binary actions. Variable mode also chooses a normalized stroke strength between 0.35 and 1 for each fired pump. The physical mapping of strength to a motor stroke needs calibration.

**Held-out simulation results** from Node.js 24 on 80 seeds per row and a 45-second cutoff. Median time includes wins only. The capped mean counts every timeout as 45 seconds. Each random baseline fires each side independently with probability 0.43 per decision and samples variable strengths uniformly. This is a simple baseline with a different press rate.

| Setup | Power | Controller | Wins | Median win | Capped mean |
| --- | --- | --- | ---: | ---: | ---: |
| Default | Fixed | Trained | 69/80 | 20.49 s | 24.57 s |
| Default | Fixed | Random | 33/80 | 31.26 s | 38.71 s |
| Default | Variable | Trained | 73/80 | 14.64 s | 19.40 s |
| Default | Variable | Random | 39/80 | 26.96 s | 36.16 s |
| Varied | Fixed | Trained | 68/80 | 21.01 s | 26.26 s |
| Varied | Fixed | Random | 18/80 | 31.56 s | 41.47 s |
| Varied | Variable | Trained | 74/80 | 15.64 s | 18.91 s |
| Varied | Variable | Random | 35/80 | 24.27 s | 36.69 s |

[Training and varied trials](rl/env.js) randomize pump gain, left/right imbalance, gravity, drag, tilt, nozzle offset, peg spacing, tip height, observation noise and command latency. Evaluation uses seeds 11001–11080, distinct from training and validation. All trials use the near-floor reset. These results cover a family of simulated bottom-jet toys. Six rings, two posts and the same aspect ratio are common to all trials.

## Robot interface

[Replay a synthetic stream of detections](robot/example.jsonl) through the same controller.

```sh
node robot/replay.js variable < robot/example.jsonl
node robot/replay.js fixed < robot/example.jsonl
```

Supply one JSON object per line. Use a rectified view cropped to the water chamber, in pixels from the top left. Provide capture time `t` in milliseconds, image `width` and `height`, the two `posts` x coordinates in ascending order, the shared `tip` y coordinate and six `rings` centre pairs. The [adapter](robot/adapter.js) returns left and right stroke strengths. A zero means no stroke. Missing tracks, malformed geometry, frames less than 200 ms apart and an external `complete` flag give no stroke.

The adapter only prints proposals. No camera detector, motor driver or physical robot is included. For a hardware trial, measure the target toy's geometry and fit the pump response to isolated left, right and combined strokes. Track free-fall time, peak rise, sideways drift and refill time. Compare held-out trajectories and win rates on each physical model before claiming transfer. Side-fed and air-bubble toys need their own flow models. A physical implementation also needs independent completion detection, stroke limits and a stop on stale observations.

Barlow fonts are distributed under the [SIL Open Font License](docs/assets/OFL.txt).
