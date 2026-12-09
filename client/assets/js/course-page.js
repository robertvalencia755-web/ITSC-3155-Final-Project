
import { API_URL, clearLegacySavedStorage, getCurrentUser, savedCoursesKey } from "./session.js";
import { showVerifiedBadge } from "./verified-badge.js";
import { attachInlineEdit, createAdminDeleteReviewControl, createEditReviewButton } from "./inline-edit.js";

const courseId = new URLSearchParams(window.location.search).get("id");

const courseName = document.getElementById("course-name");
const courseCode = document.getElementById("course-code");
const courseDepartment = document.getElementById("course-department");
const professorList = document.getElementById("professor-list");
const reviewsList = document.getElementById("reviews-list");
const statsContainer = document.getElementById("course-stats");
const saveButton = document.getElementById("save-course");
const writeReviewLink = document.getElementById("write-review-link");

let loadedCourse = null;
let currentUser = null;
let allDepartments = null;
let adminEditingInitialized = false;

// Display a message if the page was opened without a course ID.
if (!courseId || !/^\d+$/.test(courseId)) {
    showPageError("Invalid or missing course ID.");
} else {
    loadCoursePage();
}

function showPageError(message) {
    courseName.textContent = message;
    courseDepartment.textContent = "";
    courseCode.textContent = "";
    professorList.textContent = message;
    reviewsList.textContent = message;
    if (statsContainer) {
        statsContainer.textContent = message;
    }

    if (saveButton) {
        saveButton.disabled = true;
    }

    if (writeReviewLink) {
        writeReviewLink.hidden = true;
    }
}

