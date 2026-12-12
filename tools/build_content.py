#!/usr/bin/env python3
"""
Build the website's content files from the TA subject guides.

Reads the 10 guides (Word .docx and PDF) and writes:
  site/assets/data/manifest.js         subjects, chapters, topics, hours (small, loaded on every page)
  site/assets/data/resources.js        every resource/link across all guides (All resources page)
  site/assets/data/content-<id>.js     the topic pages of one subject (loaded on demand)
  site/guides/<id>.pdf                 downloadable copy of each full guide

Usage (from the Website folder):
  pip install pymupdf beautifulsoup4 lxml
  # also needs pandoc, and LibreOffice for the PDF copies of Word guides
  python tools/build_content.py --src guides-src --site site

Re-run it whenever a guide changes. Subject names, guide file names, approximate
GATE marks and study hours are set in SUBJECTS below.
"""
import argparse, csv, html, json, math, os, re, shutil, subprocess, sys, tempfile, unicodedata
from pathlib import Path
from urllib.parse import quote_plus, urlparse

from bs4 import BeautifulSoup, NavigableString, Tag
import pymupdf

sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_rules as R  # noqa: E402

# Public address of the site (used for the sitemap and share previews).
SITE_URL = os.environ.get("GATE_SITE_URL", "https://dinesh28465.github.io/Skilling_Vertical_Website_for_GATE/")

# --------------------------------------------------------------------------------------
# Subject list. marks = approximate GATE EC marks (recent papers; varies by year).
# hours = estimated hours for a student starting from scratch, incl. practice.
# --------------------------------------------------------------------------------------
SUBJECTS = [
    dict(id="aptitude", name="General Aptitude", short="Aptitude", glyph="Aa", stream="ga",
         file="Theory_Aptitude.pdf", marks=15, hours=45),
    dict(id="maths", name="Engineering Mathematics", short="Maths", glyph="∫", stream="maths",
         file="Theory_Engineering Maths.docx", marks=13, hours=60),
    dict(id="networks", name="Network Theory", short="Networks", glyph="Ω", stream="core",
         file="Theory_Network.docx", marks=10, hours=55),
    dict(id="signals", name="Signals and Systems", short="Signals", glyph="∿", stream="core",
         file="Theory_Signals_and_Systems.docx", marks=10, hours=60),
    dict(id="edc", name="Electronic Devices", short="Devices", glyph="pn", stream="core",
         file="Theory_Electronic Device circuits.pdf", marks=8, hours=50),
    dict(id="analog", name="Analog Circuits", short="Analog", glyph="▷", stream="core",
         file="Theory_Analog Electronics.docx", marks=10, hours=55),
    dict(id="digital", name="Digital Circuits", short="Digital", glyph="01", stream="core",
         file="Theory_DigitalElectronics.docx", marks=9, hours=45),
    dict(id="control", name="Control Systems", short="Control", glyph="G(s)", stream="core",
         file="Theory_control systems.docx", marks=8, hours=50),
    dict(id="comm", name="Communications", short="Comm", glyph="≋", stream="core",
         file="Theory_CommunicationSystem.pdf", marks=9, hours=55),
    dict(id="emft", name="Electromagnetics", short="EMFT", glyph="∇", stream="core",
         file="Theory_EMFT.docx", marks=8, hours=45),
]

# Verified course page for the lecture series the Networks guide is built on.
NETWORKS_NPTEL = "https://nptel.ac.in/courses/108105159"
SUBJECT_ID_BY_NAME_INIT = True

SUBJECT_ID_BY_NAME = {}
ZW = re.compile(r"[​‌‍﻿­]")
ACRONYMS = {"BJT", "MOSFET", "IC", "ICS", "FET", "OP-AMP", "AM", "FM", "PCM", "DC", "AC", "COA", "ALU",
            "FSM", "PLD", "PLDS", "RAM", "ROM", "CMOS", "MOS", "LTI", "DFT", "FFT", "DTFT", "CTFT", "PDE",
            "ODE", "GATE", "EMFT", "RLC", "RL", "RC", "KVL", "KCL", "PN", "P-N", "LED", "APD", "PIN", "CRC", "SNR",
            "BER", "ISI", "BSC", "QAM", "ASK", "PSK", "FSK", "ML", "MAP", "STA", "IIR", "FIR"}
SMALL = {"and", "of", "the", "in", "on", "for", "to", "a", "an", "its", "with", "vs", "or", "by"}
TYPO = {"Feeedback": "Feedback", "FlipFlops": "Flip-Flops"}
TITLE_FIX = {
    "Metal Oxide Semiconductor Field Effect Transistors (MOSFET) basics, Small signal models & Single stage amplifiers":
        "MOSFET basics, small-signal models and single-stage amplifiers",
    "Metal Oxide Semiconductor Field Effect Transistors (MOSFET) -Frequency Response": "MOSFET frequency response",
    "Integrated Circuits(IC), Building Blocks & Power Amplifiers": "Integrated circuits, building blocks and power amplifiers",
    "Diode Circuits and its Applications": "Diode circuits and applications",
    "State Space – GATE Control Systems": "State space analysis",
    "Introduction to the Nyquist Criterion": "Nyquist criterion",
}


def clean(s):
    s = ZW.sub(" ", s or "")
    s = s.replace("\xa0", " ")
    s = re.sub(r"\s+", " ", s).strip()
    return re.sub(r"\s+([,.;:)])", r"\1", s)


