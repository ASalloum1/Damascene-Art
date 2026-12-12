// The owner's edge-case check for the #120 benchmark. Opened from disk; no server, no network.
// It reads edge-check.sheet.jsonl (id, edited text, intended edge cases, and stars only under
// star_text_conflict) and exports edge-check.jsonl: {"id", "checks": {"<case>": true|false}, "note"}.
// A file with any other field (intended emotions, the generator, labels, ...) is refused.
(() => {
  "use strict";

  const CASES = {
    sarcasm: ["السخرية", "يقول الكاتب عكس ما يقصد، مثل مدح ظاهره ذمّ."],
    syrian_negation: ["النفي بالعامية الشامية", "نفي بصيغة شامية مثل «ما في» أو «مو» أو «ما عجبني»."],
    code_mixing: ["خلط اللغتين", "كلمات عربية وإنجليزية معاً في النص نفسه."],
    star_text_conflict: ["تعارض النجوم مع النص", "عدد النجوم يخالف ما يقوله النص: نجوم عالية مع نص سلبي، أو العكس."],
  };
  const ALLOWED = ["id", "text", "edge_cases", "stars"];
  const CHOICES = [["1", "ظهرت في النص"], ["0", "لم تظهر"]];

  const $ = (id) => document.getElementById(id);
  const state = { items: [], index: 0, answers: {}, storageKey: "" };

  // ---------- storage (convenience only; the export is the record) ----------

  function hashIds(items) {
    let h = 5381;
    for (const ch of items.map((i) => i.id).join("|")) h = ((h << 5) + h + ch.charCodeAt(0)) >>> 0;
    return h.toString(36);
  }

  function save() {
    try {
      localStorage.setItem(state.storageKey, JSON.stringify({ answers: state.answers, index: state.index }));
    } catch (_) {
      /* storage blocked: the export still works */
    }
  }

  function restore() {
    try {
      const saved = JSON.parse(localStorage.getItem(state.storageKey) || "null");
      if (!saved || !saved.answers) return false;
      for (const item of state.items) {
        const old = saved.answers[item.id];
        if (!old || typeof old.checks !== "object") continue;
        for (const c of item.edge_cases) if (typeof old.checks[c] === "boolean") state.answers[item.id].checks[c] = old.checks[c];
        if (typeof old.note === "string") state.answers[item.id].note = old.note;
      }
      state.index = Math.min(Number(saved.index) || 0, state.items.length - 1);
      return true;
    } catch (_) {
      return false; /* unreadable storage: start fresh */
    }
  }

  // ---------- loading ----------

  function setStatus(message, isError) {
    $("status").textContent = message;
    $("status").classList.toggle("error", Boolean(isError));
  }

  function parseJsonl(text) {
    const rows = [];
    text.split(/\r?\n/).forEach((line, n) => {
      if (!line.trim()) return;
      let row;
      try {
        row = JSON.parse(line);
      } catch (_) {
        throw new Error(`السطر ${n + 1} ليس JSON صالحاً.`);
      }
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new Error(`السطر ${n + 1} ليس كائناً.`);
      rows.push(row);
    });
    if (!rows.length) throw new Error("الملف فارغ.");
    return rows;
  }

  function validate(rows) {
    const extra = [...new Set(rows.flatMap((r) => Object.keys(r).filter((k) => !ALLOWED.includes(k))))];
    if (extra.length) {
      throw new Error(`هذا الملف يحوي حقولاً لا تخص الفحص (${extra.join("، ")})، فلم يُفتح. افتح edge-check.sheet.jsonl كما كتبه أمر البناء.`);
    }
    const seen = new Set();
    return rows.map((r, n) => {
      const line = `السطر ${n + 1}`;
      if (typeof r.id !== "string" || typeof r.text !== "string") throw new Error(`${line} يحتاج id وtext.`);
      if (seen.has(r.id)) throw new Error(`المعرّف ${r.id} مكرر.`);
      seen.add(r.id);
      const cases = r.edge_cases;
      if (!Array.isArray(cases) || !cases.length || cases.some((c) => !(c in CASES)) || new Set(cases).size !== cases.length) {
        throw new Error(`${line}: edge_cases يجب أن تكون قائمة غير فارغة من الحالات المعروفة.`);
      }
      const conflict = cases.includes("star_text_conflict");
      if (conflict !== ("stars" in r)) throw new Error(`${line}: النجوم ترافق حالة تعارض النجوم مع النص وحدها.`);
      if (conflict && !(Number.isInteger(r.stars) && r.stars >= 1 && r.stars <= 5)) throw new Error(`${line}: النجوم عدد صحيح من 1 إلى 5.`);
      return conflict ? { id: r.id, text: r.text, edge_cases: cases, stars: r.stars } : { id: r.id, text: r.text, edge_cases: cases };
    });
  }

  function loadItems(rows, fileName) {
    const items = validate(rows);
    state.items = items;
    state.index = 0;
    state.answers = Object.fromEntries(
      items.map((i) => [i.id, { checks: Object.fromEntries(i.edge_cases.map((c) => [c, null])), note: "" }]),
    );
    state.storageKey = ["damascene-edge-check", fileName, items.length, hashIds(items)].join(":");
    const resumed = restore();
    $("work").hidden = false;
    setStatus(`فُتح ${items.length} عنصراً${resumed ? "، واستُعيد العمل المحفوظ في هذا المتصفح" : ""}.`);
    render();
  }

  // ---------- rendering ----------

  const current = () => state.items[state.index];
  const complete = (id) => Object.values(state.answers[id].checks).every((v) => v === true || v === false);

  function renderCases() {
    const item = current();
    const host = $("cases");
    host.replaceChildren();
    item.edge_cases.forEach((c) => {
      const [name, explanation] = CASES[c];
      const row = document.createElement("div");
      row.className = "question case";
      row.setAttribute("role", "radiogroup");
      const promptId = `case-${c}`;
      row.setAttribute("aria-labelledby", promptId);
      const prompt = document.createElement("p");
      prompt.id = promptId;
      prompt.className = "prompt";
      const strong = document.createElement("strong");
      strong.textContent = name;
      const hint = document.createElement("span");
      hint.textContent = explanation;
      prompt.append(strong, hint);
      const choices = document.createElement("div");
      choices.className = "choices";
      CHOICES.forEach(([value, text]) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "radio";
        input.name = `check-${c}`;
        input.value = value;
        input.checked = state.answers[item.id].checks[c] === (value === "1");
        input.addEventListener("change", () => {
          state.answers[item.id].checks[c] = value === "1";
          save();
          renderMeta();
        });
        label.append(input, document.createTextNode(text));
        choices.append(label);
      });
      row.append(prompt, choices);
      host.append(row);
    });
  }

  function renderMeta() {
    const done = state.items.filter((i) => complete(i.id)).length;
    $("position").textContent = `العنصر ${state.index + 1} من ${state.items.length} · اكتمل ${done}`;
    $("meter").max = state.items.length;
    $("meter").value = done;
    $("prev").disabled = state.index === 0;
    $("next").disabled = state.index === state.items.length - 1;
    const open = state.items.length - done;
    $("export-hint").textContent = `${open ? `${open} عنصراً لم يكتمل بعد؛ ` : ""}يصدّر العناصر المكتملة فقط، والتجميد يحتاجها كلها. احفظ الملف باسم edge-check.jsonl في مجلد القسم.`;
  }

  function render() {
    const item = current();
    $("item-id").textContent = item.id;
    $("text").textContent = item.text;
    $("stars").hidden = !("stars" in item);
    if ("stars" in item) {
      const strong = document.createElement("strong");
      strong.textContent = `${item.stars} من 5`;
      $("stars").replaceChildren(document.createTextNode("تقييم الكاتب بالنجوم: "), strong);
    }
    $("note").value = state.answers[item.id].note;
    renderCases();
    renderMeta();
  }

  function go(index) {
    state.index = Math.max(0, Math.min(index, state.items.length - 1));
    save();
    render();
    $("work").scrollIntoView({ block: "start" });
  }

  // ---------- export ----------

  function exportFile() {
    const rows = state.items
      .filter((i) => complete(i.id))
      .map((i) => ({ id: i.id, checks: { ...state.answers[i.id].checks }, note: state.answers[i.id].note }));
    const blob = new Blob(rows.map((r) => JSON.stringify(r) + "\n"), { type: "application/x-ndjson" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "edge-check.jsonl";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setStatus(`صُدّر ${rows.length} من ${state.items.length} عنصراً إلى edge-check.jsonl.`);
  }

  // ---------- wiring ----------

  $("file").addEventListener("change", (event) => {
    const input = event.target;
    const file = input.files && input.files[0];
    if (!file) return;
    file.text().then((text) => {
      try {
        loadItems(parseJsonl(text), file.name);
      } catch (error) {
        state.items = [];
        $("work").hidden = true;
        setStatus(error.message, true);
      }
      input.value = "";
    });
  });
  $("note").addEventListener("input", (event) => {
    state.answers[current().id].note = event.target.value;
    save();
  });
  $("prev").addEventListener("click", () => go(state.index - 1));
  $("next").addEventListener("click", () => go(state.index + 1));
  $("next-open").addEventListener("click", () => {
    const open = state.items.findIndex((i) => !complete(i.id));
    go(open === -1 ? state.index : open);
  });
  $("export").addEventListener("click", exportFile);
})();
