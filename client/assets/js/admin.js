
import { API_URL } from "./session.js";

const status = document.querySelector("#admin-status");
const content = document.querySelector("#admin-content");
const welcome = document.querySelector("#admin-welcome");

async function initializeAdmin() {
    try {
        const response = await fetch(`${API_URL}/admin/status`, {
            credentials: "include"
        });

        if (response.status === 401) {
            window.location.replace(
                "/pages/auth/logIn_page.html?next=/pages/admin.html"
            );
            return;
        }

        if (response.status === 403) {
            status.textContent =
                "Access denied. Administrator privileges are required.";
            return;
        }

        if (!response.ok) {
            throw new Error("Unable to verify administrator access.");
        }

        const data = await response.json();

        status.textContent = "Administrator access granted.";
        welcome.textContent = `Welcome, ${data.user.username}!`;

        content.hidden = false;

    } catch (error) {
        status.textContent =
            "Unable to verify administrator access. Please try again later.";

        console.error(error);
    }
}

initializeAdmin();