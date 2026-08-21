const fs = require("fs");
const path = require("path");
const { initializeApp } = require("firebase/app");
const { getFirestore, collection, getDocs, doc, setDoc, addDoc, deleteDoc } = require("firebase/firestore");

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

// Data structure
const ITEMS = [
  { code: "JE-001", name: "Cha Pata", unit: "kg", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 360, stock: 0 },
  { code: "JE-002", name: "Wheel Powder", unit: "kg", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 120, stock: 0 },
  { code: "JE-003", name: "Chocolate", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 180, stock: 0 },
  { code: "JE-004", name: "Dairy Milk", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 80, stock: 0 },
  { code: "JE-005", name: "Tyang", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 115, stock: 0 },
  { code: "JE-006", name: "Mango Bar", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 155, stock: 0 },
  { code: "JE-007", name: "Chuingum", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 115, stock: 0 },
  { code: "JE-008", name: "Pals Chocolate", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 220, stock: 0 },
  { code: "JE-009", name: "Coffee Chocolate", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 220, stock: 0 },
  { code: "JE-010", name: "Lichu", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 180, stock: 0 },
  { code: "JE-011", name: "Biscuit", unit: "carton", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 190, stock: 0 },
  { code: "JE-012", name: "Lacchi", unit: "carton", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 864, stock: 0 },
  { code: "JE-013", name: "Lollipop", unit: "jar", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 320, stock: 0 },
  { code: "JE-014", name: "Noodles", unit: "pcs", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 55, stock: 0 },
  { code: "JE-015", name: "Orange Biscuit", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 190, stock: 0 },
  { code: "JE-016", name: "Lexus Biscuit", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 190, stock: 0 },
  { code: "JE-017", name: "Cocola Roll", unit: "box", initialStock: 0, initialBuyPrice: 0, buyPrice: 0, sellPrice: 70, stock: 0 },
];

const PURCHASES = [
  {
    date: "2026-03-31",
    timestamp: 1774915200000,
    items: [
      { itemCode: "JE-001", itemName: "Cha Pata", qty: 12, buyPrice: 360, purchaseCost: 4320 },
      { itemCode: "JE-002", itemName: "Wheel Powder", qty: 10, buyPrice: 140, purchaseCost: 1400 },
    ],
    purchaseCost: 5720,
    transportCost: 0,
    otherExpense: 8,
    landedTotal: 5728,
  },
  {
    date: "2026-04-15",
    timestamp: 1776211200000,
    items: [
      { itemCode: "JE-001", itemName: "Cha Pata", qty: 12, buyPrice: 300, purchaseCost: 3600 },
      { itemCode: "JE-002", itemName: "Wheel Powder", qty: 30, buyPrice: 75, purchaseCost: 2250 },
      { itemCode: "JE-003", itemName: "Chocolate", qty: 4, buyPrice: 85, purchaseCost: 340 },
      { itemCode: "JE-004", itemName: "Dairy Milk", qty: 24, buyPrice: 58, purchaseCost: 1392 },
      { itemCode: "JE-005", itemName: "Tyang", qty: 12, buyPrice: 85, purchaseCost: 1020 },
      { itemCode: "JE-006", itemName: "Mango Bar", qty: 24, buyPrice: 127, purchaseCost: 3048 },
      { itemCode: "JE-007", itemName: "Chuingum", qty: 36, buyPrice: 97, purchaseCost: 3492 },
      { itemCode: "JE-008", itemName: "Pals Chocolate", qty: 6, buyPrice: 190, purchaseCost: 1140 },
      { itemCode: "JE-009", itemName: "Coffee Chocolate", qty: 6, buyPrice: 190, purchaseCost: 1140 },
      { itemCode: "JE-010", itemName: "Lichu", qty: 6, buyPrice: 172, purchaseCost: 1032 },
      { itemCode: "JE-011", itemName: "Biscuit", qty: 10, buyPrice: 180, purchaseCost: 1800 },
      { itemCode: "JE-012", itemName: "Lacchi", qty: 2, buyPrice: 790, purchaseCost: 1580 },
      { itemCode: "JE-013", itemName: "Lollipop", qty: 2, buyPrice: 280, purchaseCost: 560 },
      { itemCode: "JE-014", itemName: "Noodles", qty: 24, buyPrice: 50, purchaseCost: 1200 },
      { itemCode: "JE-015", itemName: "Orange Biscuit", qty: 5, buyPrice: 180, purchaseCost: 900 },
      { itemCode: "JE-016", itemName: "Lexus Biscuit", qty: 4, buyPrice: 185, purchaseCost: 740 },
      { itemCode: "JE-017", itemName: "Cocola Roll", qty: 18, buyPrice: 65, purchaseCost: 1170 },
    ],
    purchaseCost: 26404,
    transportCost: 0,
    otherExpense: 0,
    landedTotal: 26404,
  },
  {
    date: "2026-06-15",
    timestamp: 1781481600000,
    items: [],
    purchaseCost: 0,
    transportCost: 4140,
    otherExpense: 0,
    landedTotal: 4140,
  },
];

