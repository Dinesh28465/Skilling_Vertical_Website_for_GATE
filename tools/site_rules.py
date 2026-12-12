"""
Rules the content builder uses. Edit freely: everything here is plain data.

  COURSES       NPTEL courses that the guides mention by name without a link (checked course pages)
  BOOKS         textbooks: a resource that names one gets a "Find book" link (Google Books search)
  PYQ           which ExamSIDE past-question chapter fits each topic
  MERGE         topics to combine into one page (used to group Signals' many short sections)
"""
import re

NPTEL = "https://nptel.ac.in/courses/"

# (pattern found in the resource text, course page). First match wins, so specific patterns come first.
COURSES = [
    (r"Principles of Signals and Systems", NPTEL + "108104100"),          # Prof. Aditya K. Jagannatham, IIT Kanpur
    (r"Venkatesh", NPTEL + "117104074"),                                  # Signals and Systems, IIT Kanpur
    (r"Ranjan Bose", NPTEL + "108102117"),                                # Information Theory, Coding and Cryptography, IIT Delhi
    (r"Goutam Das", NPTEL + "117105143"),                                 # Analog Communication, IIT Kharagpur
    (r"Discrete[- ]Time Signal Processing.*Chakraborty|Chakraborty", NPTEL + "117105134"),
    (r"Dutta Roy", NPTEL + "117102060"),                                  # Digital Signal Processing, IIT Delhi
    (r"Shankar Ram", NPTEL + "107106081"),                                # Control Systems, IIT Madras
    (r"Switching Circuits and Logic Design", NPTEL + "106105185"),        # Prof. Indranil Sengupta
    (r"Physical Design with Timing Analysis|Bishnu Prasad Das", NPTEL + "108107380"),
    (r"VLSI Physical Design", NPTEL + "106105161"),                       # Prof. Indranil Sengupta
    (r"Goutam Saha", NPTEL + "108105132"),                                # Digital Electronic Circuits, IIT Kharagpur
    (r"Tapas Kumar Bhattacharya", NPTEL + "108105159"),                   # Network Analysis, IIT Kharagpur
    (r"Karmalkar", NPTEL + "117106091"),                                  # Solid State Devices, IIT Madras
    (r"Santanu Chattopadhyay", NPTEL + "108105113"),                      # Digital Circuits, IIT Kharagpur
]

