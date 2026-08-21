import { collection, doc, getDoc, getDocs, updateDoc, query, where } from "firebase/firestore";

/**
 * Recalculates stock and weighted average buyPrice for a single item.
 */
export async function recalculateItemStats(db, itemId) {
  const itemRef = doc(db, "items", itemId);
  const itemSnap = await getDoc(itemRef);
  if (!itemSnap.exists()) return;

  const itemData = itemSnap.data();
  // Ensure initial values are initialized
  const initialStock = Number(itemData.initialStock ?? itemData.stock ?? 0);
  const initialBuyPrice = Number(itemData.initialBuyPrice ?? itemData.buyPrice ?? 0);
  const stockAdjustmentQty = Number(itemData.stockAdjustmentQty ?? 0);

  // Fetch all purchases containing this itemId
  const purchasesSnap = await getDocs(
    query(collection(db, "purchases"), where("itemIds", "array-contains", itemId))
  );
  
  let totalPurchasedQty = 0;
  let totalPurchasedCost = 0;

  purchasesSnap.docs.forEach((d) => {
    const data = d.data();
    const subItems = data.items || [];
    subItems.forEach((sub) => {
      if (sub.itemId === itemId) {
        totalPurchasedQty += Number(sub.qty || 0);
        totalPurchasedCost += Number(sub.qty || 0) * Number(sub.buyPrice || 0);
      }
    });
  });

  // Fetch all sales containing this itemId
  const salesSnap = await getDocs(
    query(collection(db, "sales"), where("itemId", "==", itemId))
  );

  let totalSoldQty = 0;
  salesSnap.docs.forEach((d) => {
    const data = d.data();
    totalSoldQty += Number(data.qty || 0);
  });

  // Calculate new values
  const currentStock = initialStock + totalPurchasedQty - totalSoldQty + stockAdjustmentQty;
  
  const totalQtyForAvg = initialStock + totalPurchasedQty;
  const totalCostForAvg = (initialStock * initialBuyPrice) + totalPurchasedCost;
  const newBuyPrice = totalQtyForAvg > 0 ? totalCostForAvg / totalQtyForAvg : initialBuyPrice;

  await updateDoc(itemRef, {
    stock: currentStock,
    buyPrice: Number(newBuyPrice.toFixed(2)),
    initialStock,
    initialBuyPrice,
    stockAdjustmentQty,
  });
}

/**
 * Recalculates stats for all items.
 */
export async function recalculateAllItems(db) {
  const itemsSnap = await getDocs(collection(db, "items"));
  for (const itemDoc of itemsSnap.docs) {
    await recalculateItemStats(db, itemDoc.id);
  }
}

/**
 * Reconstructs chronological day-wise inventory movements (Opening, In, Out, Closing)
 * for all items or filtered items.
 */
export function reconstructInventoryHistory(items, purchases, sales) {
  // Sort transactions chronologically
  const allDatesSet = new Set();
  purchases.forEach((p) => p.date && allDatesSet.add(p.date));
  sales.forEach((s) => s.date && allDatesSet.add(s.date));
  
  const sortedDates = Array.from(allDatesSet).sort();
  
  // Track running stock and running average price for each item
  const itemStates = {};
  items.forEach((it) => {
    // Backcalculate initial values if not set
    const initStock = Number(it.initialStock ?? it.stock ?? 0) + Number(it.stockAdjustmentQty ?? 0);
    const initBuyPrice = Number(it.initialBuyPrice ?? it.buyPrice ?? 0);
    
    itemStates[it.id] = {
      qty: initStock,
      avgPrice: initBuyPrice,
    };
  });

  const dailyHistory = [];

  sortedDates.forEach((dateStr) => {
    items.forEach((it) => {
      const state = itemStates[it.id] || { qty: 0, avgPrice: 0 };
      
      const openingQty = state.qty;
      const openingPrice = state.avgPrice;
      const openingVal = openingQty * openingPrice;

      // Find purchases of this item on this date
      let inQty = 0;
      let inVal = 0;
      purchases.forEach((p) => {
        if (p.date === dateStr) {
          (p.items || []).forEach((sub) => {
            if (sub.itemId === it.id) {
              inQty += Number(sub.qty || 0);
              inVal += Number(sub.qty || 0) * Number(sub.buyPrice || 0);
            }
          });
        }
      });

      // Find sales of this item on this date
      let outQty = 0;
      sales.forEach((s) => {
        if (s.date === dateStr && s.itemId === it.id) {
          outQty += Number(s.qty || 0);
        }
      });
      const outVal = outQty * openingPrice;

      // Update running stats
      // 1. Incorporate purchases for weighted average cost
      if (inQty > 0) {
        const totalQtyBeforeSales = openingQty + inQty;
        const totalCostBeforeSales = (openingQty * openingPrice) + inVal;
        state.avgPrice = totalQtyBeforeSales > 0 ? totalCostBeforeSales / totalQtyBeforeSales : openingPrice;
      }
      // 2. Subtract sales and add purchases to stock
      state.qty = openingQty + inQty - outQty;

      const closingQty = state.qty;
      const closingPrice = state.avgPrice;
      const closingVal = closingQty * closingPrice;

      if (inQty > 0 || outQty > 0) {
        dailyHistory.push({
          date: dateStr,
          itemId: it.id,
          itemCode: it.code,
          itemName: it.name,
          unit: it.unit,
          openingQty,
          openingVal,
          inQty,
          inVal,
          outQty,
          outVal,
          closingQty,
          closingVal,
        });
      }
    });
  });

  // Sort history newest first for display
  return dailyHistory.sort((a, b) => b.date.localeCompare(a.date));
}
