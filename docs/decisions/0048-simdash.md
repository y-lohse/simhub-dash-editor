# 0048 — `simdash`: a local command line over the editor

An agent needs the editor’s answers without an open tab. Node cannot directly load the editor’s extensionless TypeScript imports, and the renderer needs a real canvas and browser fonts.

Vite builds two files: a Node command and a self-contained script for the existing render page. The command handles arguments, files and process output. Plain functions return structured results and their short text presentation. Both interfaces use the same package reader, formula engine, settings tables, binding checks and geometry. Only drawing starts a browser, on an offline page.

A parallel parser or hand-written catalogue would drift from the editor. Running a development server would make an installed command depend on a listening port and the source tree at run time. A Node canvas substitute would change the pictures.
