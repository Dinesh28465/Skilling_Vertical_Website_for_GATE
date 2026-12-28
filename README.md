# GATE EC Hub

A free, all-in-one resource website for GATE EC aspirants. It has topic-wise guides written by TAs that link to NPTEL
lectures, textbooks, notes, past GATE questions and practice, plus a personalised week-by-week study planner. Students
can sign in with Google to keep their progress on every device, and testers can send reports to the admins.

**Live site:** https://dinesh28465.github.io/Skilling_Vertical_Website_for_GATE/

## Editing on GitHub (nothing to install)

Every change you commit to `main` republishes the site automatically. Watch it under the **Actions** tab; the green
tick means the change is live.

### Change wording, dates or the look

| To change | Edit this file |
| --- | --- |
| Site name, exam dates, official GATE link | `site/assets/js/config.js`: the `window.SITE` block |
| Beyond GATE page (M.Tech, PSUs, ESE, BARC, ISRO) | `site/assets/js/app.js`: the `vBeyond` function |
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
**Search** button instead. Books get a **Find book** button, and well-known NPTEL courses get a course link
automatically (the lists are in `tools/site_rules.py`).

### Fill in missing links without touching a guide

After every rebuild, `guides-src/links-to-add.csv` lists each resource that still has no link. Open it on GitHub, click
the pencil, paste the right URL at the end of a row (after the last comma), and commit. The next rebuild uses it, and
the row stays in the file as a record. Wrap a URL in quotes if it contains a comma.

### Past-question buttons

Each topic's **Past GATE questions** button opens the matching ExamSIDE chapter. The topic-to-chapter rules are in
`PYQ` in `tools/site_rules.py`.

### Add a new subject

Upload its guide to `guides-src`, then add a line for it to `SUBJECTS` in `tools/build_content.py`: id, name, short
name, symbol, file name, marks and hours. New Word guides use the default rules: Heading 1 = chapter,
Heading 2/3 = topic.

### If something breaks

Open **Actions**, click the failed run, and read the red step. To undo a bad edit, open the file's **History**, pick
the last good version, and restore it. To force a full rebuild, use **Actions → Build and publish the site → Run
workflow**.

## Accounts, saved progress and tester reports

Sign-in, saved progress and reports use Firebase (project `gate-ec-hub`). The browser talks to Firebase directly;
there is no server of our own.

- **Config:** `window.FIREBASE_CONFIG` in `site/assets/js/config.js`. These values are public by design: they only
  say which project to talk to. Leave `FIREBASE_CONFIG` empty to switch accounts off; the site then works as before,
  saving progress in the browser only.
- **Security rules:** `firebase/firestore.rules`. They decide who can read or write what, so they are the real
  protection. After changing the file, paste it into Firebase console → Firestore Database → Rules → **Publish**.
  - Only Google accounts with a confirmed address count as signed in.
  - Each person can read and change only their own progress (`users/{uid}`). Nobody can list users, admins included.
    Only topic ticks and planner settings fit in it; anything else is refused.
  - Anyone signed in can file a report, one a minute (`complaints`, `limits`). Testers see only their own. The limit
    can't be skipped by deleting its note or by packing several reports into one request.
  - Admins read every report, change its status and reply.
  - Nobody can make themselves an admin from the website.
  - `node firebase/test_rules.mjs` tries 35 cases (normal use and attacks) against the file. Run it after every change.
- **Add or remove an admin:** Firebase console → Firestore Database → Data → collection `admins` → add a document
  whose ID is the person's Google email in lowercase (any field, for example `role: admin`). Delete the document to
  remove them. Admins see **All tester reports** at the bottom of the Feedback page.
- **Sign-in domains:** Firebase console → Authentication → Settings → Authorized domains must include
  `dinesh28465.github.io` (and `localhost` for testing).
- **Optional hardening:** in Google Cloud console → APIs & Services → Credentials, restrict the browser API key to
  HTTP referrers `https://dinesh28465.github.io/*` and `https://gate-ec-hub.firebaseapp.com/*`.
- **Privacy:** the Account page lets each person download or delete everything stored about them. No passwords are
  ever seen; Google handles sign-in.

Other security measures: a Content-Security-Policy in `site/index.html` allows scripts only from this site, Google
sign-in and (if switched on) GoatCounter; all report text is shown as plain text, never as HTML; the Firebase SDK is
stored in `site/assets/vendor/firebase` instead of being loaded from a CDN. That sign-in code only loads for people who
use it (signed in on that browser before, or opening Account or Feedback), so most visits skip about 110 KB.

## Look and feel