GOOGLE_BOOKS = "https://www.google.com/search?tbm=bks&q="
BOOKS = [
    (r"oppenheim[^.]{0,40}schafer|\bschafer\b", "Discrete-Time Signal Processing Oppenheim Schafer"),
    (r"oppenheim|willsky", "Signals and Systems Oppenheim Willsky Nawab"),
    (r"streetman", "Solid State Electronic Devices Streetman Banerjee"),
    (r"neamen[^.]{0,30}semiconductor|semiconductor physics and devices", "Semiconductor Physics and Devices Neamen"),
    (r"neamen", "Microelectronics Circuit Analysis and Design Neamen"),
    (r"sedra", "Microelectronic Circuits Sedra Smith"),
    (r"razavi", "Fundamentals of Microelectronics Razavi"),
    (r"boylestad", "Electronic Devices and Circuit Theory Boylestad Nashelsky"),
    (r"malvino", "Electronic Principles Malvino Bates"),
    (r"\bsze\b", "Physics of Semiconductor Devices Sze Ng"),
    (r"\bnise\b", "Control Systems Engineering Norman Nise"),
    (r"ogata", "Modern Control Engineering Ogata"),
    (r"nagrath|\bgopal\b", "Control Systems Engineering Nagrath Gopal"),
    (r"golnaraghi|\bkuo\b", "Automatic Control Systems Kuo Golnaraghi"),
    (r"grewal", "Higher Engineering Mathematics B S Grewal"),
    (r"kreyszig", "Advanced Engineering Mathematics Kreyszig"),
    (r"thomas'? calculus", "Thomas' Calculus"),
    (r"kapoor", "Fundamentals of Mathematical Statistics Gupta Kapoor"),
    (r"freund", "Miller and Freund's Probability and Statistics for Engineers"),
    (r"blitzstein", "Introduction to Probability Blitzstein Hwang"),
    (r"weste", "CMOS VLSI Design Weste Harris"),
    (r"anand kumar", "Fundamentals of Digital Circuits Anand Kumar"),
    (r"morris mano|\bmano\b", "Digital Design Morris Mano"),
    (r"plassche", "Integrated Analog-to-Digital and Digital-to-Analog Converters van de Plassche"),
    (r"\blathi\b", "Modern Digital and Analog Communication Systems Lathi Ding"),
    (r"haykin", "Communication Systems Simon Haykin"),
    (r"proakis", "Digital Communications Proakis"),
    (r"\btaub\b", "Principles of Communication Systems Taub Schilling"),
    (r"\bhayt\b", "Engineering Circuit Analysis Hayt Kemmerly"),
    (r"sadiku[^.]{0,40}electromagnetic|elements of electromagnetics", "Elements of Electromagnetics Sadiku"),
    (r"sadiku|alexander", "Fundamentals of Electric Circuits Alexander Sadiku"),
    (r"pozar", "Microwave Engineering Pozar"),
    (r"griffiths", "Introduction to Electrodynamics Griffiths"),
    (r"balmain", "Electromagnetic Waves and Radiating Systems Jordan Balmain"),
    (r"spiegel", "Schaum's Outline Vector Analysis Spiegel"),
    (r"aggarwal", "Quantitative Aptitude for Competitive Examinations R S Aggarwal"),
    (r"arun sharma", "How to Prepare for Quantitative Aptitude for the CAT Arun Sharma"),
]

# Free official textbooks get a direct link instead of a book search.
FREE_BOOKS = [(r"\bncert\b", "https://ncert.nic.in/textbook.php")]

# Lines that are instructions or notes rather than resources: no search button for these.
INSTRUCTION = re.compile(
    r"^(sketch|solve|practi[cs]e|find|use|compute|derive|draw|try|work|attempt|revise|plot|identify|check|"
    r"write|prove|show|determine|calculate|evaluate|compare|read|watch|note|key idea|study|focus|"
    r"textbook pages|pages?\b|book:\s*pages|then\b|same\b|see\b)", re.I)

