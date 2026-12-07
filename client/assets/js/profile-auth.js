import { clearLegacySavedStorage, getCurrentUser, logOut } from "./session.js";

// No top-level await: Vite's default build target does not allow it.
getCurrentUser().then((user) => {
  if (!user) {
    // Signed out: log in, then come back here.
    window.location.replace(`/pages/auth/logIn_page.html?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  } else {
    localStorage.setItem("current_user_id", String(user.user_id));

    const usernameEl = document.querySelector("#profile-username");
    if (usernameEl) usernameEl.textContent = user.username;

    const emailEl = document.querySelector("#profile-email");
    if (emailEl) emailEl.textContent = user.email;

    const createdEl = document.querySelector("#profile-created");
    if (createdEl) createdEl.textContent = new Date(user.created_at).toLocaleDateString();

    const logoutBtn = document.querySelector("#logout-button");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", async () => {
        try {
          await logOut();
        } finally {
          localStorage.removeItem("current_user_id");
          clearLegacySavedStorage();
          window.location.assign("/pages/auth/logIn_page.html");
        }
      });
    }
  }
});

