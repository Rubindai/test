# Re:Color Studio - Architecture Notes

## Goals

- Maintain gameplay/editor parity while improving long-term maintainability.
- Make content and runtime behavior pluggable (levels, enemies, player movement, obstacles, physics).
- Keep strict type safety and runtime normalization as guardrails.
- Improve hot-path runtime performance without sacrificing readability.
- Prefer cohesive boundaries over unnecessary micro-modules; extract only where complexity or hot-path pressure justifies it.
- Keep the runtime toolchain stable by pinning to the latest Node LTS patch baseline.

## Architectural Layers

1. `types/`

- Canonical domain/event contracts (`LevelData`, `LevelSettings`, object and behavior types).
- Supported behavior/engine/obstacle ids are exposed as typed catalogs (single source of truth for both compile-time and runtime validation).

2. `managers/`

- `LevelManager`: state orchestration, undo history, level catalog navigation.
- `UIManager`: typed UI event bus and control synchronization.
- `managers/level/LevelSchema`: single normalization/default/schema parsing module.
- `managers/ui/*`: dedicated UI modules for goal rows, inventory rendering, color-picking overlay, and environment-color aggregation.

3. `config/`

- `SettingBindings`: centralized UI input-id to domain-setting mapping used by both UI synchronization and setting-update handlers.

4. `utils/`

- `ObstacleOverrideDefaults`: shared obstacle override baseline/default mapping so schema normalization, inspector sync, and context actions resolve the same defaults.

5. `content/`

- `LevelObjects`: obstacle definitions, occupancy helpers, bounds operations, runtime normalization.

6. `ai/` and `player/`

- Strategy contracts + registries for enemy and player behaviors.
- Runtime entities pull behavior implementations via registries, not hardcoded logic branches.
- `ai/EnemyTuning` centralizes enemy range fallback semantics (per-enemy override -> global width/height tuning defaults) shared by editor and runtime.

7. `physics/`

- Adapter boundary for game config. Current product direction is one deeply configurable Arcade profile.

8. `systems/` and `scenes/`

- `EditorSystem`: editing interactions and mutation flow.
- `systems/editor/EnemySpatialIndex`: editor-side spatial lookup to keep selection/placement queries scalable.
- `MainScene`: runtime composition and loop orchestration, including edit-mode live-visual callbacks used by `EditorSystem` to avoid full-scene restarts for common mutations.
- `scenes/runtime/*`: performance-critical runtime helpers/systems (`CoverageSystem`, `CollidableIndex`, `EnemyRuntimeSystem`, `PaintRuntimeSystem`, `ProgressionRuntimeSystem`, `RuntimeSceneBridge`, policy modules).

9. `core/`

- `AppContext` encapsulates module-scoped shared state access (`LevelManager`, `UIManager`, mode, selection) with explicit context initialization/reset helpers.

10. `server/`

- `dev-server`: static host + normalized client log ingestion with bounded payload handling.
- `server/logging/*`: extracted log normalization/cache/type modules for focused testability and low-risk extension.

## Extension Seams

### Behaviors

- Enemy behaviors implement `EnemyBehavior` and are created by `EnemyBehaviorRegistry`.
- Player behaviors implement `PlayerBehavior` and are created by `PlayerBehaviorRegistry`.
- Settings control default behavior selection (`enemyBehaviorType`, `playerBehaviorType`).

### Content

- Obstacles are typed (`ObstacleType`) and defined centrally by runtime metadata:
  - collidable
  - lethal
  - contributes coverage
  - default texture/color
- Legacy walls still load for backward compatibility and are merged into runtime obstacle views.

### Levels

- Supports single-level payloads and multi-level catalogs.
- Levels have stable identity (`id`, `name`) and indexed navigation.

### Physics

- Runtime targets Arcade physics with configurable gameplay tuning (gravity, projectile, player movement, enemy movement).
- `physicsEngine` is retained for compatibility, but editor flow is optimized around one engine profile.

## Performance Decisions

