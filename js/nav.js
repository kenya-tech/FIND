import { auth } from "./firebase.js";
import { signOut } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

// Log out button in the shared header (the dashboard has its own handler).
document.getElementById("logoutBtn")?.addEventListener("click", async () => {
  try {
    await signOut(auth);
    window.location.href = "auth.html";
  } catch (error) {
    console.error(error);
    alert("Unable to log out. Please try again.");
  }
});
