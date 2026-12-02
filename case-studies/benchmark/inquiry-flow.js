// One inquiry, shared by Inquiry Design (the buyer's view) and the Lead Scorer
// (Benchmark's view). Both pages read the same steps and the same answers, so
// moving from one page to the other shows the inquiry exactly where it was.
// Answers are kept in this browser tab only (sessionStorage): nothing is sent,
// and closing the tab clears them.
(function () {
  const KEY = "benchmarkInquiryState";
  const model = window.BenchmarkModel;
  const AUTOMATIC = { referral: "Online search", entryPage: "Pricing or cost page", engagement: "Submitted a form only" };

  // Each option: [model value, buyer wording, path or meaning]. The Lead Scorer
  // shows the model value; Inquiry Design shows the buyer wording.
  const ROLE = [
    ["Self", "Self", "Prospective resident path"],
    ["Spouse or partner", "Spouse or partner", "Prospective resident path"],
    ["Adult child", "Adult child", "Adult child path"],
    ["Other family member", "Other family member", "Adult child path"],
    ["Friend or neighbor", "Friend or neighbor", "Adult child path"],
    ["Professional (discharge planner, social worker, physician, care manager)", "Professional (discharge planner, social worker, physician, care manager)", "Referral path"]
  ];
  const INTENT = [
    ["Pricing or brochure", "See pricing or get a brochure", "Personalized information"],
    ["Advisor call", "Talk with an advisor", "Ask questions first"],
    ["Schedule a tour", "Schedule a tour", "Visit the community"],
    ["Help understanding options", "Help me understand the options", "Guided education"]
  ];
  // The trigger question is worded for each path.
  const TRIGGERS = {
    myself: [
      ["Convenience, connection or purpose", "More connection, activities, or purpose", "Lifestyle"],
      ["Home maintenance challenges", "Home upkeep is becoming a burden", "Convenience"],
      ["Isolation or loss of a spouse", "Feeling isolated, or the loss of a spouse", "Social need"],
      ["Fall, hospitalization or rehab stay", "A fall, hospital stay, or rehab", "Health event"],
      ["Unknown", "I am simply exploring", "Early research"]
    ],
    child: [
      ["Caregiver burnout or safety concern", "A safety or caregiving concern", "Family concern"],
      ["Fall, hospitalization or rehab stay", "A fall, hospital stay, or rehab discharge", "Health event"],
      ["Cognitive change or dementia diagnosis", "Memory or cognitive changes", "Memory concern"],
      ["Isolation or loss of a spouse", "Isolation or loss of a spouse", "Social need"],
      ["Home maintenance challenges", "Home upkeep is becoming too much", "Convenience"],
      ["Unknown", "Something else", "Advisor help"]
    ],
    other: [
      ["Fall, hospitalization or rehab stay", "A fall, hospitalization, or rehab discharge", "Time sensitive"],
      ["Cognitive change or dementia diagnosis", "Cognitive change or dementia diagnosis", "Memory concern"],
      ["Caregiver burnout or safety concern", "Caregiver burnout or a safety concern", "Family concern"],
      ["Isolation or loss of a spouse", "Isolation or loss of a spouse", "Social need"],
      ["Unknown", "Something else", "Advisor help"]
    ]
  };
  const TIMELINE = [
    ["Within 30 days", "Within 30 days", "Immediate planning"],
    ["1 to 3 months", "One to three months", "Active planning"],
    ["3 to 6 months", "Three to six months", "Comparing options"],
    ["6 to 12 months", "Six to twelve months", "Early planning"],
    ["Just researching", "I am just researching", "Keep exploring"]
  ];
  const CARE = [
    ["Independent living", "A more social, maintenance free lifestyle", "Independent living"],
    ["Assisted living", "Some help with daily routines", "Assisted living"],
    ["Memory care", "Support for memory changes", "Mind & Memory Care"],
    ["Skilled nursing or rehab", "Nursing care or rehab after a hospital stay", "Skilled nursing"],
    ["Respite or short stay", "A short stay or caregiver break", "Respite care"],
    ["Not sure yet", "I would like help deciding", "Advisor guidance"]
  ];

  // helper: what the visitor reads. advisor: what the Lead Scorer explains.
  const steps = [
    { key: "relationship", prompt: "Who are you exploring senior living for?", helper: "This first answer changes the language, proof, and follow-up path.", advisor: "The answer selects the resident, family, or professional journey." },
    { key: "intent", prompt: "What would be most helpful today?", helper: "Choose what you want next. You can change your mind later.", advisor: "These choices keep Benchmark's current inquiry outcomes." },
    { key: "trigger", prompt: "What is prompting the search?", helper: "Choose the closest answer. A counselor can add detail later.", advisor: "Choices are worded for each path; each maps to one model value." },
    { key: "timeline", prompt: "When might a move make sense?", helper: "This helps Benchmark respond at the right pace.", advisor: "This is the strongest early readiness signal in the model." },
    { key: "careInterest", prompt: "Which kind of support sounds closest?", helper: "This is a preference, not a clinical assessment.", advisor: "This is a stated preference, not a clinical assessment." },
    { key: "contact", prompt: "Where can Benchmark save your information?", helper: "Your answers are saved so an advisor does not ask them again. Phone is optional.", advisor: "Email first preserves a recoverable lead before requesting a phone number." },
    { key: "done", prompt: "", helper: "", advisor: "" }
  ];

  function pathOf(role) {
    if (!role || role === "Unknown") return "";
    if (role === "Self" || role === "Spouse or partner") return "myself";
    if (role.startsWith("Professional")) return "other";
    return "child";
  }
  function initiatedFor(role) {
    if (role === "Self" || role === "Spouse or partner") return "Future resident";
    if (role === "Adult child") return "Adult child";
    if (role.startsWith("Professional")) return "Professional or physician";
    return "Other family member";
  }
  function engagementFor(intent) {
    return intent === "Schedule a tour" ? "Requested a tour" : intent === "Advisor call" ? "Called the community" : intent === "Pricing or brochure" ? "Downloaded a guide" : "Submitted a form only";
  }
  function optionsFor(key, state) {
    if (key === "relationship") return ROLE;
    if (key === "intent") return INTENT;
    if (key === "trigger") return TRIGGERS[pathOf(state.values.relationship)] || TRIGGERS.other;
    if (key === "timeline") return TIMELINE;
    if (key === "careInterest") return CARE;
    return [];
  }
  function selected(key, state) {
    if (key === "intent") return state.intent;
    const v = state.values[key];
    if (key === "trigger") return state.triggerAnswered ? v : "";
    return v === "Unknown" ? "" : v;
  }
  function fresh() {
    const values = {};
    model.variables.forEach(v => values[v.key] = "Unknown");
    Object.assign(values, AUTOMATIC);
    return { step: 0, values, intent: "", triggerAnswered: false, contact: { firstName: "", lastName: "", email: "", phone: "" } };
  }
  function load() {
    const base = fresh();
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (saved) return { ...base, ...saved, values: { ...base.values, ...saved.values }, contact: { ...base.contact, ...saved.contact } };
    } catch (e) {}
    return base;
  }
  function save(state) { try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function reset() { const s = fresh(); save(s); return s; }
  function answer(state, key, value) {
    if (key === "relationship") {
      const pathChanged = pathOf(state.values.relationship) !== pathOf(value);
      state.values.relationship = value;
      state.values.initiated = initiatedFor(value);
      if (pathChanged && state.triggerAnswered && !TRIGGERS[pathOf(value)].some(o => o[0] === state.values.trigger)) { state.values.trigger = "Unknown"; state.triggerAnswered = false; }
    } else if (key === "intent") {
      state.intent = value;
      state.values.engagement = engagementFor(value);
    } else {
      state.values[key] = value;
      if (key === "trigger") state.triggerAnswered = true;
    }
    state.step = Math.min(state.step + 1, steps.length - 1);
    save(state);
    return state;
  }
  function saveContact(state, contact) {
    state.contact = { ...state.contact, ...contact };
    state.step = Math.min(state.step + 1, steps.length - 1);
    save(state);
    return state;
  }
  function back(state) { state.step = Math.max(0, state.step - 1); save(state); return state; }
  function setValue(state, key, value) {
    state.values[key] = value === "" ? "Unknown" : value;
    if (key === "trigger") state.triggerAnswered = state.values.trigger !== "Unknown";
    save(state);
    return state;
  }
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  window.BenchmarkInquiry = { steps, optionsFor, selected, pathOf, load, save, reset, answer, saveContact, back, setValue, esc, KEY };
})();