- Replaced repeated drag-fill duplicate scans with occupancy sets.
- Replaced full-scene wall scans in enemy ground checks with indexed tile lookups.
- Extracted coverage math/indexing into `CoverageSystem` and replaced full recount with per-surface ownership updates + incremental owner counters.
- Enforced idempotent per-surface ownership so same-surface/same-color repaint does not inflate coverage.
- Moved paint expiry tracking to surface-level ownership with lightweight next-expiry checks.
- Extracted enemy-frame logic into `EnemyRuntimeSystem` to isolate attraction/debug/trail responsibilities from scene orchestration.
- Extracted projectile/paint/coverage-update flow into `PaintRuntimeSystem` to centralize combat surface ownership and exit activation behavior.
- Added projectile TTL and out-of-bounds recycling in `PaintRuntimeSystem` to prevent projectile-pool exhaustion.
- Added splat-pool recycling so long sessions retain visual paint feedback even when pool capacity is saturated.
- Added optional timed splat fading for player paint and enemy trail paint with bounded duration controls.
- Extracted win/progression flow into `ProgressionRuntimeSystem` so scene orchestration is independent from progression UI state.
- Avoided unconditional history snapshots for no-op editor actions.
- Added delta-based undo entries in `LevelManager` and editor flows to avoid full-level clone cost for common mutations.
- Eliminated duplicated setting-id maps by centralizing `SettingBindings` definitions.
- Switched enemy attraction checks to squared-distance policy functions for hot-path efficiency and deterministic testing.
- Added attraction-state release policy so enemies do not remain stuck in `ATTRACTED` after pull input/range is gone.
- Switched editor nearest-object checks to squared-distance math and removed duplicate selection scans on pointerdown.
- Batched editor inspector sync during resize operations with `requestAnimationFrame`.
- Hardened dev-server logging path with payload normalization, size limits, and side-effect-free importability.
- Added bounded dev-server log-client cache pruning (TTL + max active clients) to avoid unbounded in-memory growth.
- Added validated startup host/port resolution (`HOST`/`PORT` env fallback path) for smoother local handoff/deployment workflows.
- Added canonical schema v3 catalog validation and explicit rejection for unsupported catalog versions.
- Removed legacy radius compatibility fields (`sightRadius`, `chaseRadius`) to keep settings canonical.
- Added tooling baseline (`eslint`, `prettier`, CI workflow) and mutation-testing pilot configuration (`stryker`).
- Pinned runtime baseline to Node `24.13.1` LTS + npm `11.8.0` across CI, local version files, and package metadata.
- Consolidated obstacle override default resolution into one utility used by schema, UI inspector, and context actions to prevent mapping drift.
- Removed duplicated setting binding definitions by using one binding source across UI and update layers.
- Added editor enemy spatial indexing to replace repeated linear nearest-enemy scans.
- Added override-aware handle search-distance computation so spatial-index enemy handle lookup no longer falls back to full-enemy scans during pointer moves.
- Extracted enemy handle-query math into `systems/editor/EnemyHandleQuery` to keep `EditorSystem` focused on orchestration.
- Replaced editor full-scene restarts on common edit actions with live visual updates and targeted obstacle rebuilds in edit mode.
- Added live runtime application for safe dynamic settings (`playerSpeed`, `playerJump`, `playerAirControl`, `playerPaintDecay`, `playerPaintDuration`, `enemyTrailDecay`, `enemyTrailDuration`, `debugAI`, `goalTeam`, `targetPercent`) to reduce restart churn.
- Extended live runtime setting application to include multi-threshold goals (`targetThresholds`).
- Added incremental setting-update normalization (`normalizeSettingValue`) so direct UI edits cannot inject out-of-range runtime values.
- Added validated paint persistence settings (`playerPaintDecay`, `playerPaintDuration`, `enemyTrailDecay`, `enemyTrailDuration`) for explicit permanence/fade behavior.
- Added normalized multi-threshold goal settings (`targetThresholds`) with compatibility sync to legacy `targetPercent`.
- Added composite goal requirements (`goalComposition`) so exit unlock can require multiple team coverage thresholds simultaneously.
- Refactored `UIManager` DOM access to cached lookups and no-op write avoidance for repeat sync calls.
- Scoped help-modal tab switching logic to modal DOM boundaries to avoid cross-panel tab state interference.
- Eliminated duplicated supported-type lists by deriving schema validators from exported domain catalogs.
- Eliminated duplicate enemy tuning fallback logic by centralizing conversions in `EnemyTuning` for both editor overlays and runtime spawn config.
- Added bounded normalization for grid/map dimensions and clamped all object coordinates/percentages into valid ranges.
- Added grid-size snapping for imported map dimensions to keep loaded levels tile-aligned.
- Added local-enemy override normalization so per-instance UI edits respect global schema bounds.
- Fixed obstacle color fallback during normalization to use explicit object default settings (`wallColorDefault`, `spikeColorDefault`, `bombColorDefault`) so non-overridden instances remain globally tunable.
- Added resize-time geometry clamping/deduplication in `LevelManager` so map shrink operations cannot leave stale out-of-bounds entities/obstacles.
- Removed global Phaser color-parser monkey patching; color safety is enforced at conversion boundaries.
- Replaced scene-index runtime bridge lookup with key-based lookup (`MainScene`) to reduce orchestration fragility as scene composition grows.
- Removed external CDN dependency for Phaser in local sessions by loading from local workspace assets.
- Added context-aware object-inspector scoping so global defaults and individual overrides always map to the current selected object/tool (including bomb defaults).
- Removed forced inspector tab switching; UI preserves user-selected tab and only falls back when local overrides are unavailable.
- Standardized inspector labeling with consistent `Default` (global scope) and `Tunning` (individual scope) badge patterns across object panels.
- Upgraded UI styling and responsive behavior for clearer hierarchy and mobile/tablet usability.
- Added dock-first workspace layout for top-level authoring sections (tools/inventory/inspector/game settings), with drag-undock behavior and persisted layout state.
- Added panel reset controls (per-panel and global) and dual-mode resizing (sidebar width + docked panel height + floating panel width/height).
- Kept per-section collapse persistence and quick-jump navigation for fast movement across dense editor controls.
- Extended collapse behavior to floating panels with header-only collapse while preserving floating resize/drag workflows.
- Replaced free-text goal entry with a structured row editor backed by environment color options, label-first source names, and swatch-first visual cues.
- Added in-app color picker popover that renders outside sidebar scroll containers to avoid clipping and viewport overflow.
- Upgraded color picker to a modern interaction with a labeled Existing Level Colors selector plus custom HSV, RGB, and hex workflows.
- Extended per-instance inspector reset/apply actions from enemy-only to obstacle overrides, with shared undo-safe propagation semantics and bomb-default synchronization.
- Added inventory-driven per-instance object workflows (enemy naming plus wall/spike/bomb instance selection) with canvas-highlight synchronization.
- Updated bomb splash resolution to target wall surfaces only and project paint hits to the nearest wall face, preventing center-hit artifacts, non-wall writes, and unintended coverage churn when no wall is nearby.
- Replaced hardcoded winner color labels with palette-driven goal-team labels in the inspector/HUD.
- Added a11y-focused UI polish for editor controls (clear focus states, stronger contrast, and more consistent component states across light/dark themes).
- Expanded level-authoring workflow with add/duplicate/delete/load actions and stable catalog export envelopes for multi-level design.
- Added highly configurable Arcade tuning settings and wired runtime behavior to consume them (player control windows, projectile profile, enemy movement/jump profile, world gravity).
- Added dual-unit size controls (tiles + pixels) for grid/map and object dimensions with synchronized conversion logic.
- Consolidated global gameplay controls into one `Game Settings` taxonomy with focused subsections (`World`, `Goals & Win Conditions`, `Paint & Fade Rules`, `Physics & Motion`).

