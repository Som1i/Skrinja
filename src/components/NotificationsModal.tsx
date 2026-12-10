"use client";

import { Bell, CheckCheck, Settings } from "lucide-react";
import { useEffect } from "react";
import { dateTime } from "@/lib/format";
import { TYPE_LABEL } from "@/lib/notifications";
import { useStore } from "@/lib/store";
import { useUI } from "./App";
import { Empty, Modal } from "./ui";

const CHANNEL = { webpush: "Web Push", ntfy: "ntfy", aplikacija: "V aplikaciji" } as const;

export default function NotificationsModal({ onClose }: { onClose: () => void }) {
  const { state, update } = useStore();
  const { go } = useUI();
  const list = state.notifications;

  // Ob zaprtju označi vse kot prebrano.
  useEffect(
    () => () =>
      update((d) => {
        for (const n of d.notifications) n.read = true;
      }),
    [update],
  );

  return (
    <Modal
      title="Obvestila"
      onClose={onClose}
      icon={<Bell size={20} style={{ color: "var(--accent-strong)" }} />}
      footer={
        <>
          <button className="btn ghost" onClick={() => { onClose(); go("nastavitve"); }}><Settings size={15} /> Nastavitve obvestil</button>
          <button className="btn" onClick={onClose}><CheckCheck size={15} /> Zapri</button>
        </>
      }
    >
      {!state.notificationSettings.enabled && (
        <div className="banner warn" style={{ marginBottom: 12 }}><Bell size={18} /><div className="small">Obvestila so izklopljena.</div></div>
      )}
      {list.length === 0 ? (
        <Empty icon={<Bell size={24} />} title="Ni obvestil" />
      ) : (
        <div className="notif-list">
          {list.map((n) => (
            <div key={n.id} className={`notif ${n.read ? "" : "unread"}`}>
              <div className="row between small muted">
                <span>{TYPE_LABEL[n.type]}</span>
                <span>{dateTime(n.time)} · {CHANNEL[n.channel]}</span>
              </div>
              <div style={{ fontWeight: 500 }}>{n.title}</div>
              <div className="small">{n.body}</div>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}
