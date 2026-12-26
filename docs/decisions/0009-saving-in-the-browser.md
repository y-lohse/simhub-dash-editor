# 0009 — Saving the open dashboard in the browser

**Context.** Closing or reloading the page must lose nothing. The owner decided that one dashboard is kept, with its test values but without the undo history, and that exporting stays the real backup.

**Decision.**

- **IndexedDB, through `idb-keyval`.** Database `simhub-dash-editor`, store `dashboard`, one record under the key `open`. The page asks the browser to keep its storage (`navigator.storage.persist()`).
- **The record** (`src/app/stored-dashboard.ts`):
  - `version`: 1.
  - `folderName` and `files`: the dashboard folder as export writes it, without the zip around it. It is read back through import, so what export keeps is kept.
  - `unexported`: whether there are changes that were not exported.
  - `testState`: inputs, cars, hardware values and game state, as the app holds them. IndexedDB copies maps and bigints as they are.
  - `guides`: the guides of each screen (decision 0031).
- **A dashboard made in the editor counts as not exported** from the start, also before any edit: no file of the user holds it. Replacing it asks, like replacing any other with changes that were not exported.
- **One record, written whole,** so the dashboard and its test values always belong together. With two tabs, the last write wins.
- **When.** At once after opening or exporting, after a pause of half a second for other changes, and when the page is hidden or left. A reload hides the page only as it goes, so the write starts at `beforeunload` and is committed by hand.
- **The version** goes up with every change of the record that the previous code would misread, the shape of the test state included (`LeaderboardCar`, `TestValue`). A record of another version is not read: the start page says so, and the record stays until another dashboard replaces it.
- **The open document holds the test values** (decision 0007 had them as state of `DashboardView`), so that everything saved is in one place. They still start over with each dashboard.

**Rejected.**

- Storing the model object: the structured clone of IndexedDB drops the symbol-keyed records of decision 0005.
- Storing the `.simhubdash` file: compressing on every save costs time and buys nothing here.
- `localStorage`: text only, a few megabytes, and it blocks the page while writing.
- Dexie or `idb`: queries, indexes and schema upgrades that one record does not need.
- Saving the undo history: not wanted by the owner, and it would grow without limit.
