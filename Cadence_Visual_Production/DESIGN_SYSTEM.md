# Cadence visual design system

Use the current overhead Focus screen as the visual benchmark. The mature, quiet mood comes from low-contrast material texture, the finely illustrated vinyl equipment, dark ink text and one clear terracotta action. Keep user data, copy, buttons and interaction states in the interface.

## Core styles

Use `ui/cadence-theme.css` as a token and component adapter. Apply `cadence-theme` to the existing app shell. Map the styles to existing JSX components or CSS modules. Keep token-derived dimensions when names differ in the app.

| Role | Token or asset | Use |
|---|---|---|
| Primary text | `--cadence-ink` `#38251C` | Headings, labels and body copy on parchment |
| Supporting text | `--cadence-secondary` `#684B39` | Status, durations, secondary descriptions |
| Page and card | `#F0D9BC`, `#FAE8CE` | Seam-matched page parchment and lighter card parchment |
| Rail | `#39271E`, selected `#624634` | Compact icon navigation and restrained active row |
| Primary action | `#A75030` with cream `#FFF4DE` | Home Study, active segments, meaningful primary actions |
| Presence and events | `#576B48` sage, `#83602D` ochre, `#596378` indigo | Pair status hues with labels or an accessible name |
| Border | `#CEB091` surfaces, `#9A7358` controls | Fine paper edges and more legible control boundaries |
| Shadows | `--cadence-shadow` | Two short, low-opacity warm shadows beneath cards |
| Rounding | 8 px small, 18 px card, pill | Maintain their differing surface and control identities |
| Spacing | 4 px base, 8/12/16/24 px common | Lists and controls sit within consistent card spacing |
| Icons | 24 × 24 view box, 1.6 px currentColor stroke | 18–24 CSS px; fill only where meaningful |
| Focus | 2 px with 3–4 px offset | Visible keyboard outline. Cream outline variants on dark wood and rail |
| Motion | 140 ms state, 210 ms rail | Reduce both to zero for reduced-motion systems |
| Targets | 44 px minimum when workable | Existing touch and keyboard targets stay stable |

## Typography

Keep the existing locally bundled **Source Serif 4** for the interface. CSS fallback is Georgia, Times New Roman, serif. The composited previews use local serif fallback where the existing font files are unavailable.

| Type role | Size and weight | Line height and spacing |
|---|---|---|
| Page heading | Fluid 28–39 px, 600 | 1.14, tracking −0.025 em |
| Card heading | Fluid 19–22 px, 600 | 1.23, natural tracking |
| Body and labels | Fluid 15–17 px, 400 or 600 on controls | 1.45 |
| Quiet metadata | 14 px nominal, 400 | 1.45 |
| Focus timer | Fluid 51–100 px on desktop, based on player width | 1, tracking −0.035 em, lining and tabular numerals |
| Quotation | 18–20 px, regular italic | About 1.45, with breathing room around the text |

## Study action and state treatment

Use the existing live button and set its default visible text to **Study**. Keep the current session-resume label and countdown dynamic when a session is already running or paused. Position the button at the front of the player as in the latest design, with the lower edge overlapping the pale desk for separation.

| State | Treatment |
|---|---|
| Default | Warm terracotta, cream serif, soft upper rim, short contact shadow |
| Hover | Slight terracotta shift and increased shadow separation |
| Pressed | 2 px travel, darker terracotta, lower shadow and subtle inset |
| Focused | Contrasting espresso outer ring, cream inner separation |
| Disabled | Matte tan face with readable dark text and zero travel |

Texture is a separate tiny neutral WebP. Remove its CSS layer if the host changes button text contrast. Warm terracotta preserves the action hierarchy even when decorative textures are unavailable.

## Page surfaces

- Home pairs the lighter desk scene with a separate parked turntable. Cards sit in front as separate DOM components.
- Focus uses a continuous dark chestnut desk and separate blossom and book layers. Retain the approved overhead rig and the stationary live timer on top.
- Secondary pages use only a sparse blossom accent at the upper left. Keep its visual band at 60–92 px and keep flowers outside the heading’s readable area.
- Store thumbnails may have distinctive palettes. Keep each photo-free illustration independent of price, item name and state.
- Course thumbnails are editorial art. Render instructional graphs, axes, equations, and answers as separate functional content.
