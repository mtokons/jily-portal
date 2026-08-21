"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  collection, getDocs, addDoc, doc, getDoc
} from "firebase/firestore";
import { db } from "../../lib/firebase";
import { recalculateItemStats } from "../../lib/inventoryHelpers";
import { logActivity } from "../../lib/activityLogger";

export default function PurchasePage() {
  const [itemsList, setItemsList] = useState([]);
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [transportCost, setTransportCost] = useState("");
  const [otherExpense, setOtherExpense] = useState("");
  
  // Array of item entries in this lot
  const [entries, setEntries] = useState([
    { mode: "existing", itemId: "", newName: "", newUnit: "box", newSellPrice: "", qty: "", buyPrice: "" }
  ]);

  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    (async () => {
      const snap = await getDocs(collection(db, "items"));
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort((a, b) => a.name.localeCompare(b.name));
      setItemsList(list);
      
      // Initialize first entry if list has items
      if (list.length > 0) {
        setEntries([
          { mode: "existing", itemId: list[0].id, newName: "", newUnit: "box", newSellPrice: "", qty: "", buyPrice: list[0].buyPrice || "" }
        ]);
      }
    })();
  }, []);

  function handleEntryChange(index, field, value) {
    const updated = [...entries];
    updated[index][field] = value;
    
    // Automatically fill buy price if item changes
    if (field === "itemId" && updated[index].mode === "existing") {
      const selected = itemsList.find(it => it.id === value);
      if (selected) {
        updated[index].buyPrice = selected.buyPrice || "";
      }
    }
    
    setEntries(updated);
  }

  function addEntryRow() {
    const defaultItemId = itemsList.length > 0 ? itemsList[0].id : "";
    const defaultBuyPrice = itemsList.length > 0 ? (itemsList[0].buyPrice || "") : "";
    setEntries([
      ...entries,
      { mode: "existing", itemId: defaultItemId, newName: "", newUnit: "box", newSellPrice: "", qty: "", buyPrice: defaultBuyPrice }
    ]);
  }

  function removeEntryRow(index) {
    if (entries.length === 1) return; // Keep at least one row
    setEntries(entries.filter((_, i) => i !== index));
  }

  // Calculate totals
  const subtotal = entries.reduce((sum, entry) => {
    return sum + (Number(entry.qty) || 0) * (Number(entry.buyPrice) || 0);
  }, 0);
  
  const grandTotal = subtotal + (Number(transportCost) || 0) + (Number(otherExpense) || 0);

  async function handleSubmit(e) {
    e.preventDefault();
    if (saving) return;

    // Validate entries
    const valid = entries.every(entry => {
      if (entry.mode === "existing") {
        return entry.itemId && Number(entry.qty) > 0 && Number(entry.buyPrice) >= 0;
      } else {
        return entry.newName && entry.newSellPrice && Number(entry.qty) > 0 && Number(entry.buyPrice) >= 0;
      }
    });

    if (!valid) {
      alert("Please ensure all items have valid quantities, prices, and names.");
      return;
    }

    setSaving(true);

    try {
      const dbItems = [...itemsList];
      const purchaseItems = [];
      const updatedItemIds = new Set();

      // Process each entry in the lot
      for (const entry of entries) {
        let targetItemId = entry.itemId;
        let itemCode = "";
        let itemName = "";

        if (entry.mode === "new") {
          const codeNum = dbItems.length + 1;
          const code = `JE-${String(codeNum).padStart(3, "0")}`;
          
          const newDoc = await addDoc(collection(db, "items"), {
            code,
            name: entry.newName,
            unit: entry.newUnit,
            initialStock: 0,
            initialBuyPrice: 0,
            buyPrice: Number(entry.buyPrice),
            sellPrice: Number(entry.newSellPrice),
            stock: 0
          });
          
          targetItemId = newDoc.id;
          itemCode = code;
          itemName = entry.newName;
          
          // Push to temporary list to update codeNum calculations
          dbItems.push({ id: targetItemId, code, name: itemName });
        } else {
          const selected = itemsList.find(it => it.id === targetItemId);
          itemCode = selected?.code || "";
          itemName = selected?.name || "";
        }

        purchaseItems.push({
          itemId: targetItemId,
          itemCode,
          itemName,
          qty: Number(entry.qty),
          buyPrice: Number(entry.buyPrice),
          purchaseCost: Number(entry.qty) * Number(entry.buyPrice)
        });

        updatedItemIds.add(targetItemId);
      }

      // Save the purchase lot
      await addDoc(collection(db, "purchases"), {
        date: date,
        timestamp: Date.now(),
        items: purchaseItems,
        itemIds: Array.from(updatedItemIds),
        purchaseCost: subtotal,
        transportCost: Number(transportCost) || 0,
        otherExpense: Number(otherExpense) || 0,
        landedTotal: grandTotal
      });

      // Recalculate stats for all affected items
      for (const itemId of updatedItemIds) {
        await recalculateItemStats(db, itemId);
      }

      await logActivity("Added Purchase", `Added lot with ${entries.length} items (Total: ${grandTotal} Tk)`);

      setSaving(false);
      setDone(true);
      
      // Reset form
      setTransportCost("");
      setOtherExpense("");
      setDate(new Date().toISOString().slice(0, 10));
    } catch (err) {
      console.error(err);
      alert("Error saving purchase lot");
      setSaving(false);
    }
  }

  if (done) {
    return (
      <div className="container">
        <div className="topbar">New Purchase</div>
        <div className="success-box">✅ Purchase Lot recorded, stocks & average buy prices updated!</div>
        <button className="submit-btn" onClick={() => {
          setDone(false);
          // Refresh lists
          window.location.reload();
        }}>
          Add Another Purchase Lot
        </button>
        <Link href="/" className="big-btn btn-gray" style={{ marginTop: 14 }}>
          Back to Home
        </Link>
      </div>
    );
  }

  return (
    <div className="container" style={{ maxWidth: 600 }}>
      <div className="topbar">New Purchase Lot</div>
      <Link href="/" className="back-link">&larr; Back</Link>

      <form className="card" onSubmit={handleSubmit}>
        <div className="section-title" style={{ marginTop: 0 }}>Lot Details</div>
        
        <label>Purchase Date</label>
        <input 
          type="date" 
          value={date} 
          onChange={(e) => setDate(e.target.value)} 
          required 
        />

        <div className="section-title">Items in Lot</div>
        
        {entries.map((entry, index) => (
          <div key={index} className="card" style={{ border: "1px solid #ddd", background: "#fafafa", position: "relative" }}>
            {entries.length > 1 && (
              <button 
                type="button" 
                onClick={() => removeEntryRow(index)} 
                style={{ 
                  position: "absolute", 
                  top: 8, 
                  right: 8, 
                  background: "#ffebee", 
                  color: "#c62828", 
                  border: "none", 
                  borderRadius: "50%", 
                  width: 24, 
                  height: 24, 
                  cursor: "pointer",
                  fontSize: 12,
                  fontWeight: "bold",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center"
                }}
              >
                &times;
              </button>
            )}

            <div className="tabs" style={{ width: "80%" }}>
              <div 
                className={`tab ${entry.mode === "existing" ? "active" : ""}`} 
                onClick={() => handleEntryChange(index, "mode", "existing")}
              >
                Existing Item
              </div>
              <div 
                className={`tab ${entry.mode === "new" ? "active" : ""}`} 
                onClick={() => handleEntryChange(index, "mode", "new")}
              >
                New Item
              </div>
            </div>

            {entry.mode === "existing" ? (
              <>
                <label>Item</label>
                <select 
                  value={entry.itemId} 
                  onChange={(e) => handleEntryChange(index, "itemId", e.target.value)}
                  required
                >
                  <option value="" disabled>Select Item</option>
                  {itemsList.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.stock || 0} {it.unit} in stock)
                    </option>
                  ))}
                </select>
              </>
            ) : (
              <>
                <label>New Item Name</label>
                <input 
                  value={entry.newName} 
                  onChange={(e) => handleEntryChange(index, "newName", e.target.value)} 
                  placeholder="e.g. Cadbury Bar" 
                  required 
                />

                <div style={{ display: "flex", gap: 10 }}>
                  <div style={{ flex: 1 }}>
                    <label>Unit</label>
                    <select 
                      value={entry.newUnit} 
                      onChange={(e) => handleEntryChange(index, "newUnit", e.target.value)}
                    >
                      <option value="box">box</option>
                      <option value="kg">kg</option>
                      <option value="carton">carton</option>
                      <option value="jar">jar</option>
                      <option value="pcs">pcs</option>
                    </select>
                  </div>
                  <div style={{ flex: 1 }}>
                    <label>Sell Price / Unit (Tk)</label>
                    <input
                      type="number"
                      inputMode="decimal"
                      value={entry.newSellPrice}
                      onChange={(e) => handleEntryChange(index, "newSellPrice", e.target.value)}
                      required
                    />
                  </div>
                </div>
              </>
            )}

            <div style={{ display: "flex", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <label>Quantity</label>
                <input
                  type="number"
                  inputMode="decimal"
                  value={entry.qty}
                  onChange={(e) => handleEntryChange(index, "qty", e.target.value)}
                  placeholder="0"
                  required
                />
              </div>
              <div style={{ flex: 1 }}>
                <label>Buy Price / Unit (Tk)</label>
                <input
                  type="number"
                  inputMode="decimal"
                  value={entry.buyPrice}
                  onChange={(e) => handleEntryChange(index, "buyPrice", e.target.value)}
                  placeholder="0"
                  required
                />
              </div>
            </div>
            
            <div style={{ textAlign: "right", marginTop: 8, fontSize: 13, fontWeight: "bold", color: "#666" }}>
              Total: {((Number(entry.qty) || 0) * (Number(entry.buyPrice) || 0)).toLocaleString()} Tk
            </div>
          </div>
        ))}

        <button 
          type="button" 
          onClick={addEntryRow}
          style={{ 
            width: "100%", 
            padding: 10, 
            background: "#e3f2fd", 
            color: "#1565c0", 
            border: "1px dashed #1565c0", 
            borderRadius: 8, 
            cursor: "pointer", 
            fontWeight: "bold", 
            marginBottom: 20 
          }}
        >
          + Add Another Item to Lot
        </button>

        <div className="section-title">Additional Landed Costs</div>
        <div style={{ display: "flex", gap: 10 }}>
          <div style={{ flex: 1 }}>
            <label>Transport Cost (Tk)</label>
            <input
              type="number"
              inputMode="decimal"
              value={transportCost}
              onChange={(e) => setTransportCost(e.target.value)}
              placeholder="0"
            />
          </div>
          <div style={{ flex: 1 }}>
            <label>Other Expense (Tk)</label>
            <input
              type="number"
              inputMode="decimal"
              value={otherExpense}
              onChange={(e) => setOtherExpense(e.target.value)}
              placeholder="0"
            />
          </div>
        </div>

        <div className="card" style={{ marginTop: 20, background: "#f0f4f0" }}>
          <div className="stat-row">
            <span className="stat-label">Items Subtotal</span>
            <span className="stat-value">{subtotal.toLocaleString()} Tk</span>
          </div>
          <div className="stat-row">
            <span className="stat-label">Additional Landed Costs</span>
            <span className="stat-value">{( (Number(transportCost) || 0) + (Number(otherExpense) || 0) ).toLocaleString()} Tk</span>
          </div>
          <div className="stat-row" style={{ borderTop: "2px solid #ccc", paddingTop: 8, marginTop: 4 }}>
            <span className="stat-label" style={{ fontWeight: "bold" }}>Grand Total (Landed Cost)</span>
            <span className="stat-value" style={{ fontSize: 18, color: "#1e5631" }}>{grandTotal.toLocaleString()} Tk</span>
          </div>
        </div>

        <button className="submit-btn" type="submit" disabled={saving}>
          {saving ? "Saving Lot..." : "Save Purchase Lot"}
        </button>
      </form>
    </div>
  );
}