def smart_title(s):
    s = clean(s).rstrip(":").strip()
    for a, b in TYPO.items():
        s = s.replace(a, b)
    letters = [c for c in s if c.isalpha()]
    if letters and sum(c.isupper() for c in letters) / len(letters) > 0.8:
        out = []
        for i, w in enumerate(s.split(" ")):
            core = re.sub(r"[^\w\-]", "", w).upper()
            if core in ACRONYMS or core.rstrip("S") in ACRONYMS:
                out.append(w.upper())
            elif i > 0 and w.lower() in SMALL:
                out.append(w.lower())
            else:
                out.append(w[:1].upper() + w[1:].lower())
        s = " ".join(out)
    s = re.sub(r",(?=\w)", ", ", s)
    s = re.sub(r"(?<=\w)&(?=\w)|(?<=\w)&\s|\s&(?=\w)", " & ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return TITLE_FIX.get(s, s)


def slug(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-zA-Z0-9]+", "-", s.lower()).strip("-")
    return s[:60] or "topic"


# --------------------------------------------------------------------------------------
# Document model: a subject is a list of chapters, each a list of topics with HTML.
# --------------------------------------------------------------------------------------
def apply_merge(doc, rules):
    """Combine small topics into bigger pages (rules in site_rules.MERGE)."""
    for ch in doc.chapters:
        for crx, groups in rules:
            if not re.search(crx, ch["title"]):
                continue
            new, used = [], {}
            for t in ch["topics"]:
                g = next((i for i, (_, pats) in enumerate(groups) if any(re.search(p, t["title"]) for p in pats)), None)
                if g is None:
                    new.append(t)
                    continue
                if g not in used:
                    used[g] = dict(title=groups[g][0], html=[], meta={"week": t["meta"].get("week")}, members=[])
                    new.append(used[g])
                m = used[g]
                m["members"].append(t)
                m["html"].append(f"<h3 class='sub'>{html.escape(t['title'])}</h3>")
                m["html"].extend(t["html"])
            for m in used.values():
                mem = m.pop("members")
                if all(x["meta"].get("reference") for x in mem):
                    m["meta"]["reference"] = True
                if all(x["meta"].get("optional") for x in mem):
                    m["meta"]["optional"] = True
                if len(mem) == 1:
                    m["html"] = mem[0]["html"]
            ch["topics"] = new
            break


class Doc:
    def __init__(self, sid):
        self.sid = sid
        self.credits = []      # list of strings (names / lines)
        self.intro = []        # html fragments shown on the subject overview
        self.chapters = []     # dict(title, topics=[dict(title, html=[...], meta)])
        self._ids = set()
        self.drop_chapter_intro = False

    def chapter(self, title, **meta):
        self.chapters.append(dict(title=smart_title(title), topics=[], meta=meta))

    def topic(self, title, **meta):
        if not self.chapters:
            self.chapter("Topics")
        self.chapters[-1]["topics"].append(dict(title=smart_title(title), html=[], meta=meta))

    def add(self, frag):
        frag = str(frag)
        if not self.chapters or not self.chapters[-1]["topics"]:
            if self.chapters:
                # content before the first topic of a chapter -> chapter intro topic
                self.chapters[-1].setdefault("intro", []).append(frag)
            else:
                self.intro.append(frag)
            return
        self.chapters[-1]["topics"][-1]["html"].append(frag)

    def finish(self):
        chapters = []
        for ch in self.chapters:
            intro = ch.pop("intro", [])
            if self.drop_chapter_intro:
                intro = []
            if intro and ch["topics"]:
                ch["topics"][0]["html"] = intro + ch["topics"][0]["html"]
            elif intro and not ch["topics"]:
                ch["topics"].append(dict(title=ch["title"], html=intro, meta={}))
            ch["topics"] = [t for t in ch["topics"] if "".join(t["html"]).strip()]
            if ch["topics"]:
                chapters.append(ch)
        self.chapters = chapters
        for ch in self.chapters:
            for t in ch["topics"]:
                base = slug(t["title"])
                tid, n = base, 2
                while tid in self._ids:
                    tid, n = f"{base}-{n}", n + 1
                self._ids.add(tid)
                t["id"] = tid


# --------------------------------------------------------------------------------------
# Word guides: pandoc -> HTML, then per-guide rules decide chapters and topics.
# --------------------------------------------------------------------------------------
def docx_blocks(path):
    out = subprocess.run(["pandoc", str(path), "-t", "html5", "--mathml", "--wrap=none"],
                         capture_output=True, text=True, check=True).stdout
    soup = BeautifulSoup(out, "lxml")
    return [c for c in soup.body.children if isinstance(c, Tag)]


def txt(el):
    return clean(el.get_text(" ", strip=True)) if isinstance(el, Tag) else ""


def is_bold_p(el):
    if not isinstance(el, Tag) or el.name != "p":
        return False
    t = txt(el)
    if not t:
        return False
    b = clean(" ".join(x.get_text(" ", strip=True) for x in el.find_all(["strong", "b"])))
    return len(b) >= len(t) - 2


def single_li(el):
    if isinstance(el, Tag) and el.name in ("ul", "ol"):
        lis = el.find_all("li", recursive=False)
        if len(lis) == 1 and len(txt(lis[0])) < 140 and not lis[0].find(["ul", "ol", "table"]):
            return txt(lis[0])
    return None


def nxt(blocks, i):
    return blocks[i + 1] if i + 1 < len(blocks) else None


def is_table(el):
    return isinstance(el, Tag) and el.name == "table"


def table_single_title(el):
    """Return the text of a table's first row when that row is a single title cell."""
    if not is_table(el):
        return None
    rows = el.find_all("tr")
    if rows:
        cells = rows[0].find_all(["td", "th"])
        if len(cells) == 1:
            return txt(cells[0])
    return None


def credits_from_table(doc, el):
    for tr in el.find_all("tr"):
        cells = [txt(c) for c in tr.find_all(["td", "th"])]
        if len(cells) >= 2 and cells[1]:
            doc.credits.append(f"{cells[0]}: {cells[1]}")


def build_analog(blocks, doc):
    started = False
    for i, el in enumerate(blocks):
        t = txt(el)
        if not started:
            if is_table(el):
                credits_from_table(doc, el)
            if is_bold_p(el) and t.upper().startswith("CONTENTS"):
                started = True
            continue
        if is_bold_p(el):
            if t.lower().startswith("subtopics"):
                continue
            doc.chapter(t)
            if is_table(nxt(blocks, i)):
                doc.topic(t)
            continue
        li = single_li(el)
        if li and is_table(nxt(blocks, i)):
            doc.topic(li)
            continue
        doc.add(el)


DIGITAL_CHAPTERS = {
    "number system": "Combinational logic", "latches": "Sequential logic", "memories": "Memories and programmable logic",
    "coa": "Computer organisation", "static timing": "Timing, converters and CMOS",
}


def build_digital(blocks, doc):
    for i, el in enumerate(blocks):
        t = txt(el)
        if el.name == "h1":
            continue
        if is_table(el) and t.startswith("Members"):
            credits_from_table(doc, el)
            continue
        if el.name in ("h1", "h2", "h3") and not t:
            continue
        if is_bold_p(el):
            for k, ch in DIGITAL_CHAPTERS.items():
                if t.lower().startswith(k) and not (doc.chapters and doc.chapters[-1]["title"] == smart_title(ch)):
                    doc.chapter(ch)
            doc.topic(t.rstrip(" :"))
            continue
        doc.add(el)


def build_control(blocks, doc):
    for i, el in enumerate(blocks):
        t = txt(el)
        if el.name == "h1":
            continue
        if is_table(el) and ("Members" in t or t.startswith("Team")):
            credits_from_table(doc, el)
            continue
        if is_bold_p(el) and t.lower().startswith("topic-wise"):
            continue
        li = single_li(el)
        if li and not is_table(nxt(blocks, i)):
            doc.chapter(li)
            continue
        if el.name == "p" and len(t) < 110 and is_table(nxt(blocks, i)):
            doc.topic(t)
            continue
        doc.add(el)


def build_emft(blocks, doc):
    for i, el in enumerate(blocks):
        t = txt(el)
        if el.name == "h1" and t.lower().startswith("progress"):
            continue
        if not doc.chapters and is_table(el):
            for tr in el.find_all("tr"):
                cells = [txt(c) for c in tr.find_all(["td", "th"])]
                if len(cells) >= 2:
                    doc.intro.append(f"<p><strong>{html.escape(cells[0])}:</strong> {html.escape(cells[1])}</p>")
            continue
        m = re.match(r"Week\s*(\d+)\s*[:\-–]\s*(.*)", t)
        if el.name == "h1" and m:
            doc.chapter(m.group(2), week=int(m.group(1)))
            continue
        if el.name == "h2":
            title = re.sub(r"^\d+\.\d+\s*", "", t)
            wk = doc.chapters[-1]["meta"].get("week") if doc.chapters else None
            doc.topic(title, week=wk)
            continue
        doc.add(el)


def build_signals(blocks, doc):
    for i, el in enumerate(blocks):
        t = txt(el)
        if el.name in ("h1", "h2", "h3") and not t:
            continue
        if el.name == "h1" and t.lower().startswith("team"):
            continue
        if is_table(el) and t.startswith("Members"):
            credits_from_table(doc, el)
            continue
        if el.name == "h1":
            doc.chapter(re.sub(r"^Chapter\s*\d+\s*[—\-–:]\s*", "", t))
            continue
        if el.name == "h2":   # Part A/B/C inside a chapter -> sub-heading in next topic
            doc.add(f"<h3 class='part'>{html.escape(t)}</h3>")
            continue
        if el.name == "h3":
            doc.topic(re.sub(r"^\d+\.\s*", "", t))
            continue
        doc.add(el)


MATHS_DE_TITLES = [
    "First-order ODEs: integrating factor and exact equations", "Clairaut's equation and singular solutions",
    "Higher-order linear ODEs with constant coefficients", "Operator methods: CF and PI",
    "Cauchy–Euler equations", "Variation of parameters", "Formation of PDEs and Lagrange's equation",
    "Separation of variables and standard PDEs",
]
MATHS_VC_TITLES = [
    "Vector fields and integral calculus", "Gradient and directional derivatives", "Divergence and curl",
    "Line, surface and volume integrals", "Analytic functions", "Complex integration",
    "Taylor series", "Laurent series and residues",
]
MATHS_SUBHEADS = {"books and pdfs", "video references", "pyqs / practice (open-source)", "pick your path",
                  "videos", "books", "lecture slides", "course notes and slides", "practice", "practice sets"}


def build_maths(blocks, doc):
    section = None
    de_i = vc_i = 0
    for i, el in enumerate(blocks):
        t = txt(el)
        if el.name in ("h1", "h2", "h3", "h4") and not t:
            continue
        if t.upper() == "ENGINEERING MATHS":
            continue
        if is_bold_p(el) and t.lower().startswith("team members"):
            doc.credits.append(t.split(":", 1)[1].strip() if ":" in t else t)
            continue
        if is_bold_p(el) and t.lower().startswith("note:") and not doc.chapters:
            doc.intro.append(f"<p class='note'>{html.escape(t)}</p>")
            continue
        upper = t.upper() == t and len(t) > 4
        if (is_bold_p(el) and upper) or (el.name == "h1"):
            section = t.upper()
            doc.chapter(t)
            continue
        low = t.lower()
        if (el.name in ("h3", "h4") or is_bold_p(el)) and low in MATHS_SUBHEADS:
            doc.add(f"<h4>{html.escape(t)}</h4>")
            continue
        if section == "CALCULUS":
            if (is_bold_p(el) or el.name == "h3") and len(t) < 90:
                doc.topic(t)
                continue
        elif section == "LINEAR ALGEBRA":
            title = table_single_title(el)
            if title:
                doc.topic(title)
                el.find("tr").decompose()
                doc.add(el)
                continue
        elif section and section.startswith("PROBABILITY"):
            if el.name == "h2":
                doc.topic(t)
                continue
        elif section == "DIFFERENTIAL EQUATIONS":
            if el.name == "p" and not is_bold_p(el):
                n = nxt(blocks, i)
                if n is not None and txt(n).lower() in MATHS_SUBHEADS:
                    title = MATHS_DE_TITLES[de_i] if de_i < len(MATHS_DE_TITLES) else t[:70]
                    de_i += 1
                    doc.topic(title)
                    doc.add(f"<p class='lede'>{html.escape(t)}</p>")
                    continue
        elif section and section.startswith("VECTOR"):
            if is_table(el):
                title = MATHS_VC_TITLES[vc_i] if vc_i < len(MATHS_VC_TITLES) else f"Part {vc_i + 1}"
                vc_i += 1
                doc.topic(title)
                doc.add(el)
                continue
        doc.add(el)


def build_generic(blocks, doc):
    """Default rules for a new Word guide: Heading 1 = chapter; Heading 2/3, or a bold line right
    above a table = topic; everything else is topic content."""
    for i, el in enumerate(blocks):
        t = txt(el)
        if el.name in ("h1", "h2", "h3", "h4") and not t:
            continue
        if is_table(el) and not doc.chapters and re.match(r"^(members|team)", t, re.I):
            credits_from_table(doc, el)
            continue
        if el.name == "h1":
            doc.chapter(t)
        elif el.name in ("h2", "h3"):
            doc.topic(t)
        elif (is_bold_p(el) or single_li(el)) and len(t) < 120 and is_table(nxt(blocks, i)):
            doc.topic(single_li(el) or t)
        else:
            doc.add(el)


NETWORK_CHAPTER_OF = {1: "Start here", 4: "Topics", 16: "Revision and reference"}
NETWORK_REFERENCE = {1, 2, 3, 16, 17, 18, 19}


def build_networks(blocks, doc):
    started = False
    for i, el in enumerate(blocks):
        t = txt(el)
        if not started:
            m = re.match(r"(Second|First)-year TAs:\s*(.*)", t)
            if m:
                doc.credits.append(f"{m.group(1)}-year TAs: {m.group(2)}")
            if is_bold_p(el) and t.startswith("1. About"):
                started = True
            else:
                continue
        m = re.match(r"^(\d+)\.\s+(.*)", t)
        if is_bold_p(el) and m and int(m.group(1)) <= 30:
            n = int(m.group(1))
            if n in NETWORK_CHAPTER_OF:
                doc.chapter(NETWORK_CHAPTER_OF[n])
            doc.topic(m.group(2), reference=n in NETWORK_REFERENCE)
            continue
        if is_bold_p(el) and len(t) < 60:
            doc.add(f"<h4>{html.escape(t)}</h4>")
            continue
        if is_table(el):
            title = table_single_title(el)
            if title and re.search(r"\(L\d", title):
                el.find("tr").decompose()
                link = f" <a class='src' href='{NETWORKS_NPTEL}'>NPTEL course</a>"
                doc.add(f"<h4 class='lec'>{html.escape(title)}{link}</h4>")
        doc.add(el)


# --------------------------------------------------------------------------------------
# PDF guides: text, links and tables from PyMuPDF, headings by font size.
# --------------------------------------------------------------------------------------
def span_html(s, links):
    t = html.escape(ZW.sub("", s["text"]))
    if not t:
        return "", None
    f = s["font"]
    if "Bold" in f:
        t = f"<strong>{t}</strong>"
    if "Italic" in f or "Oblique" in f:
        t = f"<em>{t}</em>"
    r = pymupdf.Rect(s["bbox"])
    cx, cy = (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2
    for lr, uri in links:
        if lr.x0 - 1 <= cx <= lr.x1 + 1 and lr.y0 - 1 <= cy <= lr.y1 + 1:
            return t, uri
    return t, None


def line_html(spans, links):
    parts, cur_uri, buf = [], None, []
    real = [x for x in spans if x["text"].strip()]
    mx = max((x["size"] for x in real), default=0)
    base = next((x["origin"][1] for x in real if x["size"] >= mx - 0.01), None)

    def flush():
        if buf:
            inner = "".join(buf)
            parts.append(f'<a href="{html.escape(cur_uri)}">{inner}</a>' if cur_uri else inner)

    for s in spans:
        t, uri = span_html(s, links)
        if not t and not s["text"]:
            continue
        if t and base is not None and s["text"].strip() and s["size"] < 0.86 * mx:
            dy = s["origin"][1] - base
            if (s["flags"] & 1) or dy < -0.4:
                t = f"<sup>{t}</sup>"
            elif dy > 0.4:
                t = f"<sub>{t}</sub>"
        if uri != cur_uri:
            flush()
            buf, cur_uri = [], uri
        buf.append(t if t else html.escape(s["text"]))
    flush()
    out = "".join(parts)
    for tag in ("strong", "em", "sub", "sup"):
        out = out.replace(f"</{tag}><{tag}>", "")
    return out


def cell_html(page, rect, links):
    d = page.get_text("dict", clip=rect)
    lines = []
    for b in d["blocks"]:
        if b["type"] != 0:
            continue
        for l in b["lines"]:
            text = clean("".join(x["text"] for x in l["spans"]))
            if text:
                lines.append((round(l["bbox"][1]), l["bbox"][0], text, l["spans"]))
    lines.sort(key=lambda x: (x[0], x[1]))
    out = []
    for _, _, text, spans in lines:
        h = line_html(spans, links)
        out.append(("<br>" if BULLET.match(text) and out else "") + h)
    return clean(" ".join(out)).replace(" <br>", "<br>")


def table_html(tab, page, links):
    out = []
    for row in tab.rows:
        cells = []
        for c in row.cells:
            if c is None:
                continue
            cells.append(cell_html(page, pymupdf.Rect(c), links))
        if any(re.sub(r"<[^>]+>", "", c).strip() for c in cells):
            out.append(cells)
    return out


def rows_to_table(rows):
    if not rows:
        return ""
    head, body = rows[0], rows[1:]
    h = "".join(f"<th>{c}</th>" for c in head)
    b = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in body)
    return f"<table><thead><tr>{h}</tr></thead><tbody>{b}</tbody></table>"


BULLET = re.compile(r"^\s*(?:[•●▪◦■\-–]||)\s*")


def pdf_items(path, style_of, skip_line, first_page=0):
    """Yield ('h', level, text, page) | ('p', html) | ('li', html) | ('table', rows)."""
    doc = pymupdf.open(path)
    pending_table = None
    for pno in range(first_page, doc.page_count):
        page = doc[pno]
        links = [(pymupdf.Rect(l["from"]), l["uri"]) for l in page.get_links() if l.get("uri")]
        try:
            tabs = page.find_tables().tables
        except Exception:
            tabs = []
        tabs = [t for t in tabs if t.row_count >= 1 and t.col_count >= 2]
        trects = [pymupdf.Rect(t.bbox) for t in tabs]
        items = [(t.bbox[1], "table", table_html(t, page, links)) for t in tabs]
        items = [x for x in items if x[2]]
        for b in page.get_text("dict")["blocks"]:
            if b["type"] != 0:
                continue
            br = pymupdf.Rect(b["bbox"])
            if any((br & r).get_area() > 0.5 * max(br.get_area(), 1) for r in trects):
                continue
            lines = []
            for l in b["lines"]:
                spans = [s for s in l["spans"]]
                text = clean("".join(s["text"] for s in spans))
                if not text:
                    continue
                first = next(s for s in spans if s["text"].strip())
                if skip_line(text, first):
                    continue
                lines.append((l["bbox"], style_of(text, first), text, spans))
            if lines:
                items.append((b["bbox"][1], "block", lines))
        items.sort(key=lambda x: x[0])
        for _, kind, payload in items:
            if kind == "table":
                rows = payload
                strip = lambda r: [re.sub(r"<[^>]+>", "", c).strip().lower() for c in r]
                if pending_table is not None and rows and len(rows[0]) == len(pending_table[0]):
                    if strip(rows[0]) == strip(pending_table[0]):
                        rows = rows[1:]
                    pending_table.extend(rows)
                    continue
                if pending_table is not None:
                    yield ("table", pending_table)
                pending_table = rows
                continue
            if pending_table is not None:
                yield ("table", pending_table)
                pending_table = None
            # group consecutive lines with the same style; split paragraphs on gaps/bullets
            cur, cur_style, last_y, last_h = [], None, None, None
            for bbox, style, text, spans in payload:
                h = bbox[3] - bbox[1]
                gap = (bbox[1] - last_y) if last_y is not None else 0
                newpara = (style != cur_style or BULLET.match(text) or (last_h and gap > 1.7 * last_h))
                if newpara and cur:
                    yield from emit(cur, cur_style, pno, links)
                    cur = []
                cur.append((text, spans))
                cur_style, last_y, last_h = style, bbox[3], h
            if cur:
                yield from emit(cur, cur_style, pno, links)
    if pending_table is not None:
        yield ("table", pending_table)


def emit(lines, style, pno, links):
    if style and style[0] == "h":
        yield ("h", int(style[1]), clean(" ".join(t for t, _ in lines)), pno)
        return
    htmls = [line_html(spans, links) for _, spans in lines]
    joined = clean(" ".join(htmls))
    if BULLET.match(lines[0][0]):
        yield ("li", BULLET.sub("", joined, count=1))
    else:
        yield ("p", joined)


def pdf_into_doc(items, doc, on_heading):
    """Feed PDF items into a Doc. on_heading(level, text) handles structure."""
    ul = []

    def flush_ul():
        if ul:
            doc.add("<ul>" + "".join(f"<li>{x}</li>" for x in ul) + "</ul>")
            ul.clear()

    for it in items:
        if it[0] != "li":
            flush_ul()
        if it[0] == "h":
            on_heading(it[1], it[2])
        elif it[0] == "li":
            ul.append(it[1])
        elif it[0] == "p":
            if it[1]:
                doc.add(f"<p>{it[1]}</p>")
        elif it[0] == "table":
            doc.add(rows_to_table(it[1]))
    flush_ul()


FOOTER = re.compile(r"(Progress Report\s*\|\s*Page\s*\d+|^Page\s*\d+$)")


def build_edc(path, doc):
    def style(text, s):
        bold = "Bold" in s["font"]
        if bold and s["size"] >= 15.5:
            return "h1"
        if bold and s["size"] >= 13.5:
            return "h2"
        if bold and s["size"] >= 11.5 and len(text) < 70 and not text.endswith("."):
            return "h4"
        return "body"

    def skip(text, s):
        return bool(FOOTER.search(text)) or text in ("TA-ship Progress Report | GATE EC",)

    state = {"skip": False, "started": False}
    d = pymupdf.open(path)
    # credits from the Team & Progress table on page 1
    for t in d[0].find_tables().tables:
        for row in t.extract():
            if row and len(row) >= 2 and row[1] and row[0] and "TA" in row[0]:
                doc.credits.append(f"{clean(row[0])}: {clean(row[1])}")

    def on_h(level, text):
        if level == 1 and text.upper().startswith("PART"):
            state["started"] = True
            state["skip"] = False
            doc.chapter(re.sub(r"^PART\s*\d+\s*[—\-–:]\s*", "", text, flags=re.I))
        elif level == 1 and state["started"]:
            state["skip"] = False
            doc.chapter(text)
        elif level == 2 and state["started"]:
            if "checklist" in text.lower():
                state["skip"] = True
                return
            state["skip"] = False
            doc.topic(re.sub(r"^\d+\.\d+\s*", "", text))
        elif state["started"] and not state["skip"]:
            doc.add(f"<h4>{html.escape(text)}</h4>")

    def gen():
        for it in pdf_items(path, style, skip, first_page=3):
            if it[0] == "h":
                yield it
            elif state["started"] and not state["skip"]:
                yield it

    pdf_into_doc(gen(), doc, on_h)


def build_comm(path, doc):
    def style(text, s):
        bold = "Bold" in s["font"]
        if bold and s["size"] >= 15.5:
            return "h1"
        if bold and s["size"] >= 13.5:
            return "h2"
        if s["size"] >= 11.5 and text.startswith("Topic:"):
            return "h3"
        if s["size"] >= 11.5 and "Aptos" in s["font"] and len(text) < 40:
            return "h4"
        return "body"

    def skip(text, s):
        return bool(FOOTER.search(text))

    state = {"week": None, "stream": None, "streams": {}, "started": False}
    d = pymupdf.open(path)
    tabs = d[0].find_tables().tables
    for t in tabs:
        rows = t.extract()
        if rows and rows[0] and clean(rows[0][0] or "") == "Week":
            doc.intro.append("<h4>Week-by-week coverage</h4>" +
                             rows_to_table([[html.escape(clean(c or "")) for c in r] for r in rows]))
        elif rows:
            for r in rows:
                if len(r) >= 2 and r[0] and r[1]:
                    doc.credits.append(f"{clean(r[0])}: {clean(r[1])}")

    # collect topics per stream, then emit grouped by stream
    buckets = {}

    class Collector:
        def __init__(self):
            self.cur = None

        def add(self, frag):
            if self.cur is not None:
                self.cur["html"].append(str(frag))

    col = Collector()

    def on_h(level, text):
        m = re.match(r"Week[\s\-]*(\d+)", text)
        if level == 1 and m:
            state["week"] = int(m.group(1))
            state["started"] = True
        elif level == 2 and state["started"]:
            state["stream"] = re.sub(r"^\d+\.\d+\s*", "", text)
        elif level == 3 and state["started"]:
            title = re.sub(r"^Topic:\s*", "", text)
            t = dict(title=title, html=[], meta=dict(week=state["week"]))
            buckets.setdefault(state["stream"] or "Topics", []).append(t)
            col.cur = t
        elif level == 4 and state["started"]:
            col.add(f"<h4>{html.escape(text)}</h4>")
        elif level == 1 and not state["started"]:
            pass

    shim = type("Shim", (), {"add": lambda self, f: col.add(f) if state["started"] else None})()
    pdf_into_doc(pdf_items(path, style, skip, first_page=1), shim, on_h)
    for stream, topics in buckets.items():
        doc.chapter(stream)
        for t in topics:
            doc.topic(t["title"], **t["meta"])
            doc.add(comm_table(t["html"]))


COMM_DESC = re.compile(r"^(read|chapters?|content|lectures?|covers|link|provides|focus|explains|this|it |useful|sections?|"
                       r"pages?|topics?|week|includes|discusses|introduces|describes|gives|explores|study|derivation|"
                       r"mathematical|foundational|emphasis|also|good|ideal|best|helps|start)", re.I)


def comm_table(frags):
    """Turn 'Reference Books / Videos / Lecture Notes' paragraphs into one resource table."""
    rows, kind, cur = [], "Resource", None
    for f in frags:
        el = BeautifulSoup(f, "html.parser").find()
        if el is None:
            continue
        t = clean(el.get_text(" ", strip=True))
        if el.name == "h4":
            kind, cur = t, None
            continue
        inner = el.decode_contents() if el.name == "p" else str(el)
        numbered = re.match(r"^\d+\.\s", t)
        title_like = len(t) < 140 and not t.endswith(".") and not COMM_DESC.match(t)
        if cur is not None and not cur["desc"] and not numbered and title_like and len(re.sub(r"<[^>]+>", "", cur["title"])) < 40:
            cur["title"] += " — " + inner
            continue
        if cur is None or numbered or title_like:
            cur = dict(kind=kind, title=re.sub(r"^\s*\d+\.\s*", "", inner), desc=[])
            rows.append(cur)
        else:
            cur["desc"].append(inner)
    if not rows:
        return "".join(frags)
    body = "".join(f"<tr><td>{html.escape(r['kind'])}</td><td>{r['title']}</td><td>{' '.join(r['desc'])}</td></tr>" for r in rows)
    return ("<table><thead><tr><th>Resource type</th><th>Resource</th><th>What it focuses on</th></tr></thead>"
            f"<tbody>{body}</tbody></table>")


def build_aptitude(path, doc):
    def style(text, s):
        bold = "Bold" in s["font"]
        if bold and s["size"] >= 15.5:
            return "h1"
        if bold and s["size"] >= 13.5:
            return "h2"
        if bold and s["size"] >= 11.8 and re.match(r"^\d+\.\d+\s", text):
            return "h4"
        return "body"

    def skip(text, s):
        return bool(FOOTER.search(text)) or (s["size"] <= 7.5 and text.isdigit())

    d = pymupdf.open(path)
    for pno in range(0, 3):
        for t in d[pno].find_tables().tables:
            rows = t.extract()
            if rows and rows[0] and clean(rows[0][0] or "") == "Part":
                for r in rows[1:]:
                    if r and len(r) >= 3 and r[2]:
                        doc.credits.append(f"Part {clean(r[0])} ({clean(r[1])}): {clean(r[2])}")

    state = {"started": False}
    doc.drop_chapter_intro = True

    def on_h(level, text):
        if level == 1:
            m = re.match(r"Part\s+([A-E])\s*:\s*(.*)", text)
            if m:
                state["started"] = True
                doc.chapter(m.group(2), part=m.group(1))
        elif level == 2 and state["started"]:
            m = re.match(r"Week\s*(\d+)\s*:\s*(.*)", text)
            if m:
                doc.topic(m.group(2), week=int(m.group(1)))
            else:  # continuation of a wrapped heading
                if doc.chapters and doc.chapters[-1]["topics"] and not doc.chapters[-1]["topics"][-1]["html"]:
                    doc.chapters[-1]["topics"][-1]["title"] += " " + text
        elif level == 4 and state["started"]:
            head = re.sub(r"^\d+\.\d+\s*", "", text)
            doc.add("<h4>" + html.escape(head) + "</h4>")

    def gen():
        for it in pdf_items(path, style, skip, first_page=4):
            if it[0] == "h" or state["started"]:
                yield it

    pdf_into_doc(gen(), doc, on_h)


# --------------------------------------------------------------------------------------
# Post-processing: tidy HTML, link every resource, collect the resource directory.
# --------------------------------------------------------------------------------------
URL_RE = re.compile(r"(?<![\w/@])((?:https?://|www\.)[^\s<>()\"']+|"
                    r"(?:nptel\.ac\.in|onlinecourses\.nptel\.ac\.in|ocw\.mit\.edu|youtube\.com|youtu\.be|"
                    r"archive\.nptel\.ac\.in|ee\.iitm\.ac\.in|swayam\.gov\.in|examside\.com)/[^\s<>()\"']*)")

TYPE_RULES = [
    ("practice", r"practice|pyq|problem|exercise|tutorial|question|quiz|assignment|mock|worksheet"),
    ("nptel", r"nptel|swayam"),
    ("video", r"video|youtube|playlist|lecture series|3blue1brown|khan"),
    ("book", r"book|textbook|reading|handbook|chapter|grewal|kreyszig|ncert"),
    ("notes", r"notes|slides|ocw|open source|course|website|article|reading|pdf|lecture"),
]


def classify(type_text, url):
    host = urlparse(url).netloc.lower() if url else ""
    for name, rx in TYPE_RULES:
        if type_text and re.search(rx, type_text, re.I):
            return name
    if "nptel" in host or "swayam" in host:
        return "nptel"
    if "youtube" in host or "youtu.be" in host:
        return "video"
    if "examside" in host:
        return "practice"
    if "ocw.mit.edu" in host or host.endswith(".edu") or host.endswith(".ac.in"):
        return "notes"
    return "link" if url else "book"


def search_url(kind, q):
    q = clean(q)[:140]
    if kind in ("video",):
        return "https://www.youtube.com/results?search_query=" + quote_plus(q)
    if kind == "nptel":
        return "https://www.google.com/search?q=" + quote_plus("NPTEL " + q)
    return "https://www.google.com/search?q=" + quote_plus(q)


def linkify(soup, root):
    for node in list(root.find_all(string=True)):
        if node.find_parent("a") or node.find_parent(["script", "style", "math"]):
            continue
        s = str(node)
        if not URL_RE.search(s):
            continue
        frag, last = [], 0
        for m in URL_RE.finditer(s):
            url = m.group(1).rstrip(".,;:")
            frag.append(html.escape(s[last:m.start(1)]))
            href = url if url.startswith("http") else "https://" + url
            frag.append(f'<a href="{html.escape(href)}">{html.escape(url)}</a>')
            last = m.start(1) + len(url)
        frag.append(html.escape(s[last:]))
        new = BeautifulSoup("".join(frag), "html.parser")
        node.replace_with(new)


HEADER_WORDS = re.compile(r"^(?:resource type|resource|source|type|what it focuses|covers|why|topics covered|"
                          r"remarks|week|part|title|topic|lec\.|subject|section)(?=\W|$)", re.I)
GENERIC_NAME = re.compile(r"^(link:?|video|videos|link: video|here|playlist|notes|pdf|lecture notes|course page|"
                          r"stanford notes|nptel|syllabus|slides|youtube|website|open|click here)$", re.I)


NOTATION_SUB = re.compile(r"(?<![\w/.@#=-])([A-Za-zα-ωΑ-Ω]{1,3})_(\{[^}]{1,12}\}|[A-Za-z0-9]{1,5})(?![\w/])")
NOTATION_SUP = re.compile(r"(?<![\w/.@#=])([A-Za-z0-9)α-ω]{1,3})\^(\{[^}]{1,12}\}|[-−+]?[A-Za-z0-9]{1,4})(?![\w/])")


def notation(soup, root):
    """Turn plain-text notation like V_a, E_F, x^2, s^{-1} into real subscripts and superscripts."""
    for node in list(root.find_all(string=True)):
        if node.find_parent(["a", "code", "math", "script", "style"]):
            continue
        s = str(node)
        if ("_" not in s and "^" not in s) or "http" in s or "www." in s:
            continue
        t = html.escape(s)
        t = NOTATION_SUB.sub(lambda m: f"{m.group(1)}<sub>{m.group(2).strip('{}')}</sub>", t)
        t = NOTATION_SUP.sub(lambda m: f"{m.group(1)}<sup>{m.group(2).strip('{}')}</sup>", t)
        if t != html.escape(s):
            node.replace_with(BeautifulSoup(t, "html.parser"))


def norm_key(t):
    return re.sub(r"[^a-z0-9]+", " ", t.lower()).strip()[:100]


def resolve_link(sid, title, kind, ctx):
    """Find something to click for a resource the guide named without a link.
    Returns (style, url, label) or None. style: direct | course | book | search."""
    fix = ctx["fixes"].get((sid, norm_key(title)))
    if fix:
        return ("direct", fix, None)
    if sid == "networks":
        return ("course", NETWORKS_NPTEL, "NPTEL course")
    for rx, url in R.COURSES:
        if re.search(rx, title):
            return ("course", url, "NPTEL course")
    o = R.ocw_url(title)
    if o:
        return ("course", o, "MIT OCW course")
    for rx, url in R.FREE_BOOKS:
        if re.search(rx, title, re.I):
            return ("course", url, "Free textbook")
    for rx, q in R.BOOKS:
        if re.search(rx, title, re.I):
            return ("book", R.GOOGLE_BOOKS + quote_plus(q), "Find book")
    if R.INSTRUCTION.match(title) or len(title) < 15 or len(title.split()) < 3:
        return None
    if kind in ("video", "nptel", "notes", "link"):
        return ("search", search_url(kind, re.sub(r"\s*\(.*?\)\s*", " ", title)), "Search")
    return None


def process_topic(sid, tid, frags, resources, ctx=None):
    ctx = ctx or {"fixes": {}, "missing": [], "topic": ""}
    soup = BeautifulSoup("<div>" + "".join(frags) + "</div>", "lxml")
    root = soup.div
    for tag in root.find_all(["colgroup", "col"]):
        tag.decompose()
    for tag in root.find_all(True):
        for attr in ("style", "width", "class") if tag.name != "a" else ("style",):
            if attr == "class" and tag.get("class") and tag.name in ("p", "h3", "h4"):
                continue
            tag.attrs.pop(attr, None)
        if tag.name in ("u", "span", "mark", "font") and not tag.find_parent("math"):
            tag.unwrap()
    for tag in root.find_all(["p", "h3", "h4", "li"]):
        if not tag.get_text(strip=True) and not tag.find(["img", "math", "a"]):
            tag.decompose()
    for s in root.find_all(string=True):
        if ZW.search(s):
            s.replace_with(ZW.sub("", s))
    linkify(soup, root)
    notation(soup, root)
    # merge a following "Link: ..." paragraph into the paragraph before it
    for p in root.find_all("p"):
        if re.match(r"^link\s*:", txt(p), re.I) and len(txt(p)) < 60 and p.find("a"):
            prev = p.find_previous_sibling()
            if prev is not None and prev.name == "p":
                prev.append(" ")
                for c in list(p.contents):
                    prev.append(c)
                p.decompose()
    # merge adjacent anchors that point to the same address (wrapped lines in PDFs)
    for a in root.find_all("a", href=True):
        sib = a.next_sibling
        while sib is not None and isinstance(sib, NavigableString) and not sib.strip():
            sib = sib.next_sibling
        if isinstance(sib, Tag) and sib.name == "a" and sib.get("href") == a["href"]:
            a.append(" ")
            for c in list(sib.contents):
                a.append(c)
            sib.decompose()

    # tables: header row, type badges, fallback search links, wrapper
    for table in root.find_all("table"):
        rows = table.find_all("tr")
        if not rows:
            continue
        first = rows[0]
        firsttxt = [txt(c) for c in first.find_all(["td", "th"])]
        is_header = first.find("th") is not None or (firsttxt and HEADER_WORDS.match(firsttxt[0] or ""))
        if is_header:
            for c in first.find_all("td"):
                c.name = "th"
            if not table.find("thead"):
                thead = soup.new_tag("thead")
                first.extract()
                thead.append(first)
                table.insert(0, thead)
        headers = [h.lower() for h in firsttxt] if is_header else []
        type_col = 0 if headers and re.match(r"resource type|type", headers[0]) else None
        res_col = None
        for k, h in enumerate(headers):
            if re.match(r"^(resource|source|book|lecture|title)$|^resource$", h):
                res_col = k
                break
        if res_col is None and headers and re.match(r"resource type", headers[0]) and len(headers) > 1:
            res_col = 1
        if res_col is None and headers and re.match(r"source", headers[0]):
            res_col = 0
        focus_col = len(headers) - 1 if headers else None
        table["class"] = ["res" if res_col is not None else "plain"]
        body_rows = table.find("tbody").find_all("tr") if table.find("tbody") else rows[1:] if is_header else rows
        for tr in body_rows:
            cells = tr.find_all(["td", "th"], recursive=False)
            if not cells:
                continue
            type_text = txt(cells[type_col]) if type_col is not None and type_col < len(cells) else ""
            a = tr.find("a", href=True)
            url = a["href"] if a else None
            title_cell = cells[res_col] if res_col is not None and res_col < len(cells) else cells[0]
            tc = BeautifulSoup(str(title_cell), "lxml")
            for x in tc.select("a.chip, a.find"):
                x.decompose()
            title = txt(tc)
            kind = classify(type_text or title, url)
            if type_col is not None and type_col < len(cells) and type_text:
                cells[type_col].clear()
                badge = soup.new_tag("span", attrs={"class": f"badge b-{kind}"})
                badge.string = type_text[:40]
                cells[type_col].append(badge)
            if res_col is None:
                continue
            note = txt(cells[focus_col]) if focus_col is not None and focus_col < len(cells) and focus_col != res_col else ""
            if not url and title:
                found = resolve_link(sid, title, kind, ctx)
                if found:
                    style, link, label = found
                    if style == "direct":
                        url = link
                        a_new = soup.new_tag("a", attrs={"href": link})
                        for c in list(title_cell.contents):
                            a_new.append(c.extract())
                        title_cell.append(a_new)
                    else:
                        cls = {"course": "chip", "book": "find book", "search": "find"}[style]
                        el = soup.new_tag("a", attrs={"href": link, "class": cls})
                        el.string = label
                        title_cell.append(" ")
                        title_cell.append(el)
                        if style == "course":
                            resources.append(dict(s=sid, t=tid, k="nptel" if "nptel" in link else "notes",
                                                  n=title[:200], d=note[:240], u=link))
                if (not found or found[0] == "search") and kind in ("video", "nptel", "notes", "link") \
                        and not R.INSTRUCTION.match(title) and len(title.split()) >= 3:
                    ctx["missing"].append((sid, ctx.get("topic", tid), title, kind))
            if title and url:
                name = re.sub(r"\s*\b(Link|Course page|Syllabus)\s*:?\s*$", "", title).strip()
                resources.append(dict(s=sid, t=tid, k=kind, n=name[:200], d=note[:240], u=url))
        wrap = soup.new_tag("div", attrs={"class": "table-wrap"})
        table.wrap(wrap)

    # links outside resource tables -> directory entries
    for a in root.find_all("a", href=True):
        if a.find_parent("table", class_="res") or "find" in (a.get("class") or []):
            continue
        href = a["href"]
        if not href.startswith("http"):
            continue
        ctx_el = a.find_parent(["li", "p", "td", "h4"]) or a
        ctx = txt(ctx_el)
        anchor = txt(a)
        if re.match(r"^(answer|ans\b)", ctx, re.I) or "open the full question" in anchor.lower():
            continue
        name = ctx if 12 <= len(ctx) <= 200 else anchor
        name = re.sub(r"\s*\b(Link|Video|Course page|Syllabus)\s*:?\s*(Video)?\s*$", "", name).strip()
        if len(name) < 25 or GENERIC_NAME.match(name):
            prev = ctx_el.find_previous_sibling(["p", "h4", "li"])
            if prev is not None:
                name = (txt(prev)[:150] + " — " + (anchor or name)).strip(" —")
        if len(name) < 6:
            continue
        resources.append(dict(s=sid, t=tid, k=classify(anchor + " " + ctx[:80], href), n=name[:200], d="", u=href))

    for a in root.find_all("a", href=True):
        if a["href"].startswith("http"):
            a["target"] = "_blank"
            a["rel"] = "noopener"
    out = "".join(str(c) for c in root.children)
    words = len(root.get_text(" ", strip=True).split())
    return out, words


HOST_LABEL = {"ocw.mit.edu": "MIT OCW", "youtube.com": "YouTube", "youtu.be": "YouTube", "nptel.ac.in": "NPTEL",
              "archive.nptel.ac.in": "NPTEL", "onlinecourses.nptel.ac.in": "NPTEL", "tutorial.math.lamar.edu":
              "Paul's Online Notes", "en.wikipedia.org": "Wikipedia", "gateoverflow.in": "GATE Overflow",
              "questions.examside.com": "ExamSIDE", "indiabix.com": "IndiaBIX"}


def pretty_name(name, url):
    host = re.sub(r"^www\.", "", urlparse(url).netloc.lower())
    label = HOST_LABEL.get(host, host)
    if re.match(r"^(https?://|www\.)", name) or GENERIC_NAME.match(name):
        segs = [x for x in urlparse(url).path.split("/") if x and not re.fullmatch(r"(courses|pages|index\.html?|"
                                                                                   r"watch|playlist|classes)", x)]
        tail = re.sub(r"\.(html?|aspx|php|pdf)$", "", segs[-1] if segs else "")
        tail = re.sub(r"[-_]+", " ", tail).strip()
        return f"{label} — {tail}" if tail and len(tail) > 3 else label
    parts = [x.strip() for x in name.split(" — ")]
    if len(parts) == 2 and parts[0].lower() == parts[1].lower():
        return parts[0]
    return name


def dedupe(resources):
    """One entry per (subject, address); remember every topic that uses it."""
    by, out = {}, []
    for r in resources:
        key = (r["s"], r["u"].rstrip("/"))
        if key in by:
            e = by[key]
            if r["t"] not in e["t"]:
                e["t"].append(r["t"])
            if len(r["n"]) > len(e["n"]) and len(r["n"]) <= 160:
                e["n"] = r["n"]
            if not e["d"] and r["d"]:
                e["d"] = r["d"]
            continue
        e = dict(r)
        e["n"] = pretty_name(e["n"], e["u"])
        e["t"] = [r["t"]]
        by[key] = e
        out.append(e)
    return out


def estimate_hours(subject, topics):
    """Share subject hours across topics by sqrt(content length); reference topics get 0."""
    weights = []
    for t in topics:
        if t["meta"].get("reference"):
            weights.append(0)
        elif t["meta"].get("optional"):
            weights.append(0.35 * math.sqrt(t["words"] + 250))
        else:
            weights.append(math.sqrt(t["words"] + 250))
    tot = sum(weights) or 1
    for t, w in zip(topics, weights):
        h = subject["hours"] * w / tot
        t["hours"] = 0 if w == 0 else max(0.5, round(h * 2) / 2)


REFERENCE_TITLE = re.compile(r"reference textbooks|further reading|video index|other resources|"
                             r"before you start|course video|full lecture index|book mapping", re.I)


LINKS_CSV = "links-to-add.csv"


def read_link_fixes(src):
    """Rows of links-to-add.csv where a TA filled in the url column."""
    fixes, kept = {}, []
    f = src / LINKS_CSV
    if f.exists():
        with open(f, newline="", encoding="utf-8-sig") as fh:
            for row in csv.DictReader(fh):
                url = (row.get("url") or "").strip()
                sid = SUBJECT_ID_BY_NAME.get((row.get("subject") or "").strip(), (row.get("subject") or "").strip())
                if url.startswith("http"):
                    fixes[(sid, norm_key(row.get("resource") or ""))] = url
                    kept.append(row)
    return fixes, kept


def write_link_todo(src, kept, missing):
    names = {x["id"]: x["name"] for x in SUBJECTS}
    seen, rows = set(), []
    for row in kept:
        seen.add((row.get("subject"), norm_key(row.get("resource") or "")))
        rows.append(row)
    for sid, topic, title, kind in missing:
        key = (names.get(sid, sid), norm_key(title))
        if key in seen:
            continue
        seen.add(key)
        rows.append({"subject": names.get(sid, sid), "topic": topic, "type": kind, "resource": title, "url": ""})
    with open(src / LINKS_CSV, "w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=["subject", "topic", "type", "resource", "url"])
        w.writeheader()
        for r in rows:
            w.writerow({k: r.get(k, "") for k in ["subject", "topic", "type", "resource", "url"]})
    return len([r for r in rows if not r.get("url")])


STATIC_HEAD = """<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{title}</title>
<meta name="description" content="{desc}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website"><meta property="og:site_name" content="GATE EC Hub">
<meta property="og:title" content="{title}"><meta property="og:description" content="{desc}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{base}assets/img/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="../../assets/img/icon-192.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+Math&display=swap">
<link rel="stylesheet" href="../../assets/css/style.css">
</head><body class="static">
<div class="wall" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
<header class="topbar"><nav class="nav glass" aria-label="Main">
<a class="brand" href="../../index.html#home"><span class="logo">G</span><span class="brand-name">GATE EC Hub</span></a>
<div class="static-links">{links}</div></nav></header>
<main><div class="pane">
"""
STATIC_FOOT = """</div></main>
<footer class="foot"><div class="glass foot-in"><p><strong>GATE EC Hub</strong>: free, TA-curated GATE EC resources with a
personalised study planner. Every link goes to the original source.</p>
<p class="muted">Not an official GATE website.</p></div></footer>
</body></html>
"""


def write_static(site, manifest, contents, base):
    """One plain HTML page per topic (for search engines and sharing) plus a sitemap."""
    root = site / "topics"
    if root.exists():
        shutil.rmtree(root)
    urls = [base]
    esc = html.escape
    for s in manifest:
        d = root / s["id"]
        d.mkdir(parents=True, exist_ok=True)
        flat = [(ch["title"], t) for ch in s["chapters"] for t in ch["topics"]]
        items = "".join(
            f"<div class='chapter-card glass'><h3>{esc(ch['title'])}</h3>" +
            "".join(f"<a class='topic-row' href='{t['id']}.html'>{esc(t['title'])}</a>" for t in ch["topics"]) + "</div>"
            for ch in s["chapters"])
        desc = (f"Free GATE EC {s['name']} resources, topic by topic: NPTEL lectures, textbook chapters, notes and "
                f"practice sets curated by TAs, about {s['marks']} marks in GATE.")
        url = f"{base}topics/{s['id']}/index.html"
        urls.append(url)
        (d / "index.html").write_text(
            STATIC_HEAD.format(title=esc(f"{s['name']} for GATE EC · GATE EC Hub"), desc=esc(desc), url=url, base=base,
                               links=f"<a class='btn small primary' href='../../index.html#s-{s['id']}'>Open in the app</a>") +
            f"<section class='head-card glass'><div class='crumbs'><a href='../../index.html#subjects'>Subjects</a>"
            f"<span>›</span><span>{esc(s['name'])}</span></div><h1>{esc(s['name'])}</h1>"
            f"<p class='muted' style='margin:10px 0 0'>{esc(desc)}</p></section>{items}" + STATIC_FOOT, encoding="utf-8")
        for i, (chtitle, t) in enumerate(flat):
            body = contents[s["id"]].get(t["id"], "")
            title = f"{t['title']} · {s['name']} · GATE EC Hub"
            desc = (f"{t['title']} ({s['name']}) for GATE EC: the best NPTEL lectures, textbook sections, notes and "
                    f"practice, picked by TAs, with direct links.")
            url = f"{base}topics/{s['id']}/{t['id']}.html"
            urls.append(url)
            prev = flat[i - 1][1] if i > 0 else None
            nxt_t = flat[i + 1][1] if i + 1 < len(flat) else None
            pager = ("<nav class='pager'>" +
                     (f"<a class='glass' href='{prev['id']}.html'><small>Previous</small>{esc(prev['title'])}</a>" if prev else "<span></span>") +
                     (f"<a class='glass next' href='{nxt_t['id']}.html'><small>Next</small>{esc(nxt_t['title'])}</a>" if nxt_t else "<span></span>") +
                     "</nav>")
            chips = (f"<span class='chip'>about {t['hours']} h</span>" if t.get("hours") else "") + \
                    (f"<a class='chip' href='{esc(t['pq'])}' target='_blank' rel='noopener'>Past GATE questions ↗</a>" if t.get("pq") else "")
            (d / f"{t['id']}.html").write_text(
                STATIC_HEAD.format(title=esc(title), desc=esc(desc), url=url, base=base,
                                   links=f"<a class='btn small' href='index.html'>All {esc(s['short'])} topics</a>"
                                         f"<a class='btn small primary' href='../../index.html#t-{s['id']}--{t['id']}'>Open in the app</a>") +
                f"<section class='head-card glass'><div class='crumbs'><a href='../../index.html#subjects'>Subjects</a><span>›</span>"
                f"<a href='index.html'>{esc(s['name'])}</a><span>›</span><span>{esc(chtitle)}</span></div>"
                f"<h1>{esc(t['title'])}</h1><div class='tagline'>{chips}</div></section>"
                f"<article class='prose glass'>{body}</article>{pager}" + STATIC_FOOT, encoding="utf-8")
    from datetime import date
    today = date.today().isoformat()
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    sm += [f"<url><loc>{esc(u)}</loc><lastmod>{today}</lastmod></url>" for u in urls]
    sm.append("</urlset>")
    (site / "sitemap.xml").write_text("\n".join(sm) + "\n", encoding="utf-8")
    return len(urls)


def build(src, site, skip_pdf=False):
    data = site / "assets" / "data"
    data.mkdir(parents=True, exist_ok=True)
    (site / "guides").mkdir(parents=True, exist_ok=True)
    manifest, all_resources, all_content = [], [], {}
    fixes, kept = read_link_fixes(src)
    missing = []
    builders = dict(analog=build_analog, digital=build_digital, control=build_control, emft=build_emft,
                    signals=build_signals, maths=build_maths, networks=build_networks)
    for subj in SUBJECTS:
        path = src / subj["file"]
        if not path.exists():
            print("missing", path, file=sys.stderr)
            continue
        doc = Doc(subj["id"])
        if path.suffix.lower() == ".docx":
            builders.get(subj["id"], build_generic)(docx_blocks(path), doc)
        else:
            dict(edc=build_edc, comm=build_comm, aptitude=build_aptitude)[subj["id"]](str(path), doc)
        apply_merge(doc, R.MERGE.get(subj["id"], []))
        doc.finish()
        content, resources, flat = {}, [], []
        for ch in doc.chapters:
            for t in ch["topics"]:
                if REFERENCE_TITLE.search(t["title"]):
                    t["meta"]["reference"] = True
                if re.search(r"optional", t["title"], re.I) or re.search(r"not in the syllabus", ch["title"], re.I):
                    t["meta"]["optional"] = True
                ctx = {"fixes": fixes, "missing": missing, "topic": t["title"]}
                body, words = process_topic(subj["id"], t["id"], t["html"], resources, ctx)
                content[t["id"]] = body
                t["words"] = words
                flat.append(t)
        estimate_hours(subj, flat)
        intro_html, _ = process_topic(subj["id"], "_intro", doc.intro, []) if doc.intro else ("", 0)
        resources = dedupe(resources)
        all_resources.extend(resources)
        counts = {}
        for r in resources:
            counts[r["k"]] = counts.get(r["k"], 0) + 1
        # downloadable copy of the guide
        guide_name = f"{subj['id']}.pdf"
        if skip_pdf and (site / "guides" / guide_name).exists():
            pass
        elif path.suffix.lower() == ".pdf":
            shutil.copy(path, site / "guides" / guide_name)
        else:
            with tempfile.TemporaryDirectory() as td:
                r = subprocess.run(["soffice", "--headless", "--convert-to", "pdf", "--outdir", td, str(path)],
                                   capture_output=True, text=True)
                produced = list(Path(td).glob("*.pdf"))
                if produced:
                    shutil.copy(produced[0], site / "guides" / guide_name)
                else:
                    shutil.copy(path, site / "guides" / f"{subj['id']}.docx")
                    guide_name = f"{subj['id']}.docx"
        manifest.append(dict(
            id=subj["id"], name=subj["name"], short=subj["short"], glyph=subj["glyph"], stream=subj["stream"],
            marks=subj["marks"], hours=subj["hours"], guide="guides/" + guide_name,
            pqs=R.EXAMSIDE + R.PYQ_SUBJECT.get(subj["id"], ""),
            credits=doc.credits, intro=intro_html, links=counts,
            chapters=[dict(title=ch["title"], topics=[
                dict(id=t["id"], title=t["title"], hours=t["hours"], pq=R.pyq_url(subj["id"], ch["title"], t["title"]),
                     **({"week": t["meta"]["week"]} if t["meta"].get("week") else {}),
                     **({"ref": 1} if t["meta"].get("reference") else {}),
                     **({"opt": 1} if t["meta"].get("optional") else {}))
                for t in ch["topics"]]) for ch in doc.chapters],
        ))
        js = "window.GATE_CONTENT=window.GATE_CONTENT||{};window.GATE_CONTENT[%s]=%s;\n" % (
            json.dumps(subj["id"]), json.dumps(content, ensure_ascii=False, separators=(",", ":")))
        (data / f"content-{subj['id']}.js").write_text(js, encoding="utf-8")
        all_content[subj["id"]] = content
        n_topics = sum(len(ch["topics"]) for ch in doc.chapters)
        print(f"{subj['id']:9s} chapters={len(doc.chapters):2d} topics={n_topics:3d} resources={len(resources):4d} "
              f"links={sum(1 for r in resources if r['u'])} credits={len(doc.credits)}")
    (data / "manifest.js").write_text(
        "window.GATE_MANIFEST=" + json.dumps(manifest, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8")
    (data / "resources.js").write_text(
        "window.GATE_RESOURCES=" + json.dumps(all_resources, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8")
    print("total resources", len(all_resources), "with direct links", sum(1 for r in all_resources if r["u"]))
    todo = write_link_todo(src, kept, missing)
    print(f"{LINKS_CSV}: {len(kept)} links filled in by TAs, {todo} still to find")
    n = write_static(site, manifest, all_content, SITE_URL)
    print("static pages + sitemap:", n, "urls")


SUBJECT_ID_BY_NAME.update({x["name"]: x["id"] for x in SUBJECTS})


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="guides-src", help="folder with the Theory_*.docx/.pdf guides")
    ap.add_argument("--site", default="site", help="website folder to write into")
    ap.add_argument("--skip-pdf", action="store_true", help="keep existing guide PDFs (faster local rebuilds)")
    a = ap.parse_args()
    build(Path(a.src), Path(a.site), skip_pdf=a.skip_pdf)
