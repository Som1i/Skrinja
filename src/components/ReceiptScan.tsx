"use client";

import { Camera, ScanLine, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { suggestCategory } from "@/lib/ai/categorize";
import { addDays, date as fmtDate, money, today } from "@/lib/format";
import { parseReceiptText, receiptSvg } from "@/lib/receipt";
import { matchCategory } from "@/lib/rules";
import { useStore } from "@/lib/store";
import type { Transaction } from "@/lib/types";
import { Modal } from "./ui";

/** Vzorčni računi: prototip nima strežnika s Tesseractom, zato je »prepoznano« besedilo vnaprej znano. */
function samples() {
  const d = (n: number) => {
    const [y, m, dd] = addDays(today(), -n).split("-");
    return `${dd}.${m}.${y}`;
  };
  return [
    {
      id: "mercator",
      label: "Mercator",
      text: `MERCATOR d.d.\nHipermarket Šiška\nDunajska 22, Ljubljana\nDŠ: SI45884595\n\nMleko 3,5 % 1 l         1,19\nKruh polnozrnati        2,49\nJabolka 1,2 kg          2,63\nSir Gauda 400 g         4,79\nTestenine 500 g         1,39\nKava mleta 500 g        6,99\nJogurt 4x               3,99\n\nSKUPAJ EUR             23,47\nPlačano s kartico\nDatum: ${d(1)} 17:42\nHvala za nakup!`,
    },
    {
      id: "petrol",
      label: "Petrol",
      text: `PETROL d.d.\nBS Ljubljana Tržaška\n\nQ Max 95   34,12 l x 1,533\n                       52,30\nDDV 22 %                9,43\n\nZA PLAČILO EUR         52,30\nDatum: ${d(0)}  08:15\nRačun št. 2026-118-4451`,
    },
    {
      id: "kavarna",
      label: "Kavarna",
      text: `KAVARNA CACAO\nPetkovškovo nabrežje 3\nLjubljana\n\n2x Kava z mlekom        4,40\n1x Rogljič              2,40\n\nSKUPAJ                  6,80\nDatum: ${d(2)} 10:05\nEOR: 7f3a-91c2`,
    },
  ];
}

async function downscale(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, 640 / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.6);
}

export default function ReceiptScan({ onClose, onResult }: { onClose: () => void; onResult: (preset: Partial<Transaction>) => void }) {
  const { state } = useStore();
  const [list] = useState(samples);
  const [text, setText] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [uploaded, setUploaded] = useState(false);
  const [keepImage, setKeepImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const parsed = parseReceiptText(text);
  const ready = parsed.amount !== null;

  function pickSample(i: number) {
    setBusy(true);
    setUploaded(false);
    setImage(receiptSvg(list[i].text));
    setText("");
    // Simulirana obdelava na strežniku (OCR).
    setTimeout(() => {
      setText(list[i].text);
      setBusy(false);
    }, 700);
  }

  async function onFile(f?: File) {
    if (!f) return;
    if (f.size > 10 * 1024 * 1024) return;
    setUploaded(true);
    setText("");
    try {
      setImage(await downscale(f));
    } catch {
      setImage(null);
    }
  }

  function use() {
    if (parsed.amount === null) return;
    const payee = parsed.merchant || "Nakup";
    const amount = -parsed.amount;
    const cat = matchCategory(state.rules, { payee, memo: "" }) ?? suggestCategory(state, { payee, memo: "", amount })?.categoryId ?? null;
    onResult({
      amount,
      payee,
      date: parsed.date ?? today(),
      memo: "Skeniran račun",
      splits: [{ categoryId: cat, amount }],
      receipt: { text, image: keepImage && image ? image : undefined, time: new Date().toISOString() },
    });
  }

  return (
    <Modal
      title="Skeniraj račun"
      wide
      onClose={onClose}
      icon={<ScanLine size={20} style={{ color: "var(--accent-strong)" }} />}
      footer={
        <>
          <button className="btn ghost" onClick={onClose}>Prekliči</button>
          <button className="btn primary" disabled={!ready || busy} onClick={use}>Uporabi podatke</button>
        </>
      }
    >
      <div className="scan">
        <div className="stack" style={{ gap: 12 }}>
          <div className="row wrap" style={{ gap: 8 }}>
            <button className="btn" onClick={() => fileRef.current?.click()}><Camera size={15} /> Fotografiraj ali naloži</button>
            <input ref={fileRef} type="file" accept="image/jpeg,image/png" capture="environment" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </div>
          <div className="small muted">ali izberi vzorčni račun:</div>
          <div className="row wrap" style={{ gap: 8 }}>
            {list.map((s, i) => <button key={s.id} className="chip" onClick={() => pickSample(i)}>{s.label}</button>)}
          </div>
          <div className="scan-preview">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={image} alt="Predogled računa" />
            ) : (
              <div className="muted small" style={{ textAlign: "center" }}><Upload size={22} /><br />JPEG ali PNG, do 10 MB</div>
            )}
            {busy && <div className="scan-busy"><span className="spin" /> Prepoznavam besedilo …</div>}
          </div>
          <label className="row small" style={{ gap: 8 }}>
            <input type="checkbox" className="checkbox" checked={keepImage} onChange={(e) => setKeepImage(e.target.checked)} disabled={!image} />
            Shrani sliko kot prilogo transakcije
          </label>
        </div>

        <div className="stack" style={{ gap: 12 }}>
          <div className="field">
            <label htmlFor="ocr-text">Prepoznano besedilo</label>
            <textarea id="ocr-text" className="textarea mono" rows={11} value={text} onChange={(e) => setText(e.target.value)} placeholder={uploaded ? "V prototipu OCR na strežniku ne teče. Prepiši ali prilepi besedilo računa, razčlenjevalnik ga prebere." : "Tu se prikaže besedilo, ki ga prebere OCR."} />
          </div>
          <div className="scan-result">
            <div><span className="small muted">Trgovec</span><strong>{parsed.merchant || "—"}</strong></div>
            <div><span className="small muted">Datum</span><strong>{parsed.date ? fmtDate(parsed.date) : "—"}</strong></div>
            <div><span className="small muted">Znesek</span><strong className="num">{parsed.amount !== null ? money(parsed.amount) : "—"}</strong></div>
          </div>
          <p className="small muted" style={{ margin: 0 }}>
            Podatke boš pred shranjevanjem še preveril v obrazcu. V izdaji 1.1 sliko obdela Tesseract na tvojem strežniku; slika se po prepoznavi izbriše, razen če jo shraniš.
          </p>
        </div>
      </div>
    </Modal>
  );
}
