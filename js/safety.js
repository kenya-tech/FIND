// Block, report and disconnect. The Firestore rules enforce these.
import { db } from "./firebase.js";
import {
  collection, doc, getDoc, getDocs, query, where, setDoc, deleteDoc,
  writeBatch, increment, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

export async function loadBlocked(uid) {
  try {
    const snapshot = await getDocs(query(
      collection(db, "blocks"), where("blockerId", "==", uid)));
    return new Set(snapshot.docs.map(item => item.data().blockedId));
  } catch (error) {
    console.error("Could not load blocked students:", error);
    return new Set();
  }
}

export async function disconnect(me, other) {
  const [sent, received] = await Promise.all([
    [me, other], [other, me]
  ].map(([from, to]) => getDocs(query(collection(db, "connectionRequests"),
    where("senderId", "==", from), where("receiverId", "==", to),
    where("status", "==", "accepted")))));

  const pairRef = doc(db, "connectionPairs", [me, other].sort().join("_"));
  const pair = await getDoc(pairRef);

  const run = updateCounts => {
    const batch = writeBatch(db);
    if (pair.exists()) {
      batch.delete(pairRef);
      if (updateCounts) {
        for (const uid of [me, other]) {
          batch.update(doc(db, "profiles", uid), {
            connectionCount: increment(-1),
            connectionCountRequestId: pair.data().requestId,
            updatedAt: serverTimestamp()
          });
        }
      }
    }
    [...sent.docs, ...received.docs].forEach(item =>
      batch.delete(doc(db, "connectionRequests", item.id)));
    return batch.commit();
  };

  try {
    await run(true);
  } catch (error) {
    if (error.code !== "permission-denied") throw error;
    await run(false); // A wrong count must not stop someone leaving.
  }
}

export async function blockStudent(me, other) {
  // Save the block first so it holds even if disconnecting fails.
  await setDoc(doc(db, "blocks", me + "_" + other), {
    blockerId: me, blockedId: other, createdAt: serverTimestamp()
  });
  await disconnect(me, other);
}

export function unblockStudent(me, other) {
  return deleteDoc(doc(db, "blocks", me + "_" + other));
}

function openReport(me, other, name) {
  const dialog = document.createElement("dialog");
  dialog.className = "report";
  dialog.innerHTML = `
    <form method="dialog">
      <h3></h3>
      <label>Reason
        <select name="reason">
          <option value="harassment">Harassment or abuse</option>
          <option value="spam">Spam or scam</option>
          <option value="fake">Fake account</option>
          <option value="inappropriate">Inappropriate content</option>
          <option value="other">Something else</option>
        </select>
      </label>
      <label>Details (optional)
        <textarea name="details" maxlength="500" rows="4"></textarea>
      </label>
      <div><button value="cancel">Cancel</button><button value="send">Send report</button></div>
    </form>`;
  dialog.querySelector("h3").textContent = "Report " + name;
  document.body.appendChild(dialog);
  dialog.addEventListener("close", async () => {
    const form = dialog.querySelector("form");
    const { reason, details } = Object.fromEntries(new FormData(form));
    const send = dialog.returnValue === "send";
    dialog.remove();
    if (!send) return;
    try {
      await setDoc(doc(db, "reports", me + "_" + other), {
        reporterId: me, reportedId: other, reason,
        details: details.trim(), createdAt: serverTimestamp()
      });
      alert("Report sent. Thank you.");
    } catch (error) {
      console.error(error);
      alert(error.code === "permission-denied"
        ? "You have already reported this student, or reporting is not available yet."
        : "Could not send the report. Please try again.");
    }
  });
  dialog.showModal();
}

export function safetyActions({ me, other, name, connected = false, onChange }) {
  const box = document.createElement("div");
  box.className = "safety-actions";
  const add = (label, action) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.addEventListener("click", action);
    box.appendChild(button);
  };
  const confirmThen = (question, task) => async () => {
    if (!confirm(question)) return;
    try {
      await task(me, other);
      await onChange?.();
    } catch (error) {
      console.error(error);
      alert("That did not work. Please try again.");
    }
  };
  if (connected) {
    add("Disconnect", confirmThen(
      `Disconnect from ${name}? You will no longer be able to message each other.`,
      disconnect));
  }
  add("Block", confirmThen(
    `Block ${name}? This removes your connection and stops new requests and messages.`,
    blockStudent));
  add("Report", () => openReport(me, other, name));
  return box;
}
