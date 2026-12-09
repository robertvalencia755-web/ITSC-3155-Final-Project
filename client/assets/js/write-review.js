import { API_URL, getCurrentUser } from "./session.js";

const form = document.getElementById("review-form");
const courseSelect = document.getElementById("course");
const professorSelect = document.getElementById("professor");
const message = document.getElementById("form-message");
const submitButton = document.getElementById("submit-review");
const params = new URLSearchParams(window.location.search);
const initialCourseId = params.get("course_id");
const initialReviewId = params.get("review_id");
const pageTitle = document.querySelector(".review-form-card h1");
const pageSubtitle = document.querySelector(".review-form-card > p");

let editingReviewId = null;

async function api(path, options = {}) {
    const response = await fetch(`${API_URL}${path}`, {
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        ...options
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Request failed.");
    return data;
}

function showMessage(text, success = false) {
    message.textContent = text;
    message.classList.toggle("success", success);
}

async function loadCourses() {
    const courses = await api("/courses");
    courseSelect.replaceChildren(new Option("Select a course", ""));
    courses.forEach((course) => {
        const option = new Option(`${course.course_code} — ${course.course_name}`, course.course_id);
        courseSelect.add(option);
    });
    if (initialCourseId && courses.some((course) => String(course.course_id) === initialCourseId)) {
        courseSelect.value = initialCourseId;
        await loadProfessors(initialCourseId);
    }
}

async function loadProfessors(courseId) {
    professorSelect.disabled = true;
    professorSelect.replaceChildren(new Option("Loading professors...", ""));
    if (!courseId) {
        professorSelect.replaceChildren(new Option("Choose a course first", ""));
        return;
    }
    try {
        const course = await api(`/courses/${encodeURIComponent(courseId)}`);
        professorSelect.replaceChildren(new Option("Select a professor", ""));
        (course.professors || []).forEach((professor) => {
            professorSelect.add(new Option(professor.name, professor.professor_id));
        });
        professorSelect.disabled = false;
        if (!course.professors?.length) {
            professorSelect.replaceChildren(new Option("No professors listed for this course", ""));
        }
    } catch (error) {
        professorSelect.replaceChildren(new Option("Could not load professors", ""));
        showMessage(error.message);
    }
}

courseSelect.addEventListener("change", () => loadProfessors(courseSelect.value));

async function loadExistingReviewForEdit(reviewId, user) {
    if (!initialCourseId || !/^\d+$/.test(initialCourseId)) {
        throw new Error("Missing course ID for editing this review.");
    }
    const reviews = await api(`/courses/${encodeURIComponent(initialCourseId)}/reviews`);
    const review = reviews.find((item) => Number(item.review_id) === Number(reviewId));
    if (!review) {
        throw new Error("Review not found.");
    }
    if (Number(review.user_id) !== Number(user.user_id)) {
        throw new Error("You can only edit your own reviews.");
    }

    editingReviewId = review.review_id;
    document.title = "CourseLens - Edit Review";
    if (pageTitle) pageTitle.textContent = "Edit Review";
    if (pageSubtitle) pageSubtitle.textContent = "Update your review for this course.";
    submitButton.textContent = "Save Changes";

    courseSelect.value = String(review.course_id);
    courseSelect.disabled = true;
    await loadProfessors(String(review.course_id));
    if (review.professor_id != null) {
        professorSelect.value = String(review.professor_id);
    }

    document.getElementById("overall-rating").value = review.overall_rating != null ? String(review.overall_rating) : "";
    document.getElementById("difficulty").value = review.difficulty != null ? String(review.difficulty) : "";
    document.getElementById("usefulness").value = review.usefulness != null ? String(review.usefulness) : "";
    document.getElementById("grade").value = review.grade || "";
    document.getElementById("semester").value = review.semester || "";
    document.getElementById("time-commitment").value = review.time_commitment != null ? String(review.time_commitment) : "";
    document.getElementById("workload").value = review.workload || "";
    document.getElementById("textbook-used").value = review.textbook_used == null ? "" : String(Boolean(review.textbook_used));
    document.getElementById("skills").value = Array.isArray(review.skills) ? review.skills.join(", ") : "";
    document.getElementById("review-text").value = review.review_text || "";
    document.getElementById("is-anonymous").checked = Boolean(review.is_anonymous);
}

async function initialize() {
    try {
        const user = await getCurrentUser();
        if (!user) {
            const next = encodeURIComponent(window.location.pathname + window.location.search);
            window.location.replace(`/pages/auth/logIn_page.html?next=${next}`);
            return;
        }
        await loadCourses();
        if (initialReviewId && /^\d+$/.test(initialReviewId)) {
            await loadExistingReviewForEdit(initialReviewId, user);
        }
    } catch (error) {
        showMessage(error.message);
        if (!courseSelect.options.length || courseSelect.options[0]?.value === "") {
            courseSelect.replaceChildren(new Option("Could not load courses", ""));
        }
    }
}

form.addEventListener("submit", async (event) => {
    event.preventDefault();
    showMessage("");
    if (!courseSelect.value || !professorSelect.value) {
        showMessage("Please select both a course and a professor.");
        return;
    }
    const hoursRaw = document.getElementById("time-commitment").value.trim();
    const skillsRaw = document.getElementById("skills").value.trim();
    const reviewText = document.getElementById("review-text").value.trim();
    const payload = {
        course_id: Number(courseSelect.value),
        professor_id: Number(professorSelect.value),
        overall_rating: Number(document.getElementById("overall-rating").value),
        difficulty: Number(document.getElementById("difficulty").value),
        usefulness: Number(document.getElementById("usefulness").value),
        grade: document.getElementById("grade").value || null,
        semester: document.getElementById("semester").value.trim(),
        textbook_used: document.getElementById("textbook-used").value === "true",
        workload: document.getElementById("workload").value || null,
        skills: skillsRaw ? skillsRaw.split(",").map((skill) => skill.trim()).filter(Boolean) : null,
        time_commitment: hoursRaw === "" ? null : Number(hoursRaw),
        review_text: reviewText || null,
        is_anonymous: document.getElementById("is-anonymous").checked
    };
    const isEditing = editingReviewId != null;
    submitButton.disabled = true;
    submitButton.textContent = isEditing ? "Saving..." : "Submitting...";
    try {
        if (isEditing) {
            const { course_id: _courseId, ...updatePayload } = payload;
            await api(`/reviews/${encodeURIComponent(editingReviewId)}`, {
                method: "PATCH",
                body: JSON.stringify(updatePayload)
            });
            showMessage("Your review was updated successfully.", true);
        } else {
            await api("/reviews", { method: "POST", body: JSON.stringify(payload) });
            showMessage("Your review was submitted successfully.", true);
            form.reset();
            professorSelect.replaceChildren(new Option("Choose a course first", ""));
            professorSelect.disabled = true;
        }
        const destination = `/pages/course.html?id=${encodeURIComponent(payload.course_id)}`;
        window.setTimeout(() => window.location.assign(destination), 900);
    } catch (error) {
        showMessage(error.message);
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = editingReviewId != null ? "Save Changes" : "Submit Review";
    }
});

document.getElementById("cancel-link").href = initialCourseId
    ? `/pages/course.html?id=${encodeURIComponent(initialCourseId)}`
    : "/pages/catalogue.html";

initialize();
