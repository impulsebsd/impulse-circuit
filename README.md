# Impulse Circuit

Play the live build at **https://impulsebsd.github.io/impulse-circuit/** after this branch lands on `main`.

Impulse Circuit is a 60 Hz action-platformer: crisp walk and sprint, coyote time, wall slides, an 8-direction hookshot, grab-and-throw chains, burst techniques, booster chips, and armor paints. This version rebuilds the presentation and adds a spendable **Impulse Surge** on top of that combat.

## What's new

- High-resolution, devicePixelRatio-aware presentation. The world is drawn as living sacred geometry: Metatron's Cube and Platonic solids traced in electric teal and magenta on black glass, with energy flowing along the lines. Bloom and the vignette can be turned off in Options with **Bloom & Grade**.
- **Impulse Surge**: landed hits, takedowns, and hookshot latches fill a meter. At full charge, press **F** (gamepad **R3**, touch **IMPULSE**) for a short overdrive — faster movement, heavier hits, and a brief invulnerability flash.
- Style ranks on the combo counter (Flow, Rush, Surge, Apex).
- Continue restores the last checkpoint of an unfinished stage from `localStorage`.
- Field manual and a one-button training course, plus short coaching toasts the first time you enter training.
- Phone and tablet play: large touch targets for every action (stick drag, tap, and a long-press on attack to slide), portrait and landscape layouts, safe areas, and a home-screen install.

## Credit

Remastered from [krunked-fpv/krunked-circuit](https://github.com/krunked-fpv/krunked-circuit).

## Play locally

```bash
npm install
npm run dev
```

## Verify and build

```bash
npm run typecheck
npm run test
npm run verify:assets
npm run verify:sim
npm run build
```

Pushes to `main` build the production bundle and deploy it to GitHub Pages.
