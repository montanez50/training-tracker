# Training Tracker Design

Dark contact sheet, designed for quick scanning under gym lighting. Use a single photo-led column rather than a card dashboard. One blue highlight identifies the selected day and primary action, and image placeholders are honest about missing photos.

`src/app.css` is the source for color, text scale, radius, and shadow tokens. The outline on elevated surfaces is lighter than the card outline so text-entry controls remain distinguishable. Use the system sans face and tabular numerals; don't load fonts at runtime.

Use 4, 8, 12, 16, 24, and 32 CSS pixels for spacing; 48 for ordinary controls and 56 for major save actions. Keep focus rings separated from borders, and describe errors and progress in text. Resting rows have no shadow. Local app icons are generated from `scripts/generate-icons.mjs`; there are no bundled machine photos.
