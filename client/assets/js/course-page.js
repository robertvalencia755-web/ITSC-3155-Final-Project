import { API_URL, clearLegacySavedStorage, getCurrentUser, savedCoursesKey } from "./session.js";

const courseId = new URLSearchParams(window.location.search).get("id");
const courseName = document.getElementById("course-name");
const courseCode = document.getElementById("course-code");
const courseDepartment = document.getElementById("course-department");
const professorList = document.getElementById("professor-list");
const reviewsList = document.getElementById("reviews-list");
const statsContainer = document.getElementById("course-stats");
const saveButton = document.getElementById("save-course");
const writeReviewLink = document.getElementById("write-review-link");

let currentUser = null;

if (!courseId || !/^\d+$/.test(courseId)) {
    showPageError("Invalid or missing course ID.");
} else {
    loadCoursePage();
    initSaveCourseButton();
}

function showPageError(message) {
    courseName.textContent = message;
    courseDepartment.textContent = "";
    courseCode.textContent = "";
    professorList.textContent = message;
    reviewsList.textContent = message;
    statsContainer.textContent = message;
    if (saveButton) saveButton.disabled = true;
    if (writeReviewLink) writeReviewLink.hidden = true;
}

async function loadCoursePage() {
    try {
        const [courseResponse, reviewsResponse, user] = await Promise.all([
            fetch(`${API_URL}/courses/${courseId}`),
            fetch(`${API_URL}/courses/${courseId}/reviews`),
            getCurrentUser()
        ]);
        if (!courseResponse.ok) {
            throw new Error(courseResponse.status === 404 ? "Course not found." : "Failed to load course information.");
        }
        if (!reviewsResponse.ok) throw new Error("Failed to load course reviews.");

        const [course, reviews] = await Promise.all([courseResponse.json(), reviewsResponse.json()]);
        currentUser = user;
        displayCourseInformation(course);
        displayCourseStatistics(course);
        displayProfessors(course.professors);
        displayReviews(reviews);
        writeReviewLink.href = `/pages/write-review.html?course_id=${encodeURIComponent(courseId)}`;
        document.title = `CourseLens - ${course.course_code}`;
    } catch (error) {
        console.error("Error loading course page:", error);
        courseName.textContent = "Unable to load course";
        courseDepartment.textContent = "";
        courseCode.textContent = "";
        professorList.textContent = error.message;
        reviewsList.textContent = error.message;
        statsContainer.textContent = error.message;
    }
}

function displayCourseInformation(course) {
    courseName.textContent = course.course_name;
    courseCode.textContent = course.course_code;
    courseDepartment.textContent = course.department_name;
}

function formatRating(value) {
    return value == null ? "N/A" : `${Number(value).toFixed(1)} / 5`;
}
function getPercentage(value) {
    return value == null ? null : Math.min(100, Math.max(0, Number(value) / 5 * 100));
}

// Statistics are rendered from the same course API response as the rest of the page.
// This avoids a separate React/JSX entry point and duplicate fetch that could behave
// differently depending on how a teammate serves the frontend.
function displayCourseStatistics(course) {
    statsContainer.replaceChildren();
    const count = Number(course.review_count) || 0;
    if (!count) {
        const empty = document.createElement("p");
        empty.className = "empty-message";
        empty.textContent = "No reviews yet. Statistics will appear after students submit reviews.";
        statsContainer.appendChild(empty);
        return;
    }
    const stats = [
        { title: "Overall Rating", value: formatRating(course.avg_rating), description: "Average student rating", percentage: getPercentage(course.avg_rating) },
        { title: "Difficulty", value: formatRating(course.avg_difficulty), description: "Average difficulty", percentage: getPercentage(course.avg_difficulty) },
        { title: "Weekly Workload", value: course.avg_time_commitment == null ? "N/A" : `${Number(course.avg_time_commitment).toFixed(1)} hrs`, description: "Average weekly time commitment", percentage: null },
        { title: "Usefulness", value: formatRating(course.avg_usefulness), description: "Average usefulness rating", percentage: getPercentage(course.avg_usefulness) }
    ];
    const grid = document.createElement("div");
    grid.className = "stats-grid";
    for (const stat of stats) {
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
        const description = document.createElement("p");
        description.textContent = stat.description;
        card.appendChild(description);
        grid.appendChild(card);
    }
    statsContainer.appendChild(grid);
    const note = document.createElement("p");
    note.className = "review-count";
    note.textContent = `Based on ${count} student review${count === 1 ? "" : "s"}`;
    statsContainer.appendChild(note);
}

