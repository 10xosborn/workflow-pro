---
# gstack: design-md-format=spec
name: Kraphtsmen
description: "Laid true: a well-built Ghanaian site in an app. White blocks stand on a blue foundation, words are plain and strong, figures read like road signs, and motion lands with weight."
colors:
  blue: "#004E89"
  blue-900: "#003760"
  blue-100: "#D6E3EC"
  blue-50: "#EBF1F6"
  orange: "#FF6B35"
  orange-strong: "#E85A2A"
  orange-base: "#B84D26"
  on-orange: "#111111"
  green: "#1D9E75"
  green-text: "#0F6E56"
  green-50: "#E8F5F1"
  ink: "#111111"
  ink-secondary: "#4A5868"
  white: "#FFFFFF"
  page: "#EEF2F5"
  block: "#FFFFFF"
  block-base: "#B4C1CC"
  line: "#DCE1E6"
  red: "#B0173A"
  red-base: "#6E0E24"
  red-50: "#FBE9EC"
typography:
  figure:
    fontFamily: Barlow
    fontWeight: 700
    fontSize: 40px
    lineHeight: 48px
    fontFeature: tnum
  figure-row:
    fontFamily: Barlow
    fontWeight: 700
    fontSize: 24px
    lineHeight: 32px
    fontFeature: tnum
  title:
    fontFamily: Onest
    fontWeight: 700
    fontSize: 24px
    lineHeight: 32px
    letterSpacing: -0.01em
  body:
    fontFamily: Onest
    fontWeight: 500
    fontSize: 17px
    lineHeight: 24px
  body-strong:
    fontFamily: Onest
    fontWeight: 700
    fontSize: 17px
    lineHeight: 24px
  label:
    fontFamily: Onest
    fontWeight: 700
    fontSize: 14px
    lineHeight: 20px
  caption:
    fontFamily: Onest
    fontWeight: 500
    fontSize: 14px
    lineHeight: 20px
rounded:
  chip: 8px
  block: 12px
  photo-in-block: 8px
  sheet: 24px
  full: 9999px
spacing:
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 32px
  3xl: 48px
components:
  block:
    backgroundColor: "{colors.block}"
    baseColor: "{colors.block-base}"
    baseHeight: 4px
    rounded: "{rounded.block}"
    padding: 16px
  button-primary:
    backgroundColor: "{colors.orange}"
    textColor: "{colors.on-orange}"
    baseColor: "{colors.orange-base}"
    rounded: "{rounded.block}"
    height: 56px
  button-secondary:
    backgroundColor: "{colors.block}"
    textColor: "{colors.ink}"
    borderColor: "{colors.ink}"
    baseColor: "{colors.block-base}"
    rounded: "{rounded.block}"
    height: 56px
  button-destructive:
    backgroundColor: "{colors.red}"
    textColor: "{colors.white}"
    baseColor: "{colors.red-base}"
    rounded: "{rounded.block}"
    height: 56px
  chip-filter:
    backgroundColor: "{colors.block}"
    textColor: "{colors.ink}"
    borderColor: "{colors.block-base}"
    rounded: "{rounded.chip}"
    height: 32px
  chip-filter-selected:
    backgroundColor: "{colors.orange}"
    textColor: "{colors.on-orange}"
    baseColor: "{colors.orange-base}"
    rounded: "{rounded.chip}"
  status-in-review:
    backgroundColor: "{colors.blue-50}"
    textColor: "{colors.blue}"
    rounded: "{rounded.chip}"
  status-paid:
    backgroundColor: "{colors.green-50}"
    textColor: "{colors.green-text}"
    rounded: "{rounded.chip}"
  status-error:
    backgroundColor: "{colors.red-50}"
    textColor: "{colors.red}"
    rounded: "{rounded.chip}"
  status-neutral:
    backgroundColor: "{colors.page}"
    textColor: "{colors.ink}"
    rounded: "{rounded.chip}"
  input:
    backgroundColor: "{colors.block}"
    textColor: "{colors.ink}"
    borderColor: "{colors.block-base}"
    rounded: "{rounded.block}"
    height: 56px
  input-focus:
    borderColor: "{colors.blue}"
  input-error:
    borderColor: "{colors.red}"
  slab:
    backgroundColor: "{colors.blue}"
    textColor: "{colors.white}"
    rounded: "{rounded.sheet}"
  tab-active:
    textColor: "{colors.white}"
    indicatorColor: "{colors.white}"
  money:
    textColor: "{colors.green-text}"
  honest-bar-on:
    backgroundColor: "{colors.blue}"
  honest-bar-off:
    backgroundColor: "{colors.blue-50}"
  banner-info:
    backgroundColor: "{colors.blue-50}"
    textColor: "{colors.ink}"
    baseColor: "{colors.blue-100}"
