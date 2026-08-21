import { collection, addDoc } from "firebase/firestore";
import { db } from "./firebase";

export async function logActivity(action, details) {
  try {
    let ip = "Unknown";
    let location = "Unknown";

    try {
      const res = await fetch("https://ipapi.co/json/");
      const data = await res.json();
      if (data.ip) {
        ip = data.ip;
        location = `${data.city || ""}, ${data.country_name || ""}`.replace(/^, | ,$/g, "").trim() || "Unknown";
      }
    } catch (err) {
      console.warn("Failed to fetch IP details");
    }

    await addDoc(collection(db, "activityLogs"), {
      action,
      details,
      ip,
      location,
      timestamp: Date.now(),
      date: new Date().toISOString()
    });
  } catch (error) {
    console.error("Failed to log activity:", error);
  }
}
