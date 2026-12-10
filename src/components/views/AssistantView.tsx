"use client";

import { Bot, Check, ListChecks, MessageSquarePlus, Send, Trash2, Undo2, Wrench, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { confirmAction, rejectAction, undoAction } from "@/lib/actions";
import { EXAMPLES, SYSTEM_PROMPT, ask } from "@/lib/ai/assistant";
import { TOOL_INFO } from "@/lib/ai/tools";
import { dateTime, uid } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { ChatMessage, Conversation } from "@/lib/types";
import { useUI } from "../App";
import { Empty } from "../ui";

const STATUS_LABEL = { caka: "Čaka na potrditev", potrjeno: "Potrjeno", zavrnjeno: "Zavrnjeno", razveljavljeno: "Razveljavljeno" } as const;

export default function AssistantView({ compact = false }: { compact?: boolean }) {
  const { state, update, notify } = useStore();
  const { go, showTransactions } = useUI();
  const convs = [...state.conversations].sort((a, b) => b.updated.localeCompare(a.updated));
  const [activeId, setActiveId] = useState<string | null>(convs[0]?.id ?? null);
  const active = state.conversations.find((c) => c.id === activeId) ?? null;
  const [input, setInput] = useState("");
  const [thinking, setThinking] = useState<string[] | null>(null); // imena orodij, ki se »kličejo«
  const [stream, setStream] = useState<{ id: string; shown: number } | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [active?.messages.length, thinking, stream?.shown]);

  // Sproten prikaz odgovora (v izdaji 1.1 prek SSE).
  useEffect(() => {
    if (!stream) return;
    const msg = active?.messages.find((m) => m.id === stream.id);
    const done = !msg || stream.shown >= msg.text.length;
    const t = setTimeout(() => setStream(done ? null : { id: stream.id, shown: stream.shown + 6 }), 14);
    return () => clearTimeout(t);
  }, [stream, active]);

  if (!state.settings.aiEnabled) {
    return (
      <section className="card">
        <Empty icon={<Bot size={26} />} title="AI pomočnik je izklopljen">
          <p className="small">AI funkcije so neobvezen profil »ai« in potrebujejo lokalni jezikovni model (Ollama). Vklopiš jih v nastavitvah.</p>
          <div className="row" style={{ justifyContent: "center", marginTop: 12 }}>
            <button className="btn primary" onClick={() => go("nastavitve")}>Odpri nastavitve</button>
          </div>
        </Empty>
      </section>
    );
  }

  function send(text: string) {
    const q = text.trim();
    if (!q || thinking) return;
    const now = new Date().toISOString();
    const userMsg: ChatMessage = { id: uid("m-"), role: "uporabnik", text: q, time: now };
    // ID-je ustvarimo zunaj posodobitve stanja (React jo lahko izvede večkrat).
    const convId = activeId && state.conversations.some((c) => c.id === activeId) ? activeId : uid("p-");
    update((d) => {
      let c = d.conversations.find((x) => x.id === convId);
      if (!c) {
        c = { id: convId, title: q.length > 42 ? `${q.slice(0, 40)}…` : q, created: now, updated: now, messages: [] };
        d.conversations.push(c);
      }
      c.messages.push(userMsg);
      c.updated = now;
    });
    setActiveId(convId);
    setInput("");

    const reply = ask(state, q);
    setThinking(reply.tools.map((t) => t.name));
    setTimeout(() => {
      const msg: ChatMessage = {
        id: uid("m-"),
        role: "pomocnik",
        text: reply.text,
        time: new Date().toISOString(),
        tools: reply.tools,
        txIds: reply.txIds,
        action: reply.action,
      };
      update((d) => {
        const c = d.conversations.find((x) => x.id === convId);
        if (!c) return;
        c.messages.push(msg);
        c.updated = msg.time;
      });
      setThinking(null);
      setStream({ id: msg.id, shown: 0 });
    }, 450 + reply.tools.length * 350);
  }

  function newConversation() {
    setActiveId(null);
    setInput("");
    inputRef.current?.focus();
  }

  const chat = (
      <section className="card assistant-main" aria-label="Pogovor z AI pomočnikom">
        <div className="assistant-log" aria-live="polite">
          {!active || active.messages.length === 0 ? (
            <div className="assistant-hello">
              <div className="assistant-avatar lg"><Bot size={22} /></div>
              <h3>Vprašaj o svojih financah</h3>
              <p className="small muted">Odgovori so pripravljeni z AI in temeljijo samo na podatkih v Skrinji. Vsak znesek izračuna aplikacija.</p>
              <div className="chips">
                {EXAMPLES.map((e) => <button key={e} className="chip" onClick={() => send(e)}>{e}</button>)}
              </div>
            </div>
          ) : (
            active.messages.map((m) => (
              <Message
                key={m.id}
                m={m}
                text={stream?.id === m.id ? m.text.slice(0, stream.shown) : m.text}
                streaming={stream?.id === m.id}
                onShowTx={() => showTransactions(m.txIds ?? [], "Upoštevane v odgovoru AI pomočnika")}
                onConfirm={() => {
                  update((d) => { confirmAction(d, m.action!.id); });
                  notify("Dejanje je izvedeno in zapisano v dnevnik.");
                }}
                onReject={() => update((d) => rejectAction(d, m.action!.id))}
                onUndo={() => {
                  update((d) => { undoAction(d, m.action!.id); });
                  notify("Dejanje je razveljavljeno.", "info");
                }}
              />
            ))
          )}
          {thinking && (
            <div className="msg bot">
              <div className="assistant-avatar"><Bot size={16} /></div>
              <div className="bubble thinking">
                {thinking.length ? <><Wrench size={13} /> Kličem orodje <code>{thinking.join(", ")}</code> …</> : "Razmišljam …"}
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form
          className="assistant-input"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <textarea
            ref={inputRef}
            className="textarea"
            rows={1}
            placeholder="Npr. Koliko sem novembra porabil za hrano?"
            value={input}
            aria-label="Vprašanje za AI pomočnika"
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                send(input);
              }
            }}
          />
          <button className="btn primary" type="submit" disabled={!input.trim() || !!thinking} aria-label="Pošlji">
            <Send size={16} />
          </button>
        </form>
      </section>
  );
  if (compact) return chat;

  return (
    <div className="assistant">
      <aside className="card assistant-side">
        <button className="btn primary block" onClick={newConversation}>
          <MessageSquarePlus size={16} /> Nov pogovor
        </button>
        <div className="assistant-convs">
          {convs.length === 0 && <p className="small muted" style={{ margin: "6px 4px" }}>Še ni pogovorov.</p>}
          {convs.map((c) => (
            <ConvItem key={c.id} c={c} active={c.id === activeId} onOpen={() => setActiveId(c.id)} onDelete={() => {
              update((d) => {
                d.conversations = d.conversations.filter((x) => x.id !== c.id);
              });
              if (c.id === activeId) setActiveId(null);
            }} />
          ))}
        </div>
        {convs.length > 0 && (
          <div className="assistant-clear">
            {!confirmClear ? (
              <button className="btn ghost sm block" onClick={() => setConfirmClear(true)}><Trash2 size={14} /> Izbriši zgodovino</button>
            ) : (
              <div className="row wrap small" style={{ gap: 6 }}>
                <span className="grow">Izbrišem vse pogovore?</span>
                <button className="btn sm" onClick={() => setConfirmClear(false)}>Ne</button>
                <button className="btn sm danger" onClick={() => {
                  update((d) => { d.conversations = []; });
                  setActiveId(null);
                  setConfirmClear(false);
                  notify("Zgodovina pogovorov je izbrisana.");
                }}>Izbriši</button>
              </div>
            )}
          </div>
        )}
        <details className="assistant-info small">
          <summary>Kako deluje pomočnik</summary>
          <p>Model nima dostopa do baze. Podatke dobi le prek orodij, ki zneske izračunajo v aplikaciji.</p>
          <strong>Sistemski poziv</strong>
          <ul>{SYSTEM_PROMPT.map((r) => <li key={r}>{r}</li>)}</ul>
          <strong>Orodja</strong>
          <ul>{TOOL_INFO.map((t) => <li key={t.name}><code>{t.name}</code>{t.write ? " · pisanje, s potrditvijo" : ""}</li>)}</ul>
          <p className="muted">Prototip: model je simuliran v brskalniku. V izdaji 1.1 teče lokalno prek Ollama; podatki ne zapustijo strežnika.</p>
        </details>
      </aside>

      {chat}
    </div>
  );
}

