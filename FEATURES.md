# APEX FORMULA GP — Architecture & Features

## Modules (`src/`)
- `src/data.js` — Copyright-free 2026 constructors (`CARS`), 20 driver profiles, 5 GP tyre compounds (`TYRES`), 8 GP-inspired tracks (`TRACKS`), surface definitions (`SURFACES`), and weather presets (`WEATHER`).
- `src/textures.js` — Seeded procedural GP tarmac (`tarmac`, `wet_tarmac`, `street`, `night_street`), sawtooth red/white FIA kerbs aligned to `profileX` UVs (`u = 0.333 / 0.667`), racing groove rubbering & tyre marbles, DRS boards, paddock banners, and constructor livery textures.
- `src/carVisuals.js` — `createExteriorCar` (complete 3D single-seater model) and `createCockpitRig` / `updateCockpitRig` (centered open-wheel POV with spinning/steering exposed front wheels, butterfly steering wheel LCD & 15-LED strip, right-cowl 2D GPS circuit map, Halo, visor droplets & tear-off).
- `src/tracks.js` — `TrackInstance` with flat GP road crown + raised kerb shoulder, 5-bulb F1 start gantry (`FORMULA GP GRID`), DRS zone boards, Race Engineer callout generator, InstancedMesh TecPro safety barriers, grandstands, street floodlight towers, parkland trees, and wet spray.
- `src/physics.js` — 120 Hz `FormulaPhysics` (`RallyPhysics` alias) simulating speed-squared Venturi downforce, DRS drag reduction, ERS battery harvest/deploy, carbon braking, 8-speed gearbox, Pacejka-style tyre slip, and thermal/wear curves.
- `src/bots.js` — `BotManager` & spline distance sampler orchestrating staggered 2×2 FIA starting grids, constructor/driver pairings, 120 Hz AI corner-braking and overtaking, player-vs-bot / bot-vs-bot collisions, wheel/DRS animation, cockpit GPS radar markers, and live standings.
- `src/audio.js` — Web Audio synthesizer for 12,500 RPM V6 Hybrid engine harmonics, MGU-H/K whistle, seamless ignition-cut shifts, kerb sawtooth rumble, slick tire scrub, wet splashes, and pit-wall radio intercom.
- `src/reshade.js` — ACES Filmic ReShade post-processing & atmospheric sky dome (`window.ApexFormula` alias).
- `src/core.js` — Centralized WebGL disposal, Paddock 3.15m 3D turntable `GarageShowcase`, and `StageEngine` featuring a centered F1 eyeline & 5-light F1 countdown procedure.
- `src/main.js` & `src/mobile.js` — Adaptive desktop & mobile/touch/gyro controllers with constructor, 2-driver toggle, compound, circuit, and telemetry settings persistence.
