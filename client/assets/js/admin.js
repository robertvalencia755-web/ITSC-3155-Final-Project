
import { API_URL } from "./session.js";

const status = document.querySelector("#admin-status");
const content = document.querySelector("#admin-content");
const welcome = document.querySelector("#admin-welcome");

const usersList = document.querySelector("#users-list");
const requestsList = document.querySelector("#requests-list");

const totalUsers = document.querySelector("#total-users");
const totalAdmins = document.querySelector("#total-admins");
const totalRequests = document.querySelector("#total-requests");

const feedback = document.querySelector("#admin-feedback");

let currentAdminId = null;
let busy = false;

// Make authenticated administrator requests.
async function adminRequest(path, method = "GET") {
    const response = await fetch(`${API_URL}/admin${path}`, {
        method,
        credentials: "include"
    });

    if (response.status === 401) {
        content.hidden = true;

        window.location.replace(
            "/pages/auth/logIn_page.html?next=/pages/admin.html"
        );

        throw new Error("Your session has expired.");
    }

    if (response.status === 403) {
        // Recheck access because some actions are forbidden
        // even for administrators.
        const access = await fetch(`${API_URL}/admin/status`, {
            credentials: "include"
        });

        if (access.status === 401 || access.status === 403) {
            content.hidden = true;
            status.textContent = "Administrator access is required.";
        }
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
        throw new Error(data?.error || "The request could not be completed.");
    }

    return data;
}

// Display success or error feedback.
function showFeedback(message, isError = false) {
    feedback.textContent = message;
    feedback.classList.toggle("error", isError);
    feedback.hidden = false;
}

// Create safe table cells.
function createCell(value) {
    const cell = document.createElement("td");
    cell.textContent = value ?? "—";
    return cell;
}

// Create role and verification labels.
function createLabel(text, className = "") {
    const label = document.createElement("span");
    label.className = `role-label ${className}`;
    label.textContent = text;
    return label;
}

// Create an action button.
function createButton(text, handler, className = "") {
    const button = document.createElement("button");

    button.type = "button";
    button.className = `admin-button ${className}`;
    button.textContent = text;

    button.addEventListener("click", handler);

    return button;
}

// Display loading, empty, or error messages inside a table.
function showTableMessage(table, message) {
    const row = document.createElement("tr");
    const cell = document.createElement("td");

    cell.colSpan = 5;
    cell.className = "empty-state";
    cell.textContent = message;

    row.appendChild(cell);
    table.replaceChildren(row);
}

// Retrieve and display all users.
async function loadUsers() {
    try {
        const users = await adminRequest("/users");

        totalUsers.textContent = users.length;

        totalAdmins.textContent = users.filter(
            user => user.is_admin
        ).length;

        usersList.replaceChildren();

        if (users.length === 0) {
            showTableMessage(usersList, "No user accounts found.");
            return;
        }

        users.forEach(user => {
            const row = document.createElement("tr");

            const username = user.user_id === currentAdminId
                ? `${user.username} (You)`
                : user.username;

            row.appendChild(createCell(username));
            row.appendChild(createCell(user.email));

            const roleCell = document.createElement("td");

            roleCell.appendChild(
                createLabel(
                    user.is_admin ? "Admin" : "User",
                    user.is_admin ? "administrator" : ""
                )
            );

            row.appendChild(roleCell);

            const verificationCell = document.createElement("td");

            verificationCell.appendChild(
                createLabel(
                    user.uncc_verified_at ? "Verified" : "Unverified",
                    user.uncc_verified_at ? "verified" : ""
                )
            );

            row.appendChild(verificationCell);

            const actionCell = document.createElement("td");
            const actions = document.createElement("div");

            actions.className = "admin-actions";

            if (user.is_admin || user.user_id === currentAdminId) {
                const message = document.createElement("span");

                message.className = "protected-account";
                message.textContent = "Protected account";

                actions.appendChild(message);
            } else {
                const promoteButton = createButton(
                    "Promote to Admin",
                    () => promoteUser(user)
                );

                const deleteButton = createButton(
                    "Delete",
                    () => deleteUser(user),
                    "danger"
                );

                promoteButton.setAttribute(
                    "aria-label",
                    `Promote ${user.username} to administrator`
                );

                deleteButton.setAttribute(
                    "aria-label",
                    `Delete account for ${user.username}`
                );

                actions.append(promoteButton, deleteButton);
            }

            actionCell.appendChild(actions);
            row.appendChild(actionCell);

            usersList.appendChild(row);
        });

    } catch (error) {
        totalUsers.textContent = "—";
        totalAdmins.textContent = "—";

        showTableMessage(usersList, "Unable to load user accounts.");
        showFeedback(error.message, true);
    }
}

