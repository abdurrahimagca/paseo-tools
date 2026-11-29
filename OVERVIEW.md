# Paseo Tools

To pair a built-in or installed community theme with a system appearance, select that theme in **Settings → Appearance**. In **Settings → Plugins → Paseo Tools**, choose **Use current Paseo colors** in the **Light theme** or **Dark theme** picker and save. Repeat for the other mode if desired, then select **Paseo Tools · Follow system** in Appearance. Each slot stores the main palette colors exposed by Paseo. Capture the colors again to pick up changes from the original theme. You can also choose a preset in either slot.

Open **New multi-repo workspace** in the Command Center, choose a folder project and enter a branch. The plugin prepares a checkout for each repo, links shared project files, copies ignored files selected by each repo’s `.worktreeinclude`, and opens one workspace. **Show repos** displays branches, upstream status, changed files and diffs across the workspace.

Under **Settings → Plugins → Paseo Tools**, set the default projects root for the project-folder builder and a separate worktrees root. Each project can override its worktrees location. The builder links existing source repositories and accepts a project name or absolute destination. Register the resulting folder as a Paseo project. Native single-repo worktrees use the same location settings.

For a folder project, add dependency paths such as `WebsitePanel/node_modules` or `api/frontend/node_modules`, separated by commas. Links point to writable directories in the source checkout. Select **Isolated dependencies** when the task needs its own install. **Worktree per repo for new workspaces** enables automatic task creation from the first prompt for that project. The explicit command works independently of that setting.

In **Project defaults**, choose a ZeroSub starting account for each provider family or leave **Use ZeroSub routing** selected. An account selected explicitly in the composer takes precedence. ZeroSub handles unavailable accounts. For Git projects, **New workspace mode** sets the initial Local or Worktree selection on the New workspace screen. For folder projects, toggle **Worktree** there to override the saved preference for one workspace.

Archive stashes tracked and non-ignored untracked changes before removing an owned checkout. Stash recovery commands appear in the plugin log. A failed stash or ownership check keeps the checkout for recovery. **Worktree recovery → Scan** lists this plugin’s tasks, marks active workspaces, shows setup time, and offers cleanup for orphans. To repair a moved source on the same filesystem, enter its new path beside the repo and choose **Repair**. Ownership records survive plugin reloads under the daemon home in `plugin-data/paseo-worktrees/tasks`.

Requires Paseo 0.17.5 or later, Git, and a macOS or Linux daemon. Multi-repo setup uses at most four concurrent checkouts. Project Kit and this plugin have independent ownership records. Existing Project Kit workspaces retain their original cleanup owner.

Chat renders Markdown in messages and in fenced `md` or `markdown` examples. Use a `plantuml` or `puml` fence for a diagram. The daemon runs the local `plantuml` executable in sandbox mode and returns a PNG. Rendering starts when the fence closes. If the diagram fails, the chat shows its source.

On desktop and web, equations are typeset in place with KaTeX. Use `$…$` or `\(…\)` within a sentence, and `$$…$$`, `\[…\]`, or a fenced `latex`, `tex`, or `math` block for display math. On iOS and Android the daemon renders math at the width of the chat. This requires Chrome or Chromium on the daemon, discoverable at a standard path or via `PUPPETEER_EXECUTABLE_PATH`. Tap the source toggle for selectable LaTeX.

On desktop and web, a fenced `html` block opens an inline component preview. Local Markdown links to workspace HTML files also show a preview below the link. A filename on its own line works too. Choose the code icon to inspect the markup and the eye icon to switch back. Include CSS in a `<style>` block or a style attribute. The preview supports native HTML controls and embedded data images. Linked workspace files can run inline JavaScript in an isolated iframe. Fenced snippets have scripts disabled. Native mobile clients show the source of fenced snippets.

Ordinary Markdown replies use the native chat layout. Fenced Markdown examples, LaTeX, HTML, PlantUML and Mermaid previews each have their own source toggle. For Mermaid diagrams, use a fenced `mermaid` block. The daemon needs Mermaid CLI (`mmdc`) on its PATH and a Puppeteer-compatible Chrome installation. Set `PUPPETEER_EXECUTABLE_PATH` to select a browser.

On desktop or in a mobile browser, open the attachment **+** menu and choose **Draw with Excalidraw** to open Excalidraw. Draw or paste a screenshot, annotate it, and choose **Attach to chat** to add a PNG to the current draft. The Excalidraw menu can also save the editable scene.

In the native iOS or Android app, enter `/sketch` or choose **Draw a sketch** from the workspace Command Center. Draw on the pad and tap **Add to chat** to insert a link to the PNG in your draft. If there is no active agent composer, use **Copy sketch link** and paste it into the draft. The daemon uses the same Chrome installation as mobile math and saves the PNG in the workspace.
