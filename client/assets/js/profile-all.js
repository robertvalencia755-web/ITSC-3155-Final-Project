/**
 * profile-all.js
 * Handles the "See All" page for profile sections:
 *   ?type=reviews   → all user reviews
 *   ?type=courses   → all saved courses
 *   ?type=professors → all saved professors
 */

import {
    API_URL,
    clearLegacySavedStorage,
    getCurrentUser,
    savedCoursesKey,
    savedProfessorsKey,
} from "./session.js";
import DEFAULT_AVATAR from "../images/DefaultProfile.jpeg";

let userId = new URLSearchParams(window.location.search).get("user_id") || null;

const params = new URLSearchParams(window.location.search);
const type = params.get("type"); // 'reviews' | 'courses' | 'professors'

const titleEl = document.getElementById("see-all-title");
const contentEl = document.getElementById("see-all-content");
const backBtn = document.querySelector(".see-all-back-btn");
if (backBtn && params.has("user_id")) {
    backBtn.href = `profile.html?user_id=${encodeURIComponent(userId)}`;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function setTitle(text) {
    if (titleEl) titleEl.textContent = text;
    document.title = `CourseLens – ${text}`;
}

function showEmpty(message) {
    if (!contentEl) return;
    contentEl.replaceChildren();
    const p = document.createElement("p");
    p.className = "empty-section-message";
    p.textContent = message;
    contentEl.appendChild(p);
}

function showError(message) {
    showEmpty(message);
}

// ── Reviews ───────────────────────────────────────────────────────────────────

async function loadAllReviews() {
    setTitle("Your Reviews");
    if (!contentEl) return;

    try {
        const response = await fetch(`${API_URL}/users/${userId}/reviews`, {
            credentials: "include"
        });
        if (!response.ok) throw new Error(`Status ${response.status}`);
        const reviews = await response.json();

        contentEl.replaceChildren();

        if (reviews.length === 0) {
            showEmpty("You have not written any reviews yet.");
            return;
        }

        reviews.forEach((review) => {
            const reviewCard = document.createElement("div");
            reviewCard.className = "profile-review-card";

            const topRow = document.createElement("div");
            topRow.className = "review-top-row";

            const title = document.createElement("h3");
            title.textContent = `${review.course_code} - ${review.course_name}`;

            const badge = document.createElement("span");
            badge.className = "review-rating-badge";
            badge.textContent = `${review.overall_rating} / 5 ★`;

            topRow.append(title, badge);

            const meta = document.createElement("div");
            meta.className = "review-meta";
            const parts = [
                `Professor: ${review.professor_name || "N/A"}`,
                `Semester: ${review.semester || "N/A"}`,
                review.difficulty != null ? `Difficulty: ${review.difficulty}/5` : null,
                review.usefulness != null ? `Usefulness: ${review.usefulness}/5` : null,
                review.time_commitment != null ? `Time: ${Number(review.time_commitment)} hrs/wk` : null,
            ].filter(Boolean);
            meta.textContent = parts.join(" • ");

            const body = document.createElement("p");
            body.className = "review-body";
            body.textContent = review.review_text || "No review comments provided.";

            reviewCard.append(topRow, meta, body);
            contentEl.appendChild(reviewCard);
        });
    } catch (err) {
        console.error("Error loading reviews:", err);
        showError("Unable to load your reviews at this time.");
    }
}

// ── Saved Courses ─────────────────────────────────────────────────────────────

async function getSavedCourses() {
    const storageKey = savedCoursesKey(userId);
    let savedIds = [];
    try {
        const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
        savedIds = Array.isArray(stored) ? stored.map(String) : [];
    } catch {
        savedIds = [];
    }

    let apiCourses = [];
    try {
        const response = await fetch(`${API_URL}/users/${userId}/saved-courses`);
        if (response.ok) {
            apiCourses = await response.json();
        }
    } catch (err) {
        console.warn("Could not fetch saved courses from API:", err);
    }

    // Seed per-user localStorage if it was never initialized and backend has courses
    if (localStorage.getItem(storageKey) === null && apiCourses.length > 0) {
        savedIds = apiCourses.map((c) => String(c.course_id));
        localStorage.setItem(storageKey, JSON.stringify(savedIds));
        return apiCourses;
    }

    const coursesMap = new Map();
    apiCourses.forEach((c) => coursesMap.set(String(c.course_id), c));

    const missingIds = savedIds.filter((id) => !coursesMap.has(String(id)));
    if (missingIds.length > 0) {
        const fetched = await Promise.all(
            missingIds.map((id) =>
                fetch(`${API_URL}/courses/${id}`)
                    .then((r) => (r.ok ? r.json() : null))
                    .catch(() => null)
            )
        );
        fetched.filter(Boolean).forEach((c) => coursesMap.set(String(c.course_id), c));
    }

    if (savedIds.length > 0) {
        return savedIds.map((id) => coursesMap.get(String(id))).filter(Boolean);
    }

    return apiCourses;
}

async function loadAllCourses() {
    setTitle("Saved Courses");
    if (!contentEl) return;

    try {
        const courses = await getSavedCourses();

        contentEl.replaceChildren();

        if (courses.length === 0) {
            showEmpty("No saved courses yet. Browse the catalogue to save courses for quick access.");
            return;
        }

        const grid = document.createElement("div");
        grid.className = "item-grid";

        courses.forEach((course) => {
            const card = document.createElement("a");
            card.className = "course-card";
            card.href = `/pages/course.html?id=${encodeURIComponent(course.course_id)}`;

            const infoDiv = document.createElement("div");

            const dept = document.createElement("span");
            dept.className = "dept";
            dept.textContent = course.department_name;

            const name = document.createElement("h3");
            name.textContent = course.course_name;

            const code = document.createElement("p");
            code.className = "code";
            code.textContent = course.course_code;

            infoDiv.append(dept, name, code);

            const rating = document.createElement("div");
            rating.className = "rating-pill";
            rating.textContent =
                course.avg_rating === null
                    ? "No ratings yet"
                    : `${Number(course.avg_rating).toFixed(1)} / 5 ★`;

            card.append(infoDiv, rating);
            grid.appendChild(card);
        });

        contentEl.appendChild(grid);
    } catch (err) {
        console.error("Error loading saved courses:", err);
        showError("Unable to load saved courses at this time.");
    }
}

// ── Saved Professors ──────────────────────────────────────────────────────────

async function loadAllProfessors() {
    setTitle("Saved Professors");
    if (!contentEl) return;

    const storageKey = savedProfessorsKey(userId);
    let savedIds = [];
    try {
        const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
        savedIds = Array.isArray(stored) ? stored : [];
    } catch {
        savedIds = [];
    }

    contentEl.replaceChildren();

    if (savedIds.length === 0) {
        showEmpty("No saved professors yet. Visit a professor's page to save them here.");
        return;
    }

    try {
        const professors = await Promise.all(
            savedIds.map((id) =>
                fetch(`${API_URL}/professors/${id}`)
                    .then((r) => (r.ok ? r.json() : null))
                    .catch(() => null)
            )
        );

        const valid = professors.filter(Boolean);

        if (valid.length === 0) {
            showEmpty("Could not load saved professors. Please try again later.");
            return;
        }

        const grid = document.createElement("div");
        grid.className = "item-grid";

        valid.forEach((professor) => {
            const card = document.createElement("a");
            card.className = "course-card professor-card";
            card.href = `/pages/professor.html?id=${encodeURIComponent(professor.professor_id)}`;

            const avatar = document.createElement("div");
            avatar.className = "prof-card-avatar";
            avatar.textContent = professor.name.charAt(0).toUpperCase();

            const info = document.createElement("div");
            info.className = "prof-card-info";

            const dept = document.createElement("span");
            dept.className = "dept";
            dept.textContent = professor.department_name || "";

            const name = document.createElement("h3");
            name.textContent = professor.name;

            info.append(dept, name);

            const ratingPill = document.createElement("div");
            ratingPill.className = "rating-pill";
            ratingPill.textContent =
                professor.avg_rating == null
                    ? "No ratings yet"
                    : `${Number(professor.avg_rating).toFixed(1)} / 5 ★`;

            card.append(avatar, info, ratingPill);
            grid.appendChild(card);
        });

        contentEl.appendChild(grid);
    } catch (err) {
        console.error("Error loading saved professors:", err);
        showError("Unable to load saved professors at this time.");
    }
}

// ── Route ─────────────────────────────────────────────────────────────────────

async function initProfileAll() {
    clearLegacySavedStorage();

    if (!userId) {
        const user = await getCurrentUser();
        if (!user || !user.user_id) {
            return;
        }
        userId = String(user.user_id);
        localStorage.setItem("current_user_id", userId);
    }

    switch (type) {
        case "reviews":
            loadAllReviews();
            break;
        case "courses":
            loadAllCourses();
            break;
        case "professors":
            loadAllProfessors();
            break;
        default:
            setTitle("Not Found");
            showError("Invalid section. Please go back to your profile.");
            break;
    }
}

initProfileAll();
