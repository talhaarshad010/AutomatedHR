# Design System Strategy: The Intelligent Workspace

## 1. Overview & Creative North Star
**The Creative North Star: "The Cognitive Architect"**

This design system rejects the "spreadsheet-fatigue" common in HR tools. Instead, it positions the recruiter as a high-level decision-maker navigating a sophisticated, AI-augmented landscape. We move beyond "Standard SaaS" by employing a **High-End Editorial** layout—where data isn't just displayed, it is curated. 

The aesthetic leverages **Asymmetric Balance** and **Tonal Depth**. We break the rigid grid by using oversized editorial headlines (Manrope) juxtaposed with hyper-dense, functional data (Inter). By utilizing layered surfaces instead of lines, the interface feels like a physical desk of glass and high-grade paper, creating an environment that is both intellectually authoritative and technologically advanced.

---

## 2. Colors & Surface Philosophy

The palette is rooted in `primary` (#041627) for stability, while `secondary` (#006492) and `tertiary_container` (#00302b) signify AI intelligence.

### The "No-Line" Rule
**Explicit Instruction:** 1px solid borders for sectioning are strictly prohibited. 
Structure is defined through background shifts. A `surface_container_low` sidebar should sit directly against a `surface` background. If you feel the need for a line, you haven't used your surface tokens correctly.

### Surface Hierarchy & Nesting
Treat the UI as a physical stack. The background is your base; everything else is a "plateau" of information:
*   **Base Layer:** `surface` (#f7f9fb)
*   **Secondary Zones:** `surface_container_low` (#f2f4f6) for navigation or utility bars.
*   **Actionable Cards:** `surface_container_lowest` (#ffffff) to provide the highest contrast for interactive content.
*   **Deep Context:** `surface_container_high` (#e6e8ea) for recessed areas like code snippets or AI "thought" logs.

### The "Glass & Gradient" Rule
To elevate AI-driven features (Candidate Ranking, Prediction Scores), use **Glassmorphism**. Apply `secondary_container` at 40% opacity with a `backdrop-blur` of 12px. Main CTAs should not be flat; apply a subtle linear gradient from `primary` (#041627) to `primary_container` (#1a2b3c) at a 135° angle to give a "machined" premium finish.

---

## 3. Typography: The Editorial Edge

We use a dual-font pairing to separate *Expression* from *Efficiency*.

*   **Display & Headlines (Manrope):** These are your "Editorial" voices. Use `display-md` for candidate names or high-level stats. The wide tracking and geometric forms of Manrope convey modern authority.
*   **Functional UI (Inter):** All data tables, labels, and body text use Inter. It is chosen for its high x-height and readability in data-heavy HR environments.
*   **Hierarchy as Identity:** Use `title-lg` for card headers but drop the weight to Medium. Pair it with `label-sm` in all-caps with 0.05rem letter-spacing for "Metadata" (e.g., "LAST ACTIVE: 2H AGO") to create a refined, technical look.

---

## 4. Elevation & Depth

### The Layering Principle
Depth is achieved by "stacking" the surface-container tiers. For a "Candidate Profile" card:
1.  **Canvas:** `surface`
2.  **Card Body:** `surface_container_lowest` (White)
3.  **Inner Data Blocks:** `surface_container_low`

### Ambient Shadows
Avoid "Drop Shadows." Use **Ambient Glows**. When an element floats (e.g., a Modal), use a blur of `24px` with a 4% opacity of the `on_surface` color. It should feel like a soft hover, not a heavy lift.

### The "Ghost Border" Fallback
If contrast is required for accessibility (e.g., in Dark Mode or high-glare settings), use a **Ghost Border**: `outline_variant` (#c4c6cd) at **15% opacity**. It should be felt, not seen.

---

## 5. Components & Data Patterns

### Data Tables (The Ranking Engine)
*   **No Dividers:** Forbid horizontal lines. Use a `1.5` (0.3rem) vertical spacing between rows and a subtle `surface_container_low` hover state to highlight the active row.
*   **Ranking Logic:** Use `tertiary_fixed` (#89f5e7) backgrounds for AI "Match Scores" to distinguish them from human-input data.

### Status Badges (The Workflow)
Badges must not be "bubbles." They are sharp-edged technical indicators.
*   **Applied:** `primary_fixed` background / `on_primary_fixed_variant` text.
*   **Technical/Screening:** `secondary_fixed` background / `on_secondary_fixed_variant` text.
*   **Shape:** Use `md` (0.375rem) roundedness for a professional, "tab" feel.

### Buttons (The Interaction Core)
*   **Primary AI Action:** A gradient of `secondary` to `secondary_container`. Use `full` roundedness to signal "Modern Intelligence."
*   **Standard Action:** `primary` (#041627) with `md` roundedness. 
*   **Tertiary/Ghost:** No background. Use `on_surface_variant` text. Interaction is shown only through a background shift to `surface_container_high`.

### Input Fields
*   **Style:** Minimalist. No border. Use `surface_container_highest` as the fill.
*   **Focus State:** A 2px "Ghost Border" of `secondary` at 40% opacity.

---

## 6. Do’s and Don’ts

### Do
*   **Do use asymmetric margins.** Give your "Display" headers extra room (`spacing-12`) while keeping data tables compact (`spacing-3`).
*   **Do use tonal nesting.** If a card is on a grey background, make the card white. If a card is on a white background, give it a grey "recessed" header.
*   **Do leverage "on-surface-variant" for secondary info.** It keeps the UI clean by reducing visual noise.

### Don't
*   **Don't use pure black (#000000).** Use `primary` (#041627) for high-contrast text to maintain the "Professional Blue" brand soul.
*   **Don't use 1px dividers.** Use white space (`spacing-8` or `spacing-10`) to separate logical sections.
*   **Don't use "standard" blue.** Always verify you are using the deep `primary` or the "AI Teal" `secondary`. Avoid "Browser Blue."