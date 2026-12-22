# How Edgar works

Edgar measures the screen live. A shortcut opens an overlay. A crosshair follows the pointer, stops at the nearest edges and shows the width and height. The screen under the overlay keeps updating. Speed and accuracy matter more than polish.

Why Edgar is a GNOME Shell extension, why it captures strips and why the labels show logical pixels: see [`docs/adr/`](adr/). Features that Edgar does not have yet are GitHub issues.

## Modules

Modules marked _pure_ have no `gi://` or `resource://` imports. Vitest tests them in Node (`src/*.test.ts`).

| Module            | Job                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `extension.ts`    | Registers the shortcut (GSettings key `toggle-measure`) and opens or closes the overlay. |
| `overlay.ts`      | The overlay: input, the crosshair, drags, keys. Connects all other modules.              |
| `capture.ts`      | Paints parts of the stage into textures and reads their pixels.                          |
| `measurements.ts` | _Pure._ Schedules captures while the pointer moves.                                      |
| `geometry.ts`     | _Pure._ Monitors, logical and physical pixels, label positions.                          |
| `edges.ts`        | _Pure._ Finds the run of similar pixels around the pointer; stops it at box sides.       |
| `fit.ts`          | _Pure._ Shrinks a dragged area to its content.                                           |
| `contrast.ts`     | _Pure._ Picks the line color for the pixel under the pointer.                            |
| `tolerance.ts`    | _Pure._ The tolerance levels.                                                            |
| `boxes.ts`        | Area boxes: drawing, animation, the active box and empty boxes.                          |
| `osd.ts`          | The message in the middle of the screen, for example "Tolerance: Medium".                |

## The overlay

One `St.Widget` covers the whole stage, in `Main.layoutManager.uiGroup`. `Main.pushModal` gives it all input; GNOME Shell 51 calls `popModal` when the widget is destroyed. Each measurement uses the monitor under the pointer, and the lines stop at that monitor's edges. Mutter keeps the pointer on a monitor, so it never reaches gaps between monitors.

- The shortcut works in the action modes `NORMAL`, `OVERVIEW` and `POPUP`, so it also works while a panel menu is open.
- The overlay takes the grab in the action mode `SYSTEM_MODAL`, like the Shell's modal dialogs. In that mode, the Shell lets through only the shortcuts it allows everywhere: screenshots and screen recording, VT switching, the input source, brightness and "locate pointer". Print opens the Shell's screenshot tool over the overlay, so screenshots show the lines, labels and boxes. Shortcuts that open panel menus stay blocked; the `POPUP` mode would let them through.
- Edgar's own shortcut is not allowed in `SYSTEM_MODAL`. To close with the shortcut, the overlay asks `global.display.get_keybinding_action` which action a key press would trigger.
- Escape closes the overlay. During a drag, it cancels only the drag. A held Escape repeats, and the repeats do nothing, so canceling a drag cannot close the overlay too. Any error while measuring also closes the overlay, so that no one is ever stuck in the grab.
- The pointer is a "+" while the overlay is open: `set_cursor_type(Clutter.CursorType.CROSSHAIR)`, as in the Shell's screenshot UI.
- Keys match keysyms, not key positions, so `+` and `-` work on every keyboard layout.
- `disable()` must undo everything: the keybinding, actors, signal handlers, timeouts and the grab. Timers and animations belong to actors inside the overlay, so destroying the overlay stops them.

## Capture

Each measurement paints two strips through the pointer, one row and one column across the monitor: `global.stage.paint_to_content(rect, monitor.geometry_scale, null, NO_CURSORS)`. `Shell.Screenshot.composite_to_stream` then returns the pixel buffer of the texture. It needs the `glycin-image-rs` loader. Area boxes capture only the dragged area the same way.

- The overlay would appear in the capture. Its opacity is 0 during the synchronous paints only, and restored before Edgar waits for the pixels. There is no visible flicker.
- `global.stage.read_pixels()` crashed the headless Shell during the GJS array conversion. Do not use it.
- Two strips take about 1.5 ms at the median on a 1280×800 test screen with software rendering.

`createMeasurementQueue` limits capture starts to about 60 per second. A slow capture counts toward the next interval. Captures never overlap, and only the latest pointer position waits. The first measurement runs on the next main loop turn.

## Pixels and scaling

Stage coordinates and `Main.layoutManager.monitors` use logical pixels. Edgar paints at the monitor's scale, so the textures hold physical pixels: a 2048 px wide monitor at 125 % gives 2560 pixels. Edgar works in physical pixels from the pointer on and converts only for drawing and labels.

