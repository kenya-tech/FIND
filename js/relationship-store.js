// Relationship answers live in their own collection so that they are not
// downloaded with public profiles.
import { db } from "./firebase.js";
import {
  doc, getDoc, writeBatch, deleteField, serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

// Returns the signed-in student's relationship preferences (or null) and moves
// preferences still stored on the public profile to the private collection.
export async function loadOwnRelationship(uid, profile) {
  const privateRef = doc(db, "relationshipProfiles", uid);
  const snapshot = await getDoc(privateRef);
  const legacy = profile?.relationshipProfile;

  if (!legacy) return snapshot.exists() ? snapshot.data() : null;

  const batch = writeBatch(db);
  let result = snapshot.exists() ? snapshot.data() : null;

  if (!result && legacy.intent && legacy.adultConfirmed === true &&
      Object.keys(legacy.answers || {}).length >= 3) {
    result = {
      intent: legacy.intent,
      answers: legacy.answers || {},
      visible: legacy.visible === true,
      adultConfirmed: true,
      updatedAt: serverTimestamp()
    };
    batch.set(privateRef, result);
  }

  batch.update(doc(db, "profiles", uid), { relationshipProfile: deleteField() });
  await batch.commit();
  return result;
}