# ---------------------------------------------------------------------------------------------
# Past GATE questions: ExamSIDE chapter for each topic. Each rule is (regex on "chapter | topic", chapter slug).
# ---------------------------------------------------------------------------------------------
EXAMSIDE = "https://questions.examside.com/past-years/gate/gate-ece/"
PYQ_SUBJECT = {
    "aptitude": "general-aptitude", "maths": "engineering-mathematics", "networks": "network-theory",
    "signals": "signals-and-systems", "edc": "electronic-devices-and-vlsi", "analog": "analog-circuits",
    "digital": "digital-circuits", "control": "control-systems", "comm": "communications", "emft": "electromagnetics",
}
PYQ = {
    "aptitude": [
        (r"^English|verbal", "verbal-ability"),
        (r"^Logical|^Spatial", "logical-reasoning"),
        (r".", "numerical-ability"),
    ],
    "maths": [
        (r"\| (Line|Surface|Volume) Integrals", "vector-calculus"),
        (r"^Calculus", "calculus"),
        (r"^Linear Algebra", "linear-algebra"),
        (r"^Probability", "probability-and-statistics"),
        (r"^Differential Equations", "differential-equations"),
        (r"[Aa]nalytic|[Cc]omplex|[Ll]aurent|[Rr]esidue|\| Taylor", "complex-variable"),
        (r"^Vector", "vector-calculus"),
    ],
    "networks": [
        (r"Basics", "network-elements"),
        (r"node and mesh|theorems", "network-theorems"),
        (r"phasor|sinusoidal steady|power", "sinusoidal-steady-state-response"),
        (r"two-port", "two-port-networks"),
        (r"transient|differential-equation|impulse|second-order|laplace", "transient-response"),
    ],
    "signals": [
        (r"\| (The DFT|DFT by hand)", "discrete-fourier-transform-and-fast-fourier-transform"),
        (r"filter design|filter structures", "transmission-of-signal-through-discrete-time-lti-systems"),
        (r"z-transform|Z-Transform", "discrete-time-signal-z-transform"),
        (r"laplace|Laplace", "continuous-time-signal-laplace-transform"),
        (r"^Sampling", "sampling"),
        (r"^DTFT", "discrete-time-signal-fourier-series-fourier-transform"),
        (r"^Discrete-Time Systems", "discrete-time-linear-time-invariant-systems"),
        (r"Magnitude, phase|distortion|delay|bandwidth", "transmission-of-signal-through-continuous-time-lti-systems"),
        (r"^Continuous-Time Fourier", "fourier-transform"),
        (r"^Fourier Series", "representation-of-continuous-time-signal-fourier-series"),
        (r"^Systems", "continuous-time-linear-invariant-system"),
        (r".", "miscellaneous"),
    ],
    "edc": [
        (r"MOS|[Ff]abrication", "ic-basics-and-mosfet"),
        (r"BJT|Bipolar|NPN|Emitter|JFET|Field-Effect|SCR|p-n-p-n", "bjt-and-fet"),
        (r"^(Semiconductor Fundamentals|Carrier Transport)", "semiconductor-physics"),
        (r".", "pn-junction"),
    ],
    "analog": [
        (r"^Diode", "diodes"),
        (r"^Bipolar", "bipolar-junction-transistor"),
        (r"frequency response", "frequency-response"),
        (r"^MOSFET", "fet-and-mosfet"),
        (r"^Feedback", "feedback-amplifier"),
        (r"Operational", "operational-amplifier"),
        (r"Integrated circuits|power amplifier", "power-amplifier"),
    ],
    "digital": [
        (r"Number System", "number-system-and-code-convertions"),
        (r"Boolean|K-Maps", "boolean-algebra"),
        (r"Logic gates", "logic-gates"),
        (r"Arithmetic|^Combinational", "combinational-circuits"),
        (r"^Sequential", "sequential-circuits"),
        (r"^Memories", "semiconductor-memories"),
        (r"Data Converters", "analog-to-digital-and-digital-to-analog-converters"),
        (r"Static CMOS|Timing", "logic-families"),
    ],
    "control": [
        (r"Block Diagram|Signal Flow", "signal-flow-graph-and-block-diagram"),
        (r"^Introduction", "basic-of-control-systems"),
        (r"Stability|Routh", "stability"),
        (r"Compensator", "compensators"),
        (r"Root Locus", "root-locus-diagram"),
        (r"^State space", "state-space-analysis"),
        (r"^(Frequency analysis|Nyquist)", "frequency-response-analysis"),
        (r".", "time-response-analysis"),
    ],
    "comm": [
        (r"Autocorrelation|White Noise|Random Signals|Spectral", "random-signals-and-noise"),
        (r"^Random Process", "fundamentals-of-information-theory"),
        (r"^Analog", "analog-communication-systems"),
        (r"SNR|BER|Matched Filter|MAP|Detection", "noise-in-digital-communication"),
        (r".", "digital-communication-systems"),
    ],
    "emft": [
        (r"\| [^|]*Transmission Line|Smith|Matching|S-Parameter|Microwave", "transmission-lines"),
        (r"\| [^|]*Waveguide", "waveguides"),
        (r"Antenna", "antennas"),
        (r"Optical", "miscellaneous"),
        (r"Skin|Wave Equation|Poynting|Boundary|Polarization|Dispersion|Reflection", "uniform-plane-waves"),
        (r".", "maxwell-equations"),
    ],
}

