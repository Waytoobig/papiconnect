# PapiConnect architecture and design

## Runtime architecture

The active backend is a lightweight Python standard-library HTTP server in `backend/app.py`. It serves the Vite-built frontend and exposes the private `POST /api/requests` endpoint with validation, sanitization, CSRF checking, and rate limiting. Node remains only in the frontend build stage; it is not the deployed application server.

## Design direction

PapiConnect uses a **nightlife editorial** movement: high-contrast charcoal surfaces, oversized condensed headlines, quiet red glows, and small caps metadata that feels direct rather than ornamental. The interface is structured as a sequence of bold full-width moments rather than a generic dashboard grid.

## Core principles

1. Directness: every screen answers what the user can do next.
2. Discretion: personal contact data never appears in listings.
3. Heat with restraint: red is used for action, status, and soft ambient glow—not decoration everywhere.
4. Thumb-first ergonomics: stacked actions, generous tap targets, and short copy.

## Color philosophy

Near-black foundations create privacy and focus. Warm off-white type avoids the sterile feel of pure white. The ownable brand color is **Papi Red (#ff4d5f)**: a soft neon red that reads as confident, intimate, and unmistakably actionable.

## Layout paradigm

A narrow reading column sits inside a wide, shadowed shell. Sections alternate between editorial copy and actionable panels, with an oversized vertical accent rail on desktop. Browse options use a responsive card stack with compact metadata rows.

## Signature elements

A small red “18+” badge anchors trust. Section labels use mono-like uppercase microcopy. Cards use a red edge marker and faint radial glow on hover/focus.

## Interaction and motion

Age gate appears immediately and traps the experience until confirmation. View changes use quick fades and 200ms easing; buttons lift 1px and brighten on hover. Avoid looping motion; use a single ambient red glow and reduced-motion fallbacks.

## Typography system

Use Google Fonts Space Grotesk for the wordmark/headlines and DM Sans for body text. Headlines are bold, tight, and mostly sentence case. Metadata is 11–12px uppercase with letter spacing.

## Brand essence

Private, direct access to adult casual connection opportunities—without the noise. Personality: discreet, confident, uncomplicated.

## Voice

Copy is concise and plainspoken. Example lines: “Keep it casual. Keep it clear.” and “No public numbers. Just the next move.”

## Wordmark and logo

The wordmark is “Papi” in bold display type followed by a red “Connect” lockup with a tiny dot mark; the red dot suggests a live, discreet signal.