function ConvItem({ c, active, onOpen, onDelete }: { c: Conversation; active: boolean; onOpen: () => void; onDelete: () => void }) {
  return (
    <div className="conv-item" aria-current={active ? "true" : undefined}>
      <button className="grow conv-open" onClick={onOpen}>
        <span className="ellipsis" style={{ display: "block", fontWeight: 500 }}>{c.title}</span>
        <span className="small muted">{dateTime(c.updated)}</span>
      </button>
      <button className="btn ghost icon sm" onClick={onDelete} aria-label={`Izbriši pogovor ${c.title}`} title="Izbriši pogovor">
        <Trash2 size={14} />
      </button>
    </div>
  );
}

function Message({
  m,
  text,
  streaming,
  onShowTx,
  onConfirm,
  onReject,
  onUndo,
}: {
  m: ChatMessage;
  text: string;
  streaming: boolean;
  onShowTx: () => void;
  onConfirm: () => void;
  onReject: () => void;
  onUndo: () => void;
}) {
  if (m.role === "uporabnik") {
    return (
      <div className="msg user">
        <div className="bubble">{m.text}</div>
      </div>
    );
  }
  const a = m.action;
  return (
    <div className="msg bot">
      <div className="assistant-avatar"><Bot size={16} /></div>
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="msg-meta small">
          <span className="badge accent">AI</span> Pomočnik · {dateTime(m.time)}
        </div>
        <div className="bubble">
          {text}
          {streaming && <span className="caret" aria-hidden="true" />}
        </div>
        {!streaming && (
          <>
            {a && (
              <div className={`action-card ${a.status}`}>
                <div className="small muted">{a.kind === "prenos" ? "Predlog prenosa med kategorijami" : "Predlog nove transakcije"}</div>
                <div style={{ fontWeight: 500 }}>{a.label}</div>
                <div className="row wrap" style={{ gap: 8, marginTop: 10 }}>
                  {a.status === "caka" ? (
                    <>
                      <button className="btn sm primary" onClick={onConfirm}><Check size={14} /> Potrdi</button>
                      <button className="btn sm" onClick={onReject}><X size={14} /> Zavrni</button>
                    </>
                  ) : (
                    <>
                      <span className={`badge ${a.status === "potrjeno" ? "pos" : ""}`}>{STATUS_LABEL[a.status]}</span>
                      {a.status === "potrjeno" && <button className="btn ghost sm" onClick={onUndo}><Undo2 size={14} /> Razveljavi</button>}
                    </>
                  )}
                </div>
              </div>
            )}
            <div className="row wrap msg-foot">
              {!!m.txIds?.length && (
                <button className="btn ghost sm" onClick={onShowTx}>
                  <ListChecks size={14} /> Upoštevane transakcije ({m.txIds.length})
                </button>
              )}
              {!!m.tools?.length && (
                <details className="tool-trace small">
                  <summary><Wrench size={12} /> {m.tools.length === 1 ? "1 klic orodja" : `${m.tools.length} klici orodij`}</summary>
                  {m.tools.map((t, i) => (
                    <div key={i} className="mono">
                      {t.name}({Object.entries(t.args).filter(([, v]) => v !== null && v !== "").map(([k, v]) => `${k}: ${v}`).join(", ")}) → {t.summary}
                    </div>
                  ))}
                </details>
              )}
              {!m.txIds?.length && !m.tools?.length && <span className="small muted">Brez klica orodij</span>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