---

# Kraphtsmen

The design system for the Kraphtsmen mobile app (Expo SDK 58, React Native 0.88), its web QA build and its desktop admin panel. Sizes are given in px; in React Native read them as dp. The palette's roles and five base hexes are LOCKED in `SUPER_PROMPT.md`; everything else here was set in `/design-consultation` on 2026-10-27 and is changed only with the owner's yes.

## Overview

**Creative North Star: "Laid true."** The app is a well-built Ghanaian site: white blocks laid true on a blue foundation, plain strong words, road-sign figures and motion that lands with weight. Every choice serves the owner's sentence, which is also the slogan: **"The work is proven, the pay is safe."**

**Product context.**
- A two-sided app for Ghana's building and home trades, and the metal, wood and vehicle work around them. Workers find verified jobs; employers, from site managers to clients building from abroad, hire, follow the site record and release Mobile Money payouts.
- Peers studied (2026-10-27): [Raken](https://www.rakenapp.com/) and [Fieldwire](https://www.fieldwire.com/) (site and field apps), and [Wave](https://www.wave.com/en/) (West African mobile money).
- Kraphtsmen differs where it matters. Photos are evidence, not attachments; ink sits on orange, never white; one big figure and one action per screen.

**Approved preview** (local to the owner's machine): `~/.gstack/projects/10xosborn-workflow-pro/designs/design-system-20261027/preview-v2-laid-true.html`. Every token below comes from its CSS, and the contrast figures were computed from the hex values.

**Mode per surface.**
- Mobile app: Operate.
- Admin panel: Operate, dense.
- Splash and store listing: Persuade, briefly.

**Key characteristics.**
- **Blocks:** white blocks stand on a hard base and press in when tapped.
- **The slab:** a blue foundation slab at the bottom of every screen holds the screen's one fact and its one orange action, under the thumb, above the tabs.
- **Photos:** photos are the record. They're shown large, same-angle day by day, each carrying its proof (Ghana time, metres from the site pin, GPS accuracy, who took it).
- **Figures:** figures can't be misread. Amounts, distances and counts are set in Barlow's road-sign numerals, and every amount is green-text.
- **Motion:** motion lands and never spins. Waiting is a plumb bob that settles only when the fact is true.

## Colors

**Strategy: committed blue foundation, strict roles.** Each colour has one job:
- about 60% neutral (page and blocks)
- about 30% blue (the slab, verified, info and in-review)
- at most 10% orange (one action per screen)
- green only where money is held or arrives
- red only for errors and destructive actions

**Light or dark:** light for v1, because the app is used outdoors in strong sun on budget screens. Tokens are named by role so dark mode can be added later. The provisional dark values below aren't shipped in v1.

| Token | Hex | Job | Contrast (WCAG 2) |
|---|---|---|---|
| `blue` | #004E89 | Slab, verified marks, links, info, honest-bar fill | white on it 8.57:1; on page 7.61:1 |
| `blue-900` | #003760 | Pressed blue; icon fill on blue | white on it 12.24:1 |
| `blue-100` | #D6E3EC | Duotone icon and glyph fills; info-banner base | ink on it 14.44:1 |
| `blue-50` | #EBF1F6 | In-review chips, info banners, empty honest-bar segments, initials portraits | blue on it 7.53:1 |
| `orange` | #FF6B35 | The one primary action, selected chips, urgent tags | ink on it 6.66:1; white on it 2.84:1 (banned) |
| `orange-strong` | #E85A2A | Thin orange on white (non-text only) | 3.54:1 on white |
| `orange-base` | #B84D26 | The base under orange buttons and chips | edge 5.09:1 on white |
| `green` | #1D9E75 | Fills only: the set-aside bar, paid pegs | 3.39:1, never text |
| `green-text` | #0F6E56 | Every amount, success words | 6.20:1 on white; 5.51:1 on page; 5.54:1 on green-50 |
| `green-50` | #E8F5F1 | Paid and done chips | |
| `ink` | #111111 | Text and icon strokes | 18.88:1 on white; 16.77:1 on page |
| `ink-secondary` | #4A5868 | Secondary text | 7.27:1 on white; 6.46:1 on page |
| `page` | #EEF2F5 | App background | |
| `block` / `white` | #FFFFFF | Block faces; text on blue | |
| `block-base` | #B4C1CC | The hard base under blocks and secondary buttons | decorative edge |
| `line` | #DCE1E6 | Row separators inside a block only | decorative |
| `red` | #B0173A | Errors and destructive actions, a crimson that can't be mistaken for orange | 6.93:1 on white; white on it 6.93:1 |
| `red-base` | #6E0E24 | The base under destructive buttons | |
| `red-50` | #FBE9EC | Error chips | red on it 5.93:1 |

**Rules:**
- Text on orange is always ink; orange never sets text on white.
- On blue, text and icon strokes are always pure white. Hierarchy comes from size and weight, never grey.
- Pending and in-review use `blue-50` plus an icon plus a word. There is no amber or yellow, and no purple anywhere.
- Colour is never the only signal: every status has an icon and a word.

**Provisional dark mode (not in v1):**
- page #0E1419, block #18212A, block-base #070B0F, line #26313B
- ink #F2F4F5, ink-secondary #A7B4C1, link #8CC4F2
- blue-50 #14304A, blue-100 #1D3F5E, green-50 #123329, green-text #45C79B
- red #FF7A93, red-50 #3A1820

## Typography

**Two faces, split by job:**

| Face | Role | Why |
|---|---|---|
| **Onest** 500 and 700 | Every word: titles, body, labels, buttons, captions | A modern grotesk, and one of only two modern Google Fonts faces whose font files contain every Twi, Ga and Ewe letter (Ɛ ɛ Ɔ ɔ ŋ ɖ Ɖ ɣ ʋ ƒ). Thirty candidates were checked on 2026-10-27; Figtree, Manrope, Sora, Lexend, Rubik, Atkinson Hyperlegible Next and others failed. About 90 KB per weight. |
| **Barlow** 700, tabular figures | Standalone figures only: amounts, distances, GPS accuracy, counts, codes | Road-sign numerals that hold in sun. Its file lacks Ɛ ɛ Ɔ ɔ, so Barlow **never sets words**. Figures inside a sentence stay in Onest. |

**Scale:** exactly four sizes and two weights, so no screen can exceed SUPER_PROMPT's limit of four sizes and two weights.

| Token | Face | Size / line height | Use |
|---|---|---|---|
| `figure` | Barlow 700 | 40/48 | The one big figure on a screen, such as what a worker receives |
| `title`, `figure-row` | Onest 700, Barlow 700 | 24/32 | Screen titles; amounts in rows, the slab and buttons |
| `body`, `body-strong` | Onest 500 / 700 | 17/24 | Body text, row titles, button labels |
| `label`, `caption` | Onest 700 / 500 | 14/20 | Chips, tabs, metadata, proof strips |

**Scaling:**
- Text supports 200% system font size.
- The 40 size caps at 1.5× (`maxFontSizeMultiplier`).
- Rows switch from side-by-side to stacked above 1.3×.
- Amounts are never truncated.

**Loading:**
- Both faces are SIL OFL, bundled into the app (Onest 500/700 and Barlow 700, about 270 KB in total).
- Packages: `@expo-google-fonts/onest` (0.4.2) and `@expo-google-fonts/barlow` (0.4.1).
- They're embedded at build time with the expo-font config plugin; check the SDK 58 docs at implementation.
- The files may be subset to Latin, Latin Extended and the IPA letters used in Ghanaian languages.
- Fallback words face if Onest ever has to change: Fira Sans, which also passes, at about 300 KB per weight.

**Never:**
- system-ui as the primary face
- any face that fails the Twi letter check for words
- more than four sizes or two weights on one screen

## Layout

**Screen anatomy (mobile, 390 wide), top to bottom:**
1. **Status bar.**
2. **Title area** on the page colour, left-aligned: a context line (caption, `ink-secondary`, such as "Projects · House at Kasoa") and the title (24/32). It collapses to a 56 bar on scroll.
3. **Content:**
   - Blocks with 16 side gutters, 12 to 16 between blocks and 14 to 16 inside.
   - Sections are separated by space, not rules.
   - Rows inside a block may use 1 px `line` separators.
4. **The foundation slab:** blue, 24 top corners, the only top-level shadow, and three parts:
   - **Fact row:** body-strong text plus an optional `figure-row` figure, such as "Set aside for milestone 2 · GHS 6,060".
   - **At most one primary action:** 56 high, verb on the left, amount or arrow on the right, such as "Approve and pay Kofi · GHS 5,940".
   - **Tabs:** two to five tabs (five for workers and employers; a site supervisor has Projects and Account) with Phosphor Duotone icons at 26 and 14/20 labels. The active tab gets a 24×4 white bar above the icon and a 700 label. Pushed screens (approval, signing, the camera) carry the slab without tabs.

   The fact row tucks away on scroll down and returns on scroll up.

**Rules:**
- **Actions:** one orange action per screen, and it lives in the slab. Row actions are secondary buttons.
- **Targets and rows:** touch targets are at least 48. Worker-facing rows are at least 64.
- **Lists:** lists over grids. No block inside a block, ever.
- **Photos:** full width inside blocks, 8 corners. People are shown as 3:4 portraits, like an ID card; with no photo, initials sit on `blue-50`, never a random colour.
- **Sheets:** bottom sheets hold filters and secondary flows, with 24 top corners.
- **Thumb zone:** primary actions sit in the thumb zone.
- **Admin panel (desktop):** same tokens.
  - Content is at most 1200 wide.
  - Tables are used for queues, with 48 rows.
  - The slab becomes a sticky action bar on detail pages.
- **Web QA build:** renders the phone layout at 390×844.

## Elevation & Depth

Three levels, and depth comes from bases, not blur:

1. **Page:** `page`.
2. **Blocks:** a white face standing on a hard 4 base of `block-base`, with no blur shadow. Buttons do the same: orange stands on `orange-base`, secondary on `block-base` and destructive on `red-base`.
3. **Slab and sheets:** the only shadow, `0 -8 24 rgba(0,55,96,0.18)`.

No glow, blur, glass or gradients. Pressing moves the face down onto its base. On web, hover lifts it to show more base.

## Shapes

- **Corners:**
  - 12 for blocks, buttons, inputs and portraits
  - 8 for chips and for photos inside a block
  - 24 for the tops of the slab and sheets
  - fully round for initials avatars, pegs and the plumb bob's cap
- **No pills:** buttons are never pills.

## Components

Every interactive component has these states:
- default and pressed (the face sinks 4 onto its base)
- hover, on web and admin only (the face lifts 2)
- focus-visible (a 3 `blue` ring with a 3 offset)
- disabled (`page` face, a 2 `line` edge and `ink-secondary` text, no base; the edge keeps its shape on the page, whose colour the face shares)
- loading (the label stays; a small plumb bob replaces the trailing icon)

| Component (SUPER_PROMPT 6.3 name) | What it is here |
|---|---|
| AppBar | The title area: context line plus title, collapsing to 56 on scroll. No colour panel; the blue lives in the slab. |
| TabBar | Part of the slab: two to five Duotone icons with words and the white active bar. Worker tabs: Jobs · My work · Messages · Earnings · Profile. Employer tabs: Hiring · Projects · Messages · Payments · Account. A site supervisor's tabs: Projects · Account. Pushed screens (approval, signing, the camera) show the slab without it. |
| Button | Primary (orange, ink label, `orange-base`), secondary (white, 2 ink border, `block-base`), destructive (`red`, white label, `red-base`), text link (`blue`, underlined). 56 high; 48 for the small size inside rows. Haptic: light on primary. |
| Chip | Filter chips are 32 high inside a 48 target. Unselected: white with a `block-base` edge; selected: orange with ink text. Status chips always pair an icon with a word. |
| Card | Called a **block**: a white face on a hard base. Never nested; never a coloured left border. |
| ListItem | A row inside a block: 48 or 64 minimum, optional leading glyph or portrait, trailing action or chevron. |
| StatusPill | A status chip, such as "In review" (`blue-50`), "Paid" (`green-50`, kept for money), "Photo unclear" (`red-50`), and "Done 07:30" or "Paid outside the app" (`page`, the neutral chip). |
| Money | Barlow tabular figures in `green-text`, written "GHS 4,200" or "GHS 4,410.50". Fee lines are always shown where money moves. |
| MatchMeter | The score in Barlow, its top three reasons in words, and three honest bars (skills fit, availability, track record). Each bar is **five blocks plus a word**, never a percentage. "New on Kraphtsmen" replaces a missing track record. |
| Stepper/Timeline | **The mason's line:** each engagement is one line of pegs from offer to paid. Pending stretches sag as dashes; done stretches are taut ink; done pegs are green with a check. |
| BottomSheet | 24 top corners and the top-level shadow, with a spring in and a scrim fade. |
| Input | 56 high, 12 corners, `block-base` edge (2 `blue` on focus, 2 `red` on error). The label sits above; errors give an icon and a sentence below. |
| OTPInput | Six 48×56 boxes with Barlow figures; the current box has a 2 `blue` edge; paste and SMS autofill are supported. |
| Avatar | A 3:4 portrait (real photo) in lists of people; initials on `blue-50` when there's no photo. Small circular avatars appear only in chat. |
| Banner | An info block (`blue-50` face, `blue-100` base, info icon, sentence) for pilot notices, offline notices and explanations. |
| Toast | An ink face with white text and an icon, bottom-aligned above the slab, 4 seconds, dismissable, never the only record of an action. |
| EmptyState | One plain sentence saying what's missing and why, plus one useful action. No illustration. |
| Skeleton | Static row-shaped blocks in the exact layout of the content, with no shimmer. Single-fact waits use the plumb bob. |

**Product-specific components:**
- **Slab:** see Layout.
- **EvidencePhoto:**
  - A full-width photo with a proof strip under it: date, Ghana time, who took it, the check-in its place comes from (a photo inherits its check-in's location), metres from the site pin and accuracy, such as "Tue 27 Oct · 07:40 Ghana time · Kofi · during the 07:12 check-in · 31 m from the site pin · ±12 m".
  - When shared, the strip is printed onto the image, so a forwarded photo still proves itself. Rendering it needs either an Edge Function or a native view-capture library, and the library would need the owner's approval.
- **SpotSeries:** a same-angle series for one photo spot. Drag to scrub through the days, with a light haptic per day. Missing scheduled days show "No photo on Tue 4 Nov". A day's gap list uses PLAN.md's gap lines instead (section 9.4: "No check-in received", "No photo of this spot", "Check-in under review").
- **SpotCamera:** the in-app camera with a faint overlay of the spot's reference photo, or the worker's own last photo since that reference.
- **CheckIn:**
  - Plumb bob and the sentence "18 m from the site pin, accurate to 6 m".
  - A setting-out drawing (site pin, allowed ring, your dot with its accuracy circle) instead of map tiles, plus an "Open in Maps" link.
- **TradeGlyph:** see Iconography.
- **PilotNotice:** a banner on every screen of a pilot-mode contract saying money is paid outside the app.

## Do's and Don'ts

**Do:**
- Keep one orange action per screen, in the slab, with ink text and the outcome in the label ("Approve and pay Kofi · GHS 5,940").
- Set every amount with Money: Barlow figures in `green-text`.
- Pair every status with an icon and a word.
- Show both times when the viewer's time zone differs from Ghana's.
- Design loading, empty, error and offline states for every screen and list.
- Give a light haptic on primary actions and a success haptic when the line snaps taut.
- Honour reduce motion everywhere.

**Don't:**
- Use white text on orange (it's 2.84:1; Raken does it), orange text on white, grey text on blue, or light grey text on colour.
- Use amber or yellow for pending, or purple anywhere.
- Use gradient headers, glassmorphism, decorative blurred circles, glows, shimmer skeletons, confetti, rockets or sparkles.
- Use emoji anywhere, including icons, toasts, notifications, empty states and buttons.
- Use the words "AI", "smart", "magic" or "perfect match", or fake precision and fake social proof ("96%", "3x more", invented review counts).
- Use stock illustrations, random pastel avatar backgrounds, or dead or "coming soon" buttons.
- Put a block inside a block, a coloured left border on a block, or the same "tag pills, progress bar, three dots" recipe on every card.
- Use spinners, map tiles on check-in, or evidence photos as tiny attachment thumbnails.
- Set words in Barlow, use system-ui as the primary face, or put more than four sizes or two weights on a screen.
- Animate shadows, blur or path morphs, or run more than two springs at once.

## Motion

**Approach:** intentional and physical. Things press in, settle and land; nothing spins.
- **Stack:** Reanimated 4 worklets on the UI thread, transform and opacity only, plus react-native-svg, Gesture Handler and expo-haptics. Install versions with `npx expo install` for SDK 58.
- **Easing:** enter `cubic-bezier(.2,.8,.2,1)`, exit ease-in, move ease-in-out.
- **Duration:** micro 70 to 120 ms, short 160 to 220 ms, medium 300 to 380 ms, long up to 600 ms (launch only).

| Motion | Spec |
|---|---|
| Press | The face sinks 4 in 70 ms, then springs back {damping 15, stiffness 420, mass 0.6}. Light haptic on primary actions. |
| Hover (web QA build and admin only) | The face lifts 2 to show more base, 120 ms. Focus ring 3 `blue`. |
| Blocks laid in | First load of a screen only: the first six blocks rise 16 and fade in, 220 ms each, 40 ms apart. |
| Plumb-bob wait | For single-fact waits (GPS fix, payment confirming, upload finishing). Swings ±7°, 650 ms per side, sine in-out, and settles {damping 10, stiffness 180} only when the fact is true. |
| Line snap | When an engagement step completes: the dashed sag flattens (scaleY 1→0, 160 ms), then the taut line twangs from 6 {damping 6, stiffness 500, mass 0.4}. The peg turns green with a check, with a success haptic. |
| Pay travels the line | Only after the server confirms a payout: the green amount slides along the line to the worker's peg, 380 ms. |
| Photo scrub | Drag across the days of a spot: 160 ms crossfades and a light haptic tick per day. |
| Slab fact row | Tucks away on scroll down and returns on scroll up, 160 ms translate and fade. |
| Bottom sheet | Spring {damping 20, stiffness 220}, at most 2 overshoot; scrim fades in 160 ms. |
| The one authored moment | Check-in: when GPS accuracy is good enough, the plumb bob settles and your dot settles inside the site ring, with a success haptic. |

**Reduce motion:** every movement becomes a 120 ms fade. The plumb bob hangs still beside its sentence, and the launch shows its final frame. Haptics stay.

**Budget Android:**
- At most two springs at once.
- No animated shadows, blur or path morphs.
- Lists use FlashList, and only the first six blocks animate in.
- Any sequence that runs under 55 fps in a release build on the reference low-end phone ships as its reduce-motion version.

## Splash and Launch

**Native splash** (expo-splash-screen config plugin):
- background `#004E89`
- image: the Bond mark, with white lower blocks and the orange top block
- the same in dark mode
- no text, because Android 12 and later keep the splash icon inside a circle; check the exact icon size against the current Android and Expo docs at implementation

**Handoff:**
1. Call `SplashScreen.preventAutoHideAsync()` in global scope, as Expo's docs recommend.
2. Load the fonts and the session.
3. Render the launch view, which redraws the native frame exactly.
4. Call `SplashScreen.hideAsync()` on its first layout, with no fade.

**Launch sequence (first launch):**

| Time | What happens |
|---|---|
| 0 to 300 ms | The orange top block drops into bond {damping 24, stiffness 420} |
| 300 to 650 ms | The mark shrinks to 72% and rises 64 |
| 450 to 750 ms | The wordmark fades up 8 |
| 900 to 1120 ms | "The work is proven," fades up (Onest 500, 24/32, white) |
| 1250 to 1470 ms | "the pay is safe." fades up |
| 2.4 s, once the first screen is ready | Content fades; the blue slides down and becomes that screen's slab {damping 20, stiffness 160} |

- **Later launches:** run twice as fast.
- **Warm resumes:** skip the sequence entirely.
- **Reduce motion:** shows the final frame, then fades.
- **Slogan:** an i18n string, so it can be translated into Twi.

## Logo and App Icon

**Logo: Bond**, chosen by the owner. Two blocks for the two parties; the orange top block locks the joint between them, like stretcher bond in a wall.

- **Geometry**, on a 120-unit grid:
  - lower blocks 48×28 with 6 corner radius at (10,62) and (62,62)
  - top block of the same size at (36,30)
  - every gap is 4
- **On white and light:** lower blocks `blue`, top block `orange`.
- **On blue:** lower blocks white, top block `orange`.
- **Monochrome** (Android themed icons): a single colour.
- **Wordmark:** "WorkFlow" in Onest 700 and "Pro" in Onest 500, tracking −1.5%, converted to outlines in the final file. Ink on white, white on blue. The symbol stands 1.6× the cap height.
- **Clear space and size:** at least one block height (28 units) of clear space all round. The symbol is at least 20 tall, and it's tested at 48 px as an app icon.
- **App icon:**
  - Android adaptive icon: a `blue` background layer, with the white and orange mark inside the foreground safe zone.
  - iOS: a 1024 px master.
  - Admin panel: a favicon of the mark.
- **Never:** outline the blocks, add gradients or shadows, rotate the mark, recolour the top block, or set orange text.
- **Status:** the mark is drawn from this geometry by `npm run icons` (`scripts/icons.mjs`, 17 Nov 2026), which writes the app icon, the Android adaptive and monochrome icons, the splash image and the favicons. The splash image is 128 dp wide, inside the 192 dp circle of Android 12's 288 dp splash canvas. The wordmark is still to draw.

## Iconography

**Interface icons:**
- Phosphor Duotone only, one weight (`phosphor-react-native` 3.0.6, `weight="duotone"`), at 24, or 26 in tabs.
- Ink stroke with a `blue-100` fill on light surfaces; on blue, white over `blue-900`.
- Icons that act or show status always come with a word.

**Trade glyphs:** ten two-tone drawings on Phosphor's grid and stroke. Each has an ink stroke and a `blue-100` fill, is seen straight on, and shows a tool meeting its material. They're 48 in rows and 24 inline, and never sit in a tile.

| Trade | Glyph |
|---|---|
| Mason | trowel on block |
| Labourer | head pan with sand |
| Steel bender | tied rebar |
| Plumber | pipe elbow |
| Electrician | stripped cable |
| Carpenter | saw on plank |
| Painter | roller on wall |
| Tiler | tiles and notched trowel |
| Surveyor | level on tripod |
| Welder | torch on seam |

**Status:** first drafts in the approved preview. The final drawings are due before the Phase 1 screens.

## Copy Voice

- **Writing:** plain en-GB in short sentences. Write the way a foreman explains something: say what happens.
- **Buttons:** verbs naming the outcome ("Make offer", "Submit milestone 2", "Approve and pay Kofi", "Record a payment made outside the app").
- **Formats:**
  - amounts: "GHS 4,200" or "GHS 4,410.50"
  - distances: "4.2 km", "18 m"
  - accuracy: "accurate to 6 m" in sentences, "±6 m" in proof strips and rows
  - dates: "Tue 27 Oct"
  - times: Ghana time, with the viewer's own time beside it when it differs ("16:40 Ghana time, 17:40 in Lagos"); when they match, one line says so in the viewer's zone ("Your time in London matches Ghana time now")
- **Flags are neutral:** "its location couldn't be confirmed", never an accusation.
- **No hype, and no invented claims:** no "Ghana's #1", no promised payout times.
- **Strings:** every string goes through i18n with plural rules, and sentences are never assembled from pieces. The fonts are ready for Twi.

## States

- **Loading:** static row-shaped blocks for lists; the plumb bob for a single fact.
- **Empty:** one sentence saying what's missing and why, plus one useful action.
- **Error:** what happened, what to do, and a Retry button. Nothing is lost silently.
- **Offline:**
  - An info banner: "You're offline. Showing what was saved at 07:40."
  - Cached data stays readable.
  - Queued actions say "Saved on your phone. It will send when you have signal."

## Accessibility

- **Contrast:** WCAG AA contrast for every text pairing in the Colors table; secondary text reaches AAA on white.
- **Targets and text size:** touch targets of at least 48; 200% text scaling.
- **Labels:** screen-reader labels on every control and icon.
- **Signals:** colour is never the only signal.
- **Motion and haptics:** reduce motion is honoured; haptics add to visual feedback and never replace it.
- **Focus:** focus-visible rings on the web QA build and the admin panel.

## Pending

- Final drawings of the wordmark and the ten trade glyphs. (The Bond mark and the app-icon exports are drawn: see Logo and App Icon.)
- How shared photos get their printed proof strip: an Edge Function (no new dependency), or a native view-capture library (needs the owner's approval).
- The Reanimated 4 version, checked against current docs at implementation.
- Dark mode is provisional and not in v1.

## Decisions Log

| Date | Decision | Rationale |
|---|---|---|
| 2026-10-27 | Initial design system, "Laid true" | Created by `/design-consultation` from the approved office-hours design doc, research (Raken, Fieldwire, Wave), two independent design voices and two rendered previews. |
| 2026-10-27 | Flat "site signboard" direction (preview v1) replaced | The owner said it didn't look modern and rich enough, and asked for new fonts, header, glyphs, icons, colours, buttons, layout, animations, hover effects and a splash with logo and slogan. |
| 2026-10-27 | Onest for words, Barlow for standalone figures | Font files checked: of 30+ modern Google Fonts faces, only Onest and Fira Sans set every Twi, Ga and Ewe letter; Barlow and Atkinson Hyperlegible Next can't. |
| 2026-10-27 | Blue as a foundation slab at the bottom | Owner's choice: the one fact and the one action sit together under the thumb. |
| 2026-10-27 | Bond logo | Owner's choice: clear at app-icon size, built from sandcrete blocks, one orange focal point. |
| 2026-10-27 | Error red #B0173A (crimson) | Distinct from orange actions in sunlight. |
| 2026-10-27 | Plumb bob instead of spinners; static row skeletons; no shimmer | Waiting should mean "not true yet", and SUPER_PROMPT bans shimmer. |
| 2026-10-27 | No map tiles on check-in | Works offline, costs no map data or billing, and stays readable in sun. |
| 2026-11-01 | The plan review's seven changes (D-DESIGNMD) | Owner's yes at the `/autoplan` final gate: two to five tabs; pushed screens carry the slab without tabs; a neutral "Done 07:30" chip, keeping green for money (with a `status-neutral` token); a time example in a zone that differs from Ghana's; the proof strip names its check-in; SpotSeries keeps "No photo on Tue 4 Nov" while gap lists use the plan's lines; accuracy reads "accurate to 6 m" in sentences and "±6 m" in strips. |
