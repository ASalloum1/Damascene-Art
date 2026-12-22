// The owner's adjudication of the second-labeller sample for the #120 benchmark. Opened from
// disk; no server, no network. It reads adjudication.sheet.jsonl (id, edited text, the emotions
// annotators A and B disagree on, and both label sets) and exports adjudication.jsonl in the
// shape the freeze reads: {"id", "disagree", "A", "B", "final", "decided": true,
// "adjudicator": "owner", "note"}. Agreed emotions keep the shared answer; the owner picks each
// disputed one. A file with any other field (intended emotions, the generator, ...) is refused.
(() => {
  "use strict";

  const Q = window.BENCHMARK_QUESTIONS;
  const EMOTIONS = Q.emotions;
  const AR = Object.fromEntries(Q.questions.map((q) => [q.emotion, q.ar]));
  const ALLOWED = ["id", "text", "disagree", "A", "B"];
  const CHOICES = [["1", "نعم، موجود"], ["0", "لا، غير موجود"]];
  const WHO = { A: "المصنّف الأول", B: "المصنّف الثاني" };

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
      if (!saved || !saved.answers) return 0;
      let restored = 0;
      for (const item of state.items) {
        const old = saved.answers[item.id];
        if (!old || !old.picks || typeof old.picks !== "object") continue;
        let any = false;
        for (const e of item.disagree) {
          if (old.picks[e] === 0 || old.picks[e] === 1) {
            state.answers[item.id].picks[e] = old.picks[e];
            any = true;
          }
        }
        if (typeof old.note === "string") state.answers[item.id].note = old.note;
        if (any) restored += 1;
      }
      state.index = Math.min(Number(saved.index) || 0, state.items.length - 1);
      return restored;
    } catch (_) {
      return 0; /* unreadable storage: start fresh */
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

  const isVector = (v) =>
    v && typeof v === "object" && !Array.isArray(v) &&
    JSON.stringify(Object.keys(v)) === JSON.stringify(EMOTIONS) &&
    EMOTIONS.every((e) => v[e] === 0 || v[e] === 1);

  function validate(rows) {
    const extra = [...new Set(rows.flatMap((r) => Object.keys(r).filter((k) => !ALLOWED.includes(k))))];
    if (extra.length) {
      throw new Error(`هذا الملف يحوي حقولاً لا تخص الحسم (${extra.join("، ")})، فلم يُفتح. افتح adjudication.sheet.jsonl كما كتبه أمر البناء.`);
    }
    const seen = new Set();
    return rows.map((r, n) => {
      const line = `السطر ${n + 1}`;
      if (typeof r.id !== "string" || typeof r.text !== "string") throw new Error(`${line} يحتاج id وtext.`);
      if (seen.has(r.id)) throw new Error(`المعرّف ${r.id} مكرر.`);
      seen.add(r.id);
      if (!isVector(r.A) || !isVector(r.B)) throw new Error(`${line}: A وB يحتاجان المشاعر الست بالترتيب، كل منها 0 أو 1.`);
      const differ = EMOTIONS.filter((e) => r.A[e] !== r.B[e]);
      if (!Array.isArray(r.disagree) || JSON.stringify(r.disagree) !== JSON.stringify(differ) || !differ.length) {
        throw new Error(`${line}: disagree لا يطابق الخلاف بين A وB.`);
      }
      return { id: r.id, text: r.text, disagree: differ, A: r.A, B: r.B };
    });
  }

  function loadItems(rows, fileName) {
    const items = validate(rows);
    state.items = items;
    state.index = 0;
    state.answers = Object.fromEntries(
      items.map((i) => [i.id, { picks: Object.fromEntries(i.disagree.map((e) => [e, null])), note: "" }]),
    );
    state.storageKey = ["damascene-adjudication", fileName, items.length, hashIds(items)].join(":");
    const restored = restore();
    $("work").hidden = false;
    const kept = restored ? `، واستُعيدت قرارات ${restored} عنصراً محفوظة في هذا المتصفح` : "";
    setStatus(`فُتح ${items.length} عنصراً${kept}.`);
    render();
  }

  // ---------- rendering ----------

  const current = () => state.items[state.index];
  const complete = (id) => Object.values(state.answers[id].picks).every((v) => v === 0 || v === 1);
  const said = (v) => (v ? "نعم" : "لا");

  function renderDisputed() {
    const item = current();
    const host = $("disputed");
    host.replaceChildren();
    item.disagree.forEach((e) => {
      const row = document.createElement("div");
      row.className = "question";
      row.setAttribute("role", "radiogroup");
      const promptId = `q-${e}`;
      row.setAttribute("aria-labelledby", promptId);
      const prompt = document.createElement("div");
      prompt.id = promptId;
      prompt.className = "prompt";
      const strong = document.createElement("strong");
      strong.textContent = AR[e].label;
      const question = document.createElement("span");
      question.textContent = AR[e].question;
      const votes = document.createElement("p");
      votes.className = "votes";
      votes.textContent = `${WHO.A}: ${said(item.A[e])} · ${WHO.B}: ${said(item.B[e])}`;
      prompt.append(strong, question, votes);
      const details = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "متى نعم ومتى لا";
      const yes = document.createElement("p");
      yes.textContent = AR[e].yes;
      const no = document.createElement("p");
      no.textContent = AR[e].no;
      details.append(summary, yes, no);
      const choices = document.createElement("div");
      choices.className = "choices";
      CHOICES.forEach(([value, text]) => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "radio";
        input.name = `pick-${e}`;
        input.value = value;
        input.checked = state.answers[item.id].picks[e] === Number(value);
        input.addEventListener("change", () => {
          state.answers[item.id].picks[e] = Number(value);
          save();
          renderMeta();
        });
        label.append(input, document.createTextNode(text));
        choices.append(label);
      });
      row.append(prompt, choices, details);
      host.append(row);
    });
  }

  function renderAgreed() {
    const item = current();
    const agreed = EMOTIONS.filter((e) => !item.disagree.includes(e));
    const yes = agreed.filter((e) => item.A[e]).map((e) => AR[e].label);
    const no = agreed.filter((e) => !item.A[e]).map((e) => AR[e].label);
    $("agreed").textContent = [
      yes.length ? `موجود: ${yes.join("، ")}` : "",
      no.length ? `غير موجود: ${no.join("، ")}` : "",
    ].filter(Boolean).join(" · ");
  }

  function renderMeta() {
    const done = state.items.filter((i) => complete(i.id)).length;
    $("position").textContent = `العنصر ${state.index + 1} من ${state.items.length} · اكتمل ${done}`;
    $("meter").max = state.items.length;
    $("meter").value = done;
    $("prev").disabled = state.index === 0;
    $("next").disabled = state.index === state.items.length - 1;
    const open = state.items.length - done;
    $("export-hint").textContent = `${open ? `${open} عنصراً لم يكتمل بعد؛ ` : ""}يصدّر العناصر المكتملة فقط، والتجميد يحتاجها كلها. احفظ الملف باسم adjudication.jsonl.`;
  }

  function render() {
    const item = current();
    $("item-id").textContent = item.id;
    $("text").textContent = item.text;
    $("note").value = state.answers[item.id].note;
    renderDisputed();
    renderAgreed();
    renderMeta();
  }

  function go(index) {
    state.index = Math.max(0, Math.min(index, state.items.length - 1));
    save();
    render();
    $("work").scrollIntoView({ block: "start" });
  }

  // ---------- export ----------

  function finalOf(item) {
    const picks = state.answers[item.id].picks;
    return Object.fromEntries(EMOTIONS.map((e) => [e, item.disagree.includes(e) ? picks[e] : item.A[e]]));
  }

  function exportFile() {
    const rows = state.items.filter((i) => complete(i.id)).map((i) => ({
      id: i.id, disagree: i.disagree, A: i.A, B: i.B, final: finalOf(i),
      decided: true, adjudicator: "owner", note: state.answers[i.id].note,
    }));
    const blob = new Blob(rows.map((r) => JSON.stringify(r) + "\n"), { type: "application/x-ndjson" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = "adjudication.jsonl";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setStatus(`صُدّر ${rows.length} من ${state.items.length} عنصراً إلى adjudication.jsonl.`);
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