// Fetch course information and reviews.
async function loadCoursePage() {
    try {
        const [courseResponse, reviewsResponse, user] = await Promise.all([
            fetch(`${API_URL}/courses/${courseId}`),
            fetch(`${API_URL}/courses/${courseId}/reviews`, { credentials: "include" }),
            getCurrentUser()
        ]);

        currentUser = user;

        if (!courseResponse.ok) {
            throw new Error(
                courseResponse.status === 404
                    ? "Course not found."
                    : "Failed to load course information."
            );
        }

        if (!reviewsResponse.ok) {
            throw new Error("Failed to load course reviews.");
        }

        const course = await courseResponse.json();
        const reviews = await reviewsResponse.json();

        loadedCourse = course;

        displayCourseInformation(course);
        displayCourseStatistics(course);
        if (currentUser?.is_admin && !adminEditingInitialized) {
            adminEditingInitialized = true;
            initCourseAdminEditing();
        }
        displayProfessors(course.professors);
        displayReviews(reviews);

        if (writeReviewLink) {
            writeReviewLink.href = `/pages/write-review.html?course_id=${encodeURIComponent(courseId)}`;
        }

        document.title = `CourseLens - ${course.course_code}`;
    } catch (error) {
        console.error("Error loading course page:", error);

        courseName.textContent = "Unable to load course";
        courseDepartment.textContent = "";
        courseCode.textContent = "";
        professorList.textContent = error.message;
        reviewsList.textContent = error.message;
        if (statsContainer) {
            statsContainer.textContent = error.message;
        }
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

async function patchCourse(payload) {
    const response = await fetch(`${API_URL}/courses/${courseId}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(data.error || "Failed to update course.");
    }
    loadedCourse = { ...loadedCourse, ...data };
    displayCourseInformation(loadedCourse);
    document.title = `CourseLens - ${loadedCourse.course_code}`;
}

function initCourseAdminEditing() {
    attachInlineEdit({
        element: courseDepartment,
        type: "select",
        ariaLabel: "Edit course department",
        getValue: () => loadedCourse?.department_id ?? "",
        getOptions: getDepartmentOptions,
        onSave: async (value) => {
            await patchCourse({ department_id: Number(value) });
        },
    });

    attachInlineEdit({
        element: courseName,
        type: "text",
        ariaLabel: "Edit course name",
        placeholder: "Course name",
        maxLength: 200,
        getValue: () => loadedCourse?.course_name ?? "",
        onSave: async (value) => {
            await patchCourse({ course_name: value });
        },
    });

    attachInlineEdit({
        element: courseCode,
        type: "text",
        ariaLabel: "Edit course code",
        placeholder: "e.g. ITSC 3155",
        maxLength: 30,
        getValue: () => loadedCourse?.course_code ?? "",
        onSave: async (value) => {
            await patchCourse({ course_code: value });
        },
    });
}

// Display the course name, code, and department.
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
function displayCourseStatistics(course) {
    if (!statsContainer) return;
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

// Display the professors who teach this course.
function displayProfessors(professors) {
    professorList.replaceChildren();

    if (!professors || professors.length === 0) {
        professorList.textContent = "No professors are listed for this course.";
        return;
    }

    professors.forEach((professor) => {
        const professorElement = document.createElement("div");
        professorElement.className = "professor-info";

        const avatar = document.createElement("div");
        avatar.className = "professor-avatar";
        avatar.textContent = professor.name.charAt(0).toUpperCase();

        const information = document.createElement("div");

        const nameLink = document.createElement("a");
        nameLink.href = `/pages/professor.html?id=${encodeURIComponent(professor.professor_id)}`;
        nameLink.className = "professor-name-link";
        nameLink.textContent = professor.name;

        const name = document.createElement("h3");
        name.appendChild(nameLink);

        const description = document.createElement("p");
        description.textContent = "Course instructor";

        information.append(name, description);
        professorElement.append(avatar, information);

        professorList.appendChild(professorElement);
    });
}

function formatStars(rating) {
    const score = Math.max(0, Math.min(5, Math.round(Number(rating) || 0)));
    return `${"★".repeat(score)}${"☆".repeat(5 - score)}`;
}

// Display student reviews.
function displayReviews(reviews) {
    reviewsList.replaceChildren();

    if (!reviews || reviews.length === 0) {
        reviewsList.textContent = "There are no reviews for this course yet.";
        return;
    }

    reviews.forEach((review) => {
        const reviewElement = document.createElement("div");
        reviewElement.className = "review";

        const header = document.createElement("div");
        header.className = "review-header";

        const heading = document.createElement("h3");
        heading.className = "review-author";

        const authorName = document.createElement("span");
        authorName.textContent = review.username || "anonymous";
        heading.appendChild(authorName);
        showVerifiedBadge(authorName, Boolean(review.uncc_verified));
        if (review.is_anonymous && currentUser?.is_admin) {
            const anonBadge = document.createElement("span");
            anonBadge.className = "review-anonymous-badge";
            anonBadge.textContent = "Anonymous";
            heading.appendChild(anonBadge);
        }

        const starsEl = document.createElement("span");
        starsEl.className = "review-stars";
        starsEl.textContent =
            review.overall_rating == null
                ? "No rating"
                : `${formatStars(review.overall_rating)} (${review.overall_rating}/5)`;

        const isOwner = Boolean(
            currentUser?.user_id != null &&
            review.user_id != null &&
            Number(currentUser.user_id) === Number(review.user_id)
        );
        const canEdit = Boolean(isOwner && review.review_id != null);
        const canDelete = Boolean((currentUser?.is_admin || isOwner) && review.review_id != null);

        let deleteErrorEl = null;
        if (canEdit || canDelete) {
            const headerActions = document.createElement("div");
            headerActions.className = "review-header-actions";
            headerActions.appendChild(starsEl);

            if (canEdit) {
                const editBtn = createEditReviewButton({
                    onClick: () => {
                        window.location.assign(
                            `/pages/write-review.html?course_id=${encodeURIComponent(courseId)}&review_id=${encodeURIComponent(review.review_id)}`
                        );
                    },
                });
                headerActions.appendChild(editBtn);
            }

            if (canDelete) {
                deleteErrorEl = document.createElement("p");
                deleteErrorEl.className = "review-delete-error";
                deleteErrorEl.setAttribute("role", "alert");
                deleteErrorEl.hidden = true;

                const deleteControl = createAdminDeleteReviewControl({
                    onDelete: async () => {
                        deleteErrorEl.hidden = true;
                        const response = await fetch(`${API_URL}/reviews/${review.review_id}`, {
                            method: "DELETE",
                            credentials: "include",
                        });
                        const data = await response.json().catch(() => ({}));
                        if (!response.ok) {
                            throw new Error(data.error || "Failed to delete review.");
                        }
                        await loadCoursePage();
                    },
                    onError: (message) => {
                        deleteErrorEl.textContent = message;
                        deleteErrorEl.hidden = false;
                    },
                });

                headerActions.appendChild(deleteControl);
            }

            header.append(heading, headerActions);
        } else {
            header.append(heading, starsEl);
        }

        const meta = document.createElement("p");
        meta.className = "review-meta";
        const semester = review.semester || "Unknown semester";
        const professor = review.professor_name || "Unknown professor";
        meta.textContent = `${professor} · ${semester}`;

        const metrics = document.createElement("div");
        metrics.className = "review-metrics";

        if (review.difficulty != null) {
            const diffTag = document.createElement("span");
            diffTag.className = "review-metric-tag";
            diffTag.textContent = `Difficulty: ${review.difficulty}/5`;
            metrics.appendChild(diffTag);
        }

        if (review.usefulness != null) {
            const usefulTag = document.createElement("span");
            usefulTag.className = "review-metric-tag";
            usefulTag.textContent = `Usefulness: ${review.usefulness}/5`;
            metrics.appendChild(usefulTag);
        }

        if (review.time_commitment != null) {
            const timeTag = document.createElement("span");
            timeTag.className = "review-metric-tag";
            timeTag.textContent = `Time: ${Number(review.time_commitment)} hrs/wk`;
            metrics.appendChild(timeTag);
        }

        const reviewText = document.createElement("p");
        reviewText.className = "review-comment";
        reviewText.textContent =
            review.review_text || "No written comment provided.";

        reviewElement.append(header, meta, metrics, reviewText);
        if (deleteErrorEl) {
            reviewElement.appendChild(deleteErrorEl);
        }
        reviewsList.appendChild(reviewElement);
    });
}

// Save and unsave the currently displayed course for the signed-in user.
async function initSaveCourseButton() {
    if (!saveButton || !courseId || !/^\d+$/.test(courseId)) return;

    clearLegacySavedStorage();

    const user = await getCurrentUser();
    if (!user || !user.user_id) {
        saveButton.textContent = "☆ Save Course";
        saveButton.classList.remove("saved");
        saveButton.setAttribute("aria-pressed", "false");
        saveButton.addEventListener("click", () => {
            const next = encodeURIComponent(window.location.pathname + window.location.search);
            window.location.assign(`/pages/auth/logIn_page.html?next=${next}`);
        });
        return;
    }

    const currentUserId = String(user.user_id);
    localStorage.setItem("current_user_id", currentUserId);
    const storageKey = savedCoursesKey(currentUserId);

    let savedCourses = [];

    try {
        const storedCourses = JSON.parse(
            localStorage.getItem(storageKey) || "[]"
        );

        if (Array.isArray(storedCourses)) {
            savedCourses = storedCourses.map(String);
        }
    } catch {
        savedCourses = [];
    }

    function updateSaveButton() {
        const isSaved = savedCourses.includes(String(courseId));

        saveButton.textContent = isSaved ? "★ Saved" : "☆ Save Course";
        saveButton.classList.toggle("saved", isSaved);
        saveButton.setAttribute("aria-pressed", String(isSaved));
    }

    updateSaveButton();

    // Sync from the signed-in user's backend saved courses
    fetch(`${API_URL}/users/${currentUserId}/saved-courses`, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : []))
        .then((courses) => {
            if (Array.isArray(courses)) {
                savedCourses = courses.map((c) => String(c.course_id));
                localStorage.setItem(storageKey, JSON.stringify(savedCourses));
                updateSaveButton();
            }
        })
        .catch(() => {});

    saveButton.addEventListener("click", () => {
        const strId = String(courseId);
        const isSaved = savedCourses.includes(strId);
        if (isSaved) {
            savedCourses = savedCourses.filter((id) => id !== strId);
        } else {
            savedCourses.push(strId);
        }

        localStorage.setItem(storageKey, JSON.stringify(savedCourses));

        updateSaveButton();

        // Sync with server in background
        const method = isSaved ? "DELETE" : "POST";
        fetch(`${API_URL}/users/${currentUserId}/saved-courses/${strId}`, {
            method,
            credentials: "include",
        }).catch(() => {});
    });
}

initSaveCourseButton();

