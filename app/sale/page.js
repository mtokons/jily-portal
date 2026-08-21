"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  collection, getDocs, addDoc, doc, updateDoc, increment,
} from "firebase/firestore";
import { db } from "../../lib/firebase";
import { recalculateItemStats } from "../../lib/inventoryHelpers";
import { logActivity } from "../../lib/activityLogger";

export default function SalePage() {
  const [items, setItems] = useState([]);
  const [itemId, setItemId] = useState("");
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("Cash");
  const [amountReceived, setAmountReceived] = useState("");
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    (async () => {
      const snap = await getDocs(collection(db, "items"));
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => a.name.localeCompare(b.name));
      setItems(list);
      if (list.length > 0) {
        setItemId(list[0].id);
        setPrice(list[0].sellPrice);
      }
    })();
  }, []);

  function onItemChange(id) {
    setItemId(id);
    const it = items.find((i) => i.id === id);
    if (it) setPrice(it.sellPrice);
  }

  const selectedItem = items.find((i) => i.id === itemId);
  const total = (Number(qty) || 0) * (Number(price) || 0);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!itemId || !qty || Number(qty) <= 0) return;
    setSaving(true);

    const received = paymentStatus === "Cash" ? total : Number(amountReceived) || 0;

    await addDoc(collection(db, "sales"), {
      date: new Date().toISOString().slice(0, 10),
      timestamp: Date.now(),
      itemId,
      itemCode: selectedItem?.code || "",
      itemName: selectedItem?.name || "",
      qty: Number(qty),
      price: Number(price),
      total,
      paymentStatus,
      amountReceived: received,
      amountDue: total - received,
    });

    await recalculateItemStats(db, itemId);

    await logActivity("Added Sale", `Sold ${qty}x ${selectedItem?.name} for ${total} Tk`);

    setSaving(false);
    setDone(true);
    setQty("");
    setAmountReceived("");
  }

  if (done) {
    return (
      <div className="container">
        <div className="topbar">New Sale</div>
        <div className="success-box">✅ Sale recorded!</div>
        <button className="submit-btn" onClick={() => setDone(false)}>
          Add Another Sale
        </button>
        <Link href="/" className="big-btn btn-gray" style={{ marginTop: 14 }}>
          Back to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="topbar">New Sale</div>
      <Link href="/" className="back-link">&larr; Back</Link>

      <form className="card" onSubmit={handleSubmit}>
        <label>Item</label>
        <select value={itemId} onChange={(e) => onItemChange(e.target.value)}>
          {items.map((it) => (
            <option key={it.id} value={it.id}>
              {it.name} ({it.stock} {it.unit} left)
            </option>
          ))}
        </select>

        <label>Quantity Sold</label>
        <input
          type="number"
          inputMode="decimal"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          placeholder={`in ${selectedItem?.unit || "units"}`}
          required
        />

        <label>Sell Price / Unit (Tk)</label>
        <input
          type="number"
          inputMode="decimal"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          required
        />

        <label>Payment</label>
        <div className="tabs">
          <div
            className={`tab ${paymentStatus === "Cash" ? "active" : ""}`}
            onClick={() => setPaymentStatus("Cash")}
          >
            Cash
          </div>
          <div
            className={`tab ${paymentStatus === "Due" ? "active" : ""}`}
            onClick={() => setPaymentStatus("Due")}
          >
            Due / Credit
          </div>
        </div>

        {paymentStatus === "Due" && (
          <>
            <label>Amount Received Now (Tk)</label>
            <input
              type="number"
              inputMode="decimal"
              value={amountReceived}
              onChange={(e) => setAmountReceived(e.target.value)}
              placeholder="0 if nothing received yet"
            />
          </>
        )}

        <div className="card" style={{ marginTop: 16, background: "#f0f4f0" }}>
          <div className="stat-row">
            <span className="stat-label">Total Sale</span>
            <span className="stat-value">{total.toLocaleString()} Tk</span>
          </div>
        </div>

        <button className="submit-btn" type="submit" disabled={saving}>
          {saving ? "Saving..." : "Save Sale"}
        </button>
      </form>
    </div>
  );
}
