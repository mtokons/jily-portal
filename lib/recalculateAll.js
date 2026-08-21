const fs = require("fs");
const path = require("path");
const { initializeApp } = require("firebase/app");
const { getFirestore, doc, getDoc, getDocs, updateDoc, collection, query, where } = require("firebase/firestore");

// 1. Manually parse .env.local to avoid needing dotenv dependency
const envPath = path.join(__dirname, "../.env.local");
if (!fs.existsSync(envPath)) {
  console.error(".env.local file not found!");
  process.exit(1);
}

const envContent = fs.readFileSync(envPath, "utf8");
const config = {};
envContent.split("\n").forEach((line) => {
  const parts = line.split("=");
  if (parts.length === 2) {
    config[parts[0].trim()] = parts[1].trim();
  }
});

const firebaseConfig = {
  apiKey: config.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: config.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: config.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: config.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: config.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: config.NEXT_PUBLIC_FIREBASE_APP_ID,
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

async function recalculateItemStats(db, itemId) {
  const itemRef = doc(db, "items", itemId);
  const itemSnap = await getDoc(itemRef);
  if (!itemSnap.exists()) return;

  const itemData = itemSnap.data();
  const initialStock = Number(itemData.initialStock ?? 0);
  const initialBuyPrice = Number(itemData.initialBuyPrice ?? 0);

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

  const salesSnap = await getDocs(
    query(collection(db, "sales"), where("itemId", "==", itemId))
  );

  let totalSoldQty = 0;
  salesSnap.docs.forEach((d) => {
    const data = d.data();
    totalSoldQty += Number(data.qty || 0);
  });

  const currentStock = initialStock + totalPurchasedQty - totalSoldQty;
  const totalQtyForAvg = initialStock + totalPurchasedQty;
  const totalCostForAvg = (initialStock * initialBuyPrice) + totalPurchasedCost;
  const newBuyPrice = totalQtyForAvg > 0 ? totalCostForAvg / totalQtyForAvg : initialBuyPrice;

  await updateDoc(itemRef, {
    stock: currentStock,
    buyPrice: Number(newBuyPrice.toFixed(2)),
  });
  console.log(`Recalculated ${itemData.name}: Stock = ${currentStock}, BuyPrice = ${newBuyPrice.toFixed(2)}`);
}

async function run() {
  const itemsSnap = await getDocs(collection(db, "items"));
  for (const itemDoc of itemsSnap.docs) {
    await recalculateItemStats(db, itemDoc.id);
  }
  process.exit(0);
}

run().catch((err) => {
  console.error("Recalculation failed:", err);
  process.exit(1);
});