# Microprocessors-style topics in Digital (COA) have their own ExamSIDE subject.
PYQ_OVERRIDE = {("digital", r"^COA"): "https://questions.examside.com/past-years/gate/gate-ece/microprocessors"}


def pyq_url(sid, chapter, title):
    key = f"{chapter} | {title}"
    for (s, rx), url in PYQ_OVERRIDE.items():
        if s == sid and re.search(rx, title):
            return url
    for rx, slug in PYQ.get(sid, []):
        # patterns written with capitals are case-sensitive; all-lowercase patterns are not
        if re.search(rx, key, 0 if any(c.isupper() for c in rx) else re.I):
            return EXAMSIDE + PYQ_SUBJECT[sid] + "/" + slug
    return EXAMSIDE + PYQ_SUBJECT[sid] if sid in PYQ_SUBJECT else None


# ---------------------------------------------------------------------------------------------
# Topic merges: (chapter regex, [(new topic title, [topic title regexes])]). Unmatched topics stay as they are.
# ---------------------------------------------------------------------------------------------
MERGE = {
    "signals": [
        (r"^Signals$", [
            ("Classification and basic signals", [r"^Classification of Signals", r"^Basic Signals", r"^Even, Odd", r"^Unit Step"]),
            ("Operations on signals", [r"^Operations on"]),
            ("Energy and power of signals", [r"^Energy and Power"])]),
        (r"^Systems$", [
            ("Classification of systems", [r"^Classification of Systems"]),
            ("LTI systems and their properties", [r"^LTI System", r"^Causal LTI"])]),
        (r"^Fourier Series", [
            ("Fourier series and convergence", [r"Definition and Representation", r"Dirichlet"]),
            ("Properties of Fourier series", [r"^Properties of"]),
            ("Fourier series and LTI systems", [r"Fourier Series and LTI", r"Optional Reading"])]),
        (r"^Continuous-Time Fourier", [
            ("Fourier transform basics", [r"^Before you start", r"^Before Starting", r"Section 4\.1", r"Section 4\.2"]),
            ("Fourier transform properties", [r"Section 4\.3", r"^Linearity", r"^Conjugation", r"^Differentiation",
                                              r"^Time and Frequency Scaling", r"^Duality", r"^Parseval"]),
            ("Convolution and multiplication properties", [r"Section 4\.4", r"Section 4\.5"]),
            ("Transform pairs and LTI systems", [r"Section 4\.6", r"Section 4\.7", r"Periodic Impulse Train",
                                                 r"Finding Fourier Series Coefficients"]),
            ("Magnitude, phase, delay and bandwidth", [r"Magnitude-Phase", r"Distortionless", r"Phase Delay", r"Bandwidth of a System"]),
            ("Correlation and spectral density", [r"^Correlation", r"Spectral Density"]),
            ("Fourier transform problem set", [r"^Problem Set"])]),
        (r"^DTFT and DFT", [
            ("DTFT basics", [r"Development of the Discrete", r"Examples and Convergence", r"Periodic Discrete-Time"]),
            ("DTFT properties and pairs", [r"^Properties of the DTFT", r"^Convolution Property", r"^Multiplication Property", r"Transform Pairs"]),
            ("DTFT and difference equations", [r"DTFT for LTI"]),
            ("The DFT", [r"^Discrete Fourier Transform", r"Properties of the DFT"]),
            ("DTFT and DFT problem set", [r"^Problem Set"])]),
        (r"^Laplace Transform and Z", [
            ("Laplace transform, ROC and inverse", [r"^Before you start", r"^Laplace Transform", r"Region of Convergence \(ROC\) of",
                                                    r"^Inverse Laplace", r"^Properties of (the )?Laplace", r"^Video Lectures"]),
            ("LTI analysis with the Laplace transform", [r"Sections? 9\."]),
            ("Laplace problems for GATE", [r"Problem Solving for GATE"]),
            ("Z-transform, ROC and inverse", [r"Section 10\.[1-4]\b"]),
            ("Z-transform properties and pairs", [r"Section 10\.[56]\b"]),
            ("LTI analysis with the z-transform", [r"Section 10\.[789]\b"]),
            ("Practice and visualisation", [r"^Problem Set", r"Concept Visualization"])]),
        (r"^Sampling$", [
            ("Sampling theorem and aliasing", [r"^Before you start", r"Basic Concept", r"Nyquist"]),
            ("Sampling methods and reconstruction", [r"Ideal Sampling", r"Natural Sampling"])]),
        (r"^Discrete-Time Signals", [("Discrete-time signals", [r"."])]),
        (r"^Discrete-Time Systems", [
            ("Classification of discrete-time systems", [r"^Classification"]),
            ("Convolution sum and step response", [r"Convolution", r"Step Response"])]),
        (r"^Z-Transform \(Remaining", [
            ("Z-transform: s-to-z mapping and final value theorem", [r"^Sources used", r"s-Plane", r"Final Value"]),
            ("DFT by hand and the FFT", [r"N-Point DFT", r"^FFT"]),
            ("Digital filter structures", [r"Signal Flow Graph", r"^Realization", r"^Lattice"]),
            ("Digital filter design", [r"IIR Filter", r"FIR Filter"])]),
    ],
}

