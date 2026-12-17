# Live measuring with two strips per pointer move

Edgar measures the live screen. On each pointer move, it paints only the row and the column through the pointer and scans them. Many measuring tools, hypruler for example, capture the screen once and measure the frozen image. A live screen lets you measure animations, hover states and apps that keep updating, and two strips are cheap enough for every pointer move: about 1.5 ms.

## Considered options

- **One frozen capture when the overlay opens:** simpler and always consistent, but the screen stops. Tools that freeze by default often add live measuring as an option, because users ask for it. A freeze option can come later (#13).
- **A full-screen capture per pointer move:** too slow for 60 updates per second.

## Consequences

- Edgar's own overlay must be invisible during the paints (opacity 0 for the synchronous paint calls).
- Each feature that needs more pixels captures only its own area, for example the dragged area of a box.
