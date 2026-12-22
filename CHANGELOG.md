# edgar

## 1.1.0

### Minor Changes

- 415681f: Press Escape during a drag to cancel only the drag. Before, it closed Edgar and all boxes were lost.
- 415681f: Lock the active box with a click or Ctrl+Enter. A new box is active and has a red label. Once it is locked, tolerance changes affect only the crosshair, and Enter copies the crosshair measurement instead of the box.

### Patch Changes

- 415681f: A click with a slightly shaky hand no longer draws a tiny box. A drag now starts at 6 pixels instead of 3.