// Retrieve and display pending course requests.
async function loadRequests() {
    try {
        const requests = await adminRequest("/course-requests");

        totalRequests.textContent = requests.length;

        requestsList.replaceChildren();

        if (requests.length === 0) {
            showTableMessage(
                requestsList,
                "No pending course requests. You're all caught up!"
            );

            return;
        }

        requests.forEach(request => {
            const row = document.createElement("tr");

            row.appendChild(createCell(request.course_code));
            row.appendChild(createCell(request.course_name));
            row.appendChild(createCell(request.department_name));

            row.appendChild(
                createCell(request.username || "Deleted user")
            );

            const actionCell = document.createElement("td");

            const approveButton = createButton(
                "Approve",
                () => approveCourse(request)
            );

            approveButton.setAttribute(
                "aria-label",
                `Approve ${request.course_code}`
            );

            actionCell.appendChild(approveButton);
            row.appendChild(actionCell);

            requestsList.appendChild(row);
        });

    } catch (error) {
        totalRequests.textContent = "—";

        showTableMessage(
            requestsList,
            "Unable to load course requests."
        );

        showFeedback(error.message, true);
    }
}

// Prevent overlapping dashboard actions.
async function runAction(action) {
    if (busy) return;

    busy = true;

    content.querySelectorAll("button").forEach(button => {
        button.disabled = true;
    });

    try {
        await action();
    } catch (error) {
        showFeedback(error.message, true);
    } finally {
        busy = false;

        content.querySelectorAll("button").forEach(button => {
            button.disabled = false;
        });
    }
}

// Promote a regular user.
async function promoteUser(user) {
    if (busy) return;

    const confirmed = window.confirm(
        `Promote ${user.username} to administrator?\n\n` +
        "This grants access to administrative tools, including " +
        "user management and course approval."
    );

    if (!confirmed) return;

    await runAction(async () => {
        await adminRequest(
            `/users/${user.user_id}/promote`,
            "PATCH"
        );

        showFeedback(`${user.username} is now an administrator.`);

        await loadUsers();
    });
}

// Delete a regular user account.
async function deleteUser(user) {
    if (busy) return;

    const confirmed = window.confirm(
        `Permanently delete ${user.username}?\n\n` +
        "Their account, reviews, and sessions will be removed. " +
        "This action cannot be undone."
    );

    if (!confirmed) return;

    await runAction(async () => {
        await adminRequest(`/users/${user.user_id}`, "DELETE");

        showFeedback(`${user.username}'s account was deleted.`);

        await Promise.all([loadUsers(), loadRequests()]);
    });
}

// Approve a course and publish it to the catalogue.
async function approveCourse(request) {
    if (busy) return;

    const confirmed = window.confirm(
        `Approve ${request.course_code}: ${request.course_name}?\n\n` +
        "This course will become available in the public catalogue."
    );

    if (!confirmed) return;

    await runAction(async () => {
        await adminRequest(
            `/course-requests/${request.request_id}/approve`,
            "PATCH"
        );

        showFeedback(
            `${request.course_code} was approved and added to the catalogue.`
        );

        await loadRequests();
    });
}

// Verify administrator access before displaying private data.
async function initializeAdmin() {
    try {
        const data = await adminRequest("/status");

        currentAdminId = data.user.user_id;

        status.textContent = "Administrator access granted.";
        welcome.textContent = `Welcome, ${data.user.username}!`;

        content.hidden = false;

        await runAction(async () => {
            await Promise.all([loadUsers(), loadRequests()]);
        });

    } catch (error) {
        content.hidden = true;
        status.textContent = error.message;
    }
}

// Refresh controls.
document.querySelector("#refresh-users")
    .addEventListener("click", () => runAction(loadUsers));

document.querySelector("#refresh-requests")
    .addEventListener("click", () => runAction(loadRequests));

initializeAdmin();