## Testing Strategy

- Unit tests cover:
  - `LevelManager` normalization, history, grid snapping, catalog serialization
  - bounded normalization behavior for dimensions, coordinates, and target percent
  - incremental setting-update normalization bounds/validation (`normalizeSettingValue`)
  - `LevelObjects` merge/add/remove/occupancy behavior
  - behavior registry wiring for enemy and player strategy families
  - runtime systems (`CoverageSystem`, `CollidableIndex`)
  - runtime scene lookup behavior (`RuntimeSceneBridge`)
  - enemy tuning resolution (`EnemyTuning`)
  - enemy handle query search-distance behavior (`EnemyHandleQuery`)
  - runtime policies (`EnemyRuntimePolicy`, `PaintRuntimePolicy`, `ProgressionRuntimePolicy`)
  - editor spatial indexing behavior (`EnemySpatialIndex`) including bounded range queries
  - dev-server payload normalization and filename/id sanitization
  - dev-server client-cache pruning behavior
  - dev-server HTTP integration behavior (valid/invalid/malformed payloads)
  - settings binding map consistency

## Known Limits / Next Iterations

- Scene remains sizable; editor/runtime visualization still have room for additional extraction.
- UI remains ID-map driven; schema-driven inspector generation would improve maintainability.
- Physics adapter currently abstracts config/bootstrap, but deep gameplay APIs still target Arcade types.
