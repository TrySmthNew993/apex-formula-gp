# APEX FORMULA GP // 2026 World Grand Prix Simulator

A zero-dependency, 100% copyright-free 3D WebGL Formula 1 open-wheel racing simulator inspired by 2026 World Championship circuits, constructors, and drivers. Built on an adapted 120 Hz rigid-body vehicle physics & WebGL cockpit architecture.

## Highlights
- **10 Uncopyrighted 2026 Constructors & 20 Drivers**: Toggle both drivers per constructor in the 3D paddock showcase — dynamically updates nose number, driver helmet livery, visor tint, and authentic Car #1 (Black) vs Car #2 (Yellow) overhead T-Cam.
- **AI Formula GP Starting Grid & Wheel-to-Wheel Racing (`src/bots.js`)**:
  - Configurable grid size (`0` Solo Time Trial, `3` Sprint, `7` 8-Car GP Grid, or `9` 10-Car Full Constructors) and 4 AI difficulty tiers (`Rookie`, `Clubman`, `Pro GP`, `World Champion`).
  - Staggered 2×2 FIA painted starting grid behind the 5-red-light start gantry, launch reaction variance, multi-horizon corner curvature braking, apex racing lines, DRS straight deployment, wheel-to-wheel overtaking, and physics collision separation.
  - Real-time race position badge (`POS P6 / 8`), live Leaderboard Tower with interval gaps, cockpit 2D GPS MFD rival markers, and final classification results.
- **8 Iconic GP-Inspired Circuits**:
  1. `Autodromo di Monzello` (High-speed chicanes, Curva Parabolica, long DRS blasts)
  2. `Ardennes Eau Rouge Ring` (La Source, +35m Eau Rouge/Raidillon climb, Kemmel DRS, Pouhon, Bus Stop)
  3. `Principality Harbor Street` (Tight barriers, Casino climb, Fairmont Hairpin, Harbor Tunnel DRS, Swimming Pool)
  4. `Silvershire Grand Prix` (Maggotts/Becketts high-downforce esses, Copse, Hangar Straight)
  5. `Suzumori Figure-Eight` (S-Curves, Spoon, 130R flat-out sweeper)
  6. `Interlago Autodromo` (Senna S descent, Ferradura, Juncao uphill blast)
  7. `Marina Bay Night Street` (Floodlit street barriers & night DRS)
  8. `Styria Alpine Ring` (Heavy braking mountain hairpins & Rindt sweepers)
- **True Open-Wheel 3D Formula Car & Centered 1st-Person Cockpit POV**:
  - Exposed 18-inch front & rear wheels with painted compound sidewall rings (`SOFT C5`, `MEDIUM C3`, `HARD C1`, `INTER`, `WET`), carbon double-wishbones & pushrods, Venturi diffuser floor, 3-element front wing, sculpted sidepods, airbox + shark fin + T-Cam, Halo, and swan-neck DRS rear wing.
  - 1st-person cockpit POV looks straight over the tapered livery nose, steering & spinning front open wheels + wishbones, overhead Titanium Halo, aero mirrors, carbon butterfly wheel (live 15-LED shift strip + telemetry LCD), right-cowl 2D GPS track map MFD, and helmet visor tear-off clearing.
- **120 Hz GP Physics & V6 Hybrid Audio**:
  - Speed-squared ground-effect downforce, 8-speed seamless gearbox to 12,500 RPM, automatic DRS drag reduction in DRS zones, MGU-K ERS Overtake Boost & brake regeneration, carbon-ceramic brakes, sawtooth kerb chatter, and Race Engineer pit-wall audio/visual callouts.

## Running Locally
Serve the directory with any static web server (required cleanly for full fonts/audio/WebGL):
```bash
python3 -m http.server 8765
```
Open `http://localhost:8765/index.html` on desktop or `http://localhost:8765/mobile.html` on mobile/touchscreens.

## Controls
- `W / ↑` — Throttle (DRS auto-opens in DRS zones)
- `S / ↓` — Carbon-Ceramic Brakes / Reverse
- `A / D` or `← / →` — Precision Steering
- `SPACE` — ERS Overtake Boost Deploy
- `E / Q` — Manual Upshift / Downshift
- `V` — Helmet Visor Tear-Off Sweep
- `L` — Night Circuit Floodlight / Rain Light
- `C` — Glance Cockpit MFD & Mirrors
- `R` — Recover to Track
- `ESC` — Pause / Return to Paddock
