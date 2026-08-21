"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { 
  collection, getDocs, doc, updateDoc, deleteDoc, getDoc, setDoc 
} from "firebase/firestore";
import { db } from "../../lib/firebase";
import { 
  recalculateItemStats, 
  recalculateAllItems, 
  reconstructInventoryHistory 
} from "../../lib/inventoryHelpers";
import { logActivity } from "../../lib/activityLogger";

export default function ReportsPage() {
  const [tab, setTab] = useState("pnl-overview");
  const [adjustTab, setAdjustTab] = useState("items");
  const [loading, setLoading] = useState(true);
  
  const [items, setItems] = useState([]);
  const [sales, setSales] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [history, setHistory] = useState([]);
  const [activityLogs, setActivityLogs] = useState([]);

  // Modal editing states
  const [editingItem, setEditingItem] = useState(null);
  const [editingPurchase, setEditingPurchase] = useState(null);
  const [editingSale, setEditingSale] = useState(null);

  // Cash report override editing state
  const [newStockPurchasedOverride, setNewStockPurchasedOverride] = useState(2930);
  const [isEditingCashOverride, setIsEditingCashOverride] = useState(false);
  const [cashOverrideInput, setCashOverrideInput] = useState("");

  // Cash reconciliation states
  const [physicalCashCounted, setPhysicalCashCounted] = useState(0);
  const [discrepancyNotes, setDiscrepancyNotes] = useState("");
  const [savingRecon, setSavingRecon] = useState(false);

  // Dialog Refs
  const itemDialogRef = useRef(null);
  const purchaseDialogRef = useRef(null);
  const saleDialogRef = useRef(null);

  async function loadData() {
    setLoading(true);
    const [itemsSnap, salesSnap, purchasesSnap, settingsSnap, reconSnap, logsSnap] = await Promise.all([
      getDocs(collection(db, "items")),
      getDocs(collection(db, "sales")),
      getDocs(collection(db, "purchases")),
      getDoc(doc(db, "settings", "cashReport")),
      getDoc(doc(db, "settings", "cashReconciliation")),
      getDocs(collection(db, "activityLogs")),
    ]);
    const itemsList = itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const salesList = salesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const purchasesList = purchasesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    itemsList.sort((a, b) => a.name.localeCompare(b.name));
    salesList.sort((a, b) => b.date.localeCompare(a.date));
    purchasesList.sort((a, b) => b.date.localeCompare(a.date));

    if (settingsSnap.exists()) {
      const overrideVal = Number(settingsSnap.data().newStockPurchasedOverride ?? 2930);
      setNewStockPurchasedOverride(overrideVal);
      setCashOverrideInput(String(overrideVal));
    }

    if (reconSnap.exists()) {
      setPhysicalCashCounted(Number(reconSnap.data().physicalCashCounted ?? 0));
      setDiscrepancyNotes(reconSnap.data().discrepancyNotes ?? "");
    }

    const logsList = logsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    logsList.sort((a, b) => b.timestamp - a.timestamp);

    setItems(itemsList);
    setSales(salesList);
    setPurchases(purchasesList);
    setHistory(reconstructInventoryHistory(itemsList, purchasesList, salesList));
    setActivityLogs(logsList);
    setLoading(false);
  }

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Open modals
  const openEditItem = (item) => {
    setEditingItem({ ...item, originalStock: item.stock });
    itemDialogRef.current?.showModal();
  };

  const openEditPurchase = (purchase) => {
    setEditingPurchase({ 
      ...purchase,
      items: purchase.items ? purchase.items.map(it => ({ ...it })) : []
    });
    purchaseDialogRef.current?.showModal();
  };

  const openEditSale = (sale) => {
    setEditingSale({ ...sale });
    saleDialogRef.current?.showModal();
  };

  // Save changes
  const saveItem = async (e) => {
    e.preventDefault();
    if (!editingItem) return;

    const stockDiff = (Number(editingItem.stock) || 0) - (Number(editingItem.originalStock) || 0);
    const newStockAdjustmentQty = (Number(editingItem.stockAdjustmentQty) || 0) + stockDiff;
    
    const ref = doc(db, "items", editingItem.id);
    await updateDoc(ref, {
      name: editingItem.name,
      unit: editingItem.unit,
      initialStock: Number(editingItem.initialStock ?? 0),
      stockAdjustmentQty: newStockAdjustmentQty,
      initialBuyPrice: Number(editingItem.initialBuyPrice ?? 0),
      sellPrice: Number(editingItem.sellPrice ?? 0),
    });

    await recalculateItemStats(db, editingItem.id);
    
    await logActivity("Edited Item", `Updated ${editingItem.name} (Stock changed by ${stockDiff})`);

    itemDialogRef.current?.close();
    setEditingItem(null);
    await loadData();
  };

  const savePurchase = async (e) => {
    e.preventDefault();
    if (!editingPurchase) return;

    const subtotal = editingPurchase.items.reduce((sum, it) => sum + (Number(it.qty) || 0) * (Number(it.buyPrice) || 0), 0);
    const landedTotal = subtotal + Number(editingPurchase.transportCost || 0) + Number(editingPurchase.otherExpense || 0);

    const ref = doc(db, "purchases", editingPurchase.id);
    const itemIds = editingPurchase.items.map(it => it.itemId);

    await updateDoc(ref, {
      date: editingPurchase.date,
      transportCost: Number(editingPurchase.transportCost || 0),
      otherExpense: Number(editingPurchase.otherExpense || 0),
      purchaseCost: subtotal,
      landedTotal: landedTotal,
      items: editingPurchase.items.map(it => ({
        ...it,
        qty: Number(it.qty || 0),
        buyPrice: Number(it.buyPrice || 0),
        purchaseCost: Number(it.qty || 0) * Number(it.buyPrice || 0)
      })),
      itemIds: itemIds
    });

    // Recalculate stats for all items in the edited lot
    for (const itemId of itemIds) {
      await recalculateItemStats(db, itemId);
    }
    
    // Also recalculate any that might have been removed (or just do all items to be safe)
    await recalculateAllItems(db);

    await logActivity("Edited Purchase", `Updated purchase lot from ${editingPurchase.date} (Landed Total: ${landedTotal} Tk)`);

    purchaseDialogRef.current?.close();
    setEditingPurchase(null);
    await loadData();
  };

  const saveSale = async (e) => {
    e.preventDefault();
    if (!editingSale) return;

    const total = Number(editingSale.qty || 0) * Number(editingSale.price || 0);
    const received = editingSale.paymentStatus === "Cash" ? total : Number(editingSale.amountReceived || 0);

    const ref = doc(db, "sales", editingSale.id);
    const selected = items.find(it => it.id === editingSale.itemId);

    // Keep track of the original itemId in case the user changed it
    const originalSaleSnap = await getDoc(ref);
    const originalItemId = originalSaleSnap.exists() ? originalSaleSnap.data().itemId : editingSale.itemId;

    await updateDoc(ref, {
      date: editingSale.date,
      itemId: editingSale.itemId,
      itemCode: selected?.code || "",
      itemName: selected?.name || "",
      qty: Number(editingSale.qty || 0),
      price: Number(editingSale.price || 0),
      total: total,
      paymentStatus: editingSale.paymentStatus,
      amountReceived: received,
      amountDue: total - received
    });

    // Recalculate both old and new item stats
    await recalculateItemStats(db, editingSale.itemId);
    if (originalItemId !== editingSale.itemId) {
      await recalculateItemStats(db, originalItemId);
    }

    await logActivity("Edited Sale", `Updated sale for ${selected?.name} (Total: ${total} Tk)`);

    saleDialogRef.current?.close();
    setEditingSale(null);
    await loadData();
  };

  // Delete records
  const deletePurchaseLot = async (id, itemIds) => {
    if (!confirm("Are you sure you want to delete this purchase lot?")) return;
    await deleteDoc(doc(db, "purchases", id));
    await recalculateAllItems(db);
    await logActivity("Deleted Purchase", `Deleted purchase lot ${id}`);
    await loadData();
  };

  const deleteSaleRecord = async (id, itemId) => {
    if (!confirm("Are you sure you want to delete this sale?")) return;
    await deleteDoc(doc(db, "sales", id));
    await recalculateItemStats(db, itemId);
    await logActivity("Deleted Sale", `Deleted sale record ${id}`);
    await loadData();
  };

  const saveCashOverride = async () => {
    const value = Number(cashOverrideInput);
    if (isNaN(value) || value < 0) {
      alert("Please enter a valid positive number.");
      return;
    }
    await setDoc(doc(db, "settings", "cashReport"), {
      newStockPurchasedOverride: value
    });
    setNewStockPurchasedOverride(value);
    setIsEditingCashOverride(false);
    await logActivity("Edited Cash Override", `Changed New Stock Purchased Override to ${value} Tk`);
    await loadData();
  };

  const handleSaveReconciliation = async (e) => {
    e.preventDefault();
    setSavingRecon(true);
    try {
      await setDoc(doc(db, "settings", "cashReconciliation"), {
        physicalCashCounted: Number(physicalCashCounted),
        discrepancyNotes: discrepancyNotes
      });
      await logActivity("Saved Cash Reconciliation", `Counted: ${physicalCashCounted} Tk, Notes: ${discrepancyNotes || "None"}`);
      alert("Cash reconciliation saved successfully!");
    } catch (err) {
      console.error(err);
      alert("Failed to save reconciliation.");
    }
    setSavingRecon(false);
    await loadData();
  };

  if (loading) {
    return (
      <div className="container">
        <div className="topbar">Reports</div>
        <p style={{ textAlign: "center", marginTop: 40 }}>Loading...</p>
      </div>
    );
  }

  // ---- P&L calculations ----
  const totalRevenue = sales.reduce((sum, s) => sum + (s.total || 0), 0);
  const totalCOGS = sales.reduce((sum, s) => {
    const it = items.find((i) => i.id === s.itemId);
    return sum + (s.qty || 0) * (it ? it.buyPrice : 0);
  }, 0);
  
  // Purchases totals
  const totalPurchaseValue = purchases.reduce((sum, p) => sum + (p.purchaseCost || 0), 0);
  const totalTransport = purchases.reduce((sum, p) => sum + (p.transportCost || 0), 0);
  const totalOther = purchases.reduce((sum, p) => sum + (p.otherExpense || 0), 0);
  
  const k = totalPurchaseValue > 0 ? totalTransport / totalPurchaseValue : 0;
  const transportAllocated = totalCOGS * k;
  const netProfit = totalRevenue - totalCOGS - transportAllocated - totalOther;

  // ---- Cash & Market ----
  let cashReceived = 0;
  let dueOutstanding = 0;
  sales.forEach((s) => {
    cashReceived += s.amountReceived || 0;
    dueOutstanding += s.amountDue || 0;
  });
  const cashInHand = cashReceived - newStockPurchasedOverride;
  const stockValue = items.reduce((sum, it) => sum + (it.stock || 0) * (it.buyPrice || 0), 0);
  const totalBusinessValue = cashInHand + dueOutstanding + stockValue;

  return (
    <div className="container" style={{ maxWidth: 850 }}>
      <div className="topbar">Jily Reports & Adjustments</div>
      <Link href="/" className="back-link" style={{ marginTop: 10 }}>&larr; Back</Link>

      <div className="tabs" style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
        <div className={`tab ${tab === "pnl-overview" ? "active" : ""}`} style={{ minWidth: "110px" }} onClick={() => setTab("pnl-overview")}>P&L Overview</div>
        <div className={`tab ${tab === "cogs-expenses" ? "active" : ""}`} style={{ minWidth: "110px" }} onClick={() => setTab("cogs-expenses")}>COGS & Exp</div>
        <div className={`tab ${tab === "sales-log" ? "active" : ""}`} style={{ minWidth: "110px" }} onClick={() => setTab("sales-log")}>Sales Report</div>
        <div className={`tab ${tab === "dues-tracker" ? "active" : ""}`} style={{ minWidth: "100px" }} onClick={() => setTab("dues-tracker")}>Due Report</div>
        <div className={`tab ${tab === "cash-recon" ? "active" : ""}`} style={{ minWidth: "110px" }} onClick={() => setTab("cash-recon")}>Cash Recon</div>
        <div className={`tab ${tab === "cash" ? "active" : ""}`} style={{ minWidth: "110px" }} onClick={() => setTab("cash")}>Cash & Market</div>
        <div className={`tab ${tab === "inventory" ? "active" : ""}`} style={{ minWidth: "110px" }} onClick={() => setTab("inventory")}>Current Stock</div>
        <div className={`tab ${tab === "day-inventory" ? "active" : ""}`} style={{ minWidth: "130px" }} onClick={() => setTab("day-inventory")}>Day-wise Log</div>
        <div className={`tab ${tab === "adjust" ? "active" : ""}`} style={{ minWidth: "100px" }} onClick={() => setTab("adjust")}>Adjustments</div>
        <div className={`tab ${tab === "activity" ? "active" : ""}`} style={{ minWidth: "100px" }} onClick={() => setTab("activity")}>Activity</div>
      </div>

      {/* 1. P&L Overview Tab */}
      {tab === "pnl-overview" && (
        <div className="card">
          <div className="section-title" style={{ marginTop: 0, borderBottom: "2px solid #1e5631", paddingBottom: "6px" }}>Jily Enterprises - Profit & Loss Overview</div>
          <div className="stat-row" style={{ padding: "12px 0" }}>
            <span className="stat-label" style={{ fontSize: "16px" }}>Sales Revenue</span>
            <span className="stat-value" style={{ fontSize: "16px" }}>{totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
          <div className="stat-row" style={{ padding: "12px 0" }}>
            <span className="stat-label" style={{ fontSize: "16px" }}>Less: COGS (Goods Sold)</span>
            <span className="stat-value" style={{ fontSize: "16px" }}>{totalCOGS.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
          <div className="stat-row" style={{ padding: "12px 0" }}>
            <span className="stat-label" style={{ fontSize: "16px" }}>Less: Transport Allocated to Sold Goods</span>
            <span className="stat-value" style={{ fontSize: "16px" }}>{transportAllocated.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
          <div className="stat-row" style={{ padding: "12px 0" }}>
            <span className="stat-label" style={{ fontSize: "16px" }}>Less: Other Expenses (full, unallocated)</span>
            <span className="stat-value" style={{ fontSize: "16px" }}>{totalOther.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
          <div className="stat-row" style={{ borderTop: "2px solid #333", paddingTop: 14, marginTop: 10, paddingBottom: 10 }}>
            <span className="stat-label" style={{ fontWeight: 700, fontSize: "17px", textTransform: "uppercase" }}>Net Profit / (Loss)</span>
            <span className={`stat-value ${netProfit >= 0 ? "positive" : "negative"}`} style={{ fontSize: "20px", fontWeight: 800 }}>
              {netProfit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk
            </span>
          </div>
        </div>
      )}

      {/* 2. Cost of Goods Sold & Expenses Tab */}
      {tab === "cogs-expenses" && (
        <div className="card">
          <div className="section-title" style={{ marginTop: 0, borderBottom: "2px solid #1e5631", paddingBottom: "6px" }}>Jily Enterprises - Cost of Goods Sold & Expenses</div>
          
          <h3 style={{ color: "#1565c0", fontSize: "15px", marginTop: "16px", marginBottom: "8px", textTransform: "uppercase", borderBottom: "1px solid #1565c0", paddingBottom: "4px" }}>Purchase Cost (all stock bought)</h3>
          <div className="stat-row">
            <span className="stat-label">Total Purchase Cost (all lots)</span>
            <span className="stat-value">{totalPurchaseValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>

          <h3 style={{ color: "#1565c0", fontSize: "15px", marginTop: "20px", marginBottom: "8px", textTransform: "uppercase", borderBottom: "1px solid #1565c0", paddingBottom: "4px" }}>Transport & Other Expenses</h3>
          <div className="stat-row">
            <span className="stat-label">Total Transport Cost</span>
            <span className="stat-value">{totalTransport.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
          <div className="stat-row">
            <span className="stat-label">Total Other Expenses (storage, etc.)</span>
            <span className="stat-value">{totalOther.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
          <div className="stat-row" style={{ fontWeight: "bold", background: "#f5f5f5", padding: "8px" }}>
            <span className="stat-label" style={{ fontWeight: "bold" }}>Total Landed Expenses</span>
            <span className="stat-value">{(totalTransport + totalOther).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>

          <h3 style={{ color: "#1565c0", fontSize: "15px", marginTop: "20px", marginBottom: "8px", textTransform: "uppercase", borderBottom: "1px solid #1565c0", paddingBottom: "4px" }}>Cost of Goods Sold (this period)</h3>
          <div className="stat-row">
            <span className="stat-label">COGS - Goods Sold (at buy price)</span>
            <span className="stat-value">{totalCOGS.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
          <div className="stat-row">
            <span className="stat-label">Transport Allocation Rate (k = Transport / Total Purchase)</span>
            <span className="stat-value">{k.toFixed(4)} ({Math.round(k * 100)}%)</span>
          </div>
          <div className="stat-row">
            <span className="stat-label">Transport Allocated to Sold Goods</span>
            <span className="stat-value">{transportAllocated.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
          <div className="stat-row" style={{ fontWeight: "bold", background: "#e8f5e9", padding: "8px" }}>
            <span className="stat-label" style={{ fontWeight: "bold", color: "#1b5e20" }}>Total COGS incl. Transport</span>
            <span className="stat-value" style={{ color: "#1b5e20" }}>{(totalCOGS + transportAllocated).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
        </div>
      )}

      {/* Sales Report Tab */}
      {tab === "sales-log" && (
        <div className="card" style={{ overflowX: "auto" }}>
          <div className="section-title" style={{ marginTop: 0, borderBottom: "2px solid #1e5631", paddingBottom: "6px" }}>Jily Enterprises - Daily Sales Report Log</div>
          <table style={{ width: "100%", minWidth: 700 }}>
            <thead>
              <tr style={{ background: "#f5f5f5" }}>
                <th>Date</th>
                <th>Code</th>
                <th>Product</th>
                <th>Qty</th>
                <th>Rate</th>
                <th>Total Sale</th>
                <th>Payment</th>
                <th>Cash Received</th>
                <th>Amount Due</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sales.length === 0 ? (
                <tr>
                  <td colSpan="10" style={{ textAlign: "center", padding: 12 }}>No sales recorded.</td>
                </tr>
              ) : (
                sales.map((s) => (
                  <tr key={s.id}>
                    <td>{s.date}</td>
                    <td><code>{s.itemCode}</code></td>
                    <td>{s.itemName}</td>
                    <td>{s.qty}</td>
                    <td>{s.price} Tk</td>
                    <td style={{ fontWeight: "bold" }}>{s.total.toLocaleString()} Tk</td>
                    <td>
                      <span className={`pill ${s.paymentStatus === "Cash" ? "pill-green" : "pill-red"}`}>
                        {s.paymentStatus}
                      </span>
                    </td>
                    <td style={{ color: "green" }}>{s.amountReceived.toLocaleString()} Tk</td>
                    <td style={{ color: s.amountDue > 0 ? "red" : "inherit" }}>{s.amountDue.toLocaleString()} Tk</td>
                    <td style={{ textAlign: "right" }}>
                      <button className="pill pill-green" style={{ border: "none", cursor: "pointer" }} onClick={() => openEditSale(s)}>Edit</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Due Report Tab */}
      {tab === "dues-tracker" && (
        <div className="card" style={{ overflowX: "auto" }}>
          <div className="section-title" style={{ marginTop: 0, borderBottom: "2px solid #c62828", paddingBottom: "6px" }}>Jily Enterprises - Outstanding Customer Dues Report</div>
          <table style={{ width: "100%", minWidth: 600 }}>
            <thead>
              <tr style={{ background: "#fdf2f2" }}>
                <th>Date</th>
                <th>Code</th>
                <th>Product</th>
                <th>Qty</th>
                <th>Total Sale</th>
                <th>Amount Paid</th>
                <th style={{ color: "#c62828" }}>Amount Due</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sales.filter(s => s.amountDue > 0).length === 0 ? (
                <tr>
                  <td colSpan="8" style={{ textAlign: "center", padding: 12, color: "green", fontWeight: "bold" }}>🎉 No outstanding customer dues!</td>
                </tr>
              ) : (
                sales.filter(s => s.amountDue > 0).map((s) => (
                  <tr key={s.id}>
                    <td>{s.date}</td>
                    <td><code>{s.itemCode}</code></td>
                    <td>{s.itemName}</td>
                    <td>{s.qty}</td>
                    <td>{s.total.toLocaleString()} Tk</td>
                    <td style={{ color: "green" }}>{s.amountReceived.toLocaleString()} Tk</td>
                    <td style={{ fontWeight: "bold", color: "#c62828" }}>{s.amountDue.toLocaleString()} Tk</td>
                    <td style={{ textAlign: "right" }}>
                      <button className="pill pill-green" style={{ border: "none", cursor: "pointer" }} onClick={() => openEditSale(s)}>Record Collection</button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Cash Reconciliation Tab */}
      {tab === "cash-recon" && (
        <div className="card">
          <div className="section-title" style={{ marginTop: 0, borderBottom: "2px solid #1565c0", paddingBottom: "6px" }}>Salesperson Cash Reconciliation & Cross-Check</div>
          
          <div style={{ display: "flex", gap: "16px", flexWrap: "wrap", marginTop: "16px" }}>
            <div style={{ flex: 1, minWidth: "250px", background: "#f8f9fa", border: "1px solid #ddd", borderRadius: "12px", padding: "16px" }}>
              <h4 style={{ margin: "0 0 12px 0", color: "#333" }}>System Calculations</h4>
              <div className="stat-row">
                <span className="stat-label">Expected Cash in Hand (system)</span>
                <span className="stat-value" style={{ fontSize: "16px" }}>{cashInHand.toLocaleString()} Tk</span>
              </div>
              <div className="stat-row" style={{ borderTop: "1px solid #ddd", paddingTop: "8px", marginTop: "6px" }}>
                <span className="stat-label">Physical Cash Counted</span>
                <span className="stat-value" style={{ fontSize: "16px" }}>{physicalCashCounted.toLocaleString()} Tk</span>
              </div>
              
              {/* Discrepancy Display */}
              <div className="stat-row" style={{ 
                marginTop: "12px", 
                padding: "8px", 
                borderRadius: "6px",
                background: physicalCashCounted === cashInHand ? "#e8f5e9" : "#fff3e0",
                border: physicalCashCounted === cashInHand ? "1px solid #a5d6a7" : "1px solid #ffcc80"
              }}>
                <span className="stat-label" style={{ fontWeight: "bold", color: physicalCashCounted === cashInHand ? "green" : "orange" }}>Cash Difference (Discrepancy)</span>
                <span className="stat-value" style={{ 
                  fontWeight: "bold", 
                  fontSize: "17px",
                  color: physicalCashCounted === cashInHand ? "green" : (physicalCashCounted > cashInHand ? "blue" : "red") 
                }}>
                  {(physicalCashCounted - cashInHand).toLocaleString()} Tk
                </span>
              </div>
            </div>

            <form onSubmit={handleSaveReconciliation} style={{ flex: 1, minWidth: "250px", border: "1px solid #ddd", borderRadius: "12px", padding: "16px" }}>
              <h4 style={{ margin: "0 0 12px 0", color: "#1565c0" }}>Record Reconciliation Verification</h4>
              
              <label style={{ marginTop: 0 }}>Physical Cash Counted in Drawer (Tk)</label>
              <input
                type="number"
                inputMode="decimal"
                value={physicalCashCounted}
                onChange={(e) => setPhysicalCashCounted(Number(e.target.value))}
                required
              />

              <label>Reconciliation Notes / Discrepancy Reason</label>
              <textarea
                style={{ width: "100%", padding: "10px", borderRadius: "10px", border: "1px solid #ccc", minHeight: "80px", fontFamily: "inherit", fontSize: "15px" }}
                placeholder="Mention any differences, explanations or observations here..."
                value={discrepancyNotes}
                onChange={(e) => setDiscrepancyNotes(e.target.value)}
              />

              <button className="submit-btn" type="submit" disabled={savingRecon}>
                {savingRecon ? "Saving..." : "Save Verification"}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* 2. Cash Tab */}
      {tab === "cash" && (
        <div className="card">
          <div className="section-title" style={{ marginTop: 0, borderBottom: "2px solid #1e5631", paddingBottom: "6px" }}>Jily Enterprises - Cash In Hand & Market Collection Overview</div>
          
          <h3 style={{ color: "#1565c0", fontSize: "15px", marginTop: "16px", marginBottom: "8px", textTransform: "uppercase", borderBottom: "1px solid #1565c0", paddingBottom: "4px" }}>CASH POSITION</h3>
          <div className="stat-row" style={{ padding: "10px 0" }}>
            <span className="stat-label">Total Cash Received (from Cash sales)</span>
            <span className="stat-value">{cashReceived.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
          <div className="stat-row" style={{ padding: "10px 0", alignItems: "center" }}>
            <span className="stat-label">Less: New Stock Purchased (this period, editable)</span>
            {isEditingCashOverride ? (
              <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                <input
                  type="number"
                  style={{ width: "120px", padding: "6px", fontSize: "14px" }}
                  value={cashOverrideInput}
                  onChange={(e) => setCashOverrideInput(e.target.value)}
                />
                <button className="pill pill-green" style={{ border: "none", cursor: "pointer", padding: "6px 12px" }} onClick={saveCashOverride}>Save</button>
                <button className="pill pill-red" style={{ border: "none", cursor: "pointer", padding: "6px 12px" }} onClick={() => setIsEditingCashOverride(false)}>Cancel</button>
              </div>
            ) : (
              <span className="stat-value">
                {newStockPurchasedOverride.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk
                <button className="pill pill-green" style={{ border: "none", cursor: "pointer", marginLeft: "10px", padding: "4px 8px" }} onClick={() => setIsEditingCashOverride(true)}>Edit</button>
              </span>
            )}
          </div>
          <div className="stat-row" style={{ borderTop: "1px solid #ddd", paddingTop: 8, paddingBottom: 8, fontWeight: "bold" }}>
            <span className="stat-label" style={{ fontWeight: "bold" }}>Cash In Hand</span>
            <span className="stat-value" style={{ color: "#1e5631", fontSize: "17px" }}>{cashInHand.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>

          <h3 style={{ color: "#1565c0", fontSize: "15px", marginTop: "20px", marginBottom: "8px", textTransform: "uppercase", borderBottom: "1px solid #1565c0", paddingBottom: "4px" }}>MARKET / CREDIT OUTSTANDING</h3>
          <div className="stat-row">
            <span className="stat-label">Amount Due from Customers (need to collect)</span>
            <span className="stat-value">{dueOutstanding.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>

          <h3 style={{ color: "#1565c0", fontSize: "15px", marginTop: "20px", marginBottom: "8px", textTransform: "uppercase", borderBottom: "1px solid #1565c0", paddingBottom: "4px" }}>INVENTORY VALUE</h3>
          <div className="stat-row">
            <span className="stat-label">Current Stock Value (at buy price)</span>
            <span className="stat-value">{stockValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>

          <h3 style={{ color: "#1e5631", fontSize: "15px", marginTop: "20px", marginBottom: "8px", textTransform: "uppercase", borderBottom: "2px solid #1e5631", paddingBottom: "4px" }}>TOTAL BUSINESS VALUE</h3>
          <div className="stat-row" style={{ fontWeight: "bold", background: "#e8f5e9", padding: "10px", borderRadius: "6px" }}>
            <span className="stat-label" style={{ fontWeight: "bold", color: "#1b5e20", fontSize: "16px" }}>Cash In Hand + Amount Due + Inventory Value</span>
            <span className="stat-value" style={{ color: "#1b5e20", fontSize: "18px" }}>{totalBusinessValue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Tk</span>
          </div>
        </div>
      )}

      {/* 3. Current Stock Tab */}
      {tab === "inventory" && (
        <div className="card" style={{ overflowX: "auto" }}>
          <div className="section-title" style={{ marginTop: 0 }}>Current Stock Assets</div>
          <table style={{ width: "100%", minWidth: 550 }}>
            <thead>
              <tr>
                <th>Code</th>
                <th>Item Name</th>
                <th>Stock Qty</th>
                <th>Avg Buy (COGS)</th>
                <th>Sell Price</th>
                <th>Asset Value</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it) => (
                <tr key={it.id}>
                  <td><code>{it.code}</code></td>
                  <td>
                    {it.name}
                    {it.stock <= 2 && <span className="pill pill-red" style={{ marginLeft: 6 }}>low</span>}
                  </td>
                  <td>{it.stock} {it.unit}</td>
                  <td>{it.buyPrice} Tk</td>
                  <td>{it.sellPrice} Tk</td>
                  <td>{((it.stock || 0) * (it.buyPrice || 0)).toLocaleString(undefined, { maximumFractionDigits: 2 })} Tk</td>
                  <td style={{ textAlign: "right" }}>
                    <button className="pill pill-green" style={{ border: "none", cursor: "pointer" }} onClick={() => openEditItem(it)}>Edit</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* 4. Day-wise Stock Log */}
      {tab === "day-inventory" && (
        <div className="card" style={{ overflowX: "auto" }}>
          <div className="section-title" style={{ marginTop: 0 }}>Day-wise Inventory Stock Log</div>
          <table style={{ width: "100%", minWidth: 650, fontSize: "12px" }}>
            <thead>
              <tr style={{ background: "#f5f5f5" }}>
                <th>Date</th>
                <th>Code</th>
                <th>Product</th>
                <th>Opening (Qty/Val)</th>
                <th>In (Qty/Val)</th>
                <th>Out (Qty/Val)</th>
                <th>Closing (Qty/Val)</th>
              </tr>
            </thead>
            <tbody>
              {history.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: "center", padding: 12 }}>No stock entries found.</td>
                </tr>
              ) : (
                history.map((h, i) => (
                  <tr key={i}>
                    <td>{h.date}</td>
                    <td><code>{h.itemCode}</code></td>
                    <td>{h.itemName}</td>
                    <td>{h.openingQty} {h.unit} <br/><span style={{ color: "#777" }}>({Math.round(h.openingVal).toLocaleString()} Tk)</span></td>
                    <td>{h.inQty > 0 ? `${h.inQty} ${h.unit}` : "-"} <br/><span style={{ color: "green" }}>{h.inQty > 0 ? `(${Math.round(h.inVal).toLocaleString()} Tk)` : ""}</span></td>
                    <td>{h.outQty > 0 ? `${h.outQty} ${h.unit}` : "-"} <br/><span style={{ color: "red" }}>{h.outQty > 0 ? `(${Math.round(h.outVal).toLocaleString()} Tk)` : ""}</span></td>
                    <td style={{ fontWeight: "bold" }}>{h.closingQty} {h.unit} <br/><span style={{ color: "#333" }}>({Math.round(h.closingVal).toLocaleString()} Tk)</span></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* 5. Adjustments (Edit/Delete) Tab */}
      {tab === "adjust" && (
        <div>
          <div className="tabs" style={{ background: "#eee", padding: 4, borderRadius: 8 }}>
            <div className={`tab ${adjustTab === "items" ? "active" : ""}`} onClick={() => setAdjustTab("items")}>Items</div>
            <div className={`tab ${adjustTab === "purchases" ? "active" : ""}`} onClick={() => setAdjustTab("purchases")}>Purchases (Lots)</div>
            <div className={`tab ${adjustTab === "sales" ? "active" : ""}`} onClick={() => setAdjustTab("sales")}>Sales</div>
          </div>

          {/* Edit Items Sub-Tab */}
          {adjustTab === "items" && (
            <div className="card">
              <table style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Name</th>
                    <th>Init Stock/Buy</th>
                    <th>Sell Price</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((it) => (
                    <tr key={it.id}>
                      <td><code>{it.code}</code></td>
                      <td>{it.name} ({it.unit})</td>
                      <td>{it.initialStock ?? 0} @ {it.initialBuyPrice ?? 0} Tk</td>
                      <td>{it.sellPrice} Tk</td>
                      <td style={{ textAlign: "right" }}>
                        <button className="pill pill-green" style={{ border: "none", cursor: "pointer" }} onClick={() => openEditItem(it)}>Edit</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Edit Purchases Sub-Tab */}
          {adjustTab === "purchases" && (
            <div className="card">
              <table style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Items</th>
                    <th>Landed Costs</th>
                    <th>Total</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {purchases.map((p) => (
                    <tr key={p.id}>
                      <td>{p.date}</td>
                      <td>
                        {(p.items || []).map((sub, i) => (
                          <div key={i} style={{ fontSize: 11 }}>
                            • {sub.itemName}: {sub.qty} x {sub.buyPrice} Tk
                          </div>
                        ))}
                      </td>
                      <td>T: {p.transportCost} / O: {p.otherExpense}</td>
                      <td style={{ fontWeight: "bold" }}>{(p.landedTotal || 0).toLocaleString()} Tk</td>
                      <td style={{ textAlign: "right" }}>
                        <button className="pill pill-green" style={{ border: "none", cursor: "pointer", marginRight: 4 }} onClick={() => openEditPurchase(p)}>Edit</button>
                        <button className="pill pill-red" style={{ border: "none", cursor: "pointer" }} onClick={() => deletePurchaseLot(p.id, p.itemIds)}>Del</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Edit Sales Sub-Tab */}
          {adjustTab === "sales" && (
            <div className="card">
              <table style={{ width: "100%" }}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Item</th>
                    <th>Qty</th>
                    <th>Price</th>
                    <th>Total</th>
                    <th>Payment</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {sales.map((s) => (
                    <tr key={s.id}>
                      <td>{s.date}</td>
                      <td>{s.itemName}</td>
                      <td>{s.qty}</td>
                      <td>{s.price} Tk</td>
                      <td>{(s.total || 0).toLocaleString()} Tk</td>
                      <td>
                        <span className={`pill ${s.paymentStatus === "Cash" ? "pill-green" : "pill-red"}`}>
                          {s.paymentStatus} {s.paymentStatus === "Due" && `(Recd: ${s.amountReceived})`}
                        </span>
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <button className="pill pill-green" style={{ border: "none", cursor: "pointer", marginRight: 4 }} onClick={() => openEditSale(s)}>Edit</button>
                        <button className="pill pill-red" style={{ border: "none", cursor: "pointer" }} onClick={() => deleteSaleRecord(s.id, s.itemId)}>Del</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 6. Activity Log Tab */}
      {tab === "activity" && (
        <div className="card" style={{ overflowX: "auto" }}>
          <div className="section-title" style={{ marginTop: 0 }}>System Activity Log</div>
          <table style={{ width: "100%", minWidth: 650, fontSize: "13px" }}>
            <thead>
              <tr style={{ background: "#f5f5f5" }}>
                <th>Date / Time</th>
                <th>Action</th>
                <th>Details</th>
                <th>IP Address</th>
                <th>Location</th>
              </tr>
            </thead>
            <tbody>
              {activityLogs.length === 0 ? (
                <tr>
                  <td colSpan="5" style={{ textAlign: "center", padding: 12 }}>No activity recorded yet.</td>
                </tr>
              ) : (
                activityLogs.map((log) => (
                  <tr key={log.id}>
                    <td>{new Date(log.timestamp).toLocaleString()}</td>
                    <td><span className="pill pill-blue">{log.action}</span></td>
                    <td>{log.details}</td>
                    <td><code>{log.ip}</code></td>
                    <td>{log.location}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* --- EDIT ITEM MODAL DIALOG --- */}
      <dialog ref={itemDialogRef} style={{ width: "90%", maxWidth: 450, borderRadius: 12, border: "1px solid #ccc", padding: 20 }}>
        {editingItem && (
          <form onSubmit={saveItem}>
            <h3>Edit Item: {editingItem.code}</h3>
            
            <label>Item Name</label>
            <input value={editingItem.name} onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })} required />

            <label>Unit</label>
            <input value={editingItem.unit} onChange={(e) => setEditingItem({ ...editingItem, unit: e.target.value })} required />

            <div style={{ display: "flex", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <label>Current Stock</label>
                <input type="number" value={editingItem.stock ?? 0} onChange={(e) => setEditingItem({ ...editingItem, stock: Number(e.target.value) })} required />
              </div>
              <div style={{ flex: 1 }}>
                <label>Initial Cost / Unit</label>
                <input type="number" value={editingItem.initialBuyPrice ?? 0} onChange={(e) => setEditingItem({ ...editingItem, initialBuyPrice: Number(e.target.value) })} required />
              </div>
            </div>

            <label>Sell Price (Tk)</label>
            <input type="number" value={editingItem.sellPrice ?? 0} onChange={(e) => setEditingItem({ ...editingItem, sellPrice: Number(e.target.value) })} required />

            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button className="submit-btn" type="submit" style={{ flex: 1, marginTop: 0 }}>Save</button>
              <button className="submit-btn" type="button" onClick={() => itemDialogRef.current?.close()} style={{ flex: 1, marginTop: 0, background: "#555" }}>Cancel</button>
            </div>
          </form>
        )}
      </dialog>

      {/* --- EDIT PURCHASE LOT MODAL DIALOG --- */}
      <dialog ref={purchaseDialogRef} style={{ width: "95%", maxWidth: 550, borderRadius: 12, border: "1px solid #ccc", padding: 20 }}>
        {editingPurchase && (
          <form onSubmit={savePurchase}>
            <h3>Edit Purchase Lot</h3>

            <label>Date</label>
            <input type="date" value={editingPurchase.date} onChange={(e) => setEditingPurchase({ ...editingPurchase, date: e.target.value })} required />

            <div style={{ display: "flex", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <label>Transport Cost (Tk)</label>
                <input type="number" value={editingPurchase.transportCost ?? 0} onChange={(e) => setEditingPurchase({ ...editingPurchase, transportCost: Number(e.target.value) })} />
              </div>
              <div style={{ flex: 1 }}>
                <label>Other Expense (Tk)</label>
                <input type="number" value={editingPurchase.otherExpense ?? 0} onChange={(e) => setEditingPurchase({ ...editingPurchase, otherExpense: Number(e.target.value) })} />
              </div>
            </div>

            <h4 style={{ marginTop: 15, marginBottom: 5 }}>Items in Lot</h4>
            {editingPurchase.items.map((it, idx) => (
              <div key={idx} style={{ background: "#eee", padding: 10, borderRadius: 8, marginBottom: 8 }}>
                <div style={{ fontWeight: "bold", fontSize: 13 }}>{it.itemName}</div>
                <div style={{ display: "flex", gap: 10, marginTop: 6 }}>
                  <div style={{ flex: 1 }}>
                    <label style={{ marginTop: 0, fontSize: 11 }}>Qty</label>
                    <input style={{ padding: 8, fontSize: 14 }} type="number" value={it.qty} onChange={(e) => {
                      const updatedItems = [...editingPurchase.items];
                      updatedItems[idx].qty = Number(e.target.value);
                      setEditingPurchase({ ...editingPurchase, items: updatedItems });
                    }} required />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ marginTop: 0, fontSize: 11 }}>Buy Price / Unit</label>
                    <input style={{ padding: 8, fontSize: 14 }} type="number" value={it.buyPrice} onChange={(e) => {
                      const updatedItems = [...editingPurchase.items];
                      updatedItems[idx].buyPrice = Number(e.target.value);
                      setEditingPurchase({ ...editingPurchase, items: updatedItems });
                    }} required />
                  </div>
                </div>
              </div>
            ))}

            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button className="submit-btn" type="submit" style={{ flex: 1, marginTop: 0 }}>Save Lot</button>
              <button className="submit-btn" type="button" onClick={() => purchaseDialogRef.current?.close()} style={{ flex: 1, marginTop: 0, background: "#555" }}>Cancel</button>
            </div>
          </form>
        )}
      </dialog>

      {/* --- EDIT SALE MODAL DIALOG --- */}
      <dialog ref={saleDialogRef} style={{ width: "90%", maxWidth: 450, borderRadius: 12, border: "1px solid #ccc", padding: 20 }}>
        {editingSale && (
          <form onSubmit={saveSale}>
            <h3>Edit Sale Record</h3>

            <label>Date</label>
            <input type="date" value={editingSale.date} onChange={(e) => setEditingSale({ ...editingSale, date: e.target.value })} required />

            <label>Item</label>
            <select value={editingSale.itemId} onChange={(e) => setEditingSale({ ...editingSale, itemId: e.target.value })} required>
              {items.map((it) => (
                <option key={it.id} value={it.id}>{it.name}</option>
              ))}
            </select>

            <div style={{ display: "flex", gap: 10 }}>
              <div style={{ flex: 1 }}>
                <label>Qty Sold</label>
                <input type="number" value={editingSale.qty} onChange={(e) => setEditingSale({ ...editingSale, qty: Number(e.target.value) })} required />
              </div>
              <div style={{ flex: 1 }}>
                <label>Sell Price / Unit (Tk)</label>
                <input type="number" value={editingSale.price} onChange={(e) => setEditingSale({ ...editingSale, price: Number(e.target.value) })} required />
              </div>
            </div>

            <label>Payment Status</label>
            <div className="tabs">
              <div className={`tab ${editingSale.paymentStatus === "Cash" ? "active" : ""}`} onClick={() => setEditingSale({ ...editingSale, paymentStatus: "Cash" })}>Cash</div>
              <div className={`tab ${editingSale.paymentStatus === "Due" ? "active" : ""}`} onClick={() => setEditingSale({ ...editingSale, paymentStatus: "Due" })}>Due</div>
            </div>

            {editingSale.paymentStatus === "Due" && (
              <>
                <label>Amount Received Now (Tk)</label>
                <input type="number" value={editingSale.amountReceived ?? 0} onChange={(e) => setEditingSale({ ...editingSale, amountReceived: Number(e.target.value) })} />
              </>
            )}

            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button className="submit-btn" type="submit" style={{ flex: 1, marginTop: 0 }}>Save Sale</button>
              <button className="submit-btn" type="button" onClick={() => saleDialogRef.current?.close()} style={{ flex: 1, marginTop: 0, background: "#555" }}>Cancel</button>
            </div>
          </form>
        )}
      </dialog>
    </div>
  );
}