- **Colours:** burgundy (#790B13) and warm ivory (#FFF0DC). Buttons, links and highlights are burgundy; subject
  icons use a warm family (burgundy, rose, plum, amber, gold, copper).
- **Background:** a calm two-colour wash with a faint dot grid, drawn in CSS (no image to download): ivory with a soft
  blush in light mode, near-black wine with a faint crimson glow in dark mode. The frosted glass softly blurs the dots.
  The colours are `--wall` and `--dot` in `style.css`.
- **Light and dark:** the sun/moon button in the menu bar switches between them, and Appearance (bottom of every
  page) also offers Auto (match the device). The new look spreads out in a circle from where you tapped. The choice
  is saved in the visitor's browser (`site/assets/js/look.js`).
- **Frosted glass** (the glass section of `style.css`): every card, button and bar is frosted glass with a thin rim
  of light, drawn in CSS only.
- **Motion** (`site/assets/js/glass.js` and `app.js`):
  - Changing page: the old page fades away while the new page's cards rise in one after another; numbers count up
    and progress bars fill.
  - Pieces you press spring back and flash with light where you touch.
  - Every row of options has the tab bar's sliding pill, and dropdowns open as a glass list instead of the
    phone's own picker (the real `<select>` stays hidden underneath and keeps the value).
  - The home page opens on a pinned stage that moves only as you scroll: the ten subject posters wait round the
    headline, swoop in one by one and settle into a ring, which then turns on its own; further down it moves to the
    side and the subject list comes out. The arrow steps down the list as you scroll (or follows your pointer), and the
    ring stops and turns that subject to the front. Opening a subject, from the list or a poster: its poster flies out
    and grows to fill the screen while the others scatter, then the sheet rolls up like paper to show the subject page.
  - The ring is drawn on the graphics card (WebGL 2) in `ring.js`, with no libraries. Each poster is one curved sheet;
    the scroll is smoothed through a spring; fast posters, the screen's edges and loose sheets split light into colours.
    It draws only while something moves. `paint()` there is the poster's design. Devices without WebGL 2 or a working graphics
    card show the headline and the list.
  - A thin row of ticks on the right edge shows how far down the page you are (wide screens only).
  - People who ask their device for reduced motion get none of this, just instant changes; the home stage then
    simply shows the ring, the headline and the list, one under another.
- **Fonts** are self-hosted in `site/assets/fonts` (Inter, plus a small Noto Sans Math subset for symbols), so pages
  don't wait on Google Fonts. If the guides start using new math symbols, run `tools/subset_math_font.py`.

## Maintenance that runs on its own

- **Weekly link check** (`.github/workflows/link-check.yml`): every Monday it checks every outside link and keeps one
  GitHub issue, labelled `broken-links`, listing links that are really gone. Fix them in the guide or in
  `links-to-add.csv`. The issue closes itself when all links work.
- **Dependabot** opens a pull request when a GitHub Action used here has a new version.
- **Offline use:** `site/sw.js` keeps a copy of pages and subjects a visitor has opened, so they still load without a
  connection. Visitors can also install the site as an app from the browser menu.

## Getting found on Google

Each subject and topic also has its own plain page under `site/topics/`, listed in `site/sitemap.xml`. To speed up
indexing, add the live address above in [Google Search Console](https://search.google.com/search-console) as a
URL-prefix property. Choose the **HTML tag** check and paste the tag it gives you into the `<head>` of
`site/index.html`. Once verified, submit `sitemap.xml` under Sitemaps.

## Visit counts (optional)

Create a free site on [GoatCounter](https://www.goatcounter.com) (no cookies, no personal data), then put its code in
`goatcounter` in `site/assets/js/config.js`, for example `goatcounter: "gate-ec-hub"`. Leave it empty to count nothing.

## Layout

```
site/            the website that gets published (static HTML, CSS, JS)
  assets/js/     app.js (the app), config.js (settings), cloud.js (sign-in and reports)
  assets/data/   generated from the guides; don't edit by hand
  topics/        generated plain pages for search engines and sharing
  guides/        PDF copies of each guide, offered as downloads
guides-src/      the TA guides (source of the topic pages) and links-to-add.csv
tools/           build_content.py (converter), site_rules.py (links and past-question rules), check_links.py
firebase/        firestore.rules, the database security rules, and test_rules.mjs, which checks them
.github/         publish, weekly link check, Dependabot
```

## Previewing on your own computer (optional)

```
cd site
python -m http.server 8000
```

Then open http://localhost:8000. To rebuild the pages locally you need pandoc, LibreOffice, and
`pip install pymupdf beautifulsoup4 lxml`. Then run `python tools/build_content.py`.

Not an official GATE website. Progress is stored in the visitor's browser, and in their Firebase account only if they
sign in.
