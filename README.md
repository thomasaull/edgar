# Edgar

Edgar measures things on your screen. It is a GNOME Shell extension.

Press the shortcut and a crosshair follows the pointer. The lines stop at the nearest edges, and a label shows the width and height in logical pixels. The screen stays live while you measure. Press Escape or the shortcut again to close Edgar.

Edgar supports only GNOME Shell 51 on Wayland.

## Install

Download `edgar@thomasaull.de.shell-extension.zip` from the [latest release](https://github.com/thomasaull/edgar/releases/latest), then:

```bash
gnome-extensions install --force edgar@thomasaull.de.shell-extension.zip
```

Log out and back in, then run `gnome-extensions enable edgar@thomasaull.de`. To update, install a newer zip the same way and log out and back in.

To build and install from source, see [`docs/development.md`](docs/development.md).

## Use

| Action                       | Key                                   |
| ---------------------------- | ------------------------------------- |
| Open and close               | Super+Shift+F                         |
| Close                        | Escape                                |
| Tolerance up                 | `+` or `=`                            |
| Tolerance down               | `-` or `_`                            |
| Next tolerance level         | T                                     |
| Plain crosshair, no snapping | Hold Shift                            |
| Area box around content      | Drag                                  |
| Area box exactly as drawn    | Hold Shift while you release the drag |
| Area box exactly as drawn    | Drag with the right button            |
| Cancel a drag                | Escape                                |
| Lock the box                 | Click, or Ctrl+Enter                  |
| Remove the last box          | Backspace or Delete                   |
| Copy the size                | Enter                                 |
| Screenshot with GNOME's tool | Print, or Shift+Print for the screen  |

Tolerance sets how much a pixel may differ and still count as the same surface. The levels are Zero, Low, Medium (the default) and High. Edgar remembers the last level.

An area box shrinks to the content inside it. Text gives one box around the whole block, not one per letter. A new box is active and has a red label. The active box follows tolerance changes: it fits its area again. If a tolerance finds no content in the area, also right after the drag, the box fades out until another tolerance finds content. A box kept exactly as drawn is active too, but does not follow the tolerance.

When the box fits, click anywhere or press Ctrl+Enter to lock it. Its label turns dark, and the box keeps its size. From then on, the tolerance changes only the crosshair. A click may move the pointer a few pixels; more than that draws a new box. Drawing another box also locks the one before. Locking drops an empty box.

The crosshair stops at box sides, so you can measure from a text block to something else. Boxes stay until Edgar closes.

Enter copies the size of the active box as `width, height`, for example `170, 60`. Without a visible active box, it copies the crosshair measurement.

To change the shortcut, run `gsettings --schemadir ~/.local/share/gnome-shell/extensions/edgar@thomasaull.de/schemas set org.gnome.shell.extensions.edgar toggle-measure "['<Super><Alt>m']"` with the shortcut you want. From source, `just hotkey '<Super><Alt>m'` does the same.

## Development

See [`docs/development.md`](docs/development.md) for building, testing and releasing Edgar, and [`docs/architecture.md`](docs/architecture.md) for how it works.

## Acknowledgments

Heavily inspired by [PixelSnap](https://getpixelsnap.com/) for macOS. Thanks to [hypruler](https://github.com/t4t5/hypruler), a ruler for Hyprland, whose approach to edge detection helped shape Edgar's.

## License

Copyright (C) 2026 Thomas Aull

Edgar is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 2 of the License, or (at your option) any later version. See [`LICENSE`](LICENSE).
