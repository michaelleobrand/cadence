# Cadence turntable layer integration

The source is the approved **Cadence Turntable with Clear Tonearm Clearance**. `Cadence_Turntable_Master.png` preserves the original bytes. `Composite_Preview.png` is the reassembled reference pose, produced from the PNG layers. Open `Preview.html` after extracting the ZIP to compare with the master and test rotation and sweep independently.

## Coordinates

Use a 1254 × 1254 logical canvas. Every PNG occupies that full canvas at `(0, 0)`, including its transparent padding. The origin is the upper-left corner, with x increasing to the right and y increasing down. Pixel bounds use an exclusive right and bottom. Normalised coordinates divide x and width by 1254 and y and height by 1254. `metadata.json` gives full precision, the nonzero-alpha bounds and the visual bounds at alpha 128 for each component.

| Anchor | Pixel coordinates | Normalised coordinates |
|---|---|---|
| Record centre | `(584.25, 606.35)` | `(0.46590909, 0.4835327)` |
| Tonearm pivot | `(1048.0, 269.0)` | `(0.83572568, 0.21451356)` |
| Stylus cue at reference pose | `(814.0, 866.0)` | `(0.64912281, 0.69059011)` |

The record centre is the visible spindle centre used for motion. The rim and label ellipse fits describe the painted outlines and have slightly different centres. The shaft covers part of the bearing centre, and the cartridge hides the physical needle point. The pivot and stylus values are exact numerical anchors for this rig, based on those visible shapes. The stylus anchor is the projected cue point at the orange cartridge nose.

## Layer order

Use ordinary source-over compositing on transparent canvases. Slot 4 is a group with its own mask.

| Order from bottom | PNG | Operation |
|---|---|---|
| 1 | `stationary-wood-base.png` | Draw at `(0, 0)`. |
| 2 | `stationary-pivot-and-fittings.png` | Draw the fixed brass bearing and speed dial. |
| 3 | `stationary-platter-rim.png` | Draw the fixed outline of the painted brass rim. |
| 4a | `motion/record-motion-texture.png` | Draw into an empty record group. Rotate about the spindle using the measured Y projection. |
| 4b | `stationary-lighting.png` | Add the warm reflections at `(0, 0)` in the record group. |
| 4c | `replaceable-record-label.png` | Rotate using the same transform as the vinyl and draw over the reflections. |
| 4d | `motion/record-aperture.png` | Mask the finished record group with `destination-in`. Composite that group over the rim. |
| 5 | `stationary-spindle.png` | Place the brass cap above the label. |
| 6 | `moving-tonearm-shadow.png` | Rotate with the tonearm around its pivot. |
| 7 | `moving-tonearm.png` | Rotate around the same pivot. The illustrated arm position is 0°. |
| 8 | `motion/master-interior-opacity.png` | Apply once to the final composite with `destination-in` to restore the master's shallow interior alpha variation. |

Paths without a `motion/` prefix are in `layers/`. `rotating-vinyl-disc.png` is the trimmed disc view for viewing or placement at the reference orientation. The motion texture adds a narrow overlap outside the aperture so spinning the record cannot reveal a transparent seam. Use the fixed aperture when rendering the expanded texture.

For the **approved reference pose**, draw `motion/reference-disc-texture.png` in slot 4a at `(0, 0)` and bypass slot 4b. This texture preserves the visible highlights at the pose shown in the master. For playback, use the motion texture and stationary lighting together. Keep the surrounding wood, dial, pivot, rim and spindle fixed, and keep the specular lighting fixed in canvas coordinates.

## Rotation and label swaps

Apply the record transform in this order. Use y-down, clockwise screen angles.

```js
ctx.translate(recordX, recordY)
ctx.scale(1, recordProjectionY)
ctx.rotate(clockwiseRadians)
ctx.scale(1, 1 / recordProjectionY)
ctx.translate(-recordX, -recordY)
```

The reference outer contour has a height-to-width ratio of 1.03278. Keep the fixed aperture and the authored proportions when resizing the canvas. Use a uniform overall scale. For the tonearm, use ordinary screen-plane rotation around its pivot. The metadata includes example outer and inner angles, with the stylus contact points for both. To follow groove radius linearly over time, solve for the arm angle whose projected stylus-to-spindle distance equals the desired radius. The sample sliders show angles directly.

For a replacement label, use the supplied label PNG as the full-canvas mask template. Preserve its printed outline and coordinate placement and keep the independent spindle above it. Starting from the supplied label alpha also retains the reference edge antialiasing.

## Verification and reconstruction

The approved source is a single flattened illustration. Hidden surface areas beneath the arm, hardware and label were reconstructed using grain or adjacent same-radius samples from the source. The stationary light and moving shadow are estimated from the painted shading. Some local grain or fine outlines can differ when an area is exposed by animation. The approved view is checked separately in `Validation.json`, which records the composite pixel comparison, silhouette alpha match and aperture-coverage tests. The stylus coordinates are rig anchors inferred from the artwork.
