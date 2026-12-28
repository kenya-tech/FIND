// Drinks plans: post, ask to join, accept. The Firestore rules enforce access.
import { auth, db } from "./firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, addDoc, setDoc, updateDoc, deleteDoc,
  query, where, orderBy, limit, serverTimestamp, arrayUnion, arrayRemove, Timestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";
import { loadBlocked, safetyActions } from "./safety.js";

const $ = id => document.getElementById(id);
const DRINKS = { either: "Soft drinks or alcohol", soft: "Soft drinks only", alcohol: "Alcohol" };
const names = new Map();
let me = null;
let version = 0;

function say(text, type = "") {
  $("message").textContent = text;
  $("message").className = type;
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function nameOf(uid) {
  if (!names.has(uid)) {
    const profile = await getDoc(doc(db, "profiles", uid));
    const data = profile.exists() ? profile.data() : {};
    names.set(uid, {
      name: data.displayName || "LKC FINDER student",
      about: [data.course, data.year].filter(Boolean).join(" · ")
    });
  }
  return names.get(uid);
}

// Runs one action, then reloads. A failure never leaves a button stuck.
function button(label, task, className = "btn") {
  const node = el("button", className, label);
  node.type = "button";
  node.addEventListener("click", async () => {
    node.disabled = true;
    say("");
    try {
      await task();
      await loadPlans();
    } catch (error) {
      console.error(error);
      say(error.code === "permission-denied"
        ? "That isn't possible any more. Refresh the page."
        : "That did not work. Please try again.");
      node.disabled = false;
    }
  });
  return node;
}

async function card(plan) {
  const host = await nameOf(plan.hostId);
  const guests = plan.guests || [];
  const left = Math.max(0, plan.spots - guests.length);
  const node = el("article", "card");
  node.append(
    el("h3", "", plan.title),
    el("p", "when", plan.startsAt.toDate().toLocaleString([], {
      weekday: "long", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"
    }) + " · " + plan.place),
    el("p", "muted", `${DRINKS[plan.drinks]} · Posted by ${host.name} · ${left} of ${plan.spots} spots left`)
  );
  if (plan.note) node.append(el("p", "", plan.note));

  const planRef = doc(db, "meetups", plan.id);
  const actions = el("div", "actions");
  node.append(actions);

  if (plan.hostId === me) {
    const joins = await getDocs(collection(db, "meetups", plan.id, "joins"));
    for (const join of joins.docs) {
      const uid = join.data().userId;
      if (join.data().status === "declined") continue;
      const person = await nameOf(uid);
      const accepted = guests.includes(uid);
      const row = el("div", "asker");
      row.append(el("span", "", `${person.name}${person.about ? " · " + person.about : ""}${accepted ? " · Going" : ""}`));
      if (!accepted) {
        const choice = el("div", "actions");
        const accept = button("Accept", () => updateDoc(planRef, { guests: arrayUnion(uid) }));
        accept.disabled = left === 0;
        choice.append(accept, button("Decline", () =>
          updateDoc(doc(db, "meetups", plan.id, "joins", uid), { status: "declined" }), "btn alt"));
        row.append(choice);
      }
      node.append(row);
    }
    actions.append(button("Cancel plan", async () => {
      if (confirm("Cancel this plan?")) await deleteDoc(planRef);
    }, "btn alt"));
    return node;
  }

  const joinRef = doc(db, "meetups", plan.id, "joins", me);
  const join = await getDoc(joinRef);

  if (guests.includes(me)) {
    actions.append(el("strong", "when", "You're in. See you there."),
      button("I can't make it", async () => {
        await updateDoc(planRef, { guests: arrayRemove(me) });
        await deleteDoc(joinRef);
      }, "btn alt"));
  } else if (!join.exists()) {
    const ask = button(left ? "Ask to join" : "Full", () => setDoc(joinRef, {
      userId: me, hostId: plan.hostId, status: "pending", createdAt: serverTimestamp()
    }));
    ask.disabled = left === 0;
    actions.append(ask);
  } else if (join.data().status === "declined") {
    actions.append(el("span", "muted", "The host couldn't take you this time."));
  } else {
    actions.append(el("span", "muted", "Request sent. Waiting for the host."),
      button("Withdraw", () => deleteDoc(joinRef), "btn alt"));
  }

  node.append(safetyActions({ me, other: plan.hostId, name: host.name, onChange: () => loadPlans() }));
  return node;
}

async function loadPlans() {
  const current = ++version;
  try {
    // Plans stay listed until three hours after they start.
    const [snapshot, blocked] = await Promise.all([
      getDocs(query(collection(db, "meetups"),
        where("startsAt", ">", Timestamp.fromDate(new Date(Date.now() - 3 * 3600 * 1000))),
        orderBy("startsAt", "asc"), limit(50))),
      loadBlocked(me)
    ]);
    const cards = await Promise.all(snapshot.docs
      .map(item => ({ id: item.id, ...item.data() }))
      .filter(plan => !blocked.has(plan.hostId))
      .map(card));
    if (current !== version) return;
    $("list").replaceChildren(...(cards.length ? cards
      : [el("div", "card muted", "No plans yet. Post the first one.")]));
  } catch (error) {
    console.error(error);
    say("Could not load plans. Please refresh and try again.");
  }
}

function open() {
  $("gate").hidden = true;
  $("content").hidden = false;
  say("");
  return loadPlans();
}

$("enter").addEventListener("click", async () => {
  if (!$("adult").checked) return say("Please confirm that you are 18 or above.");
  try {
    await setDoc(doc(db, "meetupMembers", me), {
      adultConfirmed: true, createdAt: serverTimestamp()
    });
    await open();
  } catch (error) {
    console.error(error);
    say("Could not continue. Please try again later.");
  }
});

$("postForm").addEventListener("submit", async event => {
  event.preventDefault();
  const startsAt = new Date($("startsAt").value);
  const inDays = (startsAt - Date.now()) / 86400000;
  if (!(inDays > 0 && inDays <= 30)) return say("Choose a time within the next 30 days.");
  const title = $("title").value.trim();
  const place = $("place").value.trim();
  if (title.length < 3 || place.length < 2) return say("Please fill in the plan and the place.");

  $("postButton").disabled = true;
  try {
    await addDoc(collection(db, "meetups"), {
      hostId: me, title, place,
      startsAt: Timestamp.fromDate(startsAt),
      drinks: $("drinks").value,
      spots: Number($("spots").value),
      note: $("note").value.trim(),
      guests: [],
      createdAt: serverTimestamp()
    });
    $("postForm").reset();
    say("Your plan is posted.", "success");
    await loadPlans();
  } catch (error) {
    console.error(error);
    say("Could not post your plan. Please try again later.");
  }
  $("postButton").disabled = false;
});

onAuthStateChanged(auth, async user => {
  if (!user) {
    window.location.href = "auth.html";
    return;
  }
  me = user.uid;
  try {
    if (!(await getDoc(doc(db, "profiles", me))).exists()) {
      window.location.href = "profile.html";
      return;
    }
    const member = await getDoc(doc(db, "meetupMembers", me));
    if (member.exists()) await open();
    else {
      $("gate").hidden = false;
      say("");
    }
  } catch (error) {
    console.error(error);
    say("Drinks isn't available yet. Please try again later.");
  }
});