# MIT OCW course numbers the guides mention without a link -> course page (all taken from links in the guides).
OCW = {
    "RES.6.007": "https://ocw.mit.edu/courses/res-6-007-signals-and-systems-spring-2011/",
    "RES.6.008": "https://ocw.mit.edu/courses/res-6-008-digital-signal-processing-spring-2011/",
    "2.004": "https://ocw.mit.edu/courses/2-004-dynamics-and-control-ii-spring-2008/",
    "6.302": "https://ocw.mit.edu/courses/6-302-feedback-systems-spring-2007/",
    "18.01": "https://ocw.mit.edu/courses/18-01-single-variable-calculus-fall-2006/",
    "18.02": "https://ocw.mit.edu/courses/18-02sc-multivariable-calculus-fall-2010/",
    "18.03": "https://ocw.mit.edu/courses/18-03-differential-equations-spring-2010/",
    "18.05": "https://ocw.mit.edu/courses/18-05-introduction-to-probability-and-statistics-spring-2022/",
    "18.06": "https://ocw.mit.edu/courses/18-06-linear-algebra-spring-2010/",
    "6.002": "https://ocw.mit.edu/courses/6-002-circuits-and-electronics-spring-2007/",
    "6.012": "https://ocw.mit.edu/courses/6-012-microelectronic-devices-and-circuits-fall-2005/",
    "6.013": "https://ocw.mit.edu/courses/6-013-electromagnetics-and-applications-spring-2009/",
    "6.02": "https://ocw.mit.edu/courses/6-02-introduction-to-eecs-ii-digital-communication-systems-fall-2012/",
    "6.011": "https://ocw.mit.edu/courses/6-011-signals-systems-and-inference-spring-2018/",
    "6.441": "https://ocw.mit.edu/courses/6-441-information-theory-spring-2016/",
    "6.450": "https://ocw.mit.edu/courses/6-450-principles-of-digital-communication-i-fall-2009/",
}
OCW_REF = re.compile(r"MIT\s+(?:OCW\s+)?(RES[.\s]?\d+[.-]\d+|\d+\.\d+)", re.I)


def ocw_url(text):
    for m in OCW_REF.finditer(text):
        key = m.group(1).upper().replace("-", ".").replace(" ", ".")
        if key.startswith("RES") and not key.startswith("RES."):
            key = "RES." + key[3:]
        if key in OCW:
            return OCW[key]
    return None
