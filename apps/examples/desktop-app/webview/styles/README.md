# Rimeforge web visual foundation

The shared visual contract now lives in the internal
[`@rimeforge/ui`](../../../../../sdk/packages/ui/README.md) workspace package
instead of beside the desktop app.

The desktop imports the complete `@rimeforge/ui/theme/index.css` entry point. Other
Rimeforge surfaces can import `@rimeforge/ui/theme/tokens.css` without React or
Tailwind, or compose the Tailwind adapter and optional base styles in order.
Consuming apps still own their font files and shell-specific layout.
