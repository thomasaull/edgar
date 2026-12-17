# Labels show logical pixels, rounded

Labels and the clipboard show logical pixels, rounded to whole numbers. Logical pixels match CSS, Figma and GTK sizes, and the same button measures the same on monitors with different scales. Edgar still captures and scans physical pixels, so it finds edges at full resolution.

## Consequences

- At fractional scales (125 %, 133 %, 150 %), a value can be 1 px off, because a physical run converts to a fraction of a logical pixel.
- Physical pixels can become a setting later.
