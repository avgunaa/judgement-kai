# Your GIF pack

Players can send any GIF listed in `gifs.json` from the 😀 button's **GIFs** tab.
Only GIFs listed in `gifs.json` can appear at the table.

## Waiting for its file

`gifs.json` already lists **`saala-nee-yaaru-da.gif`** ("Saala, nee yaaru da", from *Ayan*). Upload a GIF with exactly that file name to this folder, and it appears in the picker. Until the file is there, the picker hides it.

## Adding a GIF

1. Put the file in this `gifs` folder. On GitHub, open the folder, click **Add file → Upload files**, and drop it in.
   - Give it a simple name: letters, numbers, `-`, `_` and `.` only, e.g. `vadivelu-laugh.gif`.
   - `.gif`, `.webp`, `.png` and `.jpg` all work.
   - Keep each file small, ideally under 2 MB, so it shows up quickly on everyone's phone. A site like ezgif.com can shrink GIFs.
2. Add a line for it to `gifs.json`. The label is what people see when they hover over it, and what screen readers announce:

   ```json
   [
     { "file": "vadivelu-laugh.gif", "label": "Vadivelu laughing" },
     { "file": "thug-life.gif", "label": "Thug life" }
   ]
   ```

   Put a comma between entries, but not after the last one.
3. Commit. The new GIF appears in the picker after the site updates, usually within a minute or two. Players may need to refresh.

Up to 60 GIFs are shown.
