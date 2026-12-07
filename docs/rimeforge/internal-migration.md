# Internal identity migration

This branch is intentionally separate from production. The migration script discovers local workspace package names, changes them to the RimeForge namespace, updates first-party references and the lockfile, renames selected internal paths and symbols, and marks modified sources. It preserves original license and attribution notices.

The branch workflow emits an inventory and patch, then builds and runs regression tests. Only if all checks pass does it commit the generated migration to this branch. It does not publish to npm, the Marketplace, or main.

This is not a comprehensive removal of every legacy integration identifier. Serialized protocols, third-party service identities, old-data migration keys, and other ambiguous references require explicit compatibility review. Do not merge solely because the automated rename completed.
