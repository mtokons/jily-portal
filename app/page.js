"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import {
  collection, getDocs, addDoc, query, orderBy, limit,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { SEED_ITEMS } from "../lib/seedItems";

export default function Home() {
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [stats, setStats] = useState({
    todaySales: 0,
    cashInHand: 0,
    dueAmount: 0,
    stockValue: 0,
    lowStock: [],
  });

  async function loadDashboard() {
    setLoading(true);
    const itemsSnap = await getDocs(collection(db, "items"));
    if (itemsSnap.empty) {
      setNeedsSetup(true);
      setLoading(false);
      return;
    }
    setNeedsSetup(false);

    const items = itemsSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    const stockValue = items.reduce((sum, it) => sum + (it.stock || 0) * (it.buyPrice || 0), 0);
    const lowStock = items.filter((it) => (it.stock || 0) <= 2);

    const salesSnap = await getDocs(collection(db, "sales"));
    const sales = salesSnap.docs.map((d) => d.data());
    const todayStr = new Date().toISOString().slice(0, 10);
    const todaySales = sales
      .filter((s) => s.date === todayStr)
      .reduce((sum, s) => sum + (s.total || 0), 0);

    let cashInHand = 0;
    let dueAmount = 0;
    sales.forEach((s) => {
      if (s.paymentStatus === "Cash") cashInHand += s.total || 0;
      else dueAmount += (s.total || 0) - (s.amountReceived || 0);
    });

    const purchasesSnap = await getDocs(collection(db, "purchases"));
    const purchases = purchasesSnap.docs.map((d) => d.data());
    const totalSpent = purchases.reduce(
      (sum, p) => sum + (p.purchaseCost || 0) + (p.transportCost || 0) + (p.otherExpense || 0),
      0
    );
    cashInHand -= totalSpent;

    setStats({ todaySales, cashInHand, dueAmount, stockValue, lowStock });
    setLoading(false);
  }

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runSetup() {
    setLoading(true);
    for (const item of SEED_ITEMS) {
      await addDoc(collection(db, "items"), {
        ...item,
        initialStock: item.stock,
        initialBuyPrice: item.buyPrice,
      });
    }
    await loadDashboard();
  }

  if (loading) {
    return (
      <div className="container">
        <div className="topbar">Jily Enterprises</div>
        <p style={{ textAlign: "center", marginTop: 40 }}>Loading...</p>
      </div>
    );
  }

  if (needsSetup) {
    return (
      <div className="container">
        <div className="topbar">Jily Enterprises</div>
        <div className="card">
          <p>No items found yet. Tap below to load your starting 17 items into the system (one-time setup).</p>
          <button className="submit-btn" onClick={runSetup}>Load Starting Items</button>
        </div>
      </div>
    );
  }

  return (
    <div className="container">
      <div className="topbar">Jily Enterprises</div>

      <div className="card">
        <div className="stat-row">
          <span className="stat-label">Today's Sales</span>
          <span className="stat-value">{stats.todaySales.toLocaleString()} Tk</span>
        </div>
        <div className="stat-row">
          <span className="stat-label">Cash in Hand</span>
          <span className={`stat-value ${stats.cashInHand >= 0 ? "positive" : "negative"}`}>
            {stats.cashInHand.toLocaleString()} Tk
          </span>
        </div>
        <div className="stat-row">
          <span className="stat-label">To Collect (Due)</span>
          <span className="stat-value negative">{stats.dueAmount.toLocaleString()} Tk</span>
        </div>
        <div className="stat-row">
          <span className="stat-label">Stock Value</span>
          <span className="stat-value">{stats.stockValue.toLocaleString()} Tk</span>
        </div>
      </div>

      {stats.lowStock.length > 0 && (
        <div className="card">
          <div className="section-title" style={{ marginTop: 0 }}>⚠️ Low Stock</div>
          {stats.lowStock.map((it) => (
            <div className="stat-row" key={it.id}>
              <span className="stat-label">{it.name}</span>
              <span className="pill pill-red">{it.stock} {it.unit} left</span>
            </div>
          ))}
        </div>
      )}

      <Link href="/sale" className="big-btn btn-green">➕ New Sale</Link>
      <Link href="/purchase" className="big-btn btn-blue">📦 New Purchase</Link>
      <Link href="/reports" className="big-btn btn-orange">📊 Reports</Link>
    </div>
  );
}
