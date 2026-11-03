"use client";

import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, WandSparkles } from "lucide-react";
import { useState } from "react";
import { reapplyRules, upsertRule } from "@/lib/actions";
import { uid } from "@/lib/format";
import { ruleLabel, ruleMatches } from "@/lib/rules";
import { useStore } from "@/lib/store";
import type { Rule, RuleField, RuleOp } from "@/lib/types";
import { CategorySelect, Empty, Modal, categoryName } from "../ui";

export default function RulesView() {
  const { state, update, notify } = useStore();
  const [edit, setEdit] = useState<Rule | null>(null);

  function move(i: number, dir: -1 | 1) {
    update((d) => {
      const j = i + dir;
      if (j < 0 || j >= d.rules.length) return;
      [d.rules[i], d.rules[j]] = [d.rules[j], d.rules[i]];
    });
  }

  function remove(r: Rule) {
    update((d) => {
      d.rules = d.rules.filter((x) => x.id !== r.id);
    });
    notify(`Pravilo »${r.value}« je izbrisano.`, "info");
  }

  const matches = (r: Rule) => state.transactions.filter((t) => !t.transferId && ruleMatches(r, t)).length;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-head" style={{ marginBottom: 0 }}>
        <p style={{ margin: 0, maxWidth: 640 }}>
          Pravila samodejno razvrstijo nove transakcije ob uvozu in sinhronizaciji. Uporabi se prvo ujemajoče pravilo, ročna
          izbira kategorije pa ima vedno prednost.
        </p>
        <button className="btn primary" onClick={() => setEdit({ id: "", field: "payee", op: "vsebuje", value: "", categoryId: state.categories[0]?.id ?? "" })}>
          <Plus size={16} /> Novo pravilo
        </button>
      </div>

      <section className="card">
        {state.rules.length === 0 ? (
          <Empty icon={<WandSparkles size={26} />} title="Ni pravil">
            <p className="small">Dodaj pravilo, npr. prejemnik vsebuje »Mercator« → Hrana.</p>
          </Empty>
        ) : (
          <div className="list">
            {state.rules.map((r, i) => (
              <div key={r.id} className="list-item">
                <span className="badge" style={{ minWidth: 30, justifyContent: "center" }}>{i + 1}</span>
                <div className="grow">
                  <div style={{ fontWeight: 600 }}>{ruleLabel(r)}</div>
                  <div className="small muted">→ {categoryName(state, r.categoryId)} · ujema se s {matches(r)} transakcijami</div>
                </div>
                <div className="row" style={{ gap: 4 }}>
                  <button className="btn ghost icon sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Višja prioriteta"><ArrowUp size={15} /></button>
                  <button className="btn ghost icon sm" onClick={() => move(i, 1)} disabled={i === state.rules.length - 1} aria-label="Nižja prioriteta"><ArrowDown size={15} /></button>
                  <button className="btn ghost icon sm" onClick={() => setEdit(r)} aria-label={`Uredi pravilo ${r.value}`}><Pencil size={15} /></button>
                  <button className="btn ghost icon sm" onClick={() => remove(r)} aria-label={`Izbriši pravilo ${r.value}`} style={{ color: "var(--neg)" }}><Trash2 size={15} /></button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {edit && (
        <RuleForm
          rule={edit}
          onClose={() => setEdit(null)}
          onSave={(r) => {
            let n = 0;
            update((d) => {
              upsertRule(d, r.id ? r : { ...r, id: uid("r-") });
              n = reapplyRules(d);
            });
            notify(`Pravilo shranjeno${n ? `; uporabljeno na ${n} nepotrjenih transakcijah` : ""}.`);
            setEdit(null);
          }}
        />
      )}
    </div>
  );
}

function RuleForm({ rule, onClose, onSave }: { rule: Rule; onClose: () => void; onSave: (r: Rule) => void }) {
  const { state } = useStore();
  const [r, setR] = useState(rule);
  const preview = r.value.trim() ? state.transactions.filter((t) => !t.transferId && ruleMatches(r, t)).slice(0, 4) : [];

  return (
    <Modal title={rule.id ? "Uredi pravilo" : "Novo pravilo"} onClose={onClose} icon={<WandSparkles size={20} style={{ color: "var(--accent-strong)" }} />} footer={
      <>
        <button className="btn ghost" onClick={onClose}>Prekliči</button>
        <button className="btn primary" disabled={!r.value.trim() || !r.categoryId} onClick={() => onSave({ ...r, value: r.value.trim() })}>Shrani</button>
      </>
    }>
      <div className="stack">
        <div className="form-grid">
          <div className="field">
            <label htmlFor="rf-field">Polje</label>
            <select id="rf-field" className="select" value={r.field} onChange={(e) => setR({ ...r, field: e.target.value as RuleField })}>
              <option value="payee">Prejemnik</option>
              <option value="memo">Opomba / namen</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="rf-op">Pogoj</label>
            <select id="rf-op" className="select" value={r.op} onChange={(e) => setR({ ...r, op: e.target.value as RuleOp })}>
              <option value="vsebuje">vsebuje</option>
              <option value="je">je enak</option>
              <option value="zacne">se začne z</option>
            </select>
          </div>
          <div className="field full">
            <label htmlFor="rf-val">Vrednost</label>
            <input id="rf-val" className="input" placeholder="npr. Mercator" value={r.value} onChange={(e) => setR({ ...r, value: e.target.value })} autoFocus />
            <span className="hint">Velike in male črke ter šumniki niso pomembni.</span>
          </div>
          <div className="field full">
            <label htmlFor="rf-cat">Kategorija</label>
            <CategorySelect id="rf-cat" state={state} value={r.categoryId} onChange={(v) => setR({ ...r, categoryId: v ?? "" })} allowNone={false} />
          </div>
        </div>
        {preview.length > 0 && (
          <div className="small muted">
            Ujema se npr. z: {preview.map((t) => t.payee).filter((v, i, a) => a.indexOf(v) === i).join(", ")}
          </div>
        )}
      </div>
    </Modal>
  );
}
