# GATE EC Hub

A free, all-in-one resource website for GATE EC aspirants. It has topic-wise guides written by TAs that link to NPTEL
lectures, textbooks, notes and practice, plus a personalised week-by-week study planner.

**Live site:** see the link under *About* (top right of this page) or the *Deployments* section.

## Editing on GitHub (nothing to install)

Every change you commit to `main` republishes the site automatically. Watch it under the **Actions** tab; the green
tick means the change is live.

### Change wording, dates or the look

| To change | Edit this file |
| --- | --- |
| Site name, exam dates, official GATE link | `site/index.html`: the `window.SITE` block near the top |
| Home page text, planner, menus | `site/assets/js/app.js` |
| Colours, glass effect, spacing | `site/assets/css/style.css` |
| Approximate marks or study hours per subject | `tools/build_content.py`: the `SUBJECTS` list (rebuilds the pages) |

Open the file, click the **pencil** icon (Edit), make the change, then **Commit changes**. The site updates in about a
minute. For bigger edits, press `.` on any repository page to open the full editor in your browser.

### Update a subject guide

1. Open `guides-src`, then **Add file → Upload files**.
2. Drop in the new guide with **exactly the same file name** (for example `Theory_EMFT.docx`) and commit.
3. The workflow rebuilds that subject's topic pages from the guide (about 5 minutes), saves them into `site/`, and
   republishes.

The converter reads the guides' existing layout:

- **Word guides:** one table per topic (Resource type / Resource / What it focuses on), with the topic name as a
  heading or a bold line just above its table.
- **PDF guides:** exported from Word with clear heading sizes.

Paste real URLs into the guide wherever you can. A resource without a link shows up on the site with a dashed
**Search** button instead.

### Add a new subject

Upload its guide to `guides-src`, then add a line for it to `SUBJECTS` in `tools/build_content.py`: id, name, short
name, symbol, file name, marks and hours. New Word guides use the default rules: Heading 1 = chapter,
Heading 2/3 = topic.

### If something breaks

Open **Actions**, click the failed run, and read the red step. To undo a bad edit, open the file's **History**, pick
the last good version, and restore it. To force a full rebuild, use **Actions → Build and publish the site → Run
workflow**.

## Layout

```
site/          the website that gets published (static HTML, CSS, JS)
  assets/data/ generated from the guides; don't edit by hand
  guides/      PDF copies of each guide, offered as downloads
guides-src/    the TA guides (source of the topic pages)
tools/         build_content.py, the converter
.github/       the build-and-publish workflow
```

## Previewing on your own computer (optional)

```
cd site
python -m http.server 8000
```

Then open http://localhost:8000. To rebuild the pages locally you need pandoc, LibreOffice, and
`pip install pymupdf beautifulsoup4 lxml`. Then run `python tools/build_content.py`.

Not an official GATE website. Visitors' progress and plans are stored only in their own browser.
