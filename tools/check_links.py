"""Weekly link check for GATE EC Hub.

Reads every outside link on the site (topic pages and past-question buttons), checks each one,
and writes a Markdown report of links that are really gone: page not found (404/410), a site
that no longer exists, or a removed YouTube video. Sites that block automated checks (403, 429)
are listed separately as "couldn't check", because they usually still work in a browser.

    python tools/check_links.py --site site --out link-report.md
"""
import argparse
import concurrent.futures as cf
import glob
import html
import json
import os
import re
import socket
import ssl
import urllib.error
import urllib.parse
import urllib.request

UA = ("Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36 "
      "(GATE EC Hub link check)")
SKIP = re.compile(r"^https?://(www\.)?google\.[a-z.]+/search", re.I)   # book searches always work
CTX = ssl.create_default_context()


def load_js(path, prefix):
    txt = open(path, encoding="utf-8").read()
    i = txt.index(prefix) + len(prefix)
    return json.loads(txt[i:].strip().rstrip(";"))


def collect(site):
    """url -> list of (subject name, topic title, app link)"""
    manifest = load_js(os.path.join(site, "assets/data/manifest.js"), "window.GATE_MANIFEST=")
    names, titles = {}, {}
    urls = {}
    for s in manifest:
        names[s["id"]] = s["name"]
        if s.get("pqs"):
            urls.setdefault(s["pqs"], []).append((s["name"], "Past questions (subject)", f"#s-{s['id']}"))
        for ch in s["chapters"]:
            for t in ch["topics"]:
                titles[(s["id"], t["id"])] = t["title"]
                if t.get("pq"):
                    urls.setdefault(t["pq"], []).append((s["name"], t["title"] + " (past questions)", f"#t-{s['id']}--{t['id']}"))
    for path in sorted(glob.glob(os.path.join(site, "assets/data/content-*.js"))):
        sid = re.search(r"content-(\w+)\.js$", path).group(1)
        data = load_js(path, f'window.GATE_CONTENT["{sid}"]=')
        for tid, body in data.items():
            for u in re.findall(r'href="(https?://[^"]+)"', body):
                u = html.unescape(u)
                if SKIP.match(u):
                    continue
                where = (names.get(sid, sid), titles.get((sid, tid), tid), f"#t-{sid}--{tid}")
                if where not in urls.setdefault(u, []):
                    urls[u].append(where)
    return urls


def fetch(url, method):
    req = urllib.request.Request(url, method=method, headers={"User-Agent": UA, "Accept": "*/*", "Accept-Language": "en"})
    with urllib.request.urlopen(req, timeout=25, context=CTX) as r:
        if method == "GET":
            r.read(2048)
        return r.status


def youtube(url):
    q = urllib.parse.urlparse(url)
    if not re.search(r"(^|\.)(youtube\.com|youtu\.be)$", q.netloc):
        return None
    if not (q.path.startswith("/watch") or q.path.startswith("/playlist") or q.netloc.endswith("youtu.be")):
        return None
    try:
        fetch("https://www.youtube.com/oembed?format=json&url=" + urllib.parse.quote(url, safe=""), "GET")
        return ("ok", "video available")
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return ("broken", "video or playlist removed")
        if e.code in (401, 403):
            return ("unknown", "private video, or embedding turned off")
        return ("unknown", f"YouTube said {e.code}")
    except Exception as e:  # noqa: BLE001 - report and move on
        return ("unknown", str(e)[:80])


def check(url):
    yt = youtube(url)
    if yt:
        return yt
    last = ("unknown", "no answer")
    for method in ("HEAD", "GET"):
        try:
            return ("ok", fetch(url, method))
        except urllib.error.HTTPError as e:
            if e.code in (404, 410):
                if method == "HEAD":
                    last = ("broken", f"page not found ({e.code})")
                    continue          # some servers answer HEAD wrongly; confirm with GET
                return ("broken", f"page not found ({e.code})")
            if e.code in (401, 403, 429, 451, 999):
                last = ("unknown", f"site blocks automated checks ({e.code})")
            elif e.code >= 500:
                last = ("unknown", f"server error ({e.code})")
            else:
                last = ("unknown", f"HTTP {e.code}")
        except urllib.error.URLError as e:
            r = e.reason
            if isinstance(r, socket.gaierror):
                return ("broken", "website no longer exists (DNS)")
            last = ("unknown", str(r)[:80])
        except (socket.timeout, TimeoutError):
            last = ("unknown", "timed out")
        except Exception as e:  # noqa: BLE001
            last = ("unknown", str(e)[:80])
    return last


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--site", default="site")
    ap.add_argument("--out", default="link-report.md")
    ap.add_argument("--site-url", default=os.environ.get("GATE_SITE_URL", "https://dinesh28465.github.io/Skilling_Vertical_Website_for_GATE/"))
    a = ap.parse_args()

    urls = collect(a.site)
    print(f"Checking {len(urls)} links…")
    results = {}
    with cf.ThreadPoolExecutor(max_workers=12) as ex:
        for u, r in zip(urls, ex.map(check, urls)):
            results[u] = r
    broken = {u: r for u, r in results.items() if r[0] == "broken"}
    unknown = {u: r for u, r in results.items() if r[0] == "unknown"}
    print(f"{len(broken)} broken, {len(unknown)} couldn't check, {len(results) - len(broken) - len(unknown)} fine")

    lines = [f"The weekly check looked at **{len(results)}** links on the site.", ""]
    if broken:
        lines += [f"### {len(broken)} link{'s' if len(broken) != 1 else ''} to fix", "",
                  "Fix each one in its guide in `guides-src` (or add the right link to `guides-src/links-to-add.csv`), "
                  "then commit; the site rebuilds itself.", "",
                  "| Subject | Topic | Link | Problem |", "| --- | --- | --- | --- |"]
        rows = []
        for u, (_, why) in broken.items():
            for subj, topic, hashlink in urls[u]:
                rows.append((subj, topic, hashlink, u, why))
        for subj, topic, hashlink, u, why in sorted(rows):
            short = u if len(u) <= 70 else u[:67] + "…"
            cell = lambda x: str(x).replace("|", "\\|")
            lines.append(f"| {cell(subj)} | [{cell(topic)}]({a.site_url}{hashlink}) | [{cell(short)}]({u}) | {why} |")
    else:
        lines += ["No broken links this week. :tada:"]
    if unknown:
        lines += ["", f"<details><summary>{len(unknown)} links couldn't be checked automatically (usually fine in a browser)</summary>", ""]
        for u, (_, why) in sorted(unknown.items()):
            lines.append(f"- {u} ({why})")
        lines += ["", "</details>"]
    text = "\n".join(lines)
    if len(text) > 60000:
        text = text[:60000] + "\n\n…report cut short; run the check locally for the full list."
    open(a.out, "w", encoding="utf-8").write(text + "\n")
    out = os.environ.get("GITHUB_OUTPUT")
    if out:
        with open(out, "a") as f:
            f.write(f"broken={len(broken)}\n")


if __name__ == "__main__":
    main()