- The pixel under the pointer is `floor(offset × scale)`. Mutter places the hardware cursor the same way (`meta-kms-cursor-manager.c`). The devkit rounds the cursor position instead (`meta-stream-source-virtual.c`), so there the cursor can be one pixel ahead of the lines.
- A painted area that starts between two physical pixels blends them. At 133 %, logical row 100 starts at physical 133.33. `alignedSpan` and `alignedBand` paint from a logical row that starts on a whole physical pixel and say which texture line holds the wanted pixel. At 133 %, a band is at most 4 logical rows.
- Lines sit on the physical grid and are one physical pixel thick, two from scale 2. They move one pixel at a time.
- End caps mark where a line stops: as thick as the line, on its first and last pixel, reaching 3 logical px out on each side, so 7 px across at scale 1 (`endCaps`). The plain crosshair has no caps, because its lines end at the monitor, not at an edge.
- Physical capture finds hairlines thinner than a logical pixel. At scale 1, such lines blend with their neighbors and can fall below the tolerance.
- Labels and the clipboard show logical pixels, rounded ([ADR 0003](adr/0003-logical-pixels-rounded.md)). At fractional scales, a value can be 1 px off.

## Edges and tolerance

`scanStrip` walks outward from the pointer pixel. It stops at the first pixel where any RGB channel differs from the pointer pixel by more than the tolerance. Comparing with the pointer pixel, not the neighbor, keeps a gradient from drifting on forever. Comparing each RGB channel, not the brightness, also finds edges between two colors of equal brightness.

A run counts both of its end pixels, so a line from pixel 10 to pixel 19 measures 10. The label sits next to the pointer and moves to the other side near a monitor edge (`labelOffset`).

The tolerance has four named levels: Zero 0, Low 12, Medium 24 (default) and High 48. GSettings key `tolerance` stores the level, so Edgar remembers it. Issue #1 tracks a settings window for the values, issue #2 finer steps.

## Line color

The lines are red unless the background is too close to red. `lineColor` measures the CIELAB distance (ΔE) between the pointer pixel and the line red. Below 42, the lines turn black or white, whichever contrasts more. Pure red is at 39, orange at 44 to 51. Only the pointer pixel decides, there is no gap between two limits, both lines switch together and the label keeps its color. The lines switch exactly when the pointer crosses onto red, and small moves back and forth over the same pixels switch them the same way every time, so they do not flicker on gradients.

## Shift: no snapping

Shift turns snapping off. While Shift is held, the crosshair crosses the whole monitor, shows no label and no end caps, and captures nothing. Shift at the release of a drag keeps the box as drawn. A drag with the right button does the same. Shift does not lock a box to a square.

## Area boxes

A drag with the primary button makes an area box. `fitToContent` shrinks the dragged area to its content: the background is the most common color on the area's border, and content is every pixel that differs from it by more than the tolerance. Several objects, such as the words of a text block, give one box around all of them.

- A new box moves from the dragged area to its content in 80 ms, about four frames. The Shell skips animations when they are off, also under software rendering.
- The sides are drawn just outside the box, so a crosshair line that stops at a side touches it. The `W × H` label sits inside the box when it fits, else below or above it.
- The crosshair stops at the sides of visible boxes (`clipRun`). Inside a box, content still stops the lines.
- Enter copies `width, height` of the active box if it is visible, else the crosshair measurement. The plain crosshair copies nothing.

**The active box.** Enter copies the active box, which has a red label, and the tolerance keys change it if it was fitted. A new box is active until a primary click without a drag, Ctrl+Enter or a new box locks it (`lock()`), or Backspace removes it. Without this, a tolerance that suits the next measurement would also change the box, and Enter could not copy the crosshair while a box exists. The lock is a click, not a pointer move, because an accidental move would lock a box that does not fit yet, and a locked box cannot become active again. There is one tolerance: after the lock, the crosshair keeps the level of the box. A right click without a drag does nothing; it is reserved for the context menu (issue #8).

**Click or drag.** A press and release that cover less than 6 logical px (`MIN_DRAG`) in both directions are a click, so a hand that moves a little does not draw a tiny box. The cost: boxes smaller than that in both directions cannot be drawn. A press that went past the limit is no longer a click: if it ends back at its start, it neither draws nor locks a box. Ctrl+Enter locks the box without the pointer, so it can never draw one.

**A fitted active box follows the tolerance.** It keeps its dragged area. A tolerance change captures the area again and moves the box to the new fit. Locked boxes and boxes drawn without snapping stay put.

**Empty boxes.** If a tolerance finds no content in the area, also right after the drag, the box becomes empty. It fades out, and the crosshair ignores it, but a later tolerance can bring it back. Locking an empty box removes it. Dropping the box at once would be simpler, but Edgar keeps it so that stepping through tolerances (issue #2) does not lose the box.

## OSD

Messages such as "Tolerance: Medium" or "Copied: 170, 60" use the Shell's `osd-window` style, centered on the monitor under the pointer, for 1.5 s. They are part of the overlay, so captures never see them. `Main.osdWindowManager` would show up in the captures.

## Tests

- `just test` runs the unit tests of the pure modules.
- `just headless` runs GNOME Shell tests in a private headless Shell. See [`tests/headless/README.md`](../tests/headless/README.md).
