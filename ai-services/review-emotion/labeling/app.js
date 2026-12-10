// Offline labelling page for the #120 benchmark. Opened from disk; no server, no network.
// Only an item's id, language and text are kept for labelling (plus split, source, flags and note
// in edit mode). Files that carry hidden fields (stars, intended emotions, edge cases, the
// generator, another annotator's labels) are refused before anything reaches the page.
(() => {
  "use strict";

  const SHEET = window.BENCHMARK_QUESTIONS;
  const EMOTIONS = SHEET.emotions;
  const LANGUAGES = { msa: { dir: "rtl", lang: "ar" }, syr: { dir: "rtl", lang: "ar-SY" }, en: { dir: "ltr", lang: "en" } };
  const HIDDEN_KEYS = ["stars", "intended", "edge_cases", "generator", "product_context", "labels", "annotator", "final", "rating"];
  const KEEP = {
    label: ["id", "language", "text"],
    edit: ["id", "split", "language", "source", "text", "flags", "note"],
    pilot: ["id", "language", "text"],
  };
  const FLAGS = [
    ["not_realistic", "غير واقعية: لا يكتبها زبون حقيقي هكذا"],
    ["edge_case_missing", "الحالة الخاصة المقصودة لا تظهر في النص"],
  ];
  const RATINGS = [
    ["usable", "صالحة كما هي"],
    ["usable_after_edits", "صالحة بعد تعديل"],
    ["unusable", "غير صالحة"],
  ];
  const FILE_LABEL = {
    label: "ملف العناصر (items.jsonl أو edited.jsonl أو items.B.jsonl)",
    edit: "ملف المسودات المدموجة (items.jsonl) أو تحرير سابق (edited.jsonl)",
    pilot: "ورقة التجربة (sheet.jsonl)",
  };

  const $ = (id) => document.getElementById(id);
  const state = { mode: "label", annotator: "", fileName: "", items: [], index: 0, answers: {}, storageKey: "" };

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
      if (saved && saved.answers) {
        for (const item of state.items) if (saved.answers[item.id]) state.answers[item.id] = saved.answers[item.id];
        state.index = Math.min(Number(saved.index) || 0, state.items.length - 1);
        return true;
      }
    } catch (_) {
      /* unreadable storage: start fresh */
    }
    return false;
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

  function blankAnswer(item) {
    if (state.mode === "label") return { labels: Object.fromEntries(EMOTIONS.map((e) => [e, null])), unclear: false, note: "", labelled_at: null };
    if (state.mode === "edit") return { text: item.text, flags: Array.isArray(item.flags) ? item.flags.slice() : [], note: item.note || "" };
    return { rating: null, note: "" };
  }

  function loadItems(rows, fileName) {
    const hidden = HIDDEN_KEYS.filter((k) => rows.some((r) => k in r));
    if (hidden.length) {
      throw new Error("هذا الملف يحوي حقولاً مخفية عن الواسمين، فلم يُفتح. افتح items.jsonl أو edited.jsonl أو items.B.jsonl أو sheet.jsonl.");
    }
    const seen = new Set();
    const items = rows.map((r, n) => {
      if (typeof r.id !== "string" || typeof r.text !== "string" || !LANGUAGES[r.language]) {
        throw new Error(`السطر ${n + 1} يحتاج id وtext وlanguage (msa أو syr أو en).`);
      }
      if (seen.has(r.id)) throw new Error(`المعرّف ${r.id} مكرر.`);
      seen.add(r.id);
      if (state.mode === "edit" && (typeof r.split !== "string" || typeof r.source !== "string")) {
        throw new Error("وضع التحرير يحتاج ملف items.jsonl الكامل (فيه split وsource).");
      }
      return Object.fromEntries(KEEP[state.mode].filter((k) => k in r).map((k) => [k, r[k]]));
    });
    state.items = items;
    state.fileName = fileName;
    state.index = 0;
    state.answers = Object.fromEntries(items.map((i) => [i.id, blankAnswer(i)]));
    state.storageKey = ["damascene-benchmark", state.mode, state.annotator || "-", fileName, items.length, hashIds(items)].join(":");
    const resumed = restore();
    $("work").hidden = false;
    $("resume-field").hidden = state.mode !== "label";
    setStatus(`فُتح ${items.length} عنصراً${resumed ? "، واستُعيد العمل المحفوظ في هذا المتصفح" : ""}.`);
    render();
  }

  function resumeFromExport(rows) {
    for (const [n, r] of rows.entries()) {
      if (r.annotator !== state.annotator) throw new Error(`السطر ${n + 1} لواسم آخر؛ لا يُفتح إلا تصدير الواسم ${state.annotator}.`);
      if (!(r.id in state.answers)) throw new Error(`السطر ${n + 1} يخص عنصراً غير موجود في الملف المفتوح.`);
      const ok = r.labels && EMOTIONS.every((e) => r.labels[e] === 0 || r.labels[e] === 1);
      if (!ok) throw new Error(`السطر ${n + 1}: الإجابات الست يجب أن تكون 0 أو 1.`);
    }
    for (const r of rows) {
      state.answers[r.id] = {
        labels: Object.fromEntries(EMOTIONS.map((e) => [e, r.labels[e]])),
        unclear: Boolean(r.unclear),
        note: typeof r.note === "string" ? r.note : "",
        labelled_at: r.labelled_at || new Date().toISOString(),
      };
    }
    save();
    setStatus(`استُعيدت ${rows.length} إجابة من التصدير السابق.`);
    render();
  }

  function readFile(input, handler) {
    const file = input.files && input.files[0];
    if (!file) return;
    if (state.mode === "label" && !state.annotator) {
      setStatus("اختر الواسم (A أو B) قبل فتح الملف.", true);
      input.value = "";
      return;
    }
    file.text().then((text) => {
      try {
        handler(parseJsonl(text), file.name);
      } catch (error) {
        setStatus(error.message, true);
      }
      input.value = "";
    });
  }

  // ---------- completeness ----------

  function complete(id) {
    const a = state.answers[id];
    if (state.mode === "label") return EMOTIONS.every((e) => a.labels[e] === 0 || a.labels[e] === 1);
    if (state.mode === "pilot") return Boolean(a.rating);
    return true;
  }

  function touched(id) {
    const a = state.answers[id];
    if (state.mode === "edit") {
      const item = state.items.find((i) => i.id === id);
      return a.text !== item.text || a.flags.length > 0 || a.note !== (item.note || "");
    }
    return complete(id);
  }

  // ---------- rendering ----------

  function buildQuestions() {
    const host = $("questions");
    host.replaceChildren();
    SHEET.questions.forEach((q) => {
      const row = document.createElement("div");
      row.className = "question";
      row.setAttribute("role", "radiogroup");
      const promptId = `q-${q.emotion}`;
      row.setAttribute("aria-labelledby", promptId);
      const prompt = document.createElement("p");
      prompt.id = promptId;
      prompt.className = "prompt";
      const strong = document.createElement("strong");
      strong.textContent = q.ar.label;
      prompt.append(strong, document.createTextNode(q.ar.question));
      const choices = document.createElement("div");
      choices.className = "choices";
      [["1", "نعم"], ["0", "لا"]].forEach(([value, text]) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "radio";
        input.name = `answer-${q.emotion}`;
        input.value = value;
        input.dataset.emotion = q.emotion;
        input.addEventListener("change", () => {
          const a = state.answers[current().id];
          a.labels[q.emotion] = Number(value);
          a.labelled_at = new Date().toISOString();
          save();
          renderMeta();
        });
        label.append(input, document.createTextNode(text));
        choices.append(label);
      });
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "متى نعم ومتى لا";
      const yes = document.createElement("p");
      yes.textContent = q.ar.yes;
      const no = document.createElement("p");
      no.textContent = q.ar.no;
      details.append(summary, yes, no);
      row.append(prompt, choices, details);
      host.append(row);
    });
  }

  function buildChoices() {
    const flags = $("flags");
    flags.replaceChildren();
    FLAGS.forEach(([value, text]) => {
      const label = document.createElement("label");
      label.className = "check";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = value;
      input.addEventListener("change", () => {
        const a = state.answers[current().id];
        a.flags = FLAGS.map(([v]) => v).filter((v) => (v === value ? input.checked : a.flags.includes(v)));
        save();
        renderMeta();
      });
      label.append(input, document.createTextNode(text));
      flags.append(label);
    });
    const rating = $("rating");
    rating.replaceChildren();
    rating.setAttribute("aria-label", "التقييم");
    RATINGS.forEach(([value, text]) => {
      const label = document.createElement("label");
      const input = document.createElement("input");
      input.type = "radio";
      input.name = "rating";
      input.value = value;
      input.addEventListener("change", () => {
        state.answers[current().id].rating = value;
        save();
        renderMeta();
      });
      label.append(input, document.createTextNode(text));
      rating.append(label);
    });
  }

  const current = () => state.items[state.index];

  function renderMeta() {
    const done = state.items.filter((i) => touched(i.id)).length;
    const verb = state.mode === "edit" ? "عُدّل أو عُلّم" : "اكتمل";
    $("position").textContent = `العنصر ${state.index + 1} من ${state.items.length} · ${verb} ${done}`;
    $("meter").max = state.items.length;
    $("meter").value = done;
    $("prev").disabled = state.index === 0;
    $("next").disabled = state.index === state.items.length - 1;
    if (state.mode === "label") {
      const labels = state.answers[current().id].labels;
      $("neutral").hidden = !EMOTIONS.every((e) => labels[e] === 0);
    }
    const incomplete = state.items.filter((i) => !complete(i.id)).length;
    $("export-hint").textContent =
      state.mode === "edit"
        ? "يصدّر edited.jsonl بكل العناصر. احفظه في مجلد القسم."
        : `${incomplete ? `${incomplete} عنصراً لم يكتمل بعد؛ ` : ""}يصدّر العناصر المكتملة فقط. احفظ الملف في مجلد القسم.`;
  }

  function render() {
    const item = current();
    const a = state.answers[item.id];
    const look = LANGUAGES[item.language];
    for (const node of [$("text"), $("edit-text")]) {
      node.dir = look.dir;
      node.lang = look.lang;
    }
    $("item-id").textContent = item.id;
    $("text").textContent = item.text;
    $("text").hidden = state.mode === "edit";
    $("edit-text").hidden = state.mode !== "edit";
    $("label-panel").hidden = state.mode !== "label";
    $("edit-panel").hidden = state.mode !== "edit";
    $("pilot-panel").hidden = state.mode !== "pilot";
    $("note").value = a.note || "";
    if (state.mode === "label") {
      document.querySelectorAll("#questions input").forEach((input) => {
        input.checked = a.labels[input.dataset.emotion] === Number(input.value);
      });
      $("unclear").checked = a.unclear;
    } else if (state.mode === "edit") {
      $("edit-text").value = a.text;
      document.querySelectorAll("#flags input").forEach((input) => {
        input.checked = a.flags.includes(input.value);
      });
    } else {
      document.querySelectorAll("#rating input").forEach((input) => {
        input.checked = a.rating === input.value;
      });
    }
    renderMeta();
  }

  function go(index) {
    state.index = Math.max(0, Math.min(index, state.items.length - 1));
    save();
    render();
    $("work").scrollIntoView({ block: "start" });
  }

  // ---------- export ----------

  function download(name, rows) {
    const blob = new Blob(rows.map((r) => JSON.stringify(r) + "\n"), { type: "application/x-ndjson" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  function exportFile() {
    if (state.mode === "label") {
      const rows = state.items
        .filter((i) => complete(i.id))
        .map((i) => {
          const a = state.answers[i.id];
          return {
            id: i.id,
            annotator: state.annotator,
            labels: Object.fromEntries(EMOTIONS.map((e) => [e, a.labels[e]])),
            unclear: a.unclear,
            note: a.note,
            labelled_at: a.labelled_at,
          };
        });
      download(`labels.${state.annotator}.jsonl`, rows);
      setStatus(`صُدّر ${rows.length} من ${state.items.length} عنصراً إلى labels.${state.annotator}.jsonl.`);
    } else if (state.mode === "edit") {
      const rows = state.items.map((i) => {
        const a = state.answers[i.id];
        return { id: i.id, split: i.split, language: i.language, source: i.source, text: a.text, flags: a.flags, note: a.note };
      });
      download("edited.jsonl", rows);
      setStatus(`صُدّر ${rows.length} عنصراً إلى edited.jsonl.`);
    } else {
      const rows = state.items
        .filter((i) => complete(i.id))
        .map((i) => ({ id: i.id, rating: state.answers[i.id].rating, note: state.answers[i.id].note }));
      download("ratings.jsonl", rows);
      setStatus(`صُدّر ${rows.length} من ${state.items.length} تقييماً إلى ratings.jsonl.`);
    }
  }

  // ---------- wiring ----------

  function setMode(mode) {
    state.mode = mode;
    state.items = [];
    $("work").hidden = true;
    $("annotator-field").hidden = mode !== "label";
    $("resume-field").hidden = true;
    $("file-label").textContent = FILE_LABEL[mode];
    setStatus("");
  }

  buildQuestions();
  buildChoices();
  document.querySelectorAll('input[name="mode"]').forEach((input) => input.addEventListener("change", () => setMode(input.value)));
  $("annotator").addEventListener("change", (event) => {
    state.annotator = event.target.value;
    if (state.items.length) setMode(state.mode);
  });
  $("file").addEventListener("change", (event) => readFile(event.target, loadItems));
  $("resume").addEventListener("change", (event) => readFile(event.target, resumeFromExport));
  $("unclear").addEventListener("change", (event) => {
    state.answers[current().id].unclear = event.target.checked;
    save();
  });
  $("note").addEventListener("input", (event) => {
    state.answers[current().id].note = event.target.value;
    save();
    renderMeta();
  });
  $("edit-text").addEventListener("input", (event) => {
    state.answers[current().id].text = event.target.value;
    save();
    renderMeta();
  });
  $("prev").addEventListener("click", () => go(state.index - 1));
  $("next").addEventListener("click", () => go(state.index + 1));
  $("next-open").addEventListener("click", () => {
    const open = state.items.findIndex((i) => !touched(i.id) || !complete(i.id));
    go(open === -1 ? state.index : open);
  });
  $("export").addEventListener("click", exportFile);
  setMode("label");
})();
