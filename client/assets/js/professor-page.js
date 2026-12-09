
import { API_URL, clearLegacySavedStorage, getCurrentUser, savedProfessorsKey } from "./session.js";
import { attachInlineEdit } from "./inline-edit.js";

const professorId = new URLSearchParams(window.location.search).get("id");

const professorName    = document.getElementById("professor-name");
const professorDept    = document.getElementById("professor-department");
const professorAvatar  = document.getElementById("professor-avatar");
const professorStats   = document.getElementById("professor-stats");
const coursesList      = document.getElementById("courses-list");
const coursesCount     = document.getElementById("courses-count");
const favoriteBtn      = document.getElementById("favorite-btn");

let loadedProfessor = null;
let allDepartments = null;

if (!professorId || !/^\d+$/.test(professorId)) {
    showPageError("Invalid or missing professor ID.");
    if (favoriteBtn) favoriteBtn.disabled = true;
} else {
    loadProfessorPage();
    initFavoriteButton();
}

function showPageError(message) {
    professorName.textContent   = message;
    professorDept.textContent   = "";
    professorAvatar.textContent = "?";
    professorStats.textContent  = message;
    coursesList.textContent     = message;
}

async function loadProfessorPage() {
    try {
        const [response, user] = await Promise.all([
            fetch(`${API_URL}/professors/${professorId}`),
            getCurrentUser()
        ]);

        if (!response.ok) {
            throw new Error(
                response.status === 404
                    ? "Professor not found."
                    : "Failed to load professor information."
            );
        }

        const professor = await response.json();
        loadedProfessor = professor;

        displayProfessorHeader(professor);
        if (user?.is_admin) {
            initProfessorAdminEditing();
        }
        displayStats(professor);
        displayCourses(professor.courses);

        document.title = `CourseLens - ${professor.name}`;
    } catch (error) {
        console.error("Error loading professor page:", error);
        showPageError(error.message || "Unable to load professor.");
    }
}

async function getDepartmentOptions() {
    if (!allDepartments) {
        const res = await fetch(`${API_URL}/departments`);
        if (!res.ok) {
            throw new Error("Failed to load departments.");
        }
        allDepartments = await res.json();
    }
    return allDepartments.map((dept) => ({
        value: dept.department_id,
        label: dept.department_name,
    }));
}