const SALES = [
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-001", itemName: "Cha Pata", qty: 14, price: 360, total: 5040, paymentStatus: "Cash", amountReceived: 5040, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-002", itemName: "Wheel Powder", qty: 30, price: 120, total: 3600, paymentStatus: "Cash", amountReceived: 3600, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-004", itemName: "Dairy Milk", qty: 7, price: 80, total: 560, paymentStatus: "Cash", amountReceived: 560, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-005", itemName: "Tyang", qty: 1, price: 115, total: 115, paymentStatus: "Cash", amountReceived: 115, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-006", itemName: "Mango Bar", qty: 7, price: 155, total: 1085, paymentStatus: "Cash", amountReceived: 1085, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-007", itemName: "Chuingum", qty: 4, price: 115, total: 460, paymentStatus: "Cash", amountReceived: 460, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-008", itemName: "Pals Chocolate", qty: 2, price: 220, total: 440, paymentStatus: "Cash", amountReceived: 440, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-009", itemName: "Coffee Chocolate", qty: 4, price: 220, total: 880, paymentStatus: "Cash", amountReceived: 880, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-010", itemName: "Lichu", qty: 3, price: 180, total: 540, paymentStatus: "Cash", amountReceived: 540, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-011", itemName: "Biscuit", qty: 10, price: 190, total: 1900, paymentStatus: "Cash", amountReceived: 1900, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-012", itemName: "Lacchi", qty: 2, price: 864, total: 1728, paymentStatus: "Cash", amountReceived: 1728, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-013", itemName: "Lollipop", qty: 1, price: 320, total: 320, paymentStatus: "Cash", amountReceived: 320, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-014", itemName: "Noodles", qty: 24, price: 55, total: 1320, paymentStatus: "Cash", amountReceived: 1320, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-015", itemName: "Orange Biscuit", qty: 5, price: 190, total: 950, paymentStatus: "Cash", amountReceived: 950, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-016", itemName: "Lexus Biscuit", qty: 4, price: 190, total: 760, paymentStatus: "Cash", amountReceived: 760, amountDue: 0 },
  { date: "2026-07-06", timestamp: 1783296000000, itemCode: "JE-017", itemName: "Cocola Roll", qty: 5, price: 70, total: 350, paymentStatus: "Cash", amountReceived: 350, amountDue: 0 },
];

async function clearCollection(name) {
  const colRef = collection(db, name);
  const snap = await getDocs(colRef);
  for (const d of snap.docs) {
    await deleteDoc(doc(db, name, d.id));
  }
}

async function seed() {
  console.log("Clearing collections...");
  await clearCollection("items");
  await clearCollection("purchases");
  await clearCollection("sales");
  await clearCollection("settings");

  console.log("Seeding items...");
  const itemMap = {}; // code -> id
  for (const item of ITEMS) {
    const docRef = await addDoc(collection(db, "items"), item);
    itemMap[item.code] = docRef.id;
    console.log(`Added item ${item.name} (${docRef.id})`);
  }

  console.log("Seeding purchases...");
  for (const p of PURCHASES) {
    const itemsWithIds = p.items.map((it) => ({
      ...it,
      itemId: itemMap[it.itemCode],
    }));
    const itemIds = itemsWithIds.map((it) => it.itemId);

    await addDoc(collection(db, "purchases"), {
      ...p,
      items: itemsWithIds,
      itemIds,
    });
  }

  console.log("Seeding sales...");
  for (const s of SALES) {
    await addDoc(collection(db, "sales"), {
      ...s,
      itemId: itemMap[s.itemCode],
    });
  }

  console.log("Seeding settings...");
  await setDoc(doc(db, "settings", "cashReport"), {
    newStockPurchasedOverride: 2930,
  });

  console.log("Seeding complete! Please reload report calculations.");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
