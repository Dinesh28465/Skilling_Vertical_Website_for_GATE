/* Site settings. Edit on GitHub (pencil icon); the site updates a minute after you commit. */
window.SITE = {
  name: "GATE EC Hub",
  tagline: "Free, TA-curated GATE EC resources",
  url: "https://dinesh28465.github.io/Skilling_Vertical_Website_for_GATE/",   // public address, used for share links
  repo: "Dinesh28465/Skilling_Vertical_Website_for_GATE",
  examStart: "2027-02-06",                       // first day of the GATE 2027 exam window
  examDates: "6, 7, 13, 14, 20 and 21 February 2027",
  resultDate: "19 March 2027",
  officialSite: "https://gate2027.iitm.ac.in/",
  guides: true,                                  // show "Download full guide" buttons (files in /guides)
  goatcounter: ""                                // visit counts: put your GoatCounter code here, e.g. "gate-ec-hub"; empty = off
};

/* Firebase project for sign-in, saved progress and tester reports.
   These values only say which project to talk to; they are not secret. Access is controlled by the
   security rules in firebase/firestore.rules. Set to null to switch accounts off. */
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyAcF3FYcCgNIsRrKds94eKSYAY8vaYjmrQ",
  authDomain: "gate-ec-hub.firebaseapp.com",
  projectId: "gate-ec-hub",
  storageBucket: "gate-ec-hub.firebasestorage.app",
  messagingSenderId: "482608699499",
  appId: "1:482608699499:web:5c6ada72fe34d4d9b6792e"
};