async function patchProfessor(payload) {
    const response = await fetch(`${API_URL}/professors/${professorId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || "Failed to update professor.");
    }
    loadedProfessor = { ...loadedProfessor, ...data };
    displayProfessorHeader(loadedProfessor);
    document.title = `CourseLens - ${loadedProfessor.name}`;
}

function initProfessorAdminEditing() {
    attachInlineEdit({
        element: professorDept,
        type: "select",
        ariaLabel: "Edit professor department",
        getValue: () => loadedProfessor?.department_id ?? "",
        getOptions: getDepartmentOptions,
        onSave: async (value) => {
            await patchProfessor({ department_id: Number(value) });
        },
    });

    attachInlineEdit({
        element: professorName,
        type: "text",
        ariaLabel: "Edit professor name",
        placeholder: "Professor name",
        maxLength: 150,
        getValue: () => loadedProfessor?.name ?? "",
        onSave: async (value) => {
            await patchProfessor({ name: value });
        },
    });
}

// Header: avatar initial, name, department
function displayProfessorHeader(professor) {
    professorName.textContent   = professor.name;
    professorDept.textContent   = professor.department_name || "";
    professorAvatar.textContent = professor.name.charAt(0).toUpperCase();
}

// Aggregate stat cards (overall across all courses)
function displayStats(professor) {
    professorStats.replaceChildren();

    const reviewCount = Number(professor.review_count) || 0;

    if (reviewCount === 0) {
        const msg = document.createElement("p");
        msg.className = "empty-message";
        msg.textContent = "No reviews have been submitted for this professor yet.";
        professorStats.appendChild(msg);
        return;
    }

    const stats = [
        {
            title:       "Overall Rating",
            value:       formatRating(professor.avg_rating),
            description: "Average student rating",
            percentage:  getPercentage(professor.avg_rating, 5),
        },
        {
            title:       "Difficulty",
            value:       formatRating(professor.avg_difficulty),
            description: "Average difficulty",
            percentage:  getPercentage(professor.avg_difficulty, 5),
        },
        {
            title:       "Weekly Workload",
            value:       professor.avg_time_commitment == null
                             ? "N/A"
                             : `${Number(professor.avg_time_commitment).toFixed(1)} hrs`,
            description: "Average weekly time commitment",
            percentage:  null,
        },
        {
            title:       "Usefulness",
            value:       formatRating(professor.avg_usefulness),
            description: "Average usefulness rating",
            percentage:  getPercentage(professor.avg_usefulness, 5),
        },
    ];

    const grid = document.createElement("div");
    grid.className = "stats-grid";

    stats.forEach((stat) => {
        const card = document.createElement("div");
        card.className = "stat-card";

        const heading = document.createElement("div");
        heading.className = "stat-heading";

        const title = document.createElement("h3");
        title.textContent = stat.title;

        const value = document.createElement("strong");
        value.textContent = stat.value;

        heading.append(title, value);
        card.appendChild(heading);

        if (stat.percentage !== null) {
            const bar = document.createElement("div");
            bar.className = "stat-bar";

            const fill = document.createElement("div");
            fill.className = "stat-bar-fill";
            fill.style.width = `${stat.percentage}%`;

            bar.appendChild(fill);
            card.appendChild(bar);
        }

        const desc = document.createElement("p");
        desc.textContent = stat.description;
        card.appendChild(desc);

        grid.appendChild(card);
    });

    professorStats.appendChild(grid);

    const countNote = document.createElement("p");
    countNote.className = "review-count";
    countNote.textContent = `Based on ${reviewCount} student review${reviewCount === 1 ? "" : "s"}`;
    professorStats.appendChild(countNote);
}

// Grid of courses this professor teaches, each linking to the course details page
function displayCourses(courses) {
    coursesList.replaceChildren();

    const list = Array.isArray(courses) ? courses : [];

    if (coursesCount) {
        coursesCount.textContent = `${list.length} course${list.length === 1 ? "" : "s"}`;
        coursesCount.hidden = false;
    }

    if (list.length === 0) {
        const msg = document.createElement("p");
        msg.className = "empty-message";
        msg.textContent = "No courses currently listed for this professor.";
        coursesList.appendChild(msg);
        return;
    }

    list.forEach((course) => {
        const card = document.createElement("a");
        card.className = "course-card";
        card.href = `/pages/course.html?id=${encodeURIComponent(course.course_id)}`;

        const top = document.createElement("div");

        if (course.department_name) {
            const department = document.createElement("span");
            department.className = "dept";
            department.textContent = course.department_name;
            top.appendChild(department);
        }

        const name = document.createElement("h3");
        name.textContent = course.course_name;

        const code = document.createElement("p");
        code.className = "code";
        code.textContent = course.course_code;

        top.append(name, code);

        const footer = document.createElement("div");
        footer.className = "course-card-footer";

        const ratingPill = document.createElement("div");
        ratingPill.className = "rating-pill";
        ratingPill.textContent =
            course.avg_rating == null
                ? "No ratings yet"
                : `${Number(course.avg_rating).toFixed(1)} / 5 ★`;

        const reviewCount = Number(course.review_count) || 0;
        const reviewsNote = document.createElement("p");
        reviewsNote.className = "course-review-count";
        reviewsNote.textContent =
            `${reviewCount} review${reviewCount === 1 ? "" : "s"}`;

        footer.append(ratingPill, reviewsNote);
        card.append(top, footer);
        coursesList.appendChild(card);
    });
}

function formatRating(value) {
    return value == null ? "N/A" : `${Number(value).toFixed(1)} / 5`;
}

function getPercentage(value, max) {
    if (value == null) return null;
    return Math.min(100, Math.max(0, (Number(value) / max) * 100));
}

// ── Favorite / Save professor ─────────────────────────────────────────────────

function getSavedProfessors(storageKey) {
    try {
        const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
        return Array.isArray(stored) ? stored : [];
    } catch {
        return [];
    }
}

function setSavedProfessors(storageKey, list) {
    localStorage.setItem(storageKey, JSON.stringify(list));
}

function updateFavoriteButton(saved) {
    if (!favoriteBtn) return;
    favoriteBtn.textContent  = saved ? "★ Saved" : "☆ Save Professor";
    favoriteBtn.classList.toggle("saved", saved);
    favoriteBtn.setAttribute("aria-pressed", String(saved));
}

async function initFavoriteButton() {
    if (!favoriteBtn) return;

    clearLegacySavedStorage();

    const user = await getCurrentUser();
    if (!user || !user.user_id) {
        updateFavoriteButton(false);
        favoriteBtn.addEventListener("click", () => {
            const next = encodeURIComponent(window.location.pathname + window.location.search);
            window.location.assign(`/pages/auth/logIn_page.html?next=${next}`);
        });
        return;
    }

    const storageKey = savedProfessorsKey(user.user_id);
    const saved = getSavedProfessors(storageKey).includes(professorId);
    updateFavoriteButton(saved);

    favoriteBtn.addEventListener("click", () => {
        let list = getSavedProfessors(storageKey);
        if (list.includes(professorId)) {
            list = list.filter((id) => id !== professorId);
        } else {
            list.push(professorId);
        }
        setSavedProfessors(storageKey, list);
        updateFavoriteButton(list.includes(professorId));
    });
}