function displayProfessors(professors) {
    professorList.replaceChildren();
    if (!professors?.length) {
        professorList.textContent = "No professors are listed for this course.";
        return;
    }
    professors.forEach((professor) => {
        const item = document.createElement("div");
        item.className = "professor-info";
        const avatar = document.createElement("div");
        avatar.className = "professor-avatar";
        avatar.textContent = professor.name.charAt(0).toUpperCase();
        const info = document.createElement("div");
        const heading = document.createElement("h3");
        const link = document.createElement("a");
        link.href = `/pages/professor.html?id=${encodeURIComponent(professor.professor_id)}`;
        link.className = "professor-name-link";
        link.textContent = professor.name;
        heading.appendChild(link);
        const description = document.createElement("p");
        description.textContent = "Course instructor";
        info.append(heading, description);
        item.append(avatar, info);
        professorList.appendChild(item);
    });
}

function displayReviews(reviews) {
    reviewsList.replaceChildren();
    if (!reviews?.length) {
        reviewsList.textContent = "There are no reviews for this course yet.";
        return;
    }
    reviews.forEach((review) => {
        const article = document.createElement("article");
        article.className = "review";
        const heading = document.createElement("h3");
        heading.textContent = review.username || "Anonymous student";
        const details = document.createElement("p");
        details.className = "review-meta";
        details.textContent = `${review.overall_rating}/5 · ${review.semester || "Unknown semester"} · ${review.professor_name || "Unknown professor"}`;
        const body = document.createElement("p");
        body.textContent = review.review_text || "No written comment provided.";
        article.append(heading, details, body);

        if (currentUser?.is_admin === true) {
            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.className = "delete-review-button";
            deleteButton.textContent = "Delete review";
            deleteButton.addEventListener("click", async () => {
                if (!window.confirm("Delete this review permanently?")) return;
                deleteButton.disabled = true;
                try {
                    const response = await fetch(`${API_URL}/reviews/${review.review_id}`, {
                        method: "DELETE",
                        credentials: "include"
                    });
                    const data = await response.json().catch(() => ({}));
                    if (!response.ok) throw new Error(data.error || "Could not delete review.");
                    article.remove();
                    if (!reviewsList.querySelector(".review")) {
                        reviewsList.textContent = "There are no reviews for this course yet.";
                    }
                    // Refresh aggregates so deleted reviews no longer affect the statistics.
                    const refreshed = await fetch(`${API_URL}/courses/${courseId}`);
                    if (refreshed.ok) displayCourseStatistics(await refreshed.json());
                } catch (error) {
                    alert(error.message);
                    deleteButton.disabled = false;
                }
            });
            article.appendChild(deleteButton);
        }
        reviewsList.appendChild(article);
    });
}

async function initSaveCourseButton() {
    if (!saveButton || !courseId || !/^\d+$/.test(courseId)) return;
    clearLegacySavedStorage();
    const user = await getCurrentUser();
    if (!user?.user_id) {
        saveButton.addEventListener("click", () => {
            const next = encodeURIComponent(window.location.pathname + window.location.search);
            window.location.assign(`/pages/auth/logIn_page.html?next=${next}`);
        });
        return;
    }
    const userId = String(user.user_id);
    const storageKey = savedCoursesKey(userId);
    let saved = [];
    try {
        const stored = JSON.parse(localStorage.getItem(storageKey) || "[]");
        if (Array.isArray(stored)) saved = stored.map(String);
    } catch { saved = []; }
    const update = () => {
        const isSaved = saved.includes(String(courseId));
        saveButton.textContent = isSaved ? "★ Saved" : "☆ Save Course";
        saveButton.classList.toggle("saved", isSaved);
        saveButton.setAttribute("aria-pressed", String(isSaved));
    };
    update();
    try {
        const response = await fetch(`${API_URL}/users/${userId}/saved-courses`, { credentials: "include" });
        if (response.ok) {
            const courses = await response.json();
            saved = courses.map((item) => String(item.course_id));
            localStorage.setItem(storageKey, JSON.stringify(saved));
            update();
        }
    } catch { /* Local state remains usable if sync is unavailable. */ }
    saveButton.addEventListener("click", async () => {
        const id = String(courseId);
        const wasSaved = saved.includes(id);
        saved = wasSaved ? saved.filter((item) => item !== id) : [...saved, id];
        localStorage.setItem(storageKey, JSON.stringify(saved));
        update();
        try {
            const response = await fetch(`${API_URL}/users/${userId}/saved-courses/${id}`, {
                method: wasSaved ? "DELETE" : "POST",
                credentials: "include"
            });
            if (!response.ok) throw new Error("Could not sync saved course.");
        } catch (error) { console.error(error); }
    });
}
