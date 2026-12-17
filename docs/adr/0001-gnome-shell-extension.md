# A GNOME Shell extension, not an app

Edgar runs inside GNOME Shell as an extension. On Wayland, a normal app can read the screen only through the ScreenCast portal: a picker dialog, a permanent recording indicator, and the app's own overlay ends up in the stream. An app also cannot stay on top of everything. An extension runs inside the compositor, paints the stage directly and owns the input while the overlay is open.

## Consequences

- Edgar supports only the installed GNOME Shell version (51). Shell's internal APIs change between versions, and backward compatibility is not worth the effort for a personal tool.
- A crash or a stuck input grab affects the whole desktop. Develop in the nested Shell (`just dev`) and the headless tests, never in the real session.